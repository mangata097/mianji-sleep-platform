import { z } from 'zod';

const boolString = z.string().default('false').transform((value) => value === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),
  DATABASE_URL: z.string().min(1),
  APP_ORIGIN: z.string().url().default('http://localhost:8080'),
  PUBLIC_SITE_NAME: z.string().default('眠迹'),
  COOKIE_SECURE: boolString,
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  OTP_TTL_MINUTES: z.coerce.number().int().min(3).max(30).default(10),
  AUTH_SECRET: z.string().min(32),
  AUTH_DEV_SHOW_CODE: boolString,
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(50).default(15),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_SECURE: boolString,
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  SMTP_FROM: z.string().default('眠迹 <no-reply@example.com>'),
  TENCENT_SECRET_ID: z.string().default(''),
  TENCENT_SECRET_KEY: z.string().default(''),
  TENCENT_SMS_APP_ID: z.string().default(''),
  TENCENT_SMS_SIGN_NAME: z.string().default(''),
  TENCENT_SMS_TEMPLATE_ID: z.string().default(''),
  TENCENT_SMS_REGION: z.string().default('ap-guangzhou')
});

export const config = schema.parse(process.env);
export const CONSENT_VERSION = '2026-08-27';
