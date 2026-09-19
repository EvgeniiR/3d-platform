#!/usr/bin/env bash
#
# Бэкап базы: дамп → шифрование → выгрузка наружу.
#
# Почему не хватает автоматических бэкапов Hetzner. Они снимают образ работающей машины,
# лежат в том же аккаунте и держат глубину в неделю. Здесь другое: логически согласованный
# дамп (`pg_dump` видит одно мгновение базы), зашифрованный вашей фразой и уехавший к
# другому поставщику. Первое спасает машину, второе — данные.
#
# Запуск: /opt/mathplatform/backup.sh   (обычно из systemd-таймера, см. backup.timer)

set -euo pipefail

DIR=${DIR:-/opt/mathplatform}
LOCAL=${LOCAL:-/var/backups/mathplatform}
KEEP=${KEEP:-7}

cd "$DIR"
set -a
# shellcheck disable=SC1091
. ./.env
set +a

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE не задана в .env — шифровать нечем}"

mkdir -p "$LOCAL"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target="$LOCAL/platform-$stamp.dump.gpg"

# Формат `custom`: сжат сам по себе и восстанавливается выборочно, в отличие от простого SQL.
# Пароль шифрования уходит через stdin, а не аргументом: аргументы видны в `ps` всем.
docker compose exec -T postgres pg_dump -U platform -F c platform |
  gpg --batch --symmetric --cipher-algo AES256 --passphrase-fd 3 -o "$target" 3<<<"$BACKUP_PASSPHRASE"

# Проверяем не размер, а читаемость: дамп пустой базы весит три килобайта, и любой порог
# по весу — это либо ложная тревога, либо пропущенный отказ. Здесь же проверяется вся
# цепочка разом: файл расшифровывается нашей фразой, и pg_restore видит в нём оглавление.
objects=$(
  gpg --batch --decrypt --passphrase-fd 3 -o - "$target" 3<<<"$BACKUP_PASSPHRASE" 2>/dev/null |
    docker compose exec -T postgres pg_restore --list 2>/dev/null |
    grep -c 'TABLE\|SEQUENCE\|INDEX' || true
)
if [[ "${objects:-0}" -lt 1 ]]; then
  echo "Бэкап не читается обратно — считаю это отказом, файл оставлен для разбора: $target" >&2
  exit 1
fi

size=$(stat -c %s "$target")
echo "$(date -Is) готов $target ($((size / 1024)) КиБ, объектов в оглавлении: $objects)"

if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  # Выгрузка обязана быть частью бэкапа, а не отдельной надеждой: копия, оставшаяся на той
  # же машине, не переживает ровно тот случай, ради которого всё это делается.
  #
  # rclone настраивается переменными RCLONE_CONFIG_* из .env — отдельного файла настроек
  # рядом с секретами не заводим, чтобы место хранения ключей было ровно одно.
  rclone copy "$target" "$BACKUP_REMOTE"
  echo "$(date -Is) выгружен в $BACKUP_REMOTE"

  # A successful upload only proves that rclone sent bytes. Read the exact remote object
  # back through decryption and pg_restore so a bad remote, wrong object name, or unreadable
  # upload fails the backup run while the local copy is still available for investigation.
  remote_objects=$(
    rclone cat "$BACKUP_REMOTE/$(basename "$target")" |
      gpg --batch --decrypt --passphrase-fd 3 -o - 3<<<"$BACKUP_PASSPHRASE" 2>/dev/null |
      docker compose exec -T postgres pg_restore --list 2>/dev/null |
      grep -c 'TABLE\|SEQUENCE\|INDEX' || true
  )
  if [[ "${remote_objects:-0}" -lt 1 ]]; then
    echo "Remote backup cannot be read back — count this as a failure; the local file remains for investigation: $target" >&2
    exit 1
  fi
  echo "$(date -Is) remote copy verified ($remote_objects objects)"

  # Глубина хранения на стороне хранилища. Держим здесь, а не в правилах бакета:
  # срок хранения бэкапов — часть процедуры бэкапа, и читаться он должен там же, где всё
  # остальное про неё, а не в чужой панели.
  rclone delete --min-age "${REMOTE_KEEP_DAYS:-90}d" "$BACKUP_REMOTE"
else
  echo "$(date -Is) ВНИМАНИЕ: BACKUP_REMOTE не задан, копия только на этой машине" >&2
fi

# Ротация локальных копий. Удалённые не трогаем: там глубина задаётся на стороне хранилища.
find "$LOCAL" -name 'platform-*.dump.gpg' -type f -printf '%T@ %p\n' |
  sort -rn | tail -n +"$((KEEP + 1))" | cut -d' ' -f2- | xargs -r rm --
