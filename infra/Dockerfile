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

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Только рабочие зависимости: сборочные в образе не нужны и увеличивают площадь атаки.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/dist ./static
COPY infra/entrypoint.sh /usr/local/bin/entrypoint.sh

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
