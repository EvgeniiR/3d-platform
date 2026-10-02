#!/bin/sh
#
# The server and nothing else. The static files are put into the shared volume by a separate
# one-shot container, `static-sync`, from the same image: it needs write access to the volume
# for that, while the server, which faces outward through Caddy, has no use for such rights.
set -eu

exec node /app/server/dist/index.js
