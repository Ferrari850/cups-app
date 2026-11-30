#!/usr/bin/env bash
# Apply new database updates (supabase/migrations) to a database, with a backup first.
#
#   DB_URL=postgresql://... scripts/db-update.sh plan     # list updates not yet applied
#   DB_URL=postgresql://... scripts/db-update.sh backup   # dump roles, schema and data to ./backup
#   DB_URL=postgresql://... scripts/db-update.sh apply    # apply them (each one all or nothing)
#
# Run by .github/workflows/db-update.yml when a change reaches main. Needs psql and the Supabase CLI.
set -euo pipefail

: "${DB_URL:?Set DB_URL to the database connection string}"
SUPABASE="${SUPABASE_BIN:-supabase}"
cd "$(dirname "$0")/.."
export PGCONNECT_TIMEOUT=20

q() { psql "$DB_URL" -v ON_ERROR_STOP=1 -tAqc "$1"; }
out() { [ -n "${GITHUB_OUTPUT:-}" ] && echo "$1" >> "$GITHUB_OUTPUT" || true; }

history_count() {
  if [ "$(q "select to_regclass('supabase_migrations.schema_migrations') is not null")" = "t" ]; then
    q "select count(*) from supabase_migrations.schema_migrations"
  else
    echo 0
  fi
}

# The live database was updated by hand until now, so it has no record of which updates it has.
# Record the hand-applied ones (supabase/migrations-baseline.txt) once, so they are not run again.
baseline() {
  [ "$(history_count)" != "0" ] && return 0
  if [ "$(q "select to_regclass('public.profiles') is not null")" != "t" ]; then
    echo "Empty database: every update will be applied from the start."
    return 0
  fi
  # Safety check: the hand-applied updates must really be there (0009 packaging, 0011 offline POS).
  if [ "$(q "select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'items' and column_name = 'is_packaging')
             and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'client_ref')")" != "t" ]; then
    echo "::error::The live database is missing update 0009 or 0011. Not marking hand-applied updates; please check by hand."
    exit 1
  fi
  versions=$(grep -v '^\s*#' supabase/migrations-baseline.txt | xargs)
  echo "First automatic run: recording the hand-applied updates as done: $versions"
  "$SUPABASE" migration repair --remote="$DB_URL" --status applied $versions --yes
}

pending() {
  local applied=""
  if [ "$(q "select to_regclass('supabase_migrations.schema_migrations') is not null")" = "t" ]; then
    applied=$(q "select version from supabase_migrations.schema_migrations")
  fi
  for f in supabase/migrations/*.sql; do
    v=$(basename "$f" | cut -d_ -f1)
    grep -qx "$v" <<<"$applied" || basename "$f"
  done
}

case "${1:-plan}" in
  plan)
    baseline
    list=$(pending)
    if [ -z "$list" ]; then
      echo "The database is up to date."
      out "pending=false"
    else
      echo "Updates to apply:"
      echo "$list" | sed 's/^/  - /'
      out "pending=true"
      { echo "list<<EOF"; echo "$list"; echo "EOF"; } >> "${GITHUB_OUTPUT:-/dev/null}"
    fi
    ;;
  backup)
    mkdir -p backup
    "$SUPABASE" db dump --remote="$DB_URL" --role-only -f backup/roles.sql
    "$SUPABASE" db dump --remote="$DB_URL" -f backup/schema.sql
    "$SUPABASE" db dump --remote="$DB_URL" --data-only --use-copy -f backup/data.sql
    # A backup that is empty is no backup: stop before changing anything.
    for f in roles schema data; do
      [ -s "backup/$f.sql" ] || { echo "::error::Backup file $f.sql is empty"; exit 1; }
    done
    grep -q "public.profiles" backup/schema.sql || { echo "::error::Backup schema has no app tables"; exit 1; }
    ls -l backup
    ;;
  apply)
    "$SUPABASE" db push --remote="$DB_URL" --include-all --yes
    left=$(pending)
    [ -z "$left" ] || { echo "::error::Still not applied: $left"; exit 1; }
    echo "All updates applied."
    ;;
  *)
    echo "Usage: $0 plan|backup|apply" >&2
    exit 2
    ;;
esac
