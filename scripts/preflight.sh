#!/usr/bin/env bash
set -euo pipefail
test -f .env || { echo "缺少 .env，请先复制 .env.example" >&2; exit 1; }
set -a
# shellcheck disable=SC1091
source .env
set +a
test "${#POSTGRES_PASSWORD}" -ge 24 || { echo "POSTGRES_PASSWORD 至少需要 24 位" >&2; exit 1; }
test "${#AUTH_SECRET}" -ge 48 || { echo "AUTH_SECRET 至少需要 48 位" >&2; exit 1; }
test "$POSTGRES_PASSWORD" != "请替换为至少24位随机密码" || { echo "请替换示例数据库密码" >&2; exit 1; }
test "$AUTH_SECRET" != "请替换为至少48位随机字符串" || { echo "请替换示例认证密钥" >&2; exit 1; }
if [[ "${APP_ORIGIN:-}" == https://* ]]; then
  test "${AUTH_DEV_SHOW_CODE:-true}" = "false" || { echo "正式环境必须设置 AUTH_DEV_SHOW_CODE=false" >&2; exit 1; }
  test "${COOKIE_SECURE:-false}" = "true" || { echo "正式环境必须设置 COOKIE_SECURE=true" >&2; exit 1; }
  test -n "${DOMAIN:-}" && test "${DOMAIN:-}" != "localhost" || { echo "正式环境必须设置 DOMAIN" >&2; exit 1; }
fi
if [[ "${AUTH_DEV_SHOW_CODE:-true}" = "false" ]]; then
  email_ready=false
  phone_ready=false
  test -n "${SMTP_HOST:-}" && test -n "${SMTP_USER:-}" && test -n "${SMTP_PASSWORD:-}" && email_ready=true
  test -n "${TENCENT_SECRET_ID:-}" && test -n "${TENCENT_SECRET_KEY:-}" && test -n "${TENCENT_SMS_APP_ID:-}" && test -n "${TENCENT_SMS_SIGN_NAME:-}" && test -n "${TENCENT_SMS_TEMPLATE_ID:-}" && phone_ready=true
  $email_ready || $phone_ready || { echo "正式环境至少需要配置一个验证码渠道" >&2; exit 1; }
fi
docker compose config >/dev/null
echo "部署前检查通过"
