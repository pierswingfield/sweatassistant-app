#!/usr/bin/env bash
#
# Dibs: deploy to the oracle VM (C7-8).
#
# All environments live on `oracle`:
#
#   dev twin  ~/services/sweatassistant-dev/   compose: docker-compose.yml        dev.dibs.fit  (default)
#   prod      ~/services/sweatassistant/       compose: docker-compose.prod.yml   app.dibs.fit
#   experiment ~/services/sweatassistant-experiment/ compose: docker-compose.experiment.yml  experiment.dibs.fit
#             (throwaway twin for trying a branch; Piers-only Access; its DB is a copy, never prod's)
#
# The flow is what was done by hand: rsync the tree, then
# `docker compose up -d --build` on the host. Nothing here writes .env or
# data/ (secrets and the SQLite database live only on the host).
#
# Prod is never the default. It needs --prod AND a typed confirmation, and it
# refuses to run without a terminal.
#
# Usage:
#   ./deploy.sh                 deploy to the dev twin
#   ./deploy.sh --print         show every command, run nothing (no ssh at all)
#   ./deploy.sh --prod          deploy to prod (asks you to type "deploy prod")
#   ./deploy.sh --experiment    deploy the working tree (any branch/worktree) to the experiment twin
#
# Env: DEPLOY_HOST (default oracle), DEPLOY_DOCKER (default "docker"; set to
# "sudo docker" if the login user is not in the docker group).
set -euo pipefail

HOST="${DEPLOY_HOST:-oracle}"
DOCKER="${DEPLOY_DOCKER:-docker}"
TARGET=dev
PRINT=0

for arg in "$@"; do
  case "$arg" in
    --prod)  TARGET=prod ;;
    --dev)   TARGET=dev ;;
    --experiment) TARGET=experiment ;;
    --print) PRINT=1 ;;
    -h|--help) sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown argument: $arg (try --help)" >&2; exit 2 ;;
  esac
done

if [ "$TARGET" = prod ]; then
  REMOTE_DIR='~/services/sweatassistant'
  COMPOSE_FILE='docker-compose.prod.yml'
  CONTAINER='sweatassistant'
  HEALTH_URL='https://app.dibs.fit/api/health'
elif [ "$TARGET" = experiment ]; then
  REMOTE_DIR='~/services/sweatassistant-experiment'
  COMPOSE_FILE='docker-compose.experiment.yml'
  CONTAINER='sweatassistant-experiment'
  HEALTH_URL='https://experiment.dibs.fit/api/health'
else
  REMOTE_DIR='~/services/sweatassistant-dev'
  COMPOSE_FILE='docker-compose.yml'
  CONTAINER='sweatassistant-dev'
  HEALTH_URL='https://dev.dibs.fit/api/health'
fi

# Always excluded: secrets, the database volume, build output, dependencies, VCS.
EXCLUDES=(--exclude .env --exclude '.env.*' --exclude data/ --exclude node_modules
          --exclude client/node_modules --exclude server/node_modules
          --exclude client/dist/ --exclude server/public/ --exclude .git --exclude .git/ --exclude .claude/ --exclude scratch/
          --exclude .DS_Store --exclude '*.db' --exclude '*.db-shm' --exclude '*.db-wal')
# docker-compose.yml is the DEV twin's (container sweatassistant-dev, bound to the tailnet
# address); prod runs docker-compose.prod.yml (container sweatassistant, no published port).
# Each target ships only its own file so one can never overwrite the other.
case "$TARGET" in
  prod)       EXCLUDES+=(--exclude docker-compose.yml --exclude docker-compose.experiment.yml) ;;
  experiment) EXCLUDES+=(--exclude docker-compose.yml --exclude docker-compose.prod.yml) ;;
  *)          EXCLUDES+=(--exclude docker-compose.prod.yml --exclude docker-compose.experiment.yml) ;;
esac

RSYNC=(rsync -az "${EXCLUDES[@]}" ./ "$HOST:$REMOTE_DIR/")
REMOTE_UP="cd $REMOTE_DIR && $DOCKER compose -f $COMPOSE_FILE up -d --build && $DOCKER compose -f $COMPOSE_FILE ps"
REMOTE_PREFLIGHT="set -e; cd $REMOTE_DIR; $DOCKER compose -f $COMPOSE_FILE config -q; echo '--- writable-layer diff before recreate ---'; $DOCKER diff $CONTAINER || true; echo '--- filesystem capacity before build ---'; df -h /"
REMOTE_VERIFY="$DOCKER exec $CONTAINER node --version | grep -Fx 'v22.23.4'"

run() { if [ "$PRINT" = 1 ]; then printf '  %q' "$@"; printf '\n'; else "$@"; fi; }

cd "$(dirname "$0")"
[ -f docker-compose.yml ] && [ -d server ] || { echo "Run from the App/ directory (docker-compose.yml + server/ not found)." >&2; exit 1; }

echo "=== Deploy target: $TARGET ($HOST:$REMOTE_DIR) ==="
[ "$PRINT" = 1 ] && echo "(--print: nothing will be executed)"

if [ "$TARGET" = prod ] && [ "$PRINT" = 0 ]; then
  if [ ! -t 0 ]; then echo "Refusing to deploy prod without an interactive terminal." >&2; exit 1; fi
  echo "This rebuilds the LIVE service at app.dibs.fit."
  read -r -p 'Type "deploy prod" to continue: ' answer
  [ "$answer" = "deploy prod" ] || { echo "Aborted."; exit 1; }
fi

echo "[0/4] remote preflight (compose, writable layer, disk)"
run ssh "$HOST" "$REMOTE_PREFLIGHT"
echo "[1/4] rsync"
run "${RSYNC[@]}"
echo "[2/4] docker compose up -d --build"
run ssh "$HOST" "$REMOTE_UP"
echo "[3/4] verify patched runtime"
run ssh "$HOST" "$REMOTE_VERIFY"

# Record what was shipped so `ship-status` and humans can tell what a host runs.
# Written last, so it only ever names a deploy that built and passed the runtime check.
# The file holds the bare full SHA (a dirty tree is warned about, not encoded in the file).
COMMIT="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
if [ -n "$(git status --porcelain --untracked-files=no 2>/dev/null)" ]; then
  echo "Warning: working tree has uncommitted changes; DEPLOYED_COMMIT records $COMMIT but the deploy differs from it." >&2
fi
echo "[4/4] write DEPLOYED_COMMIT ($COMMIT)"
run ssh "$HOST" "echo $COMMIT > $REMOTE_DIR/DEPLOYED_COMMIT"

echo "Done. Verify:  curl -s $HEALTH_URL"
echo "Also check the registry (~/.claude/skills/selfhost-deploy/references/registry.md) if ports or names changed."
