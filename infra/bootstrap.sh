#!/usr/bin/env bash
#
# Первичная настройка машины под площадку. Ubuntu 24.04 LTS, запуск от root
# на свежем сервере:
#
#   scp infra/bootstrap.sh root@<ip>:/root/
#   ssh root@<ip> 'bash /root/bootstrap.sh'
#
# Скрипт идемпотентен: повторный запуск ничего не ломает и доводит машину до того
# же состояния. Вход по паролю и вход root по SSH отключаются в самом конце —
# после того, как проверено, что ключи легли пользователю deploy. Порядок такой
# намеренно: закрыть себе дверь до появления второго ключа значит потерять машину.

set -euo pipefail

DEPLOY_USER=deploy
SWAP_SIZE=2G

# Ждать блокировку dpkg, а не падать на ней. Автообновления, которые скрипт сам же
# включает, стартуют в произвольный момент и держат /var/lib/dpkg/lock-frontend;
# без таймаута установка Docker разбивается об это на свежей машине.
APT=(apt-get -o DPkg::Lock::Timeout=600)

log() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

if [[ $EUID -ne 0 ]]; then
  echo "Запускать от root на самом сервере." >&2
  exit 1
fi

log "Пакеты"
export DEBIAN_FRONTEND=noninteractive
"${APT[@]}" update -qq
"${APT[@]}" upgrade -y -qq
"${APT[@]}" install -y -qq ca-certificates curl gnupg unzip ufw fail2ban unattended-upgrades

log "rclone"
# Из репозитория Ubuntu приезжает сборка 2022 года с известными расхождениями в работе с
# S3-совместимыми хранилищами не от Amazon — а бэкапы уезжают именно в такое (Yandex
# Object Storage). Ставим официальную сборку с проверкой контрольной суммы.
RCLONE_VERSION=$(curl -fsSL https://downloads.rclone.org/version.txt | awk '{print $2}')
if [[ "$(rclone version 2>/dev/null | head -1)" != "rclone $RCLONE_VERSION" ]]; then
  tmp=$(mktemp -d)
  (
    cd "$tmp"
    curl -fsSLO "https://downloads.rclone.org/$RCLONE_VERSION/rclone-$RCLONE_VERSION-linux-amd64.zip"
    curl -fsSL "https://downloads.rclone.org/$RCLONE_VERSION/SHA256SUMS" -o SUMS
    grep "rclone-$RCLONE_VERSION-linux-amd64.zip" SUMS | sha256sum -c -
    unzip -oq "rclone-$RCLONE_VERSION-linux-amd64.zip"
    install -m755 "rclone-$RCLONE_VERSION-linux-amd64/rclone" /usr/local/bin/rclone
  )
  rm -rf "$tmp"
fi

log "Пользователь $DEPLOY_USER"
if ! id -u "$DEPLOY_USER" >/dev/null 2>&1; then
  adduser --disabled-password --gecos '' "$DEPLOY_USER"
fi
usermod -aG sudo "$DEPLOY_USER"

# Ключи переносим от того, кто уже вошёл: своих у нового пользователя нет, а пароля у него
# не будет вовсе. Откуда именно — зависит от провайдера. На машине, куда пускают root, ключ
# лежит у него. В Yandex Cloud root по ssh не пускают вовсе: машина создаётся с
# пользователем `yc-user`, скрипт запускается через sudo, и единственный ключ лежит у него.
# Ищется именно ключ, а не непустой файл. У облачных образов `/root/.ssh/authorized_keys`
# не пуст: там лежит заглушка вида `command="echo 'Please login as the user ...'"`,
# запрещающая вход root. Проверка на размер принимала её за ключ и копировала новому
# пользователю — тот оставался без единого способа войти.
has_ssh_key() { grep -qE '^(ssh|ecdsa)-' "$1" 2>/dev/null; }

KEY_SOURCE=/root/.ssh/authorized_keys
if ! has_ssh_key "$KEY_SOURCE" && [[ -n "${SUDO_USER:-}" ]]; then
  KEY_SOURCE="/home/$SUDO_USER/.ssh/authorized_keys"
fi
if ! has_ssh_key "$KEY_SOURCE"; then
  echo "не нашёл ни одного ключа (проверены /root и \$SUDO_USER) — прекращаю, иначе машина станет недоступной." >&2
  exit 1
fi

install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" \
  "$KEY_SOURCE" "/home/$DEPLOY_USER/.ssh/authorized_keys"

if ! grep -qs '^ssh-' "/home/$DEPLOY_USER/.ssh/authorized_keys"; then
  echo "У $DEPLOY_USER нет ни одного ключа — прекращаю, иначе машина станет недоступной." >&2
  exit 1
fi

# sudo без пароля: пароля у пользователя нет по построению, значит обычный sudo
# просто не сработал бы. Защита здесь — единственный ключ, а не запрос пароля.
echo "$DEPLOY_USER ALL=(ALL) NOPASSWD:ALL" >/etc/sudoers.d/90-$DEPLOY_USER
chmod 440 /etc/sudoers.d/90-$DEPLOY_USER
visudo -cf /etc/sudoers.d/90-$DEPLOY_USER >/dev/null

log "Файл подкачки $SWAP_SIZE"
if [[ ! -f /swapfile ]]; then
  fallocate -l "$SWAP_SIZE" /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi
# Подкачка нужна как страховка от разового всплеска, а не как рабочая память:
# Postgres, уехавший в своп, лечит симптом отказа временем ответа в секунды.
sysctl -qw vm.swappiness=10
echo 'vm.swappiness=10' >/etc/sysctl.d/99-swappiness.conf

log "Межсетевой экран"
ufw --force reset >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

log "fail2ban"
# В Ubuntu 24.04 нет /var/log/auth.log: журнал ведёт systemd. С разбором файла
# по умолчанию jail молча не видел бы ни одной попытки входа.
cat >/etc/fail2ban/jail.local <<'EOF'
[DEFAULT]
backend = systemd
bantime = 1h
findtime = 10m
maxretry = 5

[sshd]
enabled = true
EOF
systemctl enable --now fail2ban >/dev/null
systemctl restart fail2ban

log "Автоматические обновления безопасности"
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
# Перезагрузка ночью без спроса: контейнеры поднимаются сами (restart: unless-stopped),
# а машина, месяцами ждущая ручного ребута ради ядра, — это ровно та ручная работа,
# которой мы избегаем.
cat >/etc/apt/apt.conf.d/51unattended-upgrades-local <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF
systemctl enable --now unattended-upgrades >/dev/null

log "Docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  # --batch --yes: без них gpg спрашивает про перезапись уже существующего ключа
  # и ломается на отсутствии tty при запуске через ssh без терминала.
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg |
    gpg --batch --yes --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    >/etc/apt/sources.list.d/docker.list
  "${APT[@]}" update -qq
fi
"${APT[@]}" install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
usermod -aG docker "$DEPLOY_USER"
systemctl enable --now docker >/dev/null

log "Вход в реестр образов"
# Образы лежат в приватном реестре Yandex Container Registry, и машине нужно право их
# тянуть. Пароля мы для этого не заводим: у машины есть привязанный сервисный аккаунт с
# единственной ролью `images.puller`, а сервис метаданных выдаёт по нему короткоживущий
# IAM-токен. Он и служит паролем — то есть на диске не лежит ни одного долгоживущего
# секрета, и отобрать доступ можно, отвязав аккаунт от машины.
#
# Токен живёт около 12 часов, поэтому вход не делается один раз навсегда: `cr-login`
# вызывается перед каждым `docker compose pull` — и выкатом, и руками. Отдельный таймер,
# обновляющий вход по расписанию, был бы лишней движущейся частью: свежий вход прямо
# перед обращением надёжнее регулярного обновления, которое однажды не сработает.
cat >/usr/local/bin/cr-login <<'LOGIN'
#!/usr/bin/env bash
set -euo pipefail
TOKEN=$(curl -fsS -H 'Metadata-Flavor: Google'   'http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token'   | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
echo "$TOKEN" | docker login --username iam --password-stdin cr.yandex
LOGIN
chmod 755 /usr/local/bin/cr-login

log "SSH: пароли и root закрываются"
cat >/etc/ssh/sshd_config.d/99-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sshd -t
systemctl restart ssh

log "Готово"
cat <<EOF

  Пользователь:   $DEPLOY_USER (sudo без пароля, вход только по ключу)
  Docker:         $(docker --version)
  Compose:        $(docker compose version --short)
  Firewall:       открыты 22, 80, 443
  fail2ban:       $(fail2ban-client status sshd 2>/dev/null | head -1 || echo 'jail sshd активен')
  Обновления:     ставятся сами, перезагрузка в 04:30 при необходимости

  ПРОВЕРЬТЕ ВХОД, НЕ ЗАКРЫВАЯ ЭТУ СЕССИЮ, из другого окна:

      ssh $DEPLOY_USER@\$(hostname -I | awk '{print \$1}')

  Вход root по SSH уже отключён. Если новый вход не работает — чините отсюда,
  из этой сессии; закрыв её, вы потеряете доступ к машине.

EOF
