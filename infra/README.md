# Развёртывание

Одна виртуальная машина в Yandex Cloud (`ru-central1-a`, 2 vCPU со стопроцентной долей и
4 ГБ), Ubuntu 24.04 LTS, работа под непривилегированным пользователем. Приложение
раздаётся по пути `/stereometry/`, корень оставлен под витрину.

Раз открытая страница открывается и без интернета: service worker хранит последнюю
удачно загруженную копию (D-089). Ему нужен заголовок `Service-Worker-Allowed` из
`Caddyfile` — без него область воркера сузится до `/stereometry/`, и на корневом адресе
без сети браузер снова покажет свою страницу ошибки.

Площадка стоит в России не ради скорости: она обрабатывает персональные данные российских
учителей, а закон требует, чтобы база при этом находилась в стране. Отсюда же и остальные
решения этого каталога — реестр образов, хранилище бэкапов и набор провайдеров входа
выбраны так, чтобы выкат и работа не зависели от доступности зарубежных сервисов.

Реквизиты — адрес машины, домен, учётные записи — здесь не хранятся: они живут в `.env` на
самой машине и в рабочих заметках владельца.

## Что здесь лежит

| Файл | Зачем |
|---|---|
| `yc-provision.sh` | Создание облачных ресурсов: адрес, машина, реестр, бакет, зона DNS, сервисные аккаунты |
| `bootstrap.sh` | Первичная настройка машины: `deploy`, `ufw`, `fail2ban`, автообновления, Docker, подкачка, `cr-login` |
| `Dockerfile` | Образ: клиент и сервер собираются вместе и едут одним артефактом |
| `entrypoint.sh` | Выкладывает статику образа в общий том, затем запускает сервер |
| `docker-compose.yml` | Caddy + api + PostgreSQL |
| `Caddyfile` | TLS, статика по `/stereometry/`, проксирование `/api`, область service worker |
| `env.example` | Шаблон `.env`; заполненный файл живёт только на машине |
| `backup.sh` | Дамп → шифрование → выгрузка наружу |
| `restore.sh` | Учение и настоящее восстановление |
| `backup.service`, `backup.timer` | Ежедневный бэкап в 03:00 UTC |

Выкат — `.github/workflows/deploy.yml`: проверки, сборка образа и отправка в Yandex
Container Registry, `docker compose pull && up -d` по SSH, ожидание живого `/api/health`.

Пароля к реестру на машине нет: `cr-login` берёт короткоживущий токен из сервиса метаданных
по привязанному к машине сервисному аккаунту, у которого единственная роль — тянуть образы.

## Первая установка

Ресурсы создаёт `./yc-provision.sh` (нужен настроенный `yc init`); он идемпотентен и
печатает в конце адрес машины, идентификатор реестра, ключи и имена серверов зоны DNS.

Зона живёт в Yandex Cloud DNS, а домен — у своего регистратора: там переключаются `NS` на
выданные имена. Разделение намеренное. Домен в зоне `.app` — единственный адрес площадки, и
все выданные классам ссылки держатся на нём; если он и зона окажутся у одного поставщика,
любая проблема с этим аккаунтом отнимет и то, и другое разом. Продление домена стоит
поставить на автоплатёж и проверять раз в год: публикации неотзываемы, и умерший домен —
единственный оставшийся способ сломать их все сразу.

Затем настройка самой машины:

```sh
scp infra/bootstrap.sh yc-user@<адрес>:
ssh yc-user@<адрес> 'sudo bash bootstrap.sh'
```

Дальше — на машине:

```sh
sudo install -d -o deploy -g deploy /opt/mathplatform
cd /opt/mathplatform
# из репозитория: docker-compose.yml, Caddyfile, backup.sh, restore.sh
cp env.example .env && chmod 600 .env
$EDITOR .env          # пароль базы, PUBLIC_ORIGIN, домен, почта ACME, ключи провайдеров
```

```sh
cr-login && docker compose up -d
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

`DEPLOY_HOST` — адрес машины, `DEPLOY_USER` — пользователь выката, `DEPLOY_SSH_KEY` —
приватный ключ, чья публичная половина лежит в `authorized_keys` этого пользователя.
Заводить отдельный ключ для CI, а не переиспользовать личный: отзывать придётся именно его.
`YC_CI_KEY` — содержимое JSON-ключа сервисного аккаунта `mathplatform-ci` (файл после
переноса в секрет удалить). Идентификатор реестра — это не секрет, поэтому он живёт в
переменной репозитория `YC_REGISTRY_ID`, а не среди секретов.

Джоба выката выполняется только при переменной репозитория `DEPLOY_ENABLED=true` — пока её
нет, выкат пропускается и ветка остаётся зелёной.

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

## Monitoring and disk budget

`GET /api/health` is the public liveness endpoint. It succeeds only after a database
query, so an external monitor must check both it and `https://mathplatform.app/stereometry/`.
The endpoint must be monitored from outside the VPS: a container health check cannot see a
DNS, TLS, Caddy, or public-network failure.

The Compose services use Docker's `local` log driver with a 10 MiB file and three retained
files per container. This bounds their total log use to 120 MiB. The deployment workflow
also removes dangling release images and builder cache older than seven days only after the
new API has passed its health check. Neither operation touches named volumes, databases,
or a running image.

Set a disk alert below the point at which PostgreSQL or Docker cannot write. Inspect the
actual allocation, not only `df`: `docker system df -v` reports release images and builder
cache separately, while `docker compose logs` retains the bounded recent history.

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

Yandex Object Storage, S3-совместимый доступ через `rclone`. Ключи выдаёт `yc-provision.sh`
сервисному аккаунту, у которого нет прав ни на машину, ни на реестр.

Each run reads the uploaded object back, decrypts it, and checks that `pg_restore` can list
its contents. An upload acknowledgement is not treated as proof that the remote backup can
be used.

**Слабое место, названное вслух.** Хранилище у того же поставщика, что и машина, — а бэкап
в одном аккаунте с боевой системой не переживает блокировку аккаунта, то есть ровно тот
случай, ради которого он и делается. Прежний адресат (Cloudflare R2) из России недоступен,
а вывоз персональных данных за границу — трансграничная передача, требующая отдельного
уведомления в РКН. Поэтому раз в квартал, вместе с проверкой восстановления, свежий
зашифрованный дамп уносится за пределы облака вручную. Пока это делается руками, это
единственная процедура здесь, которая держится на памяти человека.

Локально держится семь последних копий (`KEEP`), в хранилище — девяносто дней
(`REMOTE_KEEP_DAYS`). Срок задан в `backup.sh`, а не правилами жизненного цикла бакета,
чтобы вся процедура читалась в одном месте.
