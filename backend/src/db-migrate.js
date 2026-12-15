import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from './config.js';

const here = dirname(fileURLToPath(import.meta.url));

// 本地仓库布局：backend/src -> ../../database/migrations
// Docker 镜像布局：/app/src -> ../database/migrations
const MIGRATIONS_DIR = [
  resolve(here, '../../database/migrations'),
  resolve(here, '../database/migrations'),
].find((dir) => existsSync(dir));

/**
 * 依次执行 database/migrations 下尚未执行的 SQL，并记录到 schema_migrations 表。
 * 迁移脚本本身也都是幂等写法；记录表用于避免重复执行带数据修正的迁移。
 */
export async function runMigrations({ logger = console } = {}) {
  if (!MIGRATIONS_DIR) {
    throw new Error('未找到 database/migrations 目录');
  }
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    ssl: config.db.ssl,
    timezone: '+08:00',
    multipleStatements: true,
  });
  try {
    await connection.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         filename VARCHAR(255) NOT NULL,
         applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         PRIMARY KEY (filename)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    );
    const [rows] = await connection.query('SELECT filename FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.filename));
    const files = (await readdir(MIGRATIONS_DIR))
      .filter((file) => file.endsWith('.sql'))
      .sort();
    let executed = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8');
      await connection.query(sql);
      await connection.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
      executed += 1;
    }
    logger.log(`[migrate] 数据库结构检查完成：共 ${files.length} 个迁移，本次执行 ${executed} 个`);
    return files;
  } finally {
    await connection.end();
  }
}
