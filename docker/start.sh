#!/bin/bash
# Zwei Prozesse in einem Container: API (3001) und Astro (4321). Stirbt einer, endet der Container.
set -e
cd /app/apps/api && ./node_modules/.bin/tsx src/index.ts &
api=$!
cd /app/apps/web && HOST=0.0.0.0 PORT=4321 node dist/server/entry.mjs &
web=$!
trap 'kill $api $web 2>/dev/null' TERM INT
wait -n
code=$?
kill $api $web 2>/dev/null || true
exit $code
