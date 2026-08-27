#!/usr/bin/env bash
set -euo pipefail
source_dir="${1:?用法：./scripts/restore.sh backups/时间目录}"
test -f "$source_dir/database.dump"
test -f "$source_dir/uploads.tar.gz"
docker compose stop app
docker compose exec -T db dropdb -U "${POSTGRES_USER:-mianji}" --if-exists --force "${POSTGRES_DB:-mianji}"
docker compose exec -T db createdb -U "${POSTGRES_USER:-mianji}" "${POSTGRES_DB:-mianji}"
cat "$source_dir/database.dump" | docker compose exec -T db pg_restore -U "${POSTGRES_USER:-mianji}" -d "${POSTGRES_DB:-mianji}" --no-owner
cat "$source_dir/uploads.tar.gz" | docker compose run --rm -T --no-deps app sh -c 'find /data/uploads -mindepth 1 -delete && tar -xzf - -C /data/uploads'
docker compose start app
echo "恢复完成"
