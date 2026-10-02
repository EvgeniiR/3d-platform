#!/usr/bin/env bash
# Creating a Russian instance in Yandex Cloud: the machine, the image registry, the backup bucket.
#
# The script lives in the repository rather than staying as a command history in a terminal,
# for the same reason `bootstrap.sh` lives here: what the instance is made of should be
# readable, not recalled. Recreating the machine after a failure is a re-run, not archaeology.
#
# It can be run many times: each resource is first looked up by name and created only if it
# does not exist. Nothing is deleted or recreated — tearing down is done by hand and
# deliberately.
#
# What the script does NOT do: it does not configure the machine itself (that is
# `bootstrap.sh` over ssh), does not set up DNS (the zone is at the domain registrar) and does
# not put secrets into the repository — it prints the issued keys at the end so that you enter
# them into `.env` on the machine and into the GitHub secrets.

set -euo pipefail

# --- Parameters --------------------------------------------------------------------
NAME="${NAME:-mathplatform}"
DOMAIN="${DOMAIN:-mathplatform.app}"
ZONE="${ZONE:-ru-central1-b}"
CORES="${CORES:-2}"
MEMORY="${MEMORY:-4}"
DISK_GB="${DISK_GB:-20}"
# The bucket is visible to all of Object Storage, so the name must be globally unique.
BUCKET="${BUCKET:-$NAME-backups}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_ed25519.pub}"
# The service account key for GitHub Actions. Deliberately outside the repository: it is a secret.
CI_KEY_OUT="${CI_KEY_OUT:-$HOME/$NAME-yc-ci-key.json}"

YC="${YC:-$HOME/yandex-cloud/bin/yc}"

say() { printf '\n=== %s\n' "$1"; }

# --- Checks before the first paid action -------------------------------------------
[[ -r "$SSH_KEY" ]] || { echo "no public key $SSH_KEY" >&2; exit 1; }
FOLDER_ID="$("$YC" config get folder-id)"
[[ -n "$FOLDER_ID" ]] || { echo "yc is not configured: run yc init" >&2; exit 1; }

NETWORK_ID="$("$YC" vpc network get --name default --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"
SUBNET_ID="$("$YC" vpc subnet get --name "default-$ZONE" --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"

# --- Public address -------------------------------------------------------------------
# The address is automatic, not reserved in advance, and this is a decision learned the hard
# way. A machine created with `nat-address=<reserved>` turns out to be unreachable from
# outside: outgoing traffic leaves from the right address, but incoming packets never reach
# it — `tcpdump` on its interface sees not a single SYN. It reproduces regardless of the
# zone, the OS version, the security group and the way of creating; with an automatic address
# the same machine works at once.
#
# The address is pinned **after** creation, in the console: "Make static". The API does not
# allow this ("Permission denied to create specific address"), so the step is manual and is
# named at the end of the output.
say "the address will be assigned automatically"

# --- Security group -----------------------------------------------------------------
# The lower bound of the outgoing ports is 1, not 0: `yc` drops `from-port=0` as an empty
# value, and the rule silently turns into "only port 65535", that is, it forbids reply
# packets. From outside this looks like a completely unreachable machine, and the error is
# not visible in the rules in the console — it is visible only in the `ports` field through
# the API.
#
# Port 22 is open to everyone deliberately. The deploy goes over ssh from GitHub Actions, and
# their runners come from a large, changing pool of addresses: a restriction by source would
# break the deploy on a random day. The protection here is the keys (there is no password
# login) and fail2ban from `bootstrap.sh`.
say "security group"
if ! "$YC" vpc security-group get --name "$NAME-sg" >/dev/null 2>&1; then
  "$YC" vpc security-group create --name "$NAME-sg" --network-id "$NETWORK_ID" \
    --rule "direction=ingress,port=80,protocol=tcp,v4-cidrs=[0.0.0.0/0]" \
    --rule "direction=ingress,port=443,protocol=tcp,v4-cidrs=[0.0.0.0/0]" \
    --rule "direction=ingress,port=22,protocol=tcp,v4-cidrs=[0.0.0.0/0]" \
    --rule "direction=egress,from-port=1,to-port=65535,protocol=any,v4-cidrs=[0.0.0.0/0]" >/dev/null
fi
SG_ID="$("$YC" vpc security-group get --name "$NAME-sg" --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"

# --- Service accounts ---------------------------------------------------------------
# Three separate ones: the machine may only pull images, CI may only push them, the backup
# may only write to the storage. A single account "for everything" would mean that a key
# leaking from CI gives access to the backups, that is, to the very data the backup is made for.
say "service accounts"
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

# --- Image registry ------------------------------------------------------------------
say "image registry"
"$YC" container registry get --name "$NAME" >/dev/null 2>&1 || "$YC" container registry create --name "$NAME" >/dev/null
REGISTRY_ID="$("$YC" container registry get --name "$NAME" --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"

# --- Backup bucket --------------------------------------------------------------------
# The storage is at the same provider as the machine — a deliberate departure from the rule
# "the backup lives at a different provider". The reason is that the previous external
# destination (R2) is unavailable from Russia, and cross-border transfer of personal data
# requires a separate notification. The compensation is a regular upload of a verified dump
# outside the cloud; see `infra/README.md`.
say "backup bucket"
"$YC" storage bucket get "$BUCKET" >/dev/null 2>&1 || "$YC" storage bucket create "$BUCKET" >/dev/null

# --- Machine --------------------------------------------------------------------------
say "virtual machine"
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

# The address is assigned by the machine, not reserved in advance — we look up the actual one.
STATIC_IP="$("$YC" compute instance get --name "$NAME" --format json \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["network_interfaces"][0]["primary_v4_address"]["one_to_one_nat"]["address"])')"
echo "machine address: $STATIC_IP"

# --- DNS zone ---------------------------------------------------------------------------
# The zone moves here from the former hosting's panel: keeping it at the provider we are
# shutting down would mean losing the domain along with its account. The records are set with a
# short TTL: the address changes during the move, and a day of cache at the resolvers is a day
# of an unreachable platform.
#
# Changing the NS at the domain registrar is done by hand after this step: the names of the
# zone's servers are printed at the end. Until the NS are switched, the zone exists but serves
# nobody — which is what lets you prepare it in advance and switch in one move.
say "DNS zone"
if ! "$YC" dns zone get --name "$NAME-zone" >/dev/null 2>&1; then
  "$YC" dns zone create --name "$NAME-zone" --zone "$DOMAIN." --public-visibility >/dev/null
fi
"$YC" dns zone add-records --name "$NAME-zone" \
  --record "@ 300 A $STATIC_IP" \
  --record "www 300 A $STATIC_IP" >/dev/null


# --- Keys that cannot be retrieved a second time ---------------------------------------
say "keys"
if [[ ! -f "$CI_KEY_OUT" ]]; then
  "$YC" iam key create --service-account-name "$NAME-ci" --output "$CI_KEY_OUT" >/dev/null
  chmod 600 "$CI_KEY_OUT"
  echo "CI key: $CI_KEY_OUT (into the GitHub secret YC_CI_KEY, then delete the file)"
else
  echo "The CI key was already created earlier: $CI_KEY_OUT"
fi

# The secret half is shown exactly once, at creation, and cannot be recovered. So issuing a key
# on every run is out of the question: the account would accumulate pairs, each with full
# rights, and none could be confidently called superfluous. If a key already exists and the
# secret is lost, the old one is deleted by hand, and only then is a new one issued.
echo
if [[ -n "$("$YC" iam access-key list --service-account-name "$NAME-backup" --format json | python3 -c 'import json,sys; print("yes" if json.load(sys.stdin) else "")')" ]]; then
  echo "The backup key was already issued earlier; the secret is not shown again."
  echo "If it is lost, delete the old one: yc iam access-key delete <id> (list: yc iam access-key list --service-account-name $NAME-backup)"
else
  echo "Static key for the backups (the secret part is shown once):"
  "$YC" iam access-key create --service-account-name "$NAME-backup" --format json \
    | python3 -c 'import json,sys; d=json.load(sys.stdin); print("RCLONE_CONFIG_S3_ACCESS_KEY_ID=" + d["access_key"]["key_id"]); print("RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=" + d["secret"])'
fi

# Public Cloud DNS zones are served by a shared pair of servers — no names of their own are
# issued per zone, so they are written here literally rather than read from the API response.
NAMESERVERS="ns1.yandexcloud.net ns2.yandexcloud.net"

cat <<EOF

--- Done ---------------------------------------------------------------------------
Machine address:   $STATIC_IP
Image registry:    cr.yandex/$REGISTRY_ID
Backup bucket:     $BUCKET
DNS zone:          $DOMAIN -> $STATIC_IP (@ and www, TTL 300)

Next:
  1. Pin the address $STATIC_IP in the console: VPC → IP addresses → "Make static".
     While it is ephemeral, stopping the machine will take it away, and DNS will point at nothing.
  2. Switch the domain's NS at the registrar to: $NAMESERVERS
     Until they are switched, the domain is served by the old DNS and does not look at the new machine.
  3. scp infra/bootstrap.sh yc-user@$STATIC_IP: && ssh yc-user@$STATIC_IP 'sudo bash bootstrap.sh'
  4. .env on the machine: API_IMAGE=cr.yandex/$REGISTRY_ID/3d-platform:latest and the keys above.
  5. GitHub secrets: YC_CI_KEY, YC_REGISTRY_ID=$REGISTRY_ID, DEPLOY_HOST=$STATIC_IP.
  6. Make sure the domain resolves to $STATIC_IP, and only then shut down the old hosting.
EOF
