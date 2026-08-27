import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';

export function sha256(value: string | Buffer) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hmac(value: string) {
  return crypto.createHmac('sha256', config.AUTH_SECRET).update(value).digest('hex');
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function randomCode() {
  return String(crypto.randomInt(100000, 1000000));
}

export function requesterHash(req: Request) {
  const raw = `${req.ip || 'unknown'}|${req.get('user-agent') || ''}`;
  return hmac(raw);
}

export function normalizeTarget(channel: 'email' | 'phone', value: string) {
  const cleaned = value.trim();
  if (channel === 'email') {
    const email = cleaned.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('请输入有效邮箱');
    return email;
  }
  const phone = cleaned.replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('手机号需使用国际格式，例如 +8613812345678');
  return phone;
}

export function requireSameOrigin(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && origin !== config.APP_ORIGIN) return res.status(403).json({ error: '请求来源无效' });
  next();
}

export function safeName(input: string) {
  return input.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 100) || 'file';
}
