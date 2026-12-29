#!/usr/bin/env bash
# Synthetic data only. Two random projects, no shared volumes or application env.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
work=$(mktemp -d)
name="context-test-$(openssl rand -hex 8)"
origin=http://localhost:3197
cat > "$work/env" <<EOF
POSTGRES_USER=assistant
POSTGRES_DB=assistant
POSTGRES_PASSWORD=$(openssl rand -hex 24)
BETTER_AUTH_URL=$origin
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
ENCRYPTION_KEY=$(openssl rand -hex 32)
EMBEDDING_PROVIDER=local
EOF
unset POSTGRES_USER POSTGRES_DB POSTGRES_PASSWORD
cat > "$work/test.yaml" <<EOF
services:
  app:
    image: $name:local
    ports: !override ["127.0.0.1:3197:3000"]
    env_file: !override ["$work/env"]
EOF
compose() {
  local project=$1
  shift
  docker compose -p "$name-$project" --env-file "$work/env" -f docker-compose.yml -f "$work/test.yaml" "$@"
}
cleanup() {
  compose recovery down -v || true
  compose source down -v || true
  docker image rm "$name:local" >/dev/null 2>&1 || true
  rm -f "$work"/{env,test.yaml,session,answer,sample.md,db.dump,files.tar,snapshot}
  if [ -d "$work/backups" ]; then
    for d in "$work"/backups/context-*; do
      test -d "$d" || continue
      rm -f "$d"/{db.dump,files.tar,SHA256SUMS}
      rmdir "$d"
    done
    rmdir "$work/backups"
  fi
  rmdir "$work"
}
trap cleanup EXIT
compose source up --wait --build db app
curl -fsS "$origin/api/health" | jq -e '.ok and .vector and .engine == "postgres"'
test -z "$(docker port "$(compose source ps -q db)")"
curl -fsS -X POST -H "Origin: $origin" -c "$work/session" "$origin/api/auth/demo" -o /dev/null
curl -fsS -b "$work/session" -H "Origin: $origin" -H "Content-Type: application/json" \
  -d '{"id":"rehearsal","previousId":null,"provider":"demo","turn":{"type":"question","id":"q1","text":"До которого часа открыта запись?"}}' \
  "$origin/api/chat" > "$work/answer"
grep -q 'data-citations' "$work/answer"
grep -q '20:00' "$work/answer"
printf '# Test\nDocument persistence after backup and recovery.\n' > "$work/sample.md"
id=$(curl -fsS -b "$work/session" -F "file=@$work/sample.md;type=text/markdown" "$origin/api/documents" | jq -er .id)
verify() {
  local applied
  applied=$(compose "$1" exec -T db psql -XAt -U assistant -d assistant -c 'select name from schema_migrations order by name')
  diff -u <(for file in drizzle/*.sql; do basename "$file"; done | LC_ALL=C sort) <(printf '%s\n' "$applied")
  echo "Migration history OK ($1)"
  curl -fsS -b "$work/session" "$origin/api/documents" | jq -e --arg id "$id" 'any(.documents[]; .id == $id and .status == "ready")'
  compose "$1" exec -T app cat "/app/data/uploads/$id" | cmp - "$work/sample.md"
  curl -fsS -b "$work/session" "$origin/api/chats/rehearsal" | jq -e 'any(.messages[]; .role == "assistant")'
  test "$(curl -s -o /dev/null -w '%{http_code}' "$origin/api/documents")" = 401
}
for i in {1..30}; do
  if curl -fsS -b "$work/session" "$origin/api/documents/$id" | jq -e '.document.status == "ready"' >/dev/null; then break; fi
  sleep 1
done
verify_scans() {
  local scans scan
  scans=$(compose "$1" exec -T db psql -XAt -U assistant -d assistant -c "
    select d.id from documents d join ocr_pages o on o.document_id=d.id
    where not d.is_demo_corpus and d.status='ready' and o.page=2 and o.layer::text like '%214%'
    order by d.id")
  test "$(printf '%s\n' "$scans" | wc -l)" -eq 2
  while read -r scan; do
    compose "$1" exec -T app cat "/app/data/uploads/$scan" | cmp - eval/demo/results.pdf
  done <<< "$scans"
  echo "Scans and OCR OK ($1)"
}
verify source
echo "Clean start OK"
compose source exec -T app node --input-type=module < scripts/acceptance-load.mjs
backup(){
  BACKUP_DIR="$work/backups" BACKUP_KEEP=1 bash scripts/backup.sh -p "$name-source" --env-file "$work/env" -f docker-compose.yml -f "$work/test.yaml"
}
# Preserve the original container process and keep serving reads during the dump.
started(){
 docker inspect --format '{{.State.StartedAt}}' "$(compose source ps -q app)"
}
before=$(started)
backup > "$work/snapshot" &
job=$!
curl -fsS -b "$work/session" -F "file=@$work/sample.md;type=text/markdown" "$origin/api/documents" | jq -e '.id' >/dev/null
while kill -0 "$job" 2>/dev/null; do
  curl -fsS --max-time 5 "$origin/api/health" | jq -e '.ok' >/dev/null
  sleep 0.1
done
wait "$job"
first=$(cat "$work/snapshot")
test "$before" = "$(started)"
echo "Online backup OK"
test -s "$first/SHA256SUMS"
# In-flight operations have no committed original. Restore must drain them.
compose source exec -T db psql -v ON_ERROR_STOP=1 -U assistant -d assistant -c "
  insert into documents(user_id,title,mime,size_bytes,status,available_at)
  select user_id, 'pending-' || s, mime, size_bytes, s, now()+interval '1 hour'
  from documents cross join unnest(array['uploading','deleting']) as s where id='$id'"
snapshot=$(backup)
test ! -e "$first"
(cd "$snapshot" && shasum -a 256 -c SHA256SUMS)
test "$before" = "$(started)"
verify source
verify_scans source
compose source stop app
compose recovery up --wait db
# Require a writable SQL session on the final TCP listener before consuming the dump.
compose recovery exec -T db sh -ec '
  export PGPASSWORD="$POSTGRES_PASSWORD"
  test "$(psql -XAt -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "show transaction_read_only")" = off
'
compose recovery exec -T db pg_restore --exit-on-error -U assistant -d assistant < "$snapshot/db.dump"
test "$(compose recovery exec -T db psql -XAt -U assistant -d assistant -c "
  select count(distinct status) from documents
  where status in ('uploading','deleting') and title='pending-' || status")" = 2
echo "Pending operations restored"
compose recovery run --rm -T --no-deps app tar -C /app/data/uploads -xf - < "$snapshot/files.tar"
# Simulate a missing demo vector on the restored DB before starting the new instance.
compose recovery exec -T db psql -v ON_ERROR_STOP=1 -U assistant -d assistant -c "
  update documents set available_at=now() where title in ('pending-uploading','pending-deleting');
  update chunks set embedding=null,embedding_model=null where id=(
    select c.id from chunks c join documents d on d.id=c.document_id where d.is_demo_corpus limit 1
  )"
compose recovery up --wait --no-build app
curl -fsS --retry 5 --retry-delay 2 "$origin/api/ready" | jq -e '.ok and .demo == "ready"'
verify recovery
verify_scans recovery
for i in {1..15}; do
  pending=$(compose recovery exec -T db psql -XAt -U assistant -d assistant -c "select count(*) from documents where title in ('pending-uploading','pending-deleting')")
  if [ "$pending" = 0 ]; then break; fi
  sleep 1
done
test "$pending" = 0
echo "Pending operations cleaned up"
echo "Restore OK"
