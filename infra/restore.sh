#!/usr/bin/env bash
#
# Restoring from a backup. Two modes, and they are not the same thing:
#
#   ./restore.sh <file.dump.gpg>            — drill: bring up a copy in a separate database
#   ./restore.sh <file.dump.gpg> --to-prod  — the real restore, the production database
#
# The drill is done once a quarter and after every change to the backup scheme.
# An unverified backup is not a backup but a hope: what most often breaks is not the creation
# of the copy but reading it back, and finding that out on the day of the outage is too late.

set -euo pipefail

DIR=${DIR:-/opt/mathplatform}
file=${1:?give the backup file}
mode=${2:-drill}

cd "$DIR"
set -a
# shellcheck disable=SC1091
. ./.env
set +a

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is not set in .env — nothing to decrypt with}"

decrypt() {
  gpg --batch --decrypt --passphrase-fd 3 -o - "$file" 3<<<"$BACKUP_PASSPHRASE"
}

if [[ "$mode" == '--to-prod' ]]; then
  cat <<'WARN'
WARNING. The production database will be replaced with the contents of the backup.
Everything written after this copy was taken will disappear. Publications are irrevocable:
links issued after the snapshot will stop opening for good.

Type exactly: restore
WARN
  read -r answer
  [[ "$answer" == 'restore' ]] || { echo 'Cancelled.'; exit 1; }

  # We stop the server: restoring into a database that is in use yields a partially applied
  # dump — the worst possible outcome.
  docker compose stop api
  decrypt | docker compose exec -T postgres pg_restore -U platform -d platform --clean --if-exists
  docker compose start api
  echo 'The production database is restored, the server is up.'
  exit 0
fi

# Drill: a separate database alongside; the production one is not touched in any way.
drill=platform_restore_drill
docker compose exec -T postgres psql -U platform -d postgres \
  -c "DROP DATABASE IF EXISTS $drill" -c "CREATE DATABASE $drill OWNER platform" >/dev/null
decrypt | docker compose exec -T postgres pg_restore -U platform -d "$drill"

echo '--- what was restored:'
docker compose exec -T postgres psql -U platform -d "$drill" -c '\dt'
docker compose exec -T postgres psql -U platform -d "$drill" -t -c \
  "select 'users: ' || count(*) from users"
docker compose exec -T postgres psql -U platform -d "$drill" -t -c \
  "select 'publications: ' || count(*) from shares"

cat <<EOF

The drill is done. The database $drill lives next to the production one; to remove it:
  docker compose exec -T postgres psql -U platform -d postgres -c 'DROP DATABASE $drill'
EOF
