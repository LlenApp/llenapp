-- A "station" is a shared device account (e.g. the plant laptop).
-- It can only use the POS; every sale is attributed to the seller who
-- enters their 4-digit PIN. Separate migration because a new enum value
-- cannot be used in the same transaction that adds it.
alter type public.app_role add value if not exists 'station';
