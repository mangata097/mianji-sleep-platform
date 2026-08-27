# 接口摘要

所有业务接口同源使用 JSON；登录会话存放在 HttpOnly Cookie 中。

## 认证

- `GET /api/auth/capabilities`：可用登录渠道。
- `POST /api/auth/request-code`：发送邮箱或手机号验证码。
- `POST /api/auth/verify-code`：验证并登录；首次使用自动注册。
- `GET /api/auth/me`：当前用户。
- `POST /api/auth/logout`：退出登录。

## 日志和 OCR

- `GET /api/bootstrap`：成员、标签和共享空间。
- `GET /api/logs?subjectId=`：本人或已获授权成员的日志。
- `PUT /api/logs/:date`：保存草稿或完成日志。
- `POST /api/uploads/ocr`：上传最多五张图片并执行离线 OCR。
- `GET /api/uploads/:id/file`：鉴权下载原图。

## 邀请与标签

- `POST /api/invitations`：生成绑定邮箱或手机号的邀请。
- `POST /api/invitations/accept`：受邀账号接受邀请。
- `DELETE /api/memberships/:spaceId`：成员退出空间。
- `DELETE /api/members/:memberId`：所有者撤销成员授权。
- `POST /api/tags`、`DELETE /api/tags/:id`：管理睡眠环境标签。

## 数据权利

- `GET /api/export.xlsx?subjectId=`：Excel 完整导出。
- `GET /api/export.json?subjectId=`：原始 JSON 导出。
- `DELETE /api/account`：永久删除本人账号与全部数据。

详细字段结构以 `apps/web/src/model.ts` 和 `database/001_init.sql` 为准。
