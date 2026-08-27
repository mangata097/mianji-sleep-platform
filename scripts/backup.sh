#!/usr/bin/env bash
set -euo pipefail
stamp="$(date +%Y%m%d-%H%M%S)"
target="${1:-./backups/$stamp}"
mkdir -p "$target"
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-mianji}" -d "${POSTGRES_DB:-mianji}" -Fc > "$target/database.dump"
docker compose run --rm -T --no-deps app tar -czf - -C /data/uploads . > "$target/uploads.tar.gz"
cp .env "$target/env.backup"
chmod 600 "$target/env.backup"
echo "备份完成：$target"
