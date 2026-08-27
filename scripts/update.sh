#!/usr/bin/env bash
set -euo pipefail
./scripts/preflight.sh
./scripts/backup.sh
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose ps
echo "更新完成；旧数据卷未被删除。"
