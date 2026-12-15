import { runMigrations } from '../src/db-migrate.js';

runMigrations()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('\n数据库迁移失败：', error.message);
    if (error.code === 'ECONNREFUSED') {
      console.error('请先启动 MySQL 或检查 backend/.env 中的 DB_HOST / DB_PORT。');
    }
    process.exit(1);
  });
