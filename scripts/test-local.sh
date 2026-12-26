#!/usr/bin/env bash
# Run from the repository root via Bun. Nothing here uses the Compose volume.
set -euo pipefail
root=$PWD
work=$(mktemp -d "${TMPDIR:-/tmp}/context-tests.XXXXXXXX")
db=
app=
mini=
llama=

stop() {
  if [[ -n "$1" ]]; then
    kill "$1" 2>/dev/null || true
    wait "$1" 2>/dev/null || true
  fi
}
cleanup() {
  stop "$app"
  stop "$mini"
  stop "$llama"
  if [[ -n "$db" ]]; then docker rm -fv "$db" >/dev/null; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

password=$(node -p 'crypto.randomUUID()')
db=$(docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$password" \
  -e POSTGRES_DB=assistant_test pgvector/pgvector:pg17)
port=$(docker port "$db" 5432/tcp)
[[ "$port" =~ ^127\.0\.0\.1:[0-9]+$ ]]
export DATABASE_URL="postgres://postgres:$password@$port/assistant_test"
export TEST_DATABASE_URL="$DATABASE_URL" UPLOAD_DIR="$work/uploads" EMBEDDING_PROVIDER=local
echo "PostgreSQL / assistant_test · $port"
for i in {1..60}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d assistant_test >/dev/null; then break; fi
  sleep 1
done
bun run db:migrate
bun test
if [[ "$1" == db ]]; then exit 0; fi

# Keep Next's build, .env, generated files and uploads separate from bun run local.
mkdir "$work/site"
cp -R src scripts public package.json bun.lock next.config.ts postcss.config.mjs tsconfig.json "$work/site/"
ln -s "$root/node_modules" "$work/site/node_modules"
export NEXT_TELEMETRY_DISABLED=1 HISTORY_E2E=1 RETRIEVAL_MIN_SIMILARITY=0.95
export LLM_PROVIDER=openai-compatible OPENAI_COMPATIBLE_BASE_URL=http://127.0.0.1:39117/v1
export OPENAI_COMPATIBLE_API_KEY=local-fixture LEAD_WEBHOOK_URL=http://127.0.0.1:39117/crm
export PORT=3197
export PLAYWRIGHT_BASE_URL=http://127.0.0.1:$PORT
(cd "$work/site" && bun run build --webpack)

ready() {
  for i in {1..120}; do
    kill -0 "$1" 2>/dev/null || break
    if curl --max-time 3 -fs "$2" >/dev/null; then return; fi
    sleep 1
  done
  echo "Сервис недоступен $2" >&2
  return 1
}
start_app() {
  (cd "$work/site" && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$PORT") >"$work/site.log" 2>&1 &
  app=$!
  ready "$app" "$PLAYWRIGHT_BASE_URL/api/health" || { tail -30 "$work/site.log"; exit 1; }
}
start_app
node scripts/smoke-reliability.mjs
bun run test:e2e --grep-invert '@live' --workers=3 --reporter=list
stop "$app"
app=

# The live citation scenario needs semantic embeddings and an actual language model.
export LIVE_E2E=1 EMBEDDING_PROVIDER=openai-compatible RETRIEVAL_MIN_SIMILARITY=0.45
export EMBEDDING_API_KEY=local EMBEDDING_BASE_URL=http://127.0.0.1:39118/v1
export EMBEDDING_MODEL=multilingual-MiniLM-L12-v2-int8-256 EMBEDDING_QUERY_MODEL=
export OPENAI_COMPATIBLE_BASE_URL=http://127.0.0.1:8000/v1
.cache/bench/bin/python scripts/local-eval.py .cache/minilm &
mini=$!
ready "$mini" http://127.0.0.1:39118/health
model_info() {
  node --experimental-strip-types --env-file-if-exists=.env --input-type=module -e '
    import {localModel} from "./scripts/local.ts";
    import {homedir} from "node:os";
    console.log(localModel(homedir(),process.env)[process.argv[1]])' "$1"
}
OPENAI_COMPATIBLE_MODEL=$(model_info alias)
export OPENAI_COMPATIBLE_MODEL
if ! curl -fs --max-time 3 http://127.0.0.1:8000/health >/dev/null; then
  "$(model_info binary)" -m "$(model_info weights)" --alias "$OPENAI_COMPATIBLE_MODEL" \
    --host 127.0.0.1 --port 8000 -c 8192 -np 1 --reasoning off &
  llama=$!
  ready "$llama" http://127.0.0.1:8000/health
fi
node -e 'fetch(process.env.OPENAI_COMPATIBLE_BASE_URL + "/models").then(r=>r.json()).then(({data})=>{
  if (!data.some(m=>m.id===process.env.OPENAI_COMPATIBLE_MODEL)) throw Error("Ожидаемая модель недоступна на порту 8000")
})'
start_app
bun run test:e2e --grep '@live' --workers=1 --reporter=list
