# 中国大陆部署指南

本指南的目标是让中国大陆常见固定宽带和移动网络能够直接打开、注册、登录并使用平台。网络运营商故障、用户 DNS 污染、终端安全软件或不可抗力不在任何单一系统可绝对保证的范围内，因此上线验收应以多运营商实际测试为准。

## 1. 准备资源

- 已实名认证的腾讯云或阿里云中国站账号。
- 中国大陆地域的 2 核 4GB 或更高 Linux 服务器，推荐 Ubuntu 24.04 LTS。
- 已实名认证且可备案的域名。
- 已完成 ICP 备案；按当地要求完成公安联网备案。
- 一个能稳定投递验证码的 SMTP 账号。
- 如需手机号登录：已审核通过的腾讯云短信应用、签名和模板。

如果没有已备案域名，不应把中国大陆服务器直接开放为正式网站。可以先在本地或内网完成验收。

## 2. 服务器安全组

只开放：

- TCP 22：仅管理员固定 IP，或者使用云厂商堡垒机。
- TCP 80：全网，用于 HTTPS 证书签发和跳转。
- TCP 443：全网，用于正式访问。

不要向公网开放 PostgreSQL 的 5432 端口，也不要开放应用内部 8080 端口。默认 Compose 仅把 8080 绑定到服务器本机回环地址。

## 3. 安装 Docker

按所选云厂商 Ubuntu 镜像文档安装 Docker Engine 与 Docker Compose 插件。安装后验证：

```bash
docker version
docker compose version
```

## 4. 上传代码和配置

把整个项目目录上传到服务器，例如 `/opt/mianji`。复制并编辑环境变量：

```bash
cd /opt/mianji
cp .env.example .env
chmod 600 .env
```

必须替换：

```dotenv
POSTGRES_PASSWORD=强随机密码
AUTH_SECRET=至少48位强随机字符串
APP_ORIGIN=https://sleep.example.cn
DOMAIN=sleep.example.cn
COOKIE_SECURE=true
AUTH_DEV_SHOW_CODE=false
```

生成随机值示例：

```bash
openssl rand -hex 24
openssl rand -base64 54
```

## 5. 配置域名

将正式域名的 A/AAAA 记录解析至服务器公网地址。确认备案主体、接入商和实际服务器一致。DNS 生效后再启动正式 HTTPS 服务。

## 6. 配置验证码

### 邮箱

填写 `SMTP_HOST`、`SMTP_PORT`、`SMTP_SECURE`、`SMTP_USER`、`SMTP_PASSWORD` 和 `SMTP_FROM`。在正式开放前测试发送至 QQ 邮箱、163 邮箱、企业邮箱和海外邮箱，并检查垃圾邮件目录。

### 手机号

腾讯云短信模板需要两个参数：验证码、有效分钟数。填写全部 `TENCENT_*` 变量。测试 `+86` 中国大陆号码；如果需要海外号码，还需在短信控制台开通相应国际地区并确认当地模板规则。

## 7. 启动

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose ps
curl -I https://sleep.example.cn
curl https://sleep.example.cn/healthz
```

Caddy 会自动申请和续期 HTTPS 证书。首次签发前需要确保 80/443 端口和域名解析正确。

## 8. 上线验收

至少完成以下测试：

1. 中国移动 4G/5G、联通 4G/5G、电信 4G/5G分别打开首页。
2. 主流家庭宽带打开首页和隐私政策。
3. QQ、163、企业邮箱能收到验证码。
4. `+86` 手机号能收到短信验证码。
5. 登录后创建草稿，刷新页面后数据仍在。
6. 上传五张华为截图，确认原图、OCR 原文和解析结果。
7. 邀请第二个账号，接受后验证查看和导出权限。
8. 导出 Excel、JSON、打印/PDF。
9. 执行一次备份，并在测试环境完成恢复演练。

## 9. 运维建议

- 每日数据库与图片增量备份，每周离线备份。
- 每月更新系统安全补丁和容器基础镜像。
- 通过云监控检查 CPU、内存、磁盘、HTTPS 和接口错误率。
- 日志中不要记录验证码、会话令牌、完整健康数据或上传图片内容。
- 正式运营前完成个人信息保护影响评估，并确认医疗健康敏感信息的单独同意文本。
