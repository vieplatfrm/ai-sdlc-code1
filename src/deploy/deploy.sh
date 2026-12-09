#!/bin/sh
# Deploy the checked-out commit to the demo host (PBI #62, T-06).
# Usage: sh src/deploy/deploy.sh
# Exit 0 when all services run and app is healthy. Exit not 0 at the first failed step.
set -eu

# Go to the repo root, so the Compose path is the same from any folder (REQ-03).
cd "$(dirname "$0")/../.."

# Stop on changes that are not committed, so the image tag is true (REQ-05, TH-23).
if [ -n "$(git status --porcelain)" ]; then
  echo "error: the work tree has changes that are not committed. Commit or discard them." >&2
  exit 1
fi

SHOPLITE_COMMIT=$(git rev-parse --short HEAD)
export SHOPLITE_COMMIT
echo "commit $SHOPLITE_COMMIT"

# The host file is optional (REQ-07). "$@" holds the extra Compose arguments.
ENV_FILE="$HOME/.config/shoplite/demo.env"
if [ -f "$ENV_FILE" ]; then
  set -- --env-file "$ENV_FILE"
else
  echo "note: $ENV_FILE not found. Deploy with the default values."
  set --
fi

# A failed command stops the script (set -e), so no later step runs (REQ-03).
docker compose -p shoplite -f src/deploy/compose.yaml "$@" build
# Compose exits not 0 when app is not healthy at 120 s (REQ-04).
docker compose -p shoplite -f src/deploy/compose.yaml "$@" up -d --wait --wait-timeout 120
# Existing products stay (REQ-06).
docker compose -p shoplite -f src/deploy/compose.yaml "$@" exec -T app node src/db/seed.js --if-empty

echo "deployed $SHOPLITE_COMMIT"
