"""Exercise simultaneous payment reference registration against the disposable Supabase CI database."""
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


def scenario(first_channel, second_channel):
    owner, tenant, sale1, sale2, customer, order = [str(uuid4()) for _ in range(6)]
    query(f"""
    begin;
    insert into auth.users (instance_id, id, aud, role, email)
    values ('00000000-0000-0000-0000-000000000000', '{owner}', 'authenticated',
            'authenticated', '{owner}@fixture.test');
    insert into public.tenants (id, name, slug)
    values ('{tenant}', 'Payment fixture', 'payment-{tenant[:12]}');
    insert into public.sales (id, tenant_id, number, seller_id, recorded_by,
                              rate_ves, rate_date, total_usd, total_ves, paid_usd)
    values ('{sale1}', '{tenant}', 1, '{owner}', '{owner}', 100, current_date, 1, 100, 1),
           ('{sale2}', '{tenant}', 2, '{owner}', '{owner}', 100, current_date, 1, 100, 1);
    insert into public.customers (id, tenant_id, name, phone, address)
    values ('{customer}', '{tenant}', 'Fixture', '584120000001', 'Fixture address');
    insert into public.orders (id, tenant_id, number, channel, customer_id, contact_name,
                               phone, address, delivery_date, total_usd)
    values ('{order}', '{tenant}', 1, 'web', '{customer}', 'Fixture',
            '584120000001', 'Fixture address', current_date, 1);
    commit;
    """)
    def payment(sale, reference):
        return f"""
        insert into public.sale_payments
            (sale_id, tenant_id, method, currency, amount, amount_usd, reference)
        values ('{sale}', '{tenant}', 'usdt', 'USD', 1, 1, '{reference}');
        """
    def web_report(reference):
        return f"""
        insert into public.order_payment_reports
            (order_id, tenant_id, method, currency, amount, reference)
        values ('{order}', '{tenant}', 'usdt', 'USD', 1, '{reference}');
        """

    first = payment(sale1, "fixtureABCD") if first_channel == "pos" else web_report("fixtureABCD")
    second = payment(sale2, "FIXTUREabcd") if second_channel == "pos" else web_report("FIXTUREabcd")
    label = f"fixture-{sale1}"
    with subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as holder:
        try:
            holder.stdin.write("begin;\nset local statement_timeout = '10s';\n"
                               "set local idle_in_transaction_session_timeout = '25s';\n"
                               + first + "\n\\echo fixture-ready\n")
            holder.stdin.flush()
            for line in holder.stdout:
                if line.strip() == "fixture-ready":
                    break
            else:
                raise RuntimeError("First transaction did not complete its RPC")

            with subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, text=True) as waiter:
                try:
                    waiter.stdin.write(f"\\set VERBOSITY verbose\nset application_name = '{label}';\nbegin;\n"
                                       "set local statement_timeout = '15s';\n"
                                       + second + "\ncommit;\n")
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
                    if waiter.returncode != 3 or "23505" not in error:
                        raise RuntimeError(f"Expected a duplicate-reference rejection: {error}")
                finally:
                    if waiter.poll() is None:
                        waiter.kill()
        finally:
            if holder.poll() is None:
                holder.kill()

    counts = query(f"""
    select (select count(*) from public.sale_payments where tenant_id = '{tenant}')
           || '|' ||
           (select count(*) from public.order_payment_reports where tenant_id = '{tenant}');
    """)
    expected = "1|0" if first_channel == "pos" else "0|1"
    if counts != expected:
        raise RuntimeError(f"Unexpected persisted payment counts: {counts}")
    print(f"{first_channel} first, {second_channel} second: one payment committed")


if __name__ == "__main__":
    try:
        for first, second in (("pos", "pos"), ("pos", "web"), ("web", "pos")):
            scenario(first, second)
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.stderr) from error
