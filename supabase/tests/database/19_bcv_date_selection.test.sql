begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.tenants (id, name, slug, timezone)
values ('0a374a26-42b9-4214-9da7-aa973d19107e', 'BCV fixture', 'bcv-rate-fixture', 'America/Caracas');

select is(private.tenant_today('0a374a26-42b9-4214-9da7-aa973d19107e'),
  (transaction_timestamp() at time zone 'America/Caracas')::date,
  'Rate date is based on the tenant clock rather than the server time zone');

insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
select t.id, private.tenant_today(t.id) + fixture.day_offset, fixture.rate, fixture.source
from public.tenants t cross join (values (-1, 99, 'bcv'), (0, 100, 'bcv'), (1, 200, 'bcv'))
  as fixture(day_offset, rate, source)
where t.id = '0a374a26-42b9-4214-9da7-aa973d19107e';

select is((select rate_ves from private.current_rate('0a374a26-42b9-4214-9da7-aa973d19107e')), 100::numeric,
  'A published future rate is not used on an earlier Caracas date');

insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
values ('0a374a26-42b9-4214-9da7-aa973d19107e',
        private.tenant_today('0a374a26-42b9-4214-9da7-aa973d19107e'), 101, 'manual');
select is((select rate_ves from private.current_rate('0a374a26-42b9-4214-9da7-aa973d19107e')), 101::numeric,
  'A manual rate wins against BCV for the same local date');

set local timezone = 'Asia/Tokyo';
select is((select rate_ves from private.current_rate('0a374a26-42b9-4214-9da7-aa973d19107e')), 101::numeric,
  'Changing the database session timezone does not change the applied rate');
select * from finish();
rollback;
