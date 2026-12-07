"""Exercise both close/sale orderings against the disposable Supabase CI database."""
import subprocess
import time
from uuid import uuid4

PSQL = [
    "docker", "exec", "-i", "supabase_db_agua-erp",
    "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres",
]


def query(sql):
    return subprocess.run(
        PSQL, input="set statement_timeout = '15s';\n" + sql,
        text=True, capture_output=True, check=True, timeout=20,
    ).stdout.strip()


def scenario(first_closes):
    owner, tenant, product, sale = [str(uuid4()) for _ in range(4)]
    login = f"""
    set local role authenticated;
    set local request.jwt.claims = '{{"sub":"{owner}","role":"authenticated"}}';
    """
    register, shift = query(f"""
    begin;
    insert into auth.users (instance_id, id, aud, role, email)
    values ('00000000-0000-0000-0000-000000000000', '{owner}', 'authenticated',
            'authenticated', '{owner}@fixture.test');
    insert into public.tenants (id, name, slug)
    values ('{tenant}', 'Cash concurrency fixture', 'fixture-{tenant[:12]}');
    insert into public.tenant_members (tenant_id, user_id, role)
    values ('{tenant}', '{owner}', 'owner');
    insert into public.tenant_modules (tenant_id, module_code)
    select '{tenant}', code from public.modules where tier = 'base';
    insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
    values ('{tenant}', private.tenant_today('{tenant}'), 100, 'bcv');
    insert into public.products (id, tenant_id, name, price_usd, stock_mode, stock_qty)
    values ('{product}', '{tenant}', 'Fixture', 1, 'none', 0);
    select id as register from public.cash_registers where tenant_id = '{tenant}' \\gset
    {login}
    select public.open_shift('{tenant}', :'register', 0, 0) as shift \\gset
    select :'register' || '|' || :'shift';
    commit;
    """).split("|")
    charge = f"""
    select public.create_sale('{tenant}', '{sale}',
        jsonb_build_array(jsonb_build_object('product_id', '{product}', 'qty', 1)),
        '[{{"method":"cash_usd","amount":1}}]'::jsonb, 0, 0, null, null, null, '{register}');
    """
    counted = 0 if first_closes else 1
    close = f"select public.close_shift('{shift}', {counted}, 0, 0, 0, 0);"
    first, second = (close, charge) if first_closes else (charge, close)
    label = f"fixture-{sale}"
    with subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as holder:
        try:
            holder.stdin.write("begin;\nset local statement_timeout = '10s';\n"
                               "set local idle_in_transaction_session_timeout = '25s';\n"
                               + login + first + "\n\\echo fixture-ready\n")
            holder.stdin.flush()
            for line in holder.stdout:
                if line.strip() == "fixture-ready":
                    break
            else:
                raise RuntimeError("First transaction did not complete its RPC")

            with subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, text=True) as waiter:
                try:
                    waiter.stdin.write(f"set application_name = '{label}';\nbegin;\n"
                                       "set local statement_timeout = '15s';\n"
                                       + login + second + "\ncommit;\n")
                    waiter.stdin.close()
                    waiter.stdin = None
                    deadline = time.monotonic() + 8
                    while query(f"select count(*) from pg_stat_activity where "
                                f"application_name = '{label}' and wait_event_type = 'Lock';") != "1":
                        if waiter.poll() is not None or time.monotonic() > deadline:
                            raise RuntimeError("Second RPC did not wait for the first transaction")
                        time.sleep(0.1)

                    holder.communicate("commit;\n", timeout=10)
                    if holder.returncode:
                        raise RuntimeError("First transaction failed to commit")
                    _, error = waiter.communicate(timeout=15)
                    if first_closes:
                        if waiter.returncode != 3 or "No hay un turno de caja abierto" not in error:
                            raise RuntimeError(f"Expected the sale to be rejected after close: {error}")
                    elif waiter.returncode:
                        raise RuntimeError(f"Second transaction failed: {error}")
                finally:
                    if waiter.poll() is None:
                        waiter.kill()
        finally:
            if holder.poll() is None:
                holder.kill()

    summary = query(f"""
    select status || '|' || expected_cash_usd || '|' || sales_count || '|' ||
        (select count(*) from public.sales where id = '{sale}' and shift_id = '{shift}')
    from public.cash_shifts where id = '{shift}';
    """)
    expected = "closed|0.00|0|0" if first_closes else "closed|1.00|1|1"
    if summary != expected:
        raise RuntimeError(f"Unexpected reconciled shift: {summary}")
    print("close first: sale rejected" if first_closes else "sale first: close counted exactly one sale")


if __name__ == "__main__":
    try:
        scenario(first_closes=False)
        scenario(first_closes=True)
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.stderr) from error
