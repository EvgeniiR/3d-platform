# Развёртывание

Машина: Hetzner CX23, Falkenstein, `2.28.16.198`, Ubuntu 24.04, пользователь `deploy`.
Домен: `mathplatform.app`, зона в Hetzner DNS. Площадка живёт по `/stereometry/`.

## Что здесь лежит

| Файл | Зачем |
|---|---|
| `bootstrap.sh` | Первичная настройка машины: `deploy`, `ufw`, `fail2ban`, автообновления, Docker, подкачка |
| `Dockerfile` | Образ: клиент и сервер собираются вместе и едут одним артефактом |
| `entrypoint.sh` | Выкладывает статику образа в общий том, затем запускает сервер |
| `docker-compose.yml` | Caddy + api + PostgreSQL |
| `Caddyfile` | TLS, статика по `/stereometry/`, проксирование `/api` |
| `env.example` | Шаблон `.env`; заполненный файл живёт только на машине |
| `backup.sh` | Дамп → шифрование → выгрузка наружу |
| `restore.sh` | Учение и настоящее восстановление |
| `backup.service`, `backup.timer` | Ежедневный бэкап в 03:00 UTC |

Выкат — `.github/workflows/deploy.yml`: проверки, сборка образа в GHCR, `docker compose
pull && up -d` по SSH, ожидание живого `/api/health`.

## Первая установка на машине

```sh
sudo install -d -o deploy -g deploy /opt/mathplatform
cd /opt/mathplatform
# из репозитория: docker-compose.yml, Caddyfile, backup.sh, restore.sh
cp env.example .env && chmod 600 .env
$EDITOR .env          # пароль базы, PUBLIC_ORIGIN, домен, почта ACME, ключи провайдеров
```

Образ лежит в GHCR приватного репозитория, поэтому машине нужен одноразовый вход:

```sh
echo <PAT с правом read:packages> | docker login ghcr.io -u EvgeniiR --password-stdin
docker compose up -d
```

Бэкапы:

```sh
# Каталог локальных копий: скрипт работает от deploy и /var/backups сам не создаст.
sudo install -d -o deploy -g deploy -m 700 /var/backups/mathplatform
sudo cp backup.service backup.timer /etc/systemd/system/
sudo systemctl enable --now backup.timer
sudo systemctl start backup.service    # первый прогон сразу, не дожидаясь ночи
```

## Секреты в GitHub

`DEPLOY_HOST` — `2.28.16.198`, `DEPLOY_USER` — `deploy`, `DEPLOY_SSH_KEY` — приватный ключ,
чья публичная половина лежит в `/home/deploy/.ssh/authorized_keys`. Заводить отдельный ключ
для CI, а не переиспользовать личный: отзывать придётся именно его.

## Проверка восстановления

Раз в квартал и после каждой правки схемы:

```sh
./restore.sh /var/backups/mathplatform/platform-<штамп>.dump.gpg
```

Поднимает копию в отдельной базе рядом с боевой и показывает, сколько восстановилось
пользователей и публикаций. Боевую базу не трогает. Настоящее восстановление —
`--to-prod`, с подтверждением словом и остановкой сервера.

Парольную фразу `BACKUP_PASSPHRASE` держите отдельно от машины и от бэкапов. Дамп без неё
не читается — это и есть смысл шифрования, и это же способ потерять всё разом.

## Куда уезжают бэкапы

Cloudflare R2, S3-совместимый доступ через `rclone`. Выбран вместо Hetzner Storage Box по
размеру: минимальный Storage Box — терабайт за €3.20/мес, а дампы у нас на три порядка
меньше и укладываются в бесплатные 10 ГБ R2.

Хранилище намеренно у другого поставщика, чем машина: бэкап в том же аккаунте не переживает
блокировку аккаунта — то есть тот самый случай, ради которого он делается.

Локально держится семь последних копий (`KEEP`), в R2 — девяносто дней
(`REMOTE_KEEP_DAYS`). Срок задан в `backup.sh`, а не правилами жизненного цикла бакета,
чтобы вся процедура читалась в одном месте.
