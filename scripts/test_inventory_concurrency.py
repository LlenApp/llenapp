"""Exercise two absolute stock adjustments against the disposable Supabase CI database."""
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


def scenario():
    owner, tenant, product = [str(uuid4()) for _ in range(3)]
    login = f"""
    set local role authenticated;
    set local request.jwt.claims = '{{"sub":"{owner}","role":"authenticated"}}';
    """
    query(f"""
    begin;
    insert into auth.users (instance_id, id, aud, role, email)
    values ('00000000-0000-0000-0000-000000000000', '{owner}', 'authenticated',
            'authenticated', '{owner}@fixture.test');
    insert into public.tenants (id, name, slug)
    values ('{tenant}', 'Stock fixture', 'stock-{tenant[:12]}');
    insert into public.tenant_members (tenant_id, user_id, role)
    values ('{tenant}', '{owner}', 'owner');
    insert into public.products (id, tenant_id, name, price_usd, stock_mode, stock_qty)
    values ('{product}', '{tenant}', 'Fixture', 1, 'units', 10);
    commit;
    """)
    first = f"select public.adjust_stock('{product}', 15, 'first count');"
    second = f"select public.adjust_stock('{product}', 8, 'second count');"
    label = f"stock-{product}"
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
                raise RuntimeError("First adjustment did not finish")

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
                            raise RuntimeError("Second adjustment did not wait for the first transaction")
                        time.sleep(0.1)

                    holder.communicate("commit;\n", timeout=10)
                    if holder.returncode:
                        raise RuntimeError("First transaction failed to commit")
                    _, error = waiter.communicate(timeout=15)
                    if waiter.returncode:
                        raise RuntimeError(f"Second transaction failed: {error}")
                finally:
                    if waiter.poll() is None:
                        waiter.kill()
        finally:
            if holder.poll() is None:
                holder.kill()

    summary = query(f"""
    select stock_qty::text from public.products where id = '{product}';
    select qty::text || '|' || qty_after::text
    from public.stock_movements where product_id = '{product}' order by id;
    """).splitlines()
    if summary != ["8.000", "5.000|15.000", "-7.000|8.000"]:
        raise RuntimeError(f"Unexpected stock and movement ledger: {summary}")
    print("Concurrent stock adjustments reconciled: 10 -> 15 -> 8")


if __name__ == "__main__":
    try:
        scenario()
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.stderr) from error
