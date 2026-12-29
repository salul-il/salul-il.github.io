#!/usr/bin/env bash
# Builds the whole database from the files in supabase/ on an EMPTY local PostgreSQL 17 and runs supabase/tests. Needs node.
# Uses the usual PG* variables. Refuses anything that is not a local address, so it can never touch the real project.
# The files and their order are in supabase/install-order.txt.
#   --keep             only build the database, for the browser tests in tests/site
#   --then FILE...     build, run these files too (for example an update that is not in the repository yet), and show
#                      which tables, permissions, policies, functions and jobs each one adds, changes or removes, and who gains or loses access
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; FROM="$PWD"; cd "$ROOT"
export PGHOST="${PGHOST:-localhost}" PGUSER="${PGUSER:-postgres}" PGOPTIONS="-c client_min_messages=warning"
case "$PGHOST" in localhost|127.0.0.1|/*) ;; *) echo "Local databases only"; exit 1;; esac
fail(){ echo "FAILED: $*"; exit 1; }
LIST=supabase/install-order.txt
of(){ awk -v k="$1" '$1 == k { print $2 }' $LIST; }

# Every SQL file is in the list exactly once, so nobody has to guess what to do with it.
diff <(ls supabase/*.sql | xargs -n1 basename | sed 's/\.sql$//' | LC_ALL=C sort) <(awk '/^(install|check|setup|upgrade|later) / { print $2 }' $LIST | LC_ALL=C sort) \
  || fail "supabase/*.sql and $LIST do not match (< a file that is not in the list, > a line without a file)"

DB="${MOSDIT_DB:-mosdit_test}"   # another name: a test that needs a database of its own
fresh(){ # an empty database that looks like a new Supabase project, where new objects are open to the site until a file closes them
  psql -qX -d postgres -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
  run -f supabase/tests/stub.sql -f supabase/tests/roles.sql
}
run(){ psql -qX -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
# pg_net and pg_cron exist only on Supabase; stub.sql stands in for them.
# The files run as the user of supabase/tests/roles.sql and not as a superuser, as in the SQL Editor. The tests themselves run as a superuser.
# Supabase lets that user drop a trigger on a table of the sign-in service although it does not own it, so only those lines are stepped out of.
apply(){ sed -E '/^create extension/d; s/^(drop trigger if exists [a-z0-9_]+ on auth\.[a-z_]+;)$/reset session authorization; \1 set session authorization mosdit_editor;/' "$1" \
  | run -c "set session authorization mosdit_editor" -f - >/dev/null; }
build(){ local f; for f in $(of install); do apply "supabase/$f.sql" || fail "$f"; done; }
state(){ run -At -f supabase/tests/state.sql; }
# The same comparison, object by object instead of one line for each kind.
detail(){ { sed '$d' supabase/tests/state.sql; echo "select k || ': ' || n || '  ' || case when v in ('true','false') then rpad(v, 32) else md5(coalesce(v, '')) end from o order by 1;"; } | run -At -f -; }
complete(){ [ "$(run -At -f supabase/check-install.sql | tr -d 't|')" = "" ] || { run -x -f supabase/check-install.sql; fail "$1: supabase/check-install.sql has a column that is not true"; }; }

fresh; build
[ "${1:-}" != --keep ] || { echo "Built $DB"; exit 0; }
if [ "${1:-}" = --then ]; then
  shift; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
  apply supabase/notify-setup.sql   # placeholder values, because an update may refuse to run without the email secrets
  detail > "$T/before"
  for f in "$@"; do
    case "$f" in /*) ;; *) f="$FROM/$f";; esac
    apply "$f" || fail "$f"
    detail > "$T/after"; echo "== $f"
    join -t'~' -a1 -a2 -e- -o 0,1.2,2.2 <(sed -E 's/  (.{32})$/~\1/' "$T/before" | LC_ALL=C sort -t'~' -k1,1) <(sed -E 's/  (.{32})$/~\1/' "$T/after" | LC_ALL=C sort -t'~' -k1,1) \
      | awk -F'~' '$2 != $3 { sub(/ +$/, "", $3); print ($2 == "-" ? "  added    " : $3 == "-" ? "  removed  " : "  changed  ") $1 ($3 == "true" ? "  OPEN" : $3 == "false" ? "  closed" : "") }' \
      | awk '{ l[NR] = $0 } $1 == "added" && $2 == "tables:" { new[$3] = 1 }   # of a new table show only its name and who may reach it
             END { for (i = 1; i <= NR; i++) { split(l[i], w, " "); n = (w[2] == "table" || w[2] == "function" || w[2] == "column") ? w[4] : w[3]; sub(/\..*/, "", n)
               if (w[1] == "added" && (l[i] ~ /  closed$/ || (n in new && w[2] ~ /^(columns:|constraints:)$/))) continue; print l[i] } }' > "$T/diff"
    [ -s "$T/diff" ] && cat "$T/diff" || echo "  no change"
    mv "$T/after" "$T/before"
  done
  echo "== who may do what"; scripts/test-access.sh --built || true
  complete "after these files"; echo "check-install: all true"; exit 0
fi

once="$(state)"; complete "a new database"
build   # every file must be safe to run again, and change nothing
[ "$once" = "$(state)" ] || { diff <(echo "$once") <(state) || true; fail "a second run changed the structure"; }
for f in $(awk '$1 == "upgrade" && /no change/ { print $2 }' $LIST); do
  apply "supabase/$f.sql"; [ "$once" = "$(state)" ] || fail "$f is listed as 'no change', but it changes a new database"
done
scripts/test-access.sh --built
for t in isolation secrets limits errors together exports setup-request content docs signins my-devices keepalive mail packages weekly jobs member-access org-leave identify-org requests-next delete-account; do run -f "supabase/tests/$t.sql"; done
PGDATABASE=$DB node supabase/tests/vault_test.mjs
psql -qX -d postgres -c "drop database $DB"
echo "All database tests passed."
