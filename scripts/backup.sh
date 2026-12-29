#!/usr/bin/env bash
# Single-host Compose. Only the app writes to the database and uploads volume.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
root=${BACKUP_DIR:?set an absolute BACKUP_DIR outside the checkout}
keep=${BACKUP_KEEP:-7}
[[ "$root" = /* && "$root" != / && "$keep" =~ ^[1-9][0-9]{0,3}$ ]] || exit 2
mkdir -p "$root"
root=$(cd "$root" && pwd -P)
case "$root/" in "$(pwd -P)/"*|/) echo "Choose a dedicated backup directory outside the repository" >&2; exit 2;; esac
if [ "$#" -eq 0 ]; then
  set -- -f docker-compose.yml -f docker-compose.production.yml
fi
compose=(docker compose "$@")
mkdir "$root/.context-lock" || { echo "Backup already locked" >&2; exit 1; }
db_stage=""
stage=""
cleanup(){
  local status=$?
  trap - EXIT
  if [ -n "$db_stage" ]; then release_manifest || status=1; fi
  if [ -n "$stage" ]; then
    rm -f "$stage"/{db.dump,files.tar,SHA256SUMS}
    rmdir "$stage" || true
  fi
  rmdir "$root/.context-lock"
  exit "$status"
}
release_manifest(){
  "${compose[@]}" exec -T db sh -ec 'rm -f "$1"/manifest "$1"/complete && rmdir "$1"' sh "$db_stage" || return 1
  db_stage=""
}
trap cleanup EXIT
trap 'exit 1' INT TERM
stage=$(mktemp -d "$root/.pending.XXXXXXXX")
test -n "$("${compose[@]}" ps --status running -q app)"
# Export both the file manifest and pg_dump from the same MVCC snapshot.
# Keep the psql transaction open until the child pg_dump exits. Only dump bytes
# may go to stdout. A separate marker detects a failed psql shell command.
db_stage=$("${compose[@]}" exec -T db mktemp -d /tmp/context.XXXXXXXX)
[[ "$db_stage" =~ ^/tmp/context\.[a-zA-Z0-9]{8}$ ]] || { db_stage=""; exit 1; }
for attempt in 1 2 3; do
  "${compose[@]}" exec -T db sh -ec '
    cd "$1"
    rm -f complete
    exec psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"
  ' sh "$db_stage" > "$stage/db.dump" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS token \gset
\setenv CONTEXT_SNAPSHOT :token
\copy (SELECT id, size_bytes FROM public.documents WHERE status NOT IN ('uploading','deleting') ORDER BY id) TO 'manifest'
\! pg_dump -Fc --snapshot="$CONTEXT_SNAPSHOT" -U "$POSTGRES_USER" "$POSTGRES_DB" && touch complete
COMMIT;
SQL
  "${compose[@]}" exec -T db test -f "$db_stage/complete"
  if "${compose[@]}" exec -T db cat "$db_stage/manifest" |
     "${compose[@]}" exec -T app node --input-type=module -e "$(cat scripts/archive-uploads.mjs)" > "$stage/files.tar"; then
    break
  fi
  if [ "$attempt" -eq 3 ]; then echo "Could not capture matching originals" >&2; exit 1; fi
  echo "Originals changed or unavailable. Retrying complete backup." >&2
done
release_manifest
"${compose[@]}" exec -T db pg_restore -l < "$stage/db.dump" >/dev/null
tar -tf "$stage/files.tar" >/dev/null
(cd "$stage" && shasum -a 256 db.dump files.tar > SHA256SUMS)
final="$root/context-$(date -u +%Y%m%dT%H%M%SZ)-$(openssl rand -hex 4)"
mv "$stage" "$final"
stage=""
# Only rotate complete snapshots with our exact naming pattern and manifest.
snapshots=()
for dir in "$root"/context-*; do
  [[ ! -L "$dir" && -f "$dir/SHA256SUMS" && ${dir##*/} =~ ^context-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$ ]] || continue
  if [[ "$dir" != "$final" ]]; then snapshots+=("$dir"); fi
done
for ((i=0;i<=${#snapshots[@]}-keep;i++)); do
  dir=${snapshots[i]}
  rm -f "$dir"/{db.dump,files.tar,SHA256SUMS}
  rmdir "$dir"
done
printf '%s\n' "$final"
