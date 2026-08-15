#!/usr/bin/env bash
#
# Восстановление из бэкапа. Два режима, и это не одно и то же:
#
#   ./restore.sh <файл.dump.gpg>            — учение: поднять копию в отдельную базу
#   ./restore.sh <файл.dump.gpg> --to-prod  — настоящее восстановление, боевая база
#
# Учение — то, что делается раз в квартал и после каждого изменения схемы бэкапа.
# Непроверенный бэкап это не бэкап, а надежда: чаще всего ломается не создание копии,
# а её чтение, и узнавать об этом в день аварии поздно.

set -euo pipefail

DIR=${DIR:-/opt/mathplatform}
file=${1:?укажите файл бэкапа}
mode=${2:-drill}

cd "$DIR"
set -a
# shellcheck disable=SC1091
. ./.env
set +a

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE не задана в .env — расшифровать нечем}"

decrypt() {
  gpg --batch --decrypt --passphrase-fd 3 -o - "$file" 3<<<"$BACKUP_PASSPHRASE"
}

if [[ "$mode" == '--to-prod' ]]; then
  cat <<'WARN'
ВНИМАНИЕ. Боевая база будет заменена содержимым бэкапа. Всё, что записано после
снятия этой копии, исчезнет. Публикации неотзываемы: ссылки, выданные после снимка,
перестанут открываться навсегда.

Наберите ровно: восстановить
WARN
  read -r answer
  [[ "$answer" == 'восстановить' ]] || { echo 'Отменено.'; exit 1; }

  # Сервер останавливаем: восстановление в базу, с которой работают, даёт частично
  # применённый дамп — худший из возможных исходов.
  docker compose stop api
  decrypt | docker compose exec -T postgres pg_restore -U platform -d platform --clean --if-exists
  docker compose start api
  echo 'Боевая база восстановлена, сервер поднят.'
  exit 0
fi

# Учение: отдельная база рядом, боевая не затрагивается ничем.
drill=platform_restore_drill
docker compose exec -T postgres psql -U platform -d postgres \
  -c "DROP DATABASE IF EXISTS $drill" -c "CREATE DATABASE $drill OWNER platform" >/dev/null
decrypt | docker compose exec -T postgres pg_restore -U platform -d "$drill"

echo '--- что восстановилось:'
docker compose exec -T postgres psql -U platform -d "$drill" -c '\dt'
docker compose exec -T postgres psql -U platform -d "$drill" -t -c \
  "select 'пользователей: ' || count(*) from users"
docker compose exec -T postgres psql -U platform -d "$drill" -t -c \
  "select 'публикаций: ' || count(*) from shares"

cat <<EOF

Учение прошло. База $drill живёт рядом с боевой; удалить её:
  docker compose exec -T postgres psql -U platform -d postgres -c 'DROP DATABASE $drill'
EOF
