# Deployment

One virtual machine in Yandex Cloud (`ru-central1-e`, 2 vCPU with a 100% share and 4 GB),
Ubuntu 26.04 LTS, running under an unprivileged user. The shared Caddy redirects the root to `/stereometry/` and routes `/motion/` to its private web and API services.

The service worker keeps the stereometry page and its assets (D-089). The bare domain and
stereometry entry addresses use the saved page when the network fails or hangs for three seconds.
The `Service-Worker-Allowed` header in the `Caddyfile` extends the registration to the bare
domain. Other applications on the origin retain their own network and cache behavior.

The platform is hosted in Russia not for speed: it processes the personal data of Russian
teachers, and the law requires the database to be located in the country. The rest of this
directory's decisions follow from that — the image registry, the backup storage and the set
of sign-in providers are chosen so that deploying and running do not depend on the
availability of foreign services.

The particulars — the machine's address, the domain, the accounts — are not stored here: they
live in `.env` on the machine itself and in the owner's working notes.

## What is here

| File | Purpose |
|---|---|
| `yc-provision.sh` | Creating the cloud resources: address, machine, registry, bucket, DNS zone, service accounts |
| `bootstrap.sh` | Initial setup of the machine: `deploy`, `ufw`, `fail2ban`, automatic updates, journal retention, Docker, swap, `cr-login` |
| `Dockerfile` | The image: the client and the server are built together and ship as one artifact |
| `entrypoint.sh` | Starts the API |
| `publish-static.mjs` | Verifies the catalogue against `pages.xml`, publishes assets before HTML, removes retired pages and retains retired hashed assets for 30 days |
| `docker-compose.yml` | Caddy + api + PostgreSQL |
| `Caddyfile` | TLS, language entry documents, static catalogues, live community pages, API routes, root icons and crawler files, service worker scope |
| `env.example` | A template of `.env`; the filled-in file lives only on the machine |
| `backup.sh` | Dump -> encryption -> upload off the machine |
| `restore.sh` | The drill and the real restore |
| `backup.service`, `backup.timer` | Daily backup at 03:00 UTC |

The deploy is `.github/workflows/deploy.yml`: checks, building the image and pushing it to
Yandex Container Registry, installing the Compose file and static publisher over SSH, running
`docker compose pull && up -d`, and waiting for a live
`/api/health`.

There is no registry password on the machine: `cr-login` takes a short-lived token from the
metadata service through the service account attached to the machine, whose only role is
pulling images.

## First installation

The resources are created by `./yc-provision.sh` (a configured `yc init` is required); it is
idempotent and prints at the end the machine's address, the registry identifier, the keys and
the names of the DNS zone's servers.

The zone lives in Yandex Cloud DNS, while the domain is at its own registrar: that is where
`NS` are switched to the issued names. The separation is deliberate. The domain in the `.app`
zone is the platform's only address, and all links handed to classes rest on it; if it and the
zone ended up at one provider, any problem with that account would take both away at once.
Domain renewal should be set to autopay and checked once a year: publications are
irrevocable, and a dead domain is the only remaining way to break them all at once.

Then the setup of the machine itself:

```sh
scp infra/bootstrap.sh yc-user@<address>:
ssh yc-user@<address> 'sudo bash bootstrap.sh'
```

Next, on the machine:

```sh
sudo install -d -o deploy -g deploy /opt/mathplatform
cd /opt/mathplatform
# from the repository: docker-compose.yml, Caddyfile, publish-static.mjs, backup.sh, restore.sh
cp env.example .env && chmod 600 .env
$EDITOR .env          # database password, PUBLIC_ORIGIN, domain, ACME email, provider keys
```

```sh
cr-login && docker compose up -d
```

Backups:

```sh
# The directory for local copies: the script runs as deploy and cannot create /var/backups itself.
sudo install -d -o deploy -g deploy -m 700 /var/backups/mathplatform
sudo cp backup.service backup.timer /etc/systemd/system/
sudo systemctl enable --now backup.timer
sudo systemctl start backup.service    # the first run right away, without waiting for the night
```

## GitHub secrets

`DEPLOY_HOST` is the machine's address, `DEPLOY_USER` is the deploy user, `DEPLOY_SSH_KEY` is
the private key whose public half lies in this user's `authorized_keys`. Create a separate key
for CI rather than reusing a personal one: it is this key that will have to be revoked.
`YC_CI_KEY` is the content of the JSON key of the service account `mathplatform-ci` (delete
the file after moving it into the secret). The registry identifier is not a secret, so it
lives in the repository variable `YC_REGISTRY_ID` rather than among the secrets.

The deploy job runs only when the repository variable `DEPLOY_ENABLED=true` is set — until
then the deploy is skipped and the branch stays green.

## Location database

The image carries DB-IP Lite, a free city database (CC BY 4.0), so the anonymous visitor
count can show country and region without sending addresses anywhere (D-095). The
`Dockerfile` downloads the file of the month named by the `GEOIP_MONTH` build argument,
falling back to the previous month early in a month. Pass the current month on every build —
the deploy workflow does — or Docker reuses the cached layer and the file ages:

```sh
docker build -f infra/Dockerfile --build-arg GEOIP_MONTH=$(date -u +%Y-%m) -t <image> .
```

A failed download prints a warning and still produces a working image; the server then
counts visitors with an unknown place. The file adds about 130 MB to the image and to the
server's memory.

## Shared public routes

The workflow ships the static publisher and Compose file. Merge the shared Caddyfile separately
against the live version, preserving host-specific settings and Motion log redaction. Stage both
web builds and their matching API services, including the private Motion Caddy configuration
and publisher in Motion's `infra/shared-host/`. Back up the mounted file outside the web root,
validate the merged configuration with the deployed Caddy image, write the validated contents
into the existing mount and reload Caddy. Keep the old configuration and releases for rollback.

Check both language entries with a plain GET, then follow the links from each library to a topic
and an exercise. The root sitemap index points to each application's `pages.xml`.
`robots.txt` also advertises the two live community sitemap indexes. Check that the icons return
images, API and legal responses carry `X-Robots-Tag: noindex`, and unknown paths at the root
and inside either application return 404. Check that a withdrawn item leaves the HTML library
and its sitemap while the issued task link still opens.

## Monitoring and disk budget

`GET /api/health` is the public liveness endpoint. It succeeds only after a database
query, so an external monitor must check both it and `https://mathplatform.app/stereometry/`.
The endpoint must be monitored from outside the VPS: a container health check cannot see a
DNS, TLS, Caddy, or public-network failure.

The `api` service logs to the host's journald, tagged `mathplatform-api`, so its log
survives the container re-creation of every deploy. `bootstrap.sh` bounds the journal with
`/etc/systemd/journald.conf.d/mathplatform.conf` (200 MB, 30 days); on a machine set up
earlier, install that drop-in by hand and restart `systemd-journald`. The other Compose
services use Docker's `local` log driver with a 10 MiB file and three retained files per
container, which bounds their log use to 90 MiB. The deployment workflow
also removes dangling release images and builder cache older than seven days only after the
new API has passed its health check. Neither operation touches named volumes, databases,
or a running image.

Set a disk alert below the point at which PostgreSQL or Docker cannot write. Inspect the
actual allocation, not only `df`: `docker system df -v` reports release images and builder
cache separately, while `docker compose logs` retains the bounded recent history. The API
journal is read on the host with `journalctl CONTAINER_NAME=mathplatform-api-1` (see
`docs/backend.md`).

## Restore check

Once a quarter and after every change to the schema:

```sh
./restore.sh /var/backups/mathplatform/platform-<stamp>.dump.gpg
```

It brings up a copy in a separate database next to the production one and shows how many
users and publications were restored. It does not touch the production database. The real
restore is `--to-prod`, with confirmation by typing a word and with the server stopped.

Keep the passphrase `BACKUP_PASSPHRASE` separate from the machine and from the backups. A dump
cannot be read without it — that is the whole point of encryption, and it is also a way to
lose everything at once.

## Where the backups go

Yandex Object Storage, S3-compatible access through `rclone`. The keys are issued by
`yc-provision.sh` to a service account that has no rights to either the machine or the
registry.

Each run reads the uploaded object back, decrypts it, and checks that `pg_restore` can list
its contents. An upload acknowledgement is not treated as proof that the remote backup can
be used.

**A weak spot, named openly.** The storage is at the same provider as the machine — and a
backup in the same account as the production system does not survive the account being
blocked, which is exactly the case it is made for. The previous destination (Cloudflare R2)
is unavailable from Russia, and taking personal data abroad is a cross-border transfer that
requires a separate notification to Roskomnadzor. So once a quarter, together with the
restore check, a fresh encrypted dump is carried outside the cloud by hand. As long as this is
done by hand, it is the only procedure here that rests on a person's memory.

The last seven copies are kept locally (`KEEP`), and ninety days in the storage
(`REMOTE_KEEP_DAYS`). The period is set in `backup.sh`, not by the bucket's lifecycle rules,
so that the whole procedure reads in one place.
