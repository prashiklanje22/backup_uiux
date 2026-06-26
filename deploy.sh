#!/bin/bash
# GFP deploy script — run by deploy_agent.py on the host
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=== GFP Deploy Started ==="
echo "Working directory: $SCRIPT_DIR"
echo ""

echo "--- Git Pull ---"
git pull
echo ""

echo "--- Docker Rebuild ---"
docker compose up -d --build
echo ""

echo "=== Deploy Complete ==="
