#!/usr/bin/env bash
set -euo pipefail

# This test uses only two synthetic databases in Supabase's local CI container.
db=supabase_db_agua-erp
source_db=backup_source_fixture
restore_db=backup_restore_fixture
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
export GNUPGHOME="$work/gnupg"
mkdir -m 700 "$GNUPGHOME"
mkdir -p backup/storage/payment-proofs restore

docker exec "$db" createdb -U postgres "$source_db"
docker exec "$db" createdb -U postgres "$restore_db"
docker exec -i "$db" psql -X -v ON_ERROR_STOP=1 -U postgres "$source_db" <<'SQL'
create table public.fixture_sales (id integer primary key, amount numeric(12,2) not null);
insert into public.fixture_sales values (1, 12.34), (2, 0.66);
SQL

docker exec "$db" pg_dump -U postgres --schema-only --no-owner --no-acl "$source_db" > backup/schema.sql
docker exec "$db" pg_dump -U postgres --data-only --no-owner --no-acl "$source_db" > backup/data.sql
printf 'synthetic payment proof\n' > backup/storage/payment-proofs/fixture.txt
printf '%s\n' 'synthetic-passphrase-not-a-secret' > passphrase
gpg_flags=(--batch --pinentry-mode loopback --passphrase-file "$work/passphrase")
tar -czf - backup | gpg "${gpg_flags[@]}" --symmetric --cipher-algo AES256 -o fixture.tar.gz.gpg
gpg "${gpg_flags[@]}" --decrypt fixture.tar.gz.gpg | tar -xzf - -C restore

for dump in schema data; do
  docker exec -i "$db" psql -X -v ON_ERROR_STOP=1 -U postgres "$restore_db" \
    < "restore/backup/$dump.sql"
done

result=$(docker exec "$db" psql -XqAt -U postgres "$restore_db" \
  -c "select count(*) || '|' || sum(amount) from public.fixture_sales;")
test "$result" = '2|13.00'
cmp backup/storage/payment-proofs/fixture.txt restore/backup/storage/payment-proofs/fixture.txt
printf 'Restored two synthetic sales and checked the recovered payment proof byte for byte.\n'
