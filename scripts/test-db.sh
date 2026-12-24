#!/usr/bin/env bash
# Builds the whole database from the files in supabase/ on an EMPTY local PostgreSQL 17 and runs supabase/tests. Needs node.
# Uses the usual PG* variables. Refuses anything that is not a local address, so it can never touch the real project.
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST="${PGHOST:-localhost}" PGUSER="${PGUSER:-postgres}" PGOPTIONS="-c client_min_messages=warning"
case "$PGHOST" in localhost|127.0.0.1|/*) ;; *) echo "Local databases only"; exit 1;; esac
DB=mosdit_test
psql -qX -d postgres -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
run(){ psql -qX -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
run -f supabase/tests/stub.sql
# pg_net and pg_cron exist only on Supabase; stub.sql stands in for them.
build(){
  sed -E '/^create extension/d' supabase/schema.sql | run -f - >/dev/null
  for f in activity-log audit-log privacy account-data support client-errors add-modules join-details orgs export-control setup-request site-content docs-vault requests org-vault signins mail-in license-packages weekly-mail; do run -f "supabase/$f.sql" >/dev/null; done
}
build
[ "${1:-}" != --keep ] || { echo "Built $DB"; exit 0; }   # only build it, for the browser tests in tests/site
build   # every file must be safe to run again
for t in isolation secrets errors together exports setup-request content docs signins keepalive mail packages weekly; do run -f "supabase/tests/$t.sql"; done
PGDATABASE=$DB node supabase/tests/vault_test.mjs
psql -qX -d postgres -c "drop database $DB"
echo "All database tests passed."
