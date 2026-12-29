#!/usr/bin/env bash
# Writes ONE file that builds the whole database in a NEW, EMPTY Supabase project: scripts/install-sql.sh <output file>
# It only joins the "install" files of supabase/install-order.txt, in that order. It connects to nothing.
# How to use the file, and what is left to do by hand: supabase/INSTALL.md.
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:?usage: scripts/install-sql.sh <output file>}"
{
  cat <<'SQL'
-- מוסדית: הקמה של מסד חדש וריק, בקובץ אחד. נוצר על ידי scripts/install-sql.sh, לא לערוך כאן.
-- לא להריץ על מסד קיים: הקובץ נעצר מיד אם כבר יש בו טבלאות של מוסדית.
-- בסוף מופיעה שורה אחת, ובכל העמודות צריך להיות true.
do $$ begin
  if to_regclass('public.profiles') is not null then
    raise exception 'This database is not new. Nothing was changed.';
  end if;
end $$;
SQL
  awk '$1 == "install" { print $2 }' supabase/install-order.txt | while read -r f; do
    printf '\n-- ==================== supabase/%s.sql ====================\n' "$f"
    cat "supabase/$f.sql"; echo
  done
  printf '\n-- ==================== supabase/check-install.sql ====================\n'
  cat supabase/check-install.sql
} > "$out"
echo "Wrote $out"
