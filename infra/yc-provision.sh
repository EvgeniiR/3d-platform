#!/usr/bin/env bash
# Создание российского инстанса в Yandex Cloud: машина, реестр образов, бакет бэкапов.
#
# Скрипт лежит в репозитории, а не остаётся историей команд в терминале, по той же причине,
# по которой здесь лежит `bootstrap.sh`: из чего собран инстанс, должно читаться, а не
# вспоминаться. Пересоздание машины после отказа — это повторный запуск, а не археология.
#
# Запускать можно многократно: каждый ресурс сначала ищется по имени и создаётся только
# если его нет. Ничего не удаляется и не пересоздаётся — снос делается руками и осознанно.
#
# Что скрипт НЕ делает: не настраивает саму машину (это `bootstrap.sh` по ssh), не заводит
# DNS (зона у регистратора домена) и не кладёт секреты в репозиторий — выданные ключи он
# печатает в конце, чтобы вы вписали их в `.env` на машине и в секреты GitHub.

set -euo pipefail

# --- Параметры ---------------------------------------------------------------------
NAME="${NAME:-mathplatform}"
DOMAIN="${DOMAIN:-mathplatform.app}"
ZONE="${ZONE:-ru-central1-b}"
CORES="${CORES:-2}"
MEMORY="${MEMORY:-4}"
DISK_GB="${DISK_GB:-20}"
# Бакет виден всему Object Storage, поэтому имя обязано быть глобально уникальным.
BUCKET="${BUCKET:-$NAME-backups}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_ed25519.pub}"
# Ключ сервисного аккаунта для GitHub Actions. Намеренно вне репозитория: это секрет.
CI_KEY_OUT="${CI_KEY_OUT:-$HOME/$NAME-yc-ci-key.json}"

YC="${YC:-$HOME/yandex-cloud/bin/yc}"

say() { printf '\n=== %s\n' "$1"; }

# --- Проверки до первого платного действия -----------------------------------------
[[ -r "$SSH_KEY" ]] || { echo "нет публичного ключа $SSH_KEY" >&2; exit 1; }
FOLDER_ID="$("$YC" config get folder-id)"
[[ -n "$FOLDER_ID" ]] || { echo "yc не настроен: выполните yc init" >&2; exit 1; }

NETWORK_ID="$("$YC" vpc network get --name default --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"
SUBNET_ID="$("$YC" vpc subnet get --name "default-$ZONE" --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"

# --- Публичный адрес ------------------------------------------------------------------
# Адрес берётся автоматический, а не зарезервированный заранее, и это выстраданное
# решение. Машина, созданная с `nat-address=<зарезервированный>`, оказывается недоступна
# снаружи: наружу трафик идёт с правильного адреса, а входящие пакеты до неё не доходят
# вовсе — `tcpdump` на её интерфейсе не видит ни одного SYN. Воспроизводится независимо от
# зоны, версии ОС, группы безопасности и способа создания; с автоматическим адресом та же
# машина работает сразу.
#
# Адрес закрепляется **после** создания, в консоли: «Сделать статическим». API этого не
# позволяет («Permission denied to create specific address»), поэтому шаг ручной и назван
# в конце вывода.
say "адрес будет выдан автоматически"

# --- Группа безопасности ------------------------------------------------------------
# Нижняя граница исходящих портов — 1, а не 0: `yc` отбрасывает `from-port=0` как пустое
# значение, и правило молча превращается в «только порт 65535», то есть запрещает ответные
# пакеты. Снаружи это выглядит как полностью недоступная машина, и по правилам в консоли
# ошибку не видно — она видна только в поле `ports` через API.
#
# Порт 22 открыт всем намеренно. Выкат идёт по ssh из GitHub Actions, а их runner'ы ходят
# с большого меняющегося пула адресов: ограничение по источнику сломало бы выкат в
# случайный день. Защита здесь — ключи (парольного входа нет) и fail2ban из `bootstrap.sh`.
say "группа безопасности"
if ! "$YC" vpc security-group get --name "$NAME-sg" >/dev/null 2>&1; then
  "$YC" vpc security-group create --name "$NAME-sg" --network-id "$NETWORK_ID" \
    --rule "direction=ingress,port=80,protocol=tcp,v4-cidrs=[0.0.0.0/0]" \
    --rule "direction=ingress,port=443,protocol=tcp,v4-cidrs=[0.0.0.0/0]" \
    --rule "direction=ingress,port=22,protocol=tcp,v4-cidrs=[0.0.0.0/0]" \
    --rule "direction=egress,from-port=1,to-port=65535,protocol=any,v4-cidrs=[0.0.0.0/0]" >/dev/null
fi
SG_ID="$("$YC" vpc security-group get --name "$NAME-sg" --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"

# --- Сервисные аккаунты -------------------------------------------------------------
# Три отдельных: у машины право только тянуть образы, у CI — только класть, у бэкапа —
# только писать в хранилище. Один аккаунт «на всё» означал бы, что утечка ключа из CI даёт
# доступ к бэкапам, то есть к тем самым данным, ради которых бэкап и делается.
say "сервисные аккаунты"
for sa in "$NAME-vm" "$NAME-ci" "$NAME-backup"; do
  "$YC" iam service-account get --name "$sa" >/dev/null 2>&1 || "$YC" iam service-account create --name "$sa" >/dev/null
done
grant() {
  "$YC" resource-manager folder add-access-binding "$FOLDER_ID" \
    --service-account-name "$1" --role "$2" >/dev/null 2>&1 || true
}
grant "$NAME-vm" container-registry.images.puller
grant "$NAME-ci" container-registry.images.pusher
grant "$NAME-backup" storage.editor

# --- Реестр образов ------------------------------------------------------------------
say "реестр образов"
"$YC" container registry get --name "$NAME" >/dev/null 2>&1 || "$YC" container registry create --name "$NAME" >/dev/null
REGISTRY_ID="$("$YC" container registry get --name "$NAME" --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"

# --- Бакет бэкапов --------------------------------------------------------------------
# Хранилище у того же поставщика, что и машина, — сознательное отступление от правила
# «бэкап живёт у другого поставщика». Причина в том, что прежний внешний адресат (R2) из
# России недоступен, а трансграничная передача персональных данных требует отдельного
# уведомления. Компенсация — регулярная выгрузка проверенного дампа за пределы облака;
# см. `infra/README.md`.
say "бакет бэкапов"
"$YC" storage bucket get "$BUCKET" >/dev/null 2>&1 || "$YC" storage bucket create "$BUCKET" >/dev/null

# --- Машина ---------------------------------------------------------------------------
say "виртуальная машина"
if ! "$YC" compute instance get --name "$NAME" >/dev/null 2>&1; then
  "$YC" compute instance create \
    --name "$NAME" \
    --zone "$ZONE" \
    --platform standard-v3 \
    --cores "$CORES" --core-fraction 100 --memory "${MEMORY}G" \
    --create-boot-disk image-folder-id=standard-images,image-family=ubuntu-2404-lts,type=network-ssd,size="$DISK_GB" \
    --network-interface subnet-id="$SUBNET_ID",nat-ip-version=ipv4,security-group-ids="$SG_ID" \
    --service-account-name "$NAME-vm" \
    --ssh-key "$SSH_KEY" >/dev/null
fi

# Адрес выдан машиной, а не зарезервирован заранее — узнаём фактический.
STATIC_IP="$("$YC" compute instance get --name "$NAME" --format json \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["network_interfaces"][0]["primary_v4_address"]["one_to_one_nat"]["address"])')"
echo "адрес машины: $STATIC_IP"

# --- Зона DNS ---------------------------------------------------------------------------
# Зона переезжает сюда из панели прежнего хостинга: держать её у поставщика, которого мы
# закрываем, значит потерять домен вместе с его аккаунтом. Записи ставятся с коротким TTL:
# на переезде адрес меняется, и сутки кэша у резолверов — это сутки недоступной площадки.
#
# Смена NS у регистратора домена делается руками после этого шага: имена серверов зоны
# печатаются в конце. Пока NS не переключены, зона существует, но никого не обслуживает —
# это и позволяет подготовить её заранее и переключиться одним движением.
say "зона DNS"
if ! "$YC" dns zone get --name "$NAME-zone" >/dev/null 2>&1; then
  "$YC" dns zone create --name "$NAME-zone" --zone "$DOMAIN." --public-visibility >/dev/null
fi
"$YC" dns zone add-records --name "$NAME-zone" \
  --record "@ 300 A $STATIC_IP" \
  --record "www 300 A $STATIC_IP" >/dev/null


# --- Ключи, которые нельзя достать второй раз -------------------------------------------
say "ключи"
if [[ ! -f "$CI_KEY_OUT" ]]; then
  "$YC" iam key create --service-account-name "$NAME-ci" --output "$CI_KEY_OUT" >/dev/null
  chmod 600 "$CI_KEY_OUT"
  echo "ключ CI: $CI_KEY_OUT (в секрет GitHub YC_CI_KEY, файл потом удалить)"
else
  echo "ключ CI уже создан ранее: $CI_KEY_OUT"
fi

# Секретная половина показывается ровно один раз, при создании, и восстановлению не
# подлежит. Значит выдавать ключ на каждом запуске нельзя: у аккаунта копились бы пары,
# каждая с полными правами, и ни одну нельзя было бы уверенно назвать лишней. Если ключ
# уже есть, а секрет потерян, — старый удаляется руками, и только потом выпускается новый.
echo
if [[ -n "$("$YC" iam access-key list --service-account-name "$NAME-backup" --format json | python3 -c 'import json,sys; print("да" if json.load(sys.stdin) else "")')" ]]; then
  echo "Ключ для бэкапов уже выпущен ранее; секрет заново не показывается."
  echo "Потерян — удалите старый: yc iam access-key delete <id> (список: yc iam access-key list --service-account-name $NAME-backup)"
else
  echo "Статический ключ для бэкапов (секретная часть показывается один раз):"
  "$YC" iam access-key create --service-account-name "$NAME-backup" --format json \
    | python3 -c 'import json,sys; d=json.load(sys.stdin); print("RCLONE_CONFIG_S3_ACCESS_KEY_ID=" + d["access_key"]["key_id"]); print("RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=" + d["secret"])'
fi

# Публичные зоны Cloud DNS обслуживаются общей парой серверов — своих имён на зону не
# выдаётся, поэтому они и записаны здесь буквально, а не вычитываются из ответа API.
NAMESERVERS="ns1.yandexcloud.net ns2.yandexcloud.net"

cat <<EOF

--- Готово -------------------------------------------------------------------------
Адрес машины:      $STATIC_IP
Реестр образов:    cr.yandex/$REGISTRY_ID
Бакет бэкапов:     $BUCKET
Зона DNS:          $DOMAIN -> $STATIC_IP (@ и www, TTL 300)

Дальше:
  1. Закрепить адрес $STATIC_IP в консоли: VPC → IP-адреса → «Сделать статическим».
     Пока он эфемерный, остановка машины его отберёт, и DNS будет указывать в пустоту.
  2. NS домена у регистратора переключить на: $NAMESERVERS
     Пока не переключены, домен обслуживает прежний DNS и на новую машину не смотрит.
  3. scp infra/bootstrap.sh yc-user@$STATIC_IP: && ssh yc-user@$STATIC_IP 'sudo bash bootstrap.sh'
  4. .env на машине: API_IMAGE=cr.yandex/$REGISTRY_ID/3d-platform:latest и ключи выше.
  5. Секреты GitHub: YC_CI_KEY, YC_REGISTRY_ID=$REGISTRY_ID, DEPLOY_HOST=$STATIC_IP.
  6. Убедиться, что домен резолвится на $STATIC_IP, и только потом гасить прежний хостинг.
EOF
