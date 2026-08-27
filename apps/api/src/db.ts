import pg from 'pg';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

const { Pool } = pg;
export const pool = new Pool({ connectionString: config.DATABASE_URL, max: 12 });

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []) {
  return pool.query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function initializeDatabase() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'database'),
    path.resolve(here, '../../../database'),
    path.resolve(here, '../../database')
  ];
  let migrationDir = '';
  for (const candidate of candidates) {
    try { if ((await fs.stat(candidate)).isDirectory()) { migrationDir = candidate; break; } } catch { /* try next */ }
  }
  if (!migrationDir) throw new Error('找不到 database 数据库脚本目录');
  const client = await pool.connect();
  try {
    await client.query(`SELECT pg_advisory_lock(73642381)`);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const files = (await fs.readdir(migrationDir)).filter((name) => /^\d+.*\.sql$/.test(name)).sort();
    for (const name of files) {
      const exists = await client.query(`SELECT 1 FROM schema_migrations WHERE name=$1`, [name]);
      if (exists.rowCount) continue;
      const sql = await fs.readFile(path.join(migrationDir, name), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(`INSERT INTO schema_migrations(name) VALUES($1)`, [name]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.query(`SELECT pg_advisory_unlock(73642381)`).catch(() => undefined);
    client.release();
  }
}
