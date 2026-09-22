# Образ площадки: сервер и статика собираются вместе и едут одним артефактом.
#
# Почему одним. Клиент и сервер делят валидатор документа (`parseDocument`) и пределы
# хранилища — это буквально одни модули из `src/`. Разъехавшиеся версии дали бы самый
# неприятный класс отказов: сервер принимает документ, который у получателя не
# открывается. Один образ делает такое расхождение невозможным по построению.
#
# Контекст сборки — корень репозитория:
#   docker build -f infra/Dockerfile -t mathplatform .

FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
# --ignore-scripts: хук `prepare` генерирует CSS для KaTeX, а исходников в этом слое ещё
# нет — они копируются ниже, чтобы правка кода не тянула переустановку зависимостей.
# Генерацию всё равно выполняет первым шагом сам `npm run build`.
RUN npm ci --ignore-scripts

COPY . .
# Без этого флага интерфейс входа и облачный шеринг скрыты (`src/cloud/config.ts`).
ENV VITE_CLOUD_ENABLED=true
RUN npm run build && npm run build:server

# Country and region for the anonymous visitor count (D-095): DB-IP Lite, CC BY 4.0, a new
# file each month. The month is a build argument so that a new month re-runs this layer
# instead of reusing the cached file:
#   docker build --build-arg GEOIP_MONTH=$(date -u +%Y-%m) ...
# The file for a month appears in its first days, so the previous month is the fallback. A
# failed download never blocks a release: the server then counts visitors without location.
FROM node:24-alpine AS geo
ARG GEOIP_MONTH=
RUN set -eu; mkdir /geo; \
    month="${GEOIP_MONTH:-$(date -u +%Y-%m)}"; \
    year="${month%-*}"; number="${month#*-}"; number="${number#0}"; \
    if [ "$number" -eq 1 ]; then previous="$((year - 1))-12"; \
    else previous="$year-$(printf %02d $((number - 1)))"; fi; \
    for candidate in "$month" "$previous"; do \
      if wget -qO- "https://download.db-ip.com/free/dbip-city-lite-$candidate.mmdb.gz" | gunzip > /geo/download \
        && [ -s /geo/download ]; then \
        mv /geo/download /geo/dbip-city-lite.mmdb; echo "DB-IP Lite $candidate"; exit 0; \
      fi; \
    done; \
    rm -f /geo/download; \
    echo 'WARNING: DB-IP Lite is unavailable; visitors will be counted without location' >&2

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Только рабочие зависимости: сборочные в образе не нужны и увеличивают площадь атаки.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/dist ./static
COPY --from=geo /geo ./geo
ENV GEOIP_DATABASE=/app/geo/dbip-city-lite.mmdb
COPY infra/entrypoint.sh /usr/local/bin/entrypoint.sh

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
