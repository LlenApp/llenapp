-- =====================================================================
-- Pro module "quality": water quality checks and periodic maintenance.
--   * quality_checks: TDS, pH and residual chlorine per sampling point.
--   * maintenance_tasks: what must be done on which equipment, every N days.
--   * maintenance_logs: append-only record of each time it was done.
-- Staff (owner/admin/seller) record checks and maintenance; owner/admin
-- manage the task list. Ranges for alerts live in tenants.settings.quality.
-- =====================================================================

create table public.quality_checks (
  id            bigint generated always as identity primary key,
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  point         text not null check (char_length(btrim(point)) between 2 and 60),  -- e.g. "Salida ósmosis"
  tank_id       uuid references public.tanks (id) on delete set null,
  tds_ppm       numeric(8, 1) check (tds_ppm between 0 and 5000),
  ph            numeric(4, 2) check (ph between 0 and 14),
  chlorine_ppm  numeric(5, 2) check (chlorine_ppm between 0 and 20),
  notes         text check (char_length(notes) <= 300),
  created_by    uuid not null default auth.uid() references auth.users (id),
  created_at    timestamptz not null default now(),
  check (tds_ppm is not null or ph is not null or chlorine_ppm is not null)
);

create index quality_checks_tenant_idx on public.quality_checks (tenant_id, created_at desc);

create trigger quality_checks_immutable before update or delete on public.quality_checks
  for each row execute function private.audit_log_immutable();

create table public.maintenance_tasks (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  equipment     text not null check (char_length(btrim(equipment)) between 2 and 60),
  task          text not null check (char_length(btrim(task)) between 2 and 120),
  every_days    integer not null check (every_days between 1 and 730),
  last_done_at  timestamptz,
  is_active     boolean not null default true,
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger maintenance_tasks_set_updated_at before update on public.maintenance_tasks
  for each row execute function private.set_updated_at();
create trigger maintenance_tasks_audit after insert or update or delete on public.maintenance_tasks
  for each row execute function private.audit_row();

create table public.maintenance_logs (
  id          bigint generated always as identity primary key,
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  task_id     uuid not null references public.maintenance_tasks (id) on delete cascade,
  done_at     timestamptz not null default now(),
  done_by     uuid not null references auth.users (id),
  notes       text check (char_length(notes) <= 300)
);

create index maintenance_logs_task_idx on public.maintenance_logs (task_id, done_at desc);

create trigger maintenance_logs_immutable before update or delete on public.maintenance_logs
  for each row execute function private.audit_log_immutable();

-- Typical tasks for a water plant (editable by the owner).
create function private.create_maintenance_defaults(p_tenant_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.maintenance_tasks (tenant_id, equipment, task, every_days, sort_order)
  select p_tenant_id, e, t, d, o from (values
    ('Filtro de sedimentos', 'Cambiar cartucho', 30, 1),
    ('Filtro de carbón activado', 'Cambiar carbón o cartucho', 90, 2),
    ('Filtros de arena/carbón', 'Retrolavado', 7, 3),
    ('Lámpara UV', 'Cambiar lámpara', 365, 4),
    ('Tanques', 'Lavar y desinfectar', 90, 5),
    ('Membranas de ósmosis', 'Revisar presión y limpiar', 180, 6)
  ) as v(e, t, d, o)
  where not exists (select 1 from public.maintenance_tasks where tenant_id = p_tenant_id);
$$;

create function private.tenant_maintenance_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.create_maintenance_defaults(new.id);
  return new;
end;
$$;

create trigger tenants_maintenance_defaults
  after insert on public.tenants
  for each row execute function private.tenant_maintenance_defaults();

select private.create_maintenance_defaults(id) from public.tenants;

-- Alert ranges (defaults for purified drinking water).
--   settings.quality.tds_max (ppm, default 50), ph_min (6.5), ph_max (8.5), chlorine_max (0.5)
alter table public.tenants drop constraint tenants_settings_valid;
alter table public.tenants add constraint tenants_settings_valid check (
  (settings #> '{inventory,on_insufficient}' is null
    or settings #>> '{inventory,on_insufficient}' in ('warn', 'block'))
  and (settings #> '{water,refill_loss_pct}' is null
    or (jsonb_typeof(settings #> '{water,refill_loss_pct}') = 'number'
        and (settings #>> '{water,refill_loss_pct}')::numeric between 0 and 20))
  and (settings #> '{web,max_orders_per_hour}' is null
    or (jsonb_typeof(settings #> '{web,max_orders_per_hour}') = 'number'
        and (settings #>> '{web,max_orders_per_hour}')::numeric between 1 and 20))
  and (settings #> '{customers,reminder_days}' is null
    or (jsonb_typeof(settings #> '{customers,reminder_days}') = 'number'
        and (settings #>> '{customers,reminder_days}')::numeric between 1 and 90))
  and (settings #> '{quality}' is null or jsonb_typeof(settings #> '{quality}') = 'object')
);

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.quality_checks    enable row level security;
alter table public.maintenance_tasks enable row level security;
alter table public.maintenance_logs  enable row level security;

revoke all on public.quality_checks, public.maintenance_tasks, public.maintenance_logs from anon, authenticated;

create function private.is_staff(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_tenant_id, array['owner', 'admin', 'seller']::public.app_role[])
     and private.module_enabled(p_tenant_id, 'quality');
$$;
revoke all on function private.is_staff(uuid) from public, anon;
grant execute on function private.is_staff(uuid) to authenticated;

-- Quality checks: staff read and add (never edit or delete).
grant select on public.quality_checks to authenticated;
grant insert (tenant_id, point, tank_id, tds_ppm, ph, chlorine_ppm, notes) on public.quality_checks to authenticated;

create policy quality_checks_select on public.quality_checks for select to authenticated
  using ((select private.is_staff(tenant_id)));
create policy quality_checks_insert on public.quality_checks for insert to authenticated
  with check ((select private.is_staff(tenant_id)) and created_by = (select auth.uid()));

-- Maintenance tasks: staff read; owner/admin manage.
grant select on public.maintenance_tasks, public.maintenance_logs to authenticated;
grant insert (tenant_id, equipment, task, every_days, is_active, sort_order) on public.maintenance_tasks to authenticated;
grant update (equipment, task, every_days, is_active, sort_order) on public.maintenance_tasks to authenticated;

create policy maintenance_tasks_select on public.maintenance_tasks for select to authenticated
  using ((select private.is_staff(tenant_id)));
create policy maintenance_tasks_insert on public.maintenance_tasks for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'quality')));
create policy maintenance_tasks_update on public.maintenance_tasks for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

create policy maintenance_logs_select on public.maintenance_logs for select to authenticated
  using ((select private.is_staff(tenant_id)));

-- Marking a task as done: log + last_done_at in one transaction.
create function public.complete_maintenance(p_task_id uuid, p_notes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task record;
begin
  select * into v_task from public.maintenance_tasks where id = p_task_id for update;
  if v_task.id is null or not private.is_staff(v_task.tenant_id) then
    raise exception 'No tienes permiso para registrar mantenimiento' using errcode = 'insufficient_privilege';
  end if;
  if not v_task.is_active then
    raise exception 'Esta tarea está desactivada' using errcode = 'check_violation';
  end if;
  insert into public.maintenance_logs (tenant_id, task_id, done_by, notes)
  values (v_task.tenant_id, p_task_id, auth.uid(), nullif(left(btrim(p_notes), 300), ''));
  update public.maintenance_tasks set last_done_at = now() where id = p_task_id;
end;
$$;

revoke all on function public.complete_maintenance(uuid, text) from public, anon;
grant execute on function public.complete_maintenance(uuid, text) to authenticated;
revoke all on function private.create_maintenance_defaults(uuid), private.tenant_maintenance_defaults()
  from public, anon, authenticated;
