import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { config, CONSENT_VERSION } from './config.js';
import { pool, query, withTransaction } from './db.js';
import { hmac, normalizeTarget, randomCode, randomToken, requesterHash, sha256 } from './security.js';
import type { AuthenticatedRequest, Channel, SessionUser } from './types.js';

const SESSION_COOKIE = 'mianji_session';

function cookieOptions() {
  return {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'lax' as const,
    maxAge: config.SESSION_DAYS * 86400 * 1000,
    path: '/'
  };
}

async function sendEmailCode(target: string, code: string) {
  if (!config.SMTP_HOST || !config.SMTP_USER || !config.SMTP_PASSWORD) {
    if (config.AUTH_DEV_SHOW_CODE) return;
    throw new Error('邮箱验证码服务尚未配置');
  }
  const transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD }
  });
  await transporter.sendMail({
    from: config.SMTP_FROM,
    to: target,
    subject: `【${config.PUBLIC_SITE_NAME}】登录验证码`,
    text: `你的验证码是 ${code}，${config.OTP_TTL_MINUTES} 分钟内有效。请勿转发给他人。`,
    html: `<div style="font-family:system-ui;padding:24px"><h2>${config.PUBLIC_SITE_NAME}</h2><p>你的登录验证码：</p><p style="font-size:32px;letter-spacing:8px;font-weight:700">${code}</p><p>${config.OTP_TTL_MINUTES} 分钟内有效，请勿转发给他人。</p></div>`
  });
}

async function sendPhoneCode(target: string, code: string) {
  if (!config.TENCENT_SECRET_ID || !config.TENCENT_SECRET_KEY || !config.TENCENT_SMS_APP_ID || !config.TENCENT_SMS_SIGN_NAME || !config.TENCENT_SMS_TEMPLATE_ID) {
    if (config.AUTH_DEV_SHOW_CODE) return;
    throw new Error('手机号验证码服务尚未配置');
  }
  const sdk: any = await import('tencentcloud-sdk-nodejs-sms');
  const SmsClient = (sdk.default || sdk).sms.v20210111.Client;
  const client = new SmsClient({
    credential: { secretId: config.TENCENT_SECRET_ID, secretKey: config.TENCENT_SECRET_KEY },
    region: config.TENCENT_SMS_REGION,
    profile: { httpProfile: { endpoint: 'sms.tencentcloudapi.com' } }
  });
  const result = await client.SendSms({
    PhoneNumberSet: [target],
    SmsSdkAppId: config.TENCENT_SMS_APP_ID,
    SignName: config.TENCENT_SMS_SIGN_NAME,
    TemplateId: config.TENCENT_SMS_TEMPLATE_ID,
    TemplateParamSet: [code, String(config.OTP_TTL_MINUTES)]
  });
  const status = result?.SendStatusSet?.[0];
  if (!status || status.Code !== 'Ok') throw new Error(status?.Message || '短信发送失败');
}

async function issueSession(res: Response, req: Request, userId: string) {
  const token = randomToken(36);
  const expires = new Date(Date.now() + config.SESSION_DAYS * 86400 * 1000);
  await query(
    `INSERT INTO sessions(token_hash,user_id,expires_at,user_agent,requester_hash) VALUES($1,$2,$3,$4,$5)`,
    [sha256(token), userId, expires, req.get('user-agent') || null, requesterHash(req)]
  );
  res.cookie(SESSION_COOKIE, token, cookieOptions());
}

export async function authMiddleware(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next();
  const result = await query<{ id: string; display_name: string; channel: Channel | null; target: string | null }>(
    `SELECT u.id,u.display_name,i.channel,i.target
     FROM sessions s JOIN users u ON u.id=s.user_id
     LEFT JOIN identities i ON i.user_id=u.id
     WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active'`,
    [sha256(token)]
  );
  if (!result.rowCount) return next();
  const first = result.rows[0];
  req.user = {
    id: first.id,
    displayName: first.display_name,
    identities: result.rows.filter((row) => row.channel && row.target).map((row) => ({ channel: row.channel!, target: row.target! }))
  };
  void query(`UPDATE sessions SET last_seen_at=now() WHERE token_hash=$1`, [sha256(token)]);
  next();
}

export function requireUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: '请先登录' });
  next();
}

async function createUser(channel: Channel, target: string, displayName: string) {
  return withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${channel}:${target}`]);
    const existing = await client.query<{ user_id: string }>(`SELECT user_id FROM identities WHERE channel=$1 AND target=$2`, [channel, target]);
    if (existing.rowCount) return existing.rows[0].user_id;
    const user = await client.query<{ id: string }>(
      `INSERT INTO users(display_name,consent_version,consented_at) VALUES($1,$2,now()) RETURNING id`,
      [displayName.trim().slice(0, 40) || (channel === 'email' ? target.split('@')[0] : '新用户'), CONSENT_VERSION]
    );
    const userId = user.rows[0].id;
    await client.query(`INSERT INTO identities(user_id,channel,target,verified_at) VALUES($1,$2,$3,now())`, [userId, channel, target]);
    const space = await client.query<{ id: string }>(`INSERT INTO spaces(owner_user_id,name) VALUES($1,$2) RETURNING id`, [userId, `${displayName.trim().slice(0, 30) || '我的'}的空间`]);
    await client.query(`INSERT INTO memberships(space_id,user_id,role,status,accepted_at) VALUES($1,$2,'owner','accepted',now())`, [space.rows[0].id, userId]);
    for (const label of ['日常寝具', '环境温度适中', '黑暗环境', '宠物', '酒店']) {
      await client.query(`INSERT INTO environment_tags(user_id,label) VALUES($1,$2) ON CONFLICT DO NOTHING`, [userId, label]);
    }
    await client.query(`INSERT INTO audit_events(actor_user_id,event_type,subject_user_id) VALUES($1,'account.created',$1)`, [userId]);
    return userId;
  });
}

export const authRouter = Router();

authRouter.get('/capabilities', (_req, res) => {
  res.json({
    emailEnabled: Boolean(config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASSWORD) || config.AUTH_DEV_SHOW_CODE,
    phoneEnabled: Boolean(config.TENCENT_SECRET_ID && config.TENCENT_SECRET_KEY && config.TENCENT_SMS_APP_ID && config.TENCENT_SMS_SIGN_NAME && config.TENCENT_SMS_TEMPLATE_ID) || config.AUTH_DEV_SHOW_CODE,
    devCodeVisible: config.AUTH_DEV_SHOW_CODE,
    consentVersion: CONSENT_VERSION
  });
});

authRouter.post('/request-code', async (req, res) => {
  const parsed = z.object({ channel: z.enum(['email', 'phone']), target: z.string(), consent: z.literal(true) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: '请填写账号并同意隐私政策' });
  let target: string;
  try { target = normalizeTarget(parsed.data.channel, parsed.data.target); } catch (error) { return res.status(400).json({ error: (error as Error).message }); }
  const requestHash = requesterHash(req);
  const recentTarget = await query<{ count: string }>(`SELECT count(*)::text AS count FROM otp_challenges WHERE channel=$1 AND target=$2 AND created_at>now()-interval '1 minute'`, [parsed.data.channel, target]);
  const recentRequester = await query<{ count: string }>(`SELECT count(*)::text AS count FROM otp_challenges WHERE requester_hash=$1 AND created_at>now()-interval '1 hour'`, [requestHash]);
  if (Number(recentTarget.rows[0].count) > 0) return res.status(429).json({ error: '请等待 60 秒后重试' });
  if (Number(recentRequester.rows[0].count) >= 10) return res.status(429).json({ error: '请求过于频繁，请稍后再试' });
  const id = crypto.randomUUID();
  const code = randomCode();
  const expires = new Date(Date.now() + config.OTP_TTL_MINUTES * 60000);
  await query(`INSERT INTO otp_challenges(id,channel,target,code_hash,expires_at,requester_hash) VALUES($1,$2,$3,$4,$5,$6)`, [id, parsed.data.channel, target, hmac(`${id}:${code}`), expires, requestHash]);
  try {
    if (parsed.data.channel === 'email') await sendEmailCode(target, code); else await sendPhoneCode(target, code);
  } catch (error) {
    await query(`UPDATE otp_challenges SET consumed_at=now() WHERE id=$1`, [id]);
    return res.status(503).json({ error: (error as Error).message });
  }
  res.json({ challengeId: id, expiresAt: expires.toISOString(), ...(config.AUTH_DEV_SHOW_CODE ? { devCode: code } : {}) });
});

authRouter.post('/verify-code', async (req, res) => {
  const parsed = z.object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/), displayName: z.string().max(40).default('') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: '验证码格式无效' });
  const result = await query<{ id: string; channel: Channel; target: string; code_hash: string; attempts: number }>(
    `SELECT id,channel,target,code_hash,attempts FROM otp_challenges WHERE id=$1 AND consumed_at IS NULL AND expires_at>now()`, [parsed.data.challengeId]
  );
  if (!result.rowCount) return res.status(400).json({ error: '验证码已过期，请重新获取' });
  const challenge = result.rows[0];
  if (challenge.attempts >= 5) return res.status(429).json({ error: '错误次数过多，请重新获取验证码' });
  if (!crypto.timingSafeEqual(Buffer.from(challenge.code_hash), Buffer.from(hmac(`${challenge.id}:${parsed.data.code}`)))) {
    await query(`UPDATE otp_challenges SET attempts=attempts+1 WHERE id=$1`, [challenge.id]);
    return res.status(400).json({ error: '验证码不正确' });
  }
  await query(`UPDATE otp_challenges SET consumed_at=now() WHERE id=$1`, [challenge.id]);
  const existing = await query<{ user_id: string }>(`SELECT user_id FROM identities WHERE channel=$1 AND target=$2`, [challenge.channel, challenge.target]);
  const userId = existing.rowCount ? existing.rows[0].user_id : await createUser(challenge.channel, challenge.target, parsed.data.displayName);
  await issueSession(res, req, userId);
  res.json({ ok: true });
});

authRouter.post('/logout', async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) await query(`DELETE FROM sessions WHERE token_hash=$1`, [sha256(token)]);
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: 0 });
  res.json({ ok: true });
});

authRouter.get('/me', requireUser, (req: AuthenticatedRequest, res) => res.json({ user: req.user }));

export async function cleanupExpiredAuth() {
  await pool.query(`DELETE FROM sessions WHERE expires_at<now(); DELETE FROM otp_challenges WHERE created_at<now()-interval '2 days';`);
}
