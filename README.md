# 眠迹：睡眠日志平台

一个可自行部署、适合手机使用的多人睡眠日志平台。它包含独立账号、华为截图中文 OCR、自动草稿、长期趋势、成员邀请、Excel/JSON/PDF 导出和完整备份能力。

## 主要能力

- 邮箱验证码登录；可配置腾讯云短信后启用国际手机号验证码登录。
- 每位用户拥有独立空间，账号和日志完全隔离。
- 成员接受一次邀请后，空间所有者可以持续查看和导出其日志，直到任一方撤销授权。
- 日志修改后约 1.4 秒自动保存；支持草稿、分板块保存、已完成和再次编辑。
- 服务器本地 Tesseract 中文 OCR，不依赖浏览器外部脚本或第三方识别接口。
- PostgreSQL 保存结构化数据，持久卷保存华为原始图片。
- 支持完整 Excel、原始 JSON 和浏览器打印/PDF 导出。
- 支持账号数据删除、审计事件、HTTPS、验证码限流、HttpOnly 会话。
- 数据库迁移、版本升级、备份和恢复均不覆盖已有日志。

## 目录说明

```text
apps/web/                 React 手机端前端
apps/api/                 Node.js 后端、认证、OCR、导出和权限控制
database/                 PostgreSQL 数据库迁移脚本
deploy/                   HTTPS 反向代理配置
docs/                     部署、安全、数据和接口说明
scripts/backup.sh         数据库与图片备份
scripts/restore.sh        数据库与图片恢复
docker-compose.yml        应用与 PostgreSQL
docker-compose.prod.yml   正式域名与 HTTPS
Dockerfile                一体化生产镜像
.env.example              完整环境变量模板
```

## 最快启动方式

要求：64 位 Linux/Windows/macOS、Docker 24+、Docker Compose v2，至少 2 核 CPU、4GB 内存和 20GB 磁盘。OCR 建议 4GB 以上内存。

1. 复制环境变量：

   ```bash
   cp .env.example .env
   ```

2. 至少修改以下三项：

   ```dotenv
   POSTGRES_PASSWORD=一个至少24位的随机密码
   AUTH_SECRET=一个至少48位的随机字符串
   APP_ORIGIN=http://localhost:8080
   ```

3. 本地启动：

   ```bash
   docker compose up -d --build
   ```

4. 打开 `http://localhost:8080`。初次验收时 `.env` 中 `AUTH_DEV_SHOW_CODE=true`，验证码会显示在登录页面。

5. 查看运行状态：

   ```bash
   docker compose ps
   curl http://localhost:8080/healthz
   ```

部署或更新前可以先执行 `./scripts/preflight.sh` 检查关键配置。

## 正式部署前必须完成

1. 将 `AUTH_DEV_SHOW_CODE` 改为 `false`。
2. 设置正式 `APP_ORIGIN=https://你的域名`、`DOMAIN=你的域名`、`COOKIE_SECURE=true`。
3. 配置 SMTP，或者配置腾讯云短信；建议两个渠道均配置。
4. 为中国大陆服务器完成域名实名认证和 ICP 备案。
5. 启动 HTTPS 版本：

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
   ```

6. 分别使用中国移动、中国联通、中国电信网络验证首页、验证码、登录、上传和导出。

完整步骤见 [docs/CHINA_DEPLOYMENT.md](docs/CHINA_DEPLOYMENT.md)。

## 邮箱验证码

在 `.env` 中填写 SMTP 参数。可使用运营主体自己的企业邮箱、腾讯企业邮、阿里企业邮或其他能稳定投递到目标邮箱的 SMTP 服务。

```dotenv
SMTP_HOST=smtp.example.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=no-reply@example.com
SMTP_PASSWORD=SMTP专用密码
SMTP_FROM=眠迹 <no-reply@example.com>
```

## 手机号验证码

创建腾讯云短信应用、签名和正文模板。模板应包含两个变量，依次为验证码和有效分钟数，例如：

```text
您的登录验证码为{1}，{2}分钟内有效，请勿泄露。
```

随后填写 `.env` 中全部 `TENCENT_*` 参数。前端要求号码使用 E.164 国际格式，例如 `+8613812345678`。

## 备份、恢复与升级

执行备份：

```bash
chmod +x scripts/*.sh
./scripts/backup.sh
```

备份目录同时包含 PostgreSQL 完整转储、原始图片和部署环境变量副本。请将备份加密后复制到另一台设备或对象存储。

恢复数据：

```bash
./scripts/restore.sh backups/20260827-230000
```

升级代码时不要删除 Docker 卷：

```bash
./scripts/backup.sh
docker compose up -d --build

# 或在正式服务器使用一体化更新脚本
./scripts/update.sh
```

应用启动时会按文件名顺序执行尚未应用的 `database/*.sql` 迁移。新增字段应新建下一序号脚本，禁止直接重写已发布迁移。

## 源码运行

要求 Node.js 22+ 和 pnpm 11：

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```

本地源码调试仍需 PostgreSQL。建议先运行 `docker compose up -d db`，然后将 `.env` 中数据库主机改为 `localhost`，分别启动 API 和前端。

## 数据与医学声明

本平台处理睡眠和健康敏感信息。正式运营前必须填写真实运营主体、联系方式、数据保存地点和投诉渠道，完成隐私政策与单独同意流程的法律审核。

本平台用于个人记录和长期趋势观察，不提供医学诊断或治疗建议。消费级设备与 OCR 识别可能存在误差，识别结果必须由用户复核。

