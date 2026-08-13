#!/bin/sh
#
# Статику отдаёт Caddy, а собрана она вместе с сервером. Чтобы версии не разошлись,
# контейнер при каждом старте выкладывает свою копию в общий том: что запущено — то и
# роздано. Отдельного шага «выложить фронт» в выкате поэтому нет.
set -eu

if [ -d /export ]; then
  find /export -mindepth 1 -delete
  cp -a /app/static/. /export/
fi

exec node /app/server/dist/index.js
