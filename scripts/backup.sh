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
resume=false
stage=""
cleanup(){
  local status=$?
  trap - EXIT
  if $resume; then "${compose[@]}" start app >&2 || status=1; fi
  if [ -n "$stage" ]; then
    rm -f "$stage"/{db.dump,files.tar,SHA256SUMS}
    rmdir "$stage" || true
  fi
  rmdir "$root/.context-lock"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 1' INT TERM
stage=$(mktemp -d "$root/.pending.XXXXXXXX")
test -n "$("${compose[@]}" ps --status running -q app)"
resume=true
"${compose[@]}" stop app >&2
"${compose[@]}" exec -T db sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$stage/db.dump"
"${compose[@]}" run --rm -T --no-deps app tar -C /app/data/uploads -cf - . > "$stage/files.tar"
"${compose[@]}" start app >&2
resume=false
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
