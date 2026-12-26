#!/usr/bin/env bash
# Builds a throwaway PostgreSQL, installs every script in the live order (orgs.sql and requests.sql twice), and runs the tests.
# Needs PostgreSQL 15+, python3 and node. Never touches the real database. Run as root or as a normal user.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); sql=$here/..
bin=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1); bin=${bin:-$(dirname "$(command -v initdb)")}
dir=$(mktemp -d); as=(); if [ "$(id -u)" = 0 ]; then chown nobody "$dir"; as=(setpriv --reuid=nobody --clear-groups); fi
export PGHOST=$dir PGPORT=54329 PGDATABASE=mosdit_test PGOPTIONS='-c client_min_messages=warning'
trap '"${as[@]}" "$bin/pg_ctl" -D "$dir/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
cd "$dir"
"${as[@]}" "$bin/initdb" -D "$dir/db" -U supabase_admin -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
"${as[@]}" "$bin/pg_ctl" -D "$dir/db" -w -o "-k $dir -p $PGPORT -c listen_addresses=''" -l "$dir/log" start >/dev/null
PGDATABASE=postgres psql -XqU supabase_admin -c 'create database mosdit_test'
psql -XqU supabase_admin -v ON_ERROR_STOP=1 -f "$here/orgs_stub.sql"
for f in schema activity-log audit-log privacy account-data support client-errors add-modules join-details require-admin-2fa orgs orgs requests requests requests-next save-once save-once org-vault org-vault org-vault-pupils org-vault org-vault-pupils; do
  # pg_net and pg_cron are stubbed above
  sed '/^create extension/d' "$sql/$f.sql" | psql -XqU postgres -v ON_ERROR_STOP=1 >"$dir/out" || { echo "failed: $f.sql"; exit 1; }
done
python3 "$here/orgs_test.py"
python3 "$here/requests_test.py"
python3 "$here/requests_together_test.py"
python3 "$here/save_once_test.py"
node "$here/vault_test.mjs"
