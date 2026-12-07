-- Retire the old client upload endpoint after reconciling device queues.
-- Preserve historical sales and their offline_synced_at audit metadata.
drop function public.sync_offline_sale(
  uuid, uuid, timestamptz, jsonb, jsonb, numeric, numeric, numeric,
  date, text, text, text, uuid, uuid
);
