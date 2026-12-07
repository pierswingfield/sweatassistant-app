#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repository=ghcr.io/pierswingfield/sweatassistant-app
mode=deploy
print=0

usage() {
  printf 'Usage: %s [--print] %s@sha256:DIGEST\n' "$0" "$repository"
  printf '       %s [--print] --rollback RECEIPT\n' "$0"
}

if [[ ${1:-} == --help || ${1:-} == -h ]]; then usage; exit 0; fi
if [[ ${1:-} == --print ]]; then print=1; shift; fi
if [[ ${1:-} == --rollback ]]; then mode=rollback; shift; fi
if [[ $# != 1 ]]; then usage >&2; exit 2; fi

value=$1
if [[ $mode == deploy ]]; then
  if [[ ! ${value#"$repository"@sha256:} =~ ^[0-9a-f]{64}$ || $value != "$repository"@sha256:* ]]; then
    usage >&2
    exit 2
  fi
elif [[ ! $value =~ ^[0-9]{8}T[0-9]{6}Z-[a-zA-Z0-9]{6}$ ]]; then
  usage >&2
  exit 2
fi

expected_node="v$(cat "$root/.nvmrc")"
[[ $expected_node =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { printf 'Expected an exact Node version in .nvmrc.\n' >&2; exit 2; }
printf 'Target: dev (oracle:~/services/sweatassistant-dev)\n'
printf 'Operation: %s %s\n' "$mode" "$value"
if ((print)); then
  printf 'Dry run. Check host and disk, prepare image, back up SQLite, replace dev, and verify runtime and public health.\n'
  exit 0
fi

{
  cat "$root/scripts/check-dibs-container.sh"
  cat <<'REMOTE'
set -euo pipefail
umask 077

mode=$1
value=$2
expected_node=$3
service=sweatassistant-dev
cd "$HOME/services/$service"
mkdir -p .image-deploy
exec 9>.image-deploy/lock
flock -n 9 || { printf 'A dev image deployment is already running.\n' >&2; exit 1; }

test "$(uname -m)" = aarch64
test "$(docker inspect --format '{{index .Config.Labels "com.docker.compose.service"}}' "$service")" = "$service"
project=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$service")
test -n "$project"
compose=(docker compose -p "$project" -f docker-compose.yml)
"${compose[@]}" config -q
data_mount=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' "$service")
test "$data_mount" = "$PWD/data"
test "$(docker exec "$service" printenv DB_PATH)" = /data/app.db
test -s data/app.db
df -h .
docker diff "$service"

image=$value
if [[ $mode == rollback ]]; then
  test -f ".image-deploy/$value/node-version"
  expected_node=$(cat ".image-deploy/$value/node-version")
  image="dibs-dev-rollback:$value"
else
  /usr/bin/time -p docker pull --platform linux/arm64 "$image"
fi

test "$(docker image inspect --format '{{.Architecture}}' "$image")" = arm64
image_id=$(docker image inspect --format '{{.Id}}' "$image")
previous_id=$(docker inspect --format '{{.Image}}' "$service")
previous_node=$(docker exec "$service" node --version)
if [[ $previous_id == "$image_id" ]]; then
  printf 'The requested image is already running.\n'
  check_dibs_container "$service" "$image_id" "$expected_node"
  exit
fi

receipt_dir=$(mktemp -d ".image-deploy/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
receipt=${receipt_dir##*/}
previous_tag="dibs-dev-rollback:$receipt"
docker image tag "$previous_id" "$previous_tag"
printf '%s\n' "$previous_node" > "$receipt_dir/node-version"
sqlite3 -cmd '.timeout 5000' data/app.db ".backup $receipt_dir/app.db"
test "$(sqlite3 "$receipt_dir/app.db" 'PRAGMA integrity_check;')" = ok
printf 'SQLite backup integrity: ok (%s/app.db)\n' "$receipt_dir"
printf 'Previous image: %s (%s)\n' "$previous_tag" "$previous_id"

start_image() {
  printf 'services:\n  sweatassistant-dev:\n    image: "%s"\n' "$1" > "$receipt_dir/compose-image.yml" || return
  "${compose[@]}" -f "$receipt_dir/compose-image.yml" config -q || return
  /usr/bin/time -p "${compose[@]}" -f "$receipt_dir/compose-image.yml" up -d --no-deps --no-build --pull never "$service"
}

public_health() {
  local status
  status=$(curl --silent --show-error --max-time 15 --output /dev/null --write-out '%{http_code}' https://dev.dibs.fit/api/health) || return
  printf 'Dev public health HTTP %s\n' "$status"
  [[ $status == 200 ]]
}

if start_image "$image" && check_dibs_container "$service" "$image_id" "$expected_node" && public_health; then
  docker ps --filter "name=^/$service$" --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Ports}}'
  printf 'Image: %s\nRollback receipt: %s\n' "$image" "$receipt"
else
  printf 'Dev verification failed. Reapplying the previous image using receipt %s.\n' "$receipt" >&2
  if start_image "$previous_tag" && check_dibs_container "$service" "$previous_id" "$previous_node" && public_health; then
    printf 'Previous image restored and verified.\n' >&2
  else
    printf 'Previous image could not be verified. Inspect dev and receipt %s.\n' "$receipt" >&2
  fi
  exit 1
fi
REMOTE
} | ssh -o BatchMode=yes oracle bash -s -- "$mode" "$value" "$expected_node"
