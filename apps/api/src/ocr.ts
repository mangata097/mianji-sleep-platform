import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
let queue: Promise<unknown> = Promise.resolve();

async function recognizeInner(imagePath: string) {
  const base = path.join(os.tmpdir(), `mianji-ocr-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  await execFileAsync('tesseract', [imagePath, base, '-l', 'chi_sim+eng', '--psm', '6'], { timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
  try { return await fs.readFile(`${base}.txt`, 'utf8'); }
  finally { await fs.unlink(`${base}.txt`).catch(() => undefined); }
}

export function recognizeImage(imagePath: string) {
  const task = queue.then(() => recognizeInner(imagePath), () => recognizeInner(imagePath));
  queue = task.catch(() => undefined);
  return task;
}
