#!/usr/bin/env bash
# The scanner receives only read-only Git metadata and no network.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "$(git rev-parse --is-shallow-repository)" != false ]; then
  echo "Full history required" >&2
  exit 1
fi
docker run --rm --network none -v "$(git rev-parse --path-format=absolute --git-common-dir):/repo/.git:ro" \
  -w /repo -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0=/repo \
  zricethezav/gitleaks:v8.24.3@sha256:e1b35e12a8c6fa8901f060459cfb6b2fc4c484d3afbe3b029733a3bbfab07055 \
  git --redact=100 --no-banner --log-opts=--all .
