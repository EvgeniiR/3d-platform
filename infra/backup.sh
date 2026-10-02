#!/usr/bin/env bash
#
# Database backup: dump -> encryption -> upload off the machine.
#
# Why Hetzner's automatic backups are not enough. They snapshot the image of the running
# machine, live in the same account and keep a week of history. This is something else: a
# logically consistent dump (`pg_dump` sees a single instant of the database), encrypted with
# your passphrase and shipped to a different provider. The first saves the machine, the
# second saves the data.
#
# Run: /opt/mathplatform/backup.sh   (usually from the systemd timer, see backup.timer)

set -euo pipefail

DIR=${DIR:-/opt/mathplatform}
LOCAL=${LOCAL:-/var/backups/mathplatform}
KEEP=${KEEP:-7}

cd "$DIR"
set -a
# shellcheck disable=SC1091
. ./.env
set +a

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is not set in .env — nothing to encrypt with}"

mkdir -p "$LOCAL"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target="$LOCAL/platform-$stamp.dump.gpg"

# The `custom` format is compressed by itself and can be restored selectively, unlike plain SQL.
# The encryption passphrase goes through stdin, not as an argument: arguments are visible to
# everyone in `ps`.
docker compose exec -T postgres pg_dump -U platform -F c platform |
  gpg --batch --symmetric --cipher-algo AES256 --passphrase-fd 3 -o "$target" 3<<<"$BACKUP_PASSPHRASE"

# We check readability, not size: the dump of an empty database weighs three kilobytes, so any
# size threshold is either a false alarm or a missed failure. This also checks the whole chain
# at once: the file decrypts with our passphrase and pg_restore sees a table of contents in it.
objects=$(
  gpg --batch --decrypt --passphrase-fd 3 -o - "$target" 3<<<"$BACKUP_PASSPHRASE" 2>/dev/null |
    docker compose exec -T postgres pg_restore --list 2>/dev/null |
    grep -c 'TABLE\|SEQUENCE\|INDEX' || true
)
if [[ "${objects:-0}" -lt 1 ]]; then
  echo "The backup cannot be read back — counting this as a failure; the file is kept for investigation: $target" >&2
  exit 1
fi

size=$(stat -c %s "$target")
echo "$(date -Is) ready $target ($((size / 1024)) KiB, objects in the table of contents: $objects)"

if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  # The upload has to be part of the backup, not a separate hope: a copy left on the same
  # machine does not survive exactly the case this whole thing exists for.
  #
  # rclone is configured through the RCLONE_CONFIG_* variables from .env — we do not create a
  # separate settings file next to the secrets, so that there is exactly one place for keys.
  rclone copy "$target" "$BACKUP_REMOTE"
  echo "$(date -Is) uploaded to $BACKUP_REMOTE"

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

  # Retention depth on the storage side. It is kept here, not in the bucket rules: the
  # retention period is part of the backup procedure and should be readable where everything
  # else about it is, not in someone else's console.
  rclone delete --min-age "${REMOTE_KEEP_DAYS:-90}d" "$BACKUP_REMOTE"
else
  echo "$(date -Is) WARNING: BACKUP_REMOTE is not set, the copy exists only on this machine" >&2
fi

# Rotation of local copies. Remote ones are left alone: their depth is set on the storage side.
find "$LOCAL" -name 'platform-*.dump.gpg' -type f -printf '%T@ %p\n' |
  sort -rn | tail -n +"$((KEEP + 1))" | cut -d' ' -f2- | xargs -r rm --
