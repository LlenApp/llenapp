"""Run concurrent synthetic POS traffic against the disposable Supabase stack."""
from concurrent.futures import ThreadPoolExecutor
from math import ceil
from threading import Barrier
from time import monotonic
from uuid import uuid4

from test_cash_concurrency import query

PLANTS = 4
SALES_PER_PLANT = 12


def plant(barrier):
    owner, tenant, product = [str(uuid4()) for _ in range(3)]
    login = f"""
    set local role authenticated;
    set local request.jwt.claims = '{{"sub":"{owner}","role":"authenticated"}}';
    """
    register = query(f"""
    begin;
    insert into auth.users (instance_id, id, aud, role, email)
    values ('00000000-0000-0000-0000-000000000000', '{owner}', 'authenticated',
            'authenticated', '{owner}@fixture.test');
    insert into public.tenants (id, name, slug)
    values ('{tenant}', 'POS load fixture', 'load-{tenant[:12]}');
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
    select :'register';
    commit;
    """)
    barrier.wait(timeout=25)
    timings = []
    for _ in range(SALES_PER_PLANT):
        sale = uuid4()
        started = monotonic()
        result = query(f"""
        begin;
        {login}
        select public.create_sale('{tenant}', '{sale}',
            '[{{"product_id":"{product}","qty":1}}]'::jsonb,
            '[{{"method":"cash_usd","amount":1}}]'::jsonb, 0, 0, null, null, null, '{register}') ->> 'sale_id';
        commit;
        """)
        if result != str(sale):
            raise RuntimeError("POS returned a different sale identifier")
        timings.append((monotonic() - started) * 1000)
    summary = query(f"""
    select count(*) || '|' || sum(total_usd)
    from public.sales where tenant_id = '{tenant}';
    """)
    if summary != f"{SALES_PER_PLANT}|{SALES_PER_PLANT}.00":
        raise RuntimeError(f"Unexpected isolated tenant sales summary: {summary}")
    return timings


if __name__ == "__main__":
    start = Barrier(PLANTS)
    with ThreadPoolExecutor(max_workers=PLANTS) as pool:
        timings = sorted(ms for batch in pool.map(plant, [start] * PLANTS) for ms in batch)
    print(f"POS smoke: {PLANTS} plants, {len(timings)} committed sales, 0 errors, "
          f"p95 {timings[ceil(len(timings) * .95) - 1]:.0f} ms including Docker and psql")
