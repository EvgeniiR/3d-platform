#!/usr/bin/env bash
#
# Initial setup of the machine for the platform. Ubuntu 24.04 LTS, run as root
# on a fresh server:
#
#   scp infra/bootstrap.sh root@<ip>:/root/
#   ssh root@<ip> 'bash /root/bootstrap.sh'
#
# The script is idempotent: running it again breaks nothing and brings the machine to the
# same state. Password login and root login over SSH are disabled at the very end — after
# checking that the keys have landed with the deploy user. The order is deliberate: closing
# the door on yourself before the second key exists means losing the machine.

set -euo pipefail

DEPLOY_USER=deploy
SWAP_SIZE=2G

# Wait for the dpkg lock instead of failing on it. The automatic updates that the script itself
# enables start at an arbitrary moment and hold /var/lib/dpkg/lock-frontend; without a
# timeout the Docker installation breaks on this on a fresh machine.
APT=(apt-get -o DPkg::Lock::Timeout=600)

log() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

if [[ $EUID -ne 0 ]]; then
  echo "Run as root on the server itself." >&2
  exit 1
fi

log "Packages"
export DEBIAN_FRONTEND=noninteractive
"${APT[@]}" update -qq
"${APT[@]}" upgrade -y -qq
"${APT[@]}" install -y -qq ca-certificates curl gnupg unzip ufw fail2ban unattended-upgrades

log "rclone"
# The Ubuntu repository ships a 2022 build with known discrepancies when working with
# S3-compatible storage that is not Amazon's — and the backups go exactly to such storage
# (Yandex Object Storage). We install the official build with a checksum verification.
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

log "User $DEPLOY_USER"
if ! id -u "$DEPLOY_USER" >/dev/null 2>&1; then
  adduser --disabled-password --gecos '' "$DEPLOY_USER"
fi
usermod -aG sudo "$DEPLOY_USER"

# We carry the keys over from whoever is already logged in: the new user has none of its own,
# and will have no password at all. Where exactly they come from depends on the provider. On
# a machine that lets root in, the key is root's. Yandex Cloud does not let root in over ssh
# at all: the machine is created with the user `yc-user`, the script is run through sudo, and
# the only key is that user's.
# What is searched for is a key, not a non-empty file. On cloud images
# `/root/.ssh/authorized_keys` is not empty: it holds a stub like
# `command="echo 'Please login as the user ...'"` that forbids root login. A size check took
# it for a key and copied it to the new user, who was left with no way to log in.
has_ssh_key() { grep -qE '^(ssh|ecdsa)-' "$1" 2>/dev/null; }

KEY_SOURCE=/root/.ssh/authorized_keys
if ! has_ssh_key "$KEY_SOURCE" && [[ -n "${SUDO_USER:-}" ]]; then
  KEY_SOURCE="/home/$SUDO_USER/.ssh/authorized_keys"
fi
if ! has_ssh_key "$KEY_SOURCE"; then
  echo "found no key at all (/root and \$SUDO_USER were checked) — aborting, otherwise the machine would become unreachable." >&2
  exit 1
fi

install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" \
  "$KEY_SOURCE" "/home/$DEPLOY_USER/.ssh/authorized_keys"

if ! grep -qs '^ssh-' "/home/$DEPLOY_USER/.ssh/authorized_keys"; then
  echo "$DEPLOY_USER has no key at all — aborting, otherwise the machine would become unreachable." >&2
  exit 1
fi

# sudo without a password: the user has no password by construction, so an ordinary sudo
# simply would not work. The protection here is the single key, not a password prompt.
echo "$DEPLOY_USER ALL=(ALL) NOPASSWD:ALL" >/etc/sudoers.d/90-$DEPLOY_USER
chmod 440 /etc/sudoers.d/90-$DEPLOY_USER
visudo -cf /etc/sudoers.d/90-$DEPLOY_USER >/dev/null

log "Swap file $SWAP_SIZE"
if [[ ! -f /swapfile ]]; then
  fallocate -l "$SWAP_SIZE" /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi
# Swap is there as insurance against a one-off spike, not as working memory: Postgres pushed
# into swap trades the symptom of a failure for response times of seconds.
sysctl -qw vm.swappiness=10
echo 'vm.swappiness=10' >/etc/sysctl.d/99-swappiness.conf

log "Firewall"
ufw --force reset >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

log "fail2ban"
# Ubuntu 24.04 has no /var/log/auth.log: the journal is kept by systemd. With file parsing
# by default the jail would silently not see a single login attempt.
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

log "Automatic security updates"
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
# A reboot at night without asking: the containers come up by themselves (restart:
# unless-stopped), while a machine waiting for months for a manual reboot for the sake of the
# kernel is exactly the manual work we avoid.
cat >/etc/apt/apt.conf.d/51unattended-upgrades-local <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF
systemctl enable --now unattended-upgrades >/dev/null

log "Journal retention"
# The API container logs to the host's journal (infra/docker-compose.yml) so that its log
# survives the re-creation of the container on every deploy. Without a drop-in the journal may
# take up to 10% of the disk, and on a deliberately small disk that is not a bound we chose.
install -d /etc/systemd/journald.conf.d
cat >/etc/systemd/journald.conf.d/mathplatform.conf <<'EOF'
[Journal]
SystemMaxUse=200M
MaxRetentionSec=30day
EOF
systemctl restart systemd-journald

log "Docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  # --batch --yes: without them gpg asks about overwriting an already existing key and breaks
  # on the missing tty when run through ssh without a terminal.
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

log "Sign-in to the image registry"
# The images live in a private Yandex Container Registry, and the machine needs the right to
# pull them. We create no password for this: the machine has an attached service account with
# the single role `images.puller`, and the metadata service issues a short-lived IAM token for
# it. The token serves as the password — so not a single long-lived secret lies on disk, and
# access can be taken away by detaching the account from the machine.
#
# The token lives about 12 hours, so the sign-in is not done once and for all: `cr-login` is
# called before every `docker compose pull` — both by the deploy and by hand. A separate timer
# refreshing the sign-in on a schedule would be an extra moving part: a fresh sign-in right
# before the request is more reliable than a regular refresh that will one day fail.
cat >/usr/local/bin/cr-login <<'LOGIN'
#!/usr/bin/env bash
set -euo pipefail
TOKEN=$(curl -fsS -H 'Metadata-Flavor: Google'   'http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token'   | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
echo "$TOKEN" | docker login --username iam --password-stdin cr.yandex
LOGIN
chmod 755 /usr/local/bin/cr-login

log "SSH: passwords and root are being shut off"
cat >/etc/ssh/sshd_config.d/99-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sshd -t
systemctl restart ssh

log "Done"
cat <<EOF

  User:           $DEPLOY_USER (passwordless sudo, key-only login)
  Docker:         $(docker --version)
  Compose:        $(docker compose version --short)
  Firewall:       22, 80, 443 open
  fail2ban:       $(fail2ban-client status sshd 2>/dev/null | head -1 || echo 'sshd jail is active')
  Updates:        installed automatically, reboot at 04:30 if needed

  CHECK THE LOGIN, WITHOUT CLOSING THIS SESSION, from another window:

      ssh $DEPLOY_USER@\$(hostname -I | awk '{print \$1}')

  Root login over SSH is already disabled. If the new login does not work, fix it from
  here, from this session; if you close it, you will lose access to the machine.

EOF
