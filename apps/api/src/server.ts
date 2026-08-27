import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { authMiddleware, authRouter, cleanupExpiredAuth, requireUser } from './auth.js';
import { config } from './config.js';
import { initializeDatabase, pool } from './db.js';
import { apiRouter, ensureUploadDirectories } from './routes.js';
import { requireSameOrigin } from './security.js';

await initializeDatabase();
await ensureUploadDirectories();

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"]
    }
  },
  crossOriginResourcePolicy: { policy: 'same-origin' }
}));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));
app.use(cookieParser());
app.use(requireSameOrigin);
app.use(authMiddleware);

app.get('/healthz', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true, time: new Date().toISOString() });
});
app.use('/api/auth', authRouter);
app.use('/api', requireUser, apiRouter);

const here = path.dirname(fileURLToPath(import.meta.url));
const webDist = process.env.WEB_DIST_PATH || path.resolve(here, '../../web/dist');
app.use(express.static(webDist, { index: false, maxAge: config.NODE_ENV === 'production' ? '1h' : 0 }));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(webDist, 'index.html'));
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? `单张图片不能超过 ${config.MAX_UPLOAD_MB}MB` : '上传失败' });
  const message = config.NODE_ENV === 'production' ? '服务器处理失败，请稍后重试' : (error as Error)?.message || '服务器错误';
  res.status(500).json({ error: message });
});

const server = app.listen(config.PORT, () => console.log(`眠迹服务已启动：http://localhost:${config.PORT}`));
const timer = setInterval(() => void cleanupExpiredAuth(), 6 * 60 * 60 * 1000);
timer.unref();

async function shutdown() {
  clearInterval(timer);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
