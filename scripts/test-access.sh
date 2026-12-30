#!/usr/bin/env bash
# Who may read, add, change and delete what: every table and every function against 17 kinds of users.
# Builds a local database (scripts/test-db.sh), tries everything (supabase/tests/access.sql) and compares with
# supabase/tests/access-expected.txt. Any difference fails: a hole that opened, or something that closed by mistake.
#   --write   a permission was changed on purpose: write the new list, and read every changed line before committing
#   --built   the database is already there (scripts/test-db.sh uses this)
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST="${PGHOST:-localhost}" PGUSER="${PGUSER:-postgres}" PGOPTIONS="-c client_min_messages=warning"
case "$PGHOST" in localhost|127.0.0.1|/*) ;; *) echo "Local databases only"; exit 1;; esac
write=''; built=''
for a in "$@"; do case "$a" in --write) write=1;; --built) built=1;; *) echo "Unknown option $a"; exit 1;; esac; done
[ -n "$built" ] || scripts/test-db.sh --keep
T="$(mktemp)"; trap 'rm -f "$T"' EXIT
WANT=supabase/tests/access-expected.txt
psql -qX -d "${MOSDIT_DB:-mosdit_test}" -f supabase/tests/access.sql > "$T" || { echo "FAILED: supabase/tests/access.sql"; exit 1; }
if [ -n "$write" ]; then git --no-pager diff --no-index -U2 "$WANT" "$T" || true; cat "$T" > "$WANT"; echo "Wrote $WANT"; exit 0; fi
diff -U3 --label "expected" --label "now" "$WANT" "$T" || { echo "FAILED: who may do what has changed. If this is on purpose: scripts/test-access.sh --write"; exit 1; }
echo "access: $(grep -cE '^(table|function) ' "$WANT") tables and functions, $(grep -cE '^#   [a-z]+[0-9]? ' "$WANT") kinds of users, as expected"
