#!/usr/bin/env bash
# Checks supabase/migrations, the files that the Supabase-GitHub integration runs on the live database.
# Builds an EMPTY local PostgreSQL 17 from them, each file in one transaction, as the integration does.
# Uses the usual PG* variables. Refuses anything that is not a local address, so it can never touch the real project.
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST="${PGHOST:-localhost}" PGUSER="${PGUSER:-postgres}" PGOPTIONS="-c client_min_messages=warning"
case "$PGHOST" in localhost|127.0.0.1|/*) ;; *) echo "Local databases only"; exit 1;; esac
fail(){ echo "FAILED: $*"; exit 1; }
M=supabase/migrations
START=20261224044328

# Recorded on the live database. If one of these files is missing, every later update fails there.
RECORDED="20261215082636 20261215170942 20261219174932 20261219181251 20261219182637 20261222040436 20261223185910
          20261223190503 20261223191936 $START"
for v in $RECORDED; do
  set -- "$M/${v}"_*.sql; [ -f "$1" ] || fail "no file for version $v, which the live database has recorded"
  [ "$v" = "$START" ] || ! grep -qvE '^(--.*)?$' "$1" || fail "$1 may hold only comments"
done
[ -z "$(ls "$M" | cut -d_ -f1 | sort | uniq -d)" ] || fail "two files have the same version"
for f in "$M"/*; do
  [[ "$(basename "$f")" =~ ^[0-9]{14}_[a-z0-9_]+\.sql$ ]] || fail "$f: the name must be YYYYMMDDHHMMSS_name.sql"
  ! grep -qiE '^[[:space:]]*(begin|commit|rollback)[[:space:]]*;' "$f" || fail "$f: no begin or commit, the whole file is one transaction"
  ! grep -qiE '\bconcurrently\b' "$f" || fail "$f: 'concurrently' cannot run inside a transaction"
  # This repository is public. Only Google's own address and example.com are allowed.
  ! grep -oiE '[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z.]+' "$f" | grep -qvE '^forwarding-noreply@google\.com$|@example\.com$' || fail "$f: an email address"
done

DB=mosdit_migrations; DB2=mosdit_files
new(){ # an empty database that looks like a new Supabase project, where new objects are open to the site until closed
  psql -qX -d postgres -v ON_ERROR_STOP=1 -c "drop database if exists $1" -c "create database $1"
  psql -qX -d "$1" -v ON_ERROR_STOP=1 -f supabase/tests/stub.sql -c "alter default privileges in schema public grant all on tables to anon, authenticated, service_role" \
    -c "alter default privileges in schema public grant all on functions to anon, authenticated, service_role" \
    -c "alter default privileges in schema public grant all on sequences to anon, authenticated, service_role"
}
# pg_net and pg_cron exist only on Supabase; stub.sql stands in for them.
apply(){ sed -E '/^create extension/d' "$2" | psql -qX -d "$1" -v ON_ERROR_STOP=1 --single-transaction -f - >/dev/null; }
state(){ psql -qXAt -d "$1" -f supabase/tests/state.sql; }

new $DB
for f in "$M"/*.sql; do apply $DB "$f" || fail "$f"; done
before="$(state $DB)"

# The starting point must refuse a database that already has the tables, and leave it as it was.
if apply $DB "$M/${START}"_*.sql 2>/dev/null; then fail "the starting point ran on an existing database"; fi
[ "$before" = "$(state $DB)" ] || fail "the refused run changed something"

# "together" and "exports" need orgs.sql, which is not live. Add them here with the migration that brings it.
for t in isolation secrets errors setup-request content docs signins keepalive mail; do
  psql -qX -d $DB -v ON_ERROR_STOP=1 -f "supabase/tests/$t.sql" || fail "test $t"
done

# A reminder, not an error: a change in supabase/*.sql that has no migration file yet.
new $DB2
for f in schema activity-log audit-log privacy account-data support client-errors add-modules join-details export-control setup-request site-content docs-vault signins mail-in; do
  sed -E '/^create extension/d' "supabase/$f.sql" | psql -qX -d $DB2 -v ON_ERROR_STOP=1 -f - >/dev/null
done
diff <(echo "$before") <(state $DB2) >/dev/null || echo "NOTE: supabase/*.sql and supabase/migrations differ. A change that is not live yet needs a new migration file."

psql -qX -d postgres -c "drop database $DB" -c "drop database $DB2"
echo "All migration checks passed."
[ "${1:-}" != --state ] || echo "$before"
