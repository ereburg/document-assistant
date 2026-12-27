#!/usr/bin/env bash
# Real HTTPS on loopback only. No public certificate or external credentials.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
work=$(mktemp -d)
name="context-edge-$(openssl rand -hex 8)"
unset POSTGRES_USER POSTGRES_DB POSTGRES_PASSWORD SITE_HOST STORAGE_BUDGET_BYTES
cat > "$work/env" <<ENV
SITE_HOST=localhost
POSTGRES_USER=assistant
POSTGRES_DB=assistant
POSTGRES_PASSWORD=$(openssl rand -hex 24)
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
ENCRYPTION_KEY=$(openssl rand -hex 32)
DEMO_MODE=true
DEMO_RPM_LIMIT=1
FREE_RPD_LIMIT=1
STORAGE_BUDGET_BYTES=32
ENV
# localhost uses Caddy's private CA. Expose only its TLS listener on loopback.
cat > "$work/test.yaml" <<YAML
services:
  app:
    image: $name:local
    env_file: !override ["$work/env"]
  caddy:
    ports: !override ["127.0.0.1:3198:443"]
YAML
compose() {
  docker compose -p "$name" --env-file "$work/env" -f docker-compose.yml -f docker-compose.production.yml -f "$work/test.yaml" "$@"
}
cleanup(){
  compose down -v || true
  docker image rm "$name:local" >/dev/null 2>&1 || true
  rm -f "$work"/{env,test.yaml,ca.crt,session,headers,upload.md}
  rmdir "$work"
}
trap cleanup EXIT
compose up --build --wait db app caddy
for service in db app; do
  test -z "$(docker port "$(compose ps -q "$service")")"
  docker inspect "$(compose ps -q "$service")" | jq -e '.[0].HostConfig | .RestartPolicy.Name=="unless-stopped" and .LogConfig.Type=="local"'
done
compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile
compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$work/ca.crt"
request() {
  local path=$1
  shift
  curl -sS --max-time 25 --cacert "$work/ca.crt" --resolve localhost:3198:127.0.0.1 -H 'Host: localhost' "https://localhost:3198$path" "$@"
}
request /api/ready -f --retry 5 --retry-delay 2 -D "$work/headers" | jq -e '.ok and .engine=="postgres" and .demo=="ready"'
for header in strict-transport-security x-content-type-options x-frame-options content-security-policy permissions-policy referrer-policy; do
  grep -iq "^$header:" "$work/headers"
done
request /api/auth/demo -f -X POST -H 'Origin: https://localhost' -H 'X-Forwarded-For: 192.0.2.1' -c "$work/session" -o /dev/null
test "$(request /api/auth/demo -X POST -H 'Origin: https://localhost' -H 'X-Forwarded-For: 192.0.2.2' -H 'X-Real-IP: 192.0.2.2' -o /dev/null -w '%{http_code}')" = 429
printf '# A synthetic file longer than 32 bytes.\n' > "$work/upload.md"
test "$(request /api/documents -b "$work/session" -F "file=@$work/upload.md;type=text/markdown" -o /dev/null -w '%{http_code}')" = 507
echo "HTTPS, headers, isolation, address and storage limits OK"
