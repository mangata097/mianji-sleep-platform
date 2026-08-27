import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type Response } from 'express';
import ExcelJS from 'exceljs';
import multer from 'multer';
import { z } from 'zod';
import { audit, canReadSubject, homeSpaceId, readableMembers } from './access.js';
import { config } from './config.js';
import { query, withTransaction } from './db.js';
import { inferHuaweiKind, parseHuawei } from './huawei-parser.js';
import { recognizeImage } from './ocr.js';
import { normalizeTarget, randomToken, safeName, sha256 } from './security.js';
import type { AuthenticatedRequest, LogPayload } from './types.js';

export const apiRouter = Router();
const tmpDir = path.join(config.UPLOAD_DIR, '.tmp');

export async function ensureUploadDirectories() {
  await fs.mkdir(tmpDir, { recursive: true });
}

async function hasValidImageSignature(file: Express.Multer.File) {
  const handle = await fs.open(file.path, 'r');
  try {
    const header = Buffer.alloc(12);
    await handle.read(header, 0, header.length, 0);
    if (file.mimetype === 'image/jpeg') return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    if (file.mimetype === 'image/png') return header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (file.mimetype === 'image/webp') return header.subarray(0, 4).toString() === 'RIFF' && header.subarray(8, 12).toString() === 'WEBP';
    return false;
  } finally { await handle.close(); }
}

const upload = multer({
  dest: tmpDir,
  limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, callback) => callback(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype))
});

function logCompletion(payload: LogPayload) {
  const required = [
    payload.sleep?.score, payload.sleep?.durationMin, payload.sleep?.deepRatio,
    payload.morning?.wakeMethod, payload.morning?.refreshed, payload.morning?.mental,
    payload.daytime?.waterMl, payload.daytime?.mood, payload.daytime?.daytimeSleepiness,
    payload.bedtime?.sleepiness, payload.bedtime?.satiety, payload.bedtime?.lightsOffTime
  ];
  return Math.round(required.filter((value) => value !== '' && value !== null && value !== undefined).length / required.length * 100);
}

function normalizePayload(input: unknown): LogPayload {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('日志内容无效');
  if (JSON.stringify(input).length > 500_000) throw new Error('日志内容过大');
  const payload = structuredClone(input) as LogPayload;
  payload.sleep = payload.sleep || {};
  payload.morning = payload.morning || {};
  payload.daytime = payload.daytime || {};
  payload.bedtime = payload.bedtime || {};
  payload.journal = payload.journal || {};
  const first4Raw = payload.sleep.first4hDeepMin;
  const first4 = Number(first4Raw || 0);
  const totalDeep = Number(payload.sleep.deepMin || 0);
  if (first4Raw !== '' && first4Raw !== null && first4Raw !== undefined && first4 >= 0 && totalDeep > 0) payload.sleep.first4hDeepRatio = Math.round(first4 / totalDeep * 1000) / 10;
  return payload;
}

async function sendXlsx(res: Response, subjectId: string, displayName: string) {
  const [logs, uploads] = await Promise.all([
    query<{ log_date: string; status: string; completion_percent: number; payload_json: LogPayload; created_at: Date; updated_at: Date }>(`SELECT log_date::text,status,completion_percent,payload_json,created_at,updated_at FROM daily_logs WHERE subject_user_id=$1 ORDER BY log_date`, [subjectId]),
    query<{ log_date: string; kind: string; original_name: string; size_bytes: string; ocr_text: string; parsed_json: Record<string, unknown>; created_at: Date }>(`SELECT log_date::text,kind,original_name,size_bytes,ocr_text,parsed_json,created_at FROM uploads WHERE subject_user_id=$1 ORDER BY log_date,created_at`, [subjectId])
  ]);
  const book = new ExcelJS.Workbook();
  book.creator = '眠迹';
  const sheet = book.addWorksheet('每日日志');
  sheet.columns = [
    { header: '日期', key: 'date', width: 14 }, { header: '状态', key: 'status', width: 12 }, { header: '完成度', key: 'completion', width: 12 },
    { header: '睡眠得分', key: 'score', width: 12 }, { header: '睡眠时长(min)', key: 'duration', width: 16 }, { header: '深睡比例(%)', key: 'deep', width: 15 },
    { header: '浅睡比例(%)', key: 'light', width: 15 }, { header: 'REM比例(%)', key: 'rem', width: 14 }, { header: '清醒次数', key: 'awake', width: 12 },
    { header: '深睡连续性', key: 'continuity', width: 14 }, { header: '呼吸质量', key: 'breathing', width: 12 }, { header: '静息心率', key: 'rhr', width: 12 },
    { header: 'HRV(ms)', key: 'hrv', width: 12 }, { header: '压力均值', key: 'stress', width: 12 }, { header: '最长深睡块(min)', key: 'longest', width: 18 },
    { header: '前4h深睡比例(%)', key: 'first4', width: 19 }, { header: '解乏感', key: 'refreshed', width: 10 }, { header: '白天睡意', key: 'sleepiness', width: 12 },
    { header: '原始JSON', key: 'json', width: 70 }, { header: '更新时间', key: 'updated', width: 24 }
  ];
  for (const row of logs.rows) {
    const p = row.payload_json || {};
    sheet.addRow({ date: row.log_date, status: row.status === 'completed' ? '已完成' : '草稿', completion: `${row.completion_percent}%`, score: p.sleep?.score, duration: p.sleep?.durationMin, deep: p.sleep?.deepRatio, light: p.sleep?.lightRatio, rem: p.sleep?.remRatio, awake: p.sleep?.awakeCount, continuity: p.sleep?.deepContinuity, breathing: p.sleep?.breathingQuality, rhr: p.sleep?.restingHeartRate, hrv: p.sleep?.hrv, stress: p.daytime?.stressAverage ?? p.sleep?.stressAverage, longest: p.sleep?.longestDeepBlockMin, first4: p.sleep?.first4hDeepRatio, refreshed: p.morning?.refreshed, sleepiness: p.daytime?.daytimeSleepiness, json: JSON.stringify(p).slice(0, 32000), updated: row.updated_at.toISOString() });
  }
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  const source = book.addWorksheet('OCR原始数据');
  source.columns = [{ header: '日期', key: 'date', width: 14 }, { header: '类型', key: 'kind', width: 12 }, { header: '文件名', key: 'name', width: 30 }, { header: '字节数', key: 'size', width: 14 }, { header: 'OCR原文', key: 'ocr', width: 80 }, { header: '解析JSON', key: 'parsed', width: 70 }, { header: '上传时间', key: 'created', width: 24 }];
  uploads.rows.forEach((row) => source.addRow({ date: row.log_date, kind: row.kind, name: row.original_name, size: row.size_bytes, ocr: row.ocr_text.slice(0, 32000), parsed: JSON.stringify(row.parsed_json).slice(0, 32000), created: row.created_at.toISOString() }));
  source.getRow(1).font = { bold: true };
  const bytes = await book.xlsx.writeBuffer();
  const filename = encodeURIComponent(`眠迹_${safeName(displayName)}_全部原始数据.xlsx`);
  res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('content-disposition', `attachment; filename*=UTF-8''${filename}`);
  res.end(Buffer.from(bytes));
}

apiRouter.get('/bootstrap', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const [members, tags, joined, invitations] = await Promise.all([
    readableMembers(userId),
    query<{ id: string; label: string }>(`SELECT id,label FROM environment_tags WHERE user_id=$1 ORDER BY created_at`, [userId]),
    query<{ id: string; name: string; owner_name: string }>(`SELECT s.id,s.name,u.display_name AS owner_name FROM memberships m JOIN spaces s ON s.id=m.space_id JOIN users u ON u.id=s.owner_user_id WHERE m.user_id=$1 AND m.status='accepted' AND s.owner_user_id<>$1`, [userId]),
    query<{ id: string; channel: string; target: string; status: string; expires_at: Date }>(`SELECT id,channel,target,status,expires_at FROM invitations WHERE inviter_user_id=$1 ORDER BY created_at DESC LIMIT 30`, [userId])
  ]);
  res.json({ user: req.user, members, tags: tags.rows, joinedSpaces: joined.rows.map((r) => ({ id: r.id, name: r.name, ownerName: r.owner_name })), invitations: invitations.rows });
});

apiRouter.get('/logs', async (req: AuthenticatedRequest, res) => {
  const subjectId = String(req.query.subjectId || req.user!.id);
  if (!(await canReadSubject(req.user!.id, subjectId))) return res.status(403).json({ error: '没有查看该成员数据的权限' });
  const result = await query(`SELECT id,log_date::text AS "logDate",status,completion_percent AS "completionPercent",payload_json AS payload,created_at AS "createdAt",updated_at AS "updatedAt" FROM daily_logs WHERE subject_user_id=$1 ORDER BY log_date DESC LIMIT 730`, [subjectId]);
  res.json({ logs: result.rows });
});

apiRouter.put('/logs/:date', async (req: AuthenticatedRequest, res) => {
  const date = String(req.params.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: '日期无效' });
  const parsed = z.object({ status: z.enum(['draft', 'completed']).default('draft'), payload: z.unknown() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: '日志格式无效' });
  let payload: LogPayload;
  try { payload = normalizePayload(parsed.data.payload); } catch (error) { return res.status(400).json({ error: (error as Error).message }); }
  const userId = req.user!.id;
  const spaceId = await homeSpaceId(userId);
  const completion = logCompletion(payload);
  const result = await query(
    `INSERT INTO daily_logs(home_space_id,subject_user_id,log_date,status,completion_percent,payload_json,created_by_user_id,completed_at)
     VALUES($1,$2,$3,$4,$5,$6,$2,CASE WHEN $4='completed' THEN now() ELSE NULL END)
     ON CONFLICT(subject_user_id,log_date) DO UPDATE SET status=excluded.status,completion_percent=excluded.completion_percent,payload_json=excluded.payload_json,completed_at=CASE WHEN excluded.status='completed' THEN COALESCE(daily_logs.completed_at,now()) ELSE NULL END
     RETURNING id,log_date::text AS "logDate",status,completion_percent AS "completionPercent",payload_json AS payload,updated_at AS "updatedAt"`,
    [spaceId, userId, date, parsed.data.status, completion, JSON.stringify(payload)]
  );
  await audit(userId, parsed.data.status === 'completed' ? 'log.completed' : 'log.saved', userId, { date, completion });
  res.json({ log: result.rows[0] });
});

apiRouter.post('/uploads/ocr', upload.array('files', 5), async (req: AuthenticatedRequest, res) => {
  const date = String(req.body.logDate || '');
  const files = (req.files || []) as Express.Multer.File[];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !files.length) {
    await Promise.all(files.map((file) => fs.unlink(file.path).catch(() => undefined)));
    return res.status(400).json({ error: '请选择图片并填写有效日期' });
  }
  const signatures = await Promise.all(files.map(hasValidImageSignature));
  if (signatures.some((valid) => !valid)) {
    await Promise.all(files.map((file) => fs.unlink(file.path).catch(() => undefined)));
    return res.status(400).json({ error: '图片内容与文件类型不匹配' });
  }
  const userId = req.user!.id;
  const spaceId = await homeSpaceId(userId);
  const targetDir = path.join(config.UPLOAD_DIR, userId, date);
  await fs.mkdir(targetDir, { recursive: true });
  const results: Array<Record<string, unknown>> = [];
  for (const file of files) {
    const ext = file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg';
    const id = crypto.randomUUID();
    const finalPath = path.join(targetDir, `${id}${ext}`);
    await fs.rename(file.path, finalPath);
    const bytes = await fs.readFile(finalPath);
    let text = '';
    let parsed: Record<string, unknown> = {};
    let status = 'completed';
    try { text = await recognizeImage(finalPath); parsed = parseHuawei(text); }
    catch (error) { status = 'failed'; parsed = { error: (error as Error).message }; }
    const kind = typeof parsed.kind === 'string' ? parsed.kind : inferHuaweiKind(text);
    await query(`INSERT INTO uploads(id,home_space_id,subject_user_id,log_date,kind,storage_path,original_name,content_type,size_bytes,sha256,ocr_text,parsed_json,ocr_status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [id, spaceId, userId, date, kind, finalPath, safeName(file.originalname), file.mimetype, bytes.length, sha256(bytes), text, JSON.stringify(parsed), status]);
    results.push({ id, kind, originalName: safeName(file.originalname), ocrText: text, parsed, status });
  }
  await audit(userId, 'ocr.uploaded', userId, { date, count: results.length });
  res.json({ uploads: results });
});

apiRouter.get('/uploads/:id/file', async (req: AuthenticatedRequest, res) => {
  const result = await query<{ subject_user_id: string; storage_path: string; original_name: string; content_type: string }>(`SELECT subject_user_id,storage_path,original_name,content_type FROM uploads WHERE id=$1`, [req.params.id]);
  if (!result.rowCount || !(await canReadSubject(req.user!.id, result.rows[0].subject_user_id))) return res.status(404).json({ error: '文件不存在' });
  res.type(result.rows[0].content_type).download(result.rows[0].storage_path, result.rows[0].original_name);
});

apiRouter.post('/invitations', async (req: AuthenticatedRequest, res) => {
  const parsed = z.object({ channel: z.enum(['email', 'phone']), target: z.string() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: '邀请账号无效' });
  let target: string;
  try { target = normalizeTarget(parsed.data.channel, parsed.data.target); } catch (error) { return res.status(400).json({ error: (error as Error).message }); }
  if (req.user!.identities.some((identity) => identity.channel === parsed.data.channel && identity.target === target)) return res.status(400).json({ error: '不能邀请自己' });
  const rawToken = randomToken(30);
  const expires = new Date(Date.now() + 30 * 86400 * 1000);
  const spaceId = await homeSpaceId(req.user!.id);
  await query(`INSERT INTO invitations(space_id,inviter_user_id,channel,target,token_hash,expires_at) VALUES($1,$2,$3,$4,$5,$6)`, [spaceId, req.user!.id, parsed.data.channel, target, sha256(rawToken), expires]);
  await audit(req.user!.id, 'invitation.created', null, { channel: parsed.data.channel, target });
  res.json({ token: rawToken, expiresAt: expires.toISOString() });
});

apiRouter.post('/invitations/accept', async (req: AuthenticatedRequest, res) => {
  const token = String(req.body.token || '');
  if (token.length < 20) return res.status(400).json({ error: '邀请链接无效' });
  const invite = await query<{ id: string; space_id: string; channel: 'email' | 'phone'; target: string; status: string; expires_at: Date }>(`SELECT id,space_id,channel,target,status,expires_at FROM invitations WHERE token_hash=$1`, [sha256(token)]);
  if (!invite.rowCount || invite.rows[0].status !== 'pending' || invite.rows[0].expires_at.getTime() < Date.now()) return res.status(410).json({ error: '邀请不存在或已过期' });
  const row = invite.rows[0];
  if (!req.user!.identities.some((identity) => identity.channel === row.channel && identity.target === row.target)) return res.status(403).json({ error: `请使用受邀的${row.channel === 'email' ? '邮箱' : '手机号'}登录` });
  await withTransaction(async (client) => {
    await client.query(`INSERT INTO memberships(space_id,user_id,role,status,accepted_at) VALUES($1,$2,'member','accepted',now()) ON CONFLICT(space_id,user_id) DO UPDATE SET status='accepted',accepted_at=now(),revoked_at=NULL`, [row.space_id, req.user!.id]);
    await client.query(`UPDATE invitations SET status='accepted',accepted_by_user_id=$1,accepted_at=now() WHERE id=$2`, [req.user!.id, row.id]);
  });
  await audit(req.user!.id, 'invitation.accepted', req.user!.id, { spaceId: row.space_id });
  res.json({ ok: true });
});

apiRouter.delete('/memberships/:spaceId', async (req: AuthenticatedRequest, res) => {
  const result = await query(`UPDATE memberships SET status='revoked',revoked_at=now() WHERE space_id=$1 AND user_id=$2 AND role='member' AND status='accepted'`, [req.params.spaceId, req.user!.id]);
  if (!result.rowCount) return res.status(404).json({ error: '未找到有效成员关系' });
  await audit(req.user!.id, 'membership.left', req.user!.id, { spaceId: req.params.spaceId });
  res.json({ ok: true });
});

apiRouter.delete('/members/:memberId', async (req: AuthenticatedRequest, res) => {
  const memberId = String(req.params.memberId);
  const spaceId = await homeSpaceId(req.user!.id);
  const result = await query(`UPDATE memberships SET status='revoked',revoked_at=now() WHERE space_id=$1 AND user_id=$2 AND role='member' AND status='accepted'`, [spaceId, memberId]);
  if (!result.rowCount) return res.status(404).json({ error: '成员不存在' });
  await audit(req.user!.id, 'membership.revoked', memberId, { spaceId });
  res.json({ ok: true });
});

apiRouter.post('/tags', async (req: AuthenticatedRequest, res) => {
  const label = String(req.body.label || '').trim().slice(0, 24);
  if (!label) return res.status(400).json({ error: '标签不能为空' });
  const result = await query<{ id: string; label: string }>(`INSERT INTO environment_tags(user_id,label) VALUES($1,$2) ON CONFLICT(user_id,label) DO UPDATE SET label=excluded.label RETURNING id,label`, [req.user!.id, label]);
  res.json({ tag: result.rows[0] });
});

apiRouter.delete('/tags/:id', async (req: AuthenticatedRequest, res) => {
  await query(`DELETE FROM environment_tags WHERE id=$1 AND user_id=$2`, [req.params.id, req.user!.id]);
  res.json({ ok: true });
});

apiRouter.get('/export.xlsx', async (req: AuthenticatedRequest, res) => {
  const subjectId = String(req.query.subjectId || req.user!.id);
  if (!(await canReadSubject(req.user!.id, subjectId))) return res.status(403).json({ error: '没有导出权限' });
  const subject = await query<{ display_name: string }>(`SELECT display_name FROM users WHERE id=$1`, [subjectId]);
  await audit(req.user!.id, 'data.exported', subjectId);
  await sendXlsx(res, subjectId, subject.rows[0]?.display_name || '成员');
});

apiRouter.get('/export.json', async (req: AuthenticatedRequest, res) => {
  const subjectId = String(req.query.subjectId || req.user!.id);
  if (!(await canReadSubject(req.user!.id, subjectId))) return res.status(403).json({ error: '没有导出权限' });
  const [user, logs, uploads] = await Promise.all([
    query(`SELECT id,display_name,created_at FROM users WHERE id=$1`, [subjectId]),
    query(`SELECT log_date::text,status,completion_percent,payload_json,created_at,updated_at FROM daily_logs WHERE subject_user_id=$1 ORDER BY log_date`, [subjectId]),
    query(`SELECT id,log_date::text,kind,original_name,content_type,size_bytes,sha256,ocr_text,parsed_json,ocr_status,created_at FROM uploads WHERE subject_user_id=$1 ORDER BY created_at`, [subjectId])
  ]);
  res.setHeader('content-disposition', `attachment; filename="mianji-${subjectId}.json"`);
  res.json({ exportedAt: new Date().toISOString(), user: user.rows[0], logs: logs.rows, uploads: uploads.rows });
});

apiRouter.delete('/account', async (req: AuthenticatedRequest, res) => {
  if (req.body.confirm !== '删除我的全部数据') return res.status(400).json({ error: '请输入确认文字：删除我的全部数据' });
  const userId = req.user!.id;
  await audit(userId, 'account.deleting', userId);
  await query(`DELETE FROM users WHERE id=$1`, [userId]);
  await fs.rm(path.join(config.UPLOAD_DIR, userId), { recursive: true, force: true });
  res.clearCookie('mianji_session', { path: '/' });
  res.json({ ok: true });
});
