// 演示用：创建一条“5 分钟前开始”的待签到预约，方便现场演示自助签到成功。
// 仅在本地演示库使用；每次执行会先清理旧的演示预约。
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const DEMO_TOKEN_PREFIX = 'demo-live-';

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatDateTime(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function main() {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    timezone: '+08:00',
  });

  await connection.beginTransaction();
  try {
    // 级联删除旧的演示预约及其槽位、签到记录。
    await connection.query('DELETE FROM bookings WHERE qr_token LIKE ?', [`${DEMO_TOKEN_PREFIX}%`]);

    const start = new Date(Date.now() - 5 * 60 * 1000);
    start.setSeconds(0, 0);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const token = `${DEMO_TOKEN_PREFIX}${Date.now()}`;

    // 资源 5（活动室 D-301）在种子数据中当天没有冲突。
    const [result] = await connection.query(
      `INSERT INTO bookings
         (user_id, resource_id, start_at, end_at, status, source, qr_token, created_at)
       VALUES (3, 5, ?, ?, 'PENDING', 'MINI_PROGRAM', ?, NOW())`,
      [formatDateTime(start), formatDateTime(end), token],
    );

    const bookingId = result.insertId;
    const slotStart = new Date(start.getTime());
    await connection.query(
      'INSERT INTO booking_slots (resource_id, slot_start, booking_id) VALUES (5, ?, ?)',
      [formatDateTime(slotStart), bookingId],
    );
    slotStart.setMinutes(slotStart.getMinutes() + 30);
    await connection.query(
      'INSERT INTO booking_slots (resource_id, slot_start, booking_id) VALUES (5, ?, ?)',
      [formatDateTime(slotStart), bookingId],
    );

    await connection.commit();
    console.log(`演示签到预约已创建：预约 #${bookingId}，${formatDateTime(start)} — ${formatDateTime(end)}`);
    console.log('用学生账号 2024030202003 / 123456 登录小程序，即可在“我的预约”里签到。');
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('创建演示签到预约失败：', error.message);
  process.exit(1);
});
