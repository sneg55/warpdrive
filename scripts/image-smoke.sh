#!/bin/sh
set -eu

LOGS=/tmp/smoke
PGDATA=/tmp/smoke-pg
STARTUP_SECONDS=180
SETTLE_SECONDS=5
STOP_SECONDS=10

export DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres
export BASE_URL=http://localhost:3000
export GOOGLE_OAUTH_CLIENT_ID=smoke
export GOOGLE_OAUTH_CLIENT_SECRET=smoke
export GOOGLE_WORKSPACE_DOMAIN=example.com
export WS_TICKET_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
export WS_PUBLIC_URL=ws://localhost:8080
export S3_ENDPOINT=http://localhost:3900
export S3_ACCESS_KEY=smoke
export S3_SECRET_KEY=smoke
export S3_REGION=garage
export TOKEN_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
export OAUTH_SIGNING_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
export SEED_ADMIN_EMAIL=smoke@example.com
export DISABLE_UPDATE_CHECK=true
export DISABLE_TELEMETRY=true

fail() {
  echo "image smoke: $1" >&2
  tail -n 60 "$LOGS"/*.log >&2
  exit 1
}

start() {
  name=$1
  shift
  setsid su node -s /bin/sh -c "cd /app && exec $*" > "$LOGS/$name.log" 2>&1 &
  echo $! > "$LOGS/$name.pid"
}

running() {
  kill -0 "$(cat "$LOGS/$1.pid")" 2> /dev/null
}

stop() {
  [ -f "$LOGS/$1.pid" ] || return 0
  group=$(cat "$LOGS/$1.pid")
  kill -s TERM "-$group" 2> /dev/null || return 0
  elapsed=0
  while kill -0 "-$group" 2> /dev/null && [ "$elapsed" -lt "$STOP_SECONDS" ]; do
    sleep 1
    elapsed=$((elapsed + 1))
  done
  kill -s KILL "-$group" 2> /dev/null || true
}

stop_all() {
  for name in app ws worker cloud; do
    stop "$name"
  done
  if [ -f "$PGDATA/postmaster.pid" ]; then
    su postgres -s /bin/sh -c "pg_ctl -D $PGDATA -m immediate -w stop" > /dev/null 2>&1 || true
  fi
}

wait_for() {
  name=$1
  shift
  elapsed=0
  until "$@" > /dev/null 2>&1; do
    running "$name" || fail "$name exited while starting"
    [ "$elapsed" -lt "$STARTUP_SECONDS" ] || fail "$name was not ready after ${STARTUP_SECONDS}s"
    sleep 1
    elapsed=$((elapsed + 1))
  done
}

mkdir -p "$LOGS"
trap stop_all EXIT
install -d -o postgres -g postgres "$PGDATA" /run/postgresql
su postgres -s /bin/sh -c "initdb -D $PGDATA --auth=trust" > "$LOGS/postgres.log" 2>&1 || fail "initdb failed"
su postgres -s /bin/sh -c "pg_ctl -D $PGDATA -o '-c listen_addresses=127.0.0.1' -w start" >> "$LOGS/postgres.log" 2>&1 \
  || fail "postgres did not start"

su node -s /bin/sh -c "cd /app && node dist/migrate.mjs" > "$LOGS/migrate.log" 2>&1 || fail "migrations failed"

start app node_modules/.bin/next start
start ws node dist/ws.mjs
start worker node dist/worker.mjs

wait_for app wget -q -O /dev/null http://127.0.0.1:3000/api/health
wait_for app wget -q -O /dev/null http://127.0.0.1:3000/login
wait_for ws nc -z 127.0.0.1 8080

sleep "$SETTLE_SECONDS"
for name in app ws worker; do
  running "$name" || fail "$name exited after starting"
done

for name in app ws worker; do
  stop "$name"
done

unset BASE_URL WS_PUBLIC_URL
export RENDER_EXTERNAL_URL=http://localhost:8080
export PORT=8080

ws_opens() {
  node -e '
    const socket = new WebSocket("ws://127.0.0.1:8080/_ws");
    socket.onopen = () => process.exit(0);
    socket.onerror = () => process.exit(1);
  '
}

start cloud node dist/cloud.mjs

wait_for cloud wget -q -O /dev/null http://127.0.0.1:8080/api/health
wait_for cloud wget -q -O /dev/null http://127.0.0.1:8080/login
wait_for cloud ws_opens

sleep "$SETTLE_SECONDS"
running cloud || fail "cloud exited after starting"

group=$(cat "$LOGS/cloud.pid")
kill -s TERM "$group"
elapsed=0
while kill -0 "-$group" 2> /dev/null; do
  [ "$elapsed" -lt "$STOP_SECONDS" ] || fail "cloud did not stop within ${STOP_SECONDS}s"
  sleep 1
  elapsed=$((elapsed + 1))
done

echo "image smoke: migrate, app, ws and worker all start, on their own and in one container"
