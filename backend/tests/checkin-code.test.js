import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pool } from '../src/db.js';

const BASE = process.env.API_BASE || 'http://127.0.0.1:3000/api';

// 专用测试账号，避免污染演示学生的签到、信用与预约记录。
const TEST_STUDENT_NO = 's3_checkin_code_autotest';
const TEST_STUDENT_NAME = 'S3 签到码自动化测试';
const TEST_PASSWORD = '123456';
// 与 database/seed.sql 中演示学生相同的 123456 口令哈希。
const TEST_PASSWORD_HASH =
  'e1e034cbfee435504844a21413235c7f:6453271a56b99ce2f8fa6e58e5ba55b044e5ff320b7256d8a403c9dd38d4a4af7cac774241e64a44c3933ec82ac954830ecfa5dfa38255d7e5f98e9536d00414';
// 1x1 透明 PNG，用于验证带照片 URL 签到。
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function pad(value) {
  return value < 10 ? '0' + value : String(value);
}

function formatDate(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

const TOMORROW = formatDate(addDays(new Date(), 1));

let testUserId = null;
let studentToken = null;
let managerToken = null;
let venueCode = null;
let resource3Code = null;
const bookings = {};
const uploadedKeys = [];

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

async function login(studentNo, password) {
  const { status, data } = await api('/auth/login', {
    method: 'POST',
    body: { studentNo, password },
  });
  assert.equal(status, 200, `登录失败：${studentNo} ${JSON.stringify(data)}`);
  return data;
}

async function createBooking(resourceId, startAt, endAt) {
  const date = startAt.slice(0, 10);
  const seats = await api(
    `/resources/${resourceId}/seats?date=${date}&startAt=${encodeURIComponent(startAt)}&endAt=${encodeURIComponent(endAt)}`,
    { token: studentToken },
  );
  assert.equal(seats.status, 200, `查询座位失败：${JSON.stringify(seats.data)}`);
  const seat = seats.data.seats.find((item) => item.status === 'AVAILABLE');
  assert.ok(seat, `场地 ${resourceId} 在 ${startAt} 没有可用座位`);
  const { status, data } = await api('/bookings', {
    method: 'POST',
    token: studentToken,
    body: { resourceId, seatId: seat.id, startAt, endAt },
  });
  assert.equal(status, 201, `创建测试预约失败：${JSON.stringify(data)}`);
  return { id: Number(data.booking.id), seatId: Number(seat.id), qrToken: data.booking.qrToken };
}

/** 把预约改成“已经开始 minutesAgo 分钟”，并删除占用的槽位。 */
async function shiftBookingToPast(bookingId, minutesAgo, durationMinutes = 30) {
  await pool.query(
    `UPDATE bookings
        SET start_at = DATE_SUB(NOW(), INTERVAL ? MINUTE),
            end_at = DATE_ADD(DATE_SUB(NOW(), INTERVAL ? MINUTE), INTERVAL ? MINUTE)
      WHERE id = ?`,
    [minutesAgo, minutesAgo, durationMinutes, bookingId],
  );
  await pool.query('DELETE FROM booking_slots WHERE booking_id = ?', [bookingId]);
  await pool.query('DELETE FROM seat_slots WHERE booking_id = ?', [bookingId]);
}

async function deleteTestUserData(userId) {
  if (!userId) return;
  const [bookingRows] = await pool.query('SELECT id FROM bookings WHERE user_id = ?', [userId]);
  const [creditRows] = await pool.query('SELECT id FROM credit_records WHERE user_id = ?', [userId]);
  const bookingIds = bookingRows.map((row) => Number(row.id));
  const creditIds = creditRows.map((row) => Number(row.id));

  const logConditions = ['actor_id = ?'];
  const logParams = [userId];
  if (bookingIds.length) {
    logConditions.push('(target_type = ? AND target_id IN (?))');
    logParams.push('booking', bookingIds);
  }
  if (creditIds.length) {
    logConditions.push('(target_type = ? AND target_id IN (?))');
    logParams.push('credit_record', creditIds);
  }
  await pool.query(`DELETE FROM operation_logs WHERE ${logConditions.join(' OR ')}`, logParams);
  await pool.query('DELETE FROM credit_records WHERE user_id = ?', [userId]);
  if (bookingIds.length) {
    await pool.query('DELETE FROM checkins WHERE booking_id IN (?)', [bookingIds]);
    await pool.query('DELETE FROM bookings WHERE id IN (?)', [bookingIds]);
  }
  await pool.query('DELETE FROM users WHERE id = ?', [userId]);
}

async function removeTestUserByStudentNo(studentNo) {
  const [rows] = await pool.query('SELECT id FROM users WHERE student_no = ?', [studentNo]);
  if (rows[0]) await deleteTestUserData(Number(rows[0].id));
}

before(async () => {
  await removeTestUserByStudentNo(TEST_STUDENT_NO);
  const [result] = await pool.query(
    `INSERT INTO users (student_no, name, password_hash, role, status, credit_score)
     VALUES (?, ?, ?, 'STUDENT', 'ACTIVE', 100)`,
    [TEST_STUDENT_NO, TEST_STUDENT_NAME, TEST_PASSWORD_HASH],
  );
  testUserId = Number(result.insertId);

  studentToken = (await login(TEST_STUDENT_NO, TEST_PASSWORD)).token;
  managerToken = (await login('manager', 'manager123')).token;

  const [venueRows] = await pool.query('SELECT id, checkin_code FROM resources WHERE id IN (2, 3)');
  venueCode = venueRows.find((row) => Number(row.id) === 2)?.checkin_code;
  resource3Code = venueRows.find((row) => Number(row.id) === 3)?.checkin_code;
  assert.ok(venueCode, '2 号场地应已配置签到码');

  bookings.venueSuccess = await createBooking(2, `${TOMORROW} 16:00`, `${TOMORROW} 16:30`);
  bookings.released = await createBooking(2, `${TOMORROW} 16:30`, `${TOMORROW} 17:00`);
  bookings.photo = await createBooking(2, `${TOMORROW} 17:00`, `${TOMORROW} 17:30`);
  bookings.managerQr = await createBooking(2, `${TOMORROW} 18:00`, `${TOMORROW} 18:30`);
  bookings.reschedule = await createBooking(1, `${TOMORROW} 14:00`, `${TOMORROW} 15:00`);
  bookings.outOfScope = await createBooking(5, `${TOMORROW} 13:00`, `${TOMORROW} 13:30`);
});

after(async () => {
  try {
    for (const key of uploadedKeys) {
      await unlink(resolve('uploads', key)).catch(() => {});
    }
    await deleteTestUserData(testUserId);
  } finally {
    await pool.end();
  }
});

test('SC-01 场地签到码存在时学生签到成功，checkins.method = QR', async () => {
  await shiftBookingToPast(bookings.venueSuccess.id, 5);
  const { status, data } = await api('/bookings/checkin', {
    method: 'POST',
    token: studentToken,
    body: { qrToken: venueCode },
  });
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.booking.id, bookings.venueSuccess.id);
  assert.equal(data.booking.status, 'CHECKED_IN');

  const [rows] = await pool.query(
    'SELECT method, operator_id, photo_url FROM checkins WHERE booking_id = ?',
    [bookings.venueSuccess.id],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].method, 'QR');
  assert.equal(rows[0].operator_id, null);
  assert.equal(rows[0].photo_url, null);
});

test('SC-02 不存在的签到码返回 404 INVALID_QR', async () => {
  const { status, data } = await api('/bookings/checkin', {
    method: 'POST',
    token: studentToken,
    body: { qrToken: 'NO-SUCH-CODE-20261215' },
  });
  assert.equal(status, 404);
  assert.equal(data.error.code, 'INVALID_QR');
});

test('SC-03 该场地没有当前用户的待签到预约返回 404 INVALID_QR', async () => {
  const { status, data } = await api('/bookings/checkin', {
    method: 'POST',
    token: studentToken,
    body: { qrToken: resource3Code },
  });
  assert.equal(status, 404);
  assert.equal(data.error.code, 'INVALID_QR');
  assert.match(data.error.message, /没有你的待签到预约/);
});

test('SC-04 重复签到返回 409 INVALID_STATE', async () => {
  const { status, data } = await api(`/bookings/${bookings.venueSuccess.id}/checkin`, {
    method: 'POST',
    token: studentToken,
    body: {},
  });
  assert.equal(status, 409);
  assert.equal(data.error.code, 'INVALID_STATE');
});

test('SC-05 已释放预约不能补签，返回 409 并提示只能申诉', async () => {
  await shiftBookingToPast(bookings.released.id, 20);
  await pool.query("UPDATE bookings SET status = 'RELEASED' WHERE id = ?", [bookings.released.id]);

  const { status, data } = await api(`/bookings/${bookings.released.id}/checkin`, {
    method: 'POST',
    token: studentToken,
    body: {},
  });
  assert.equal(status, 409);
  assert.equal(data.error.code, 'INVALID_STATE');
  assert.match(data.error.message, /自动释放/);
  assert.match(data.error.message, /申诉/);

  const [rows] = await pool.query('SELECT COUNT(*) AS count FROM checkins WHERE booking_id = ?', [
    bookings.released.id,
  ]);
  assert.equal(Number(rows[0].count), 0);
});

test('SC-06 带照片 URL 签到保存 photo_url，数据库不存二进制', async () => {
  const form = new FormData();
  form.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'checkin-photo.png');
  const uploadResponse = await fetch(`${BASE}/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${studentToken}` },
    body: form,
  });
  assert.equal(uploadResponse.status, 201);
  const uploadData = await uploadResponse.json();
  uploadedKeys.push(uploadData.key);

  await shiftBookingToPast(bookings.photo.id, 5);
  const { status, data } = await api(`/bookings/${bookings.photo.id}/checkin`, {
    method: 'POST',
    token: studentToken,
    body: { photoUrl: uploadData.url },
  });
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.booking.status, 'CHECKED_IN');
  assert.equal(data.booking.checkinPhotoUrl, uploadData.url);

  const [rows] = await pool.query(
    'SELECT method, photo_url FROM checkins WHERE booking_id = ?',
    [bookings.photo.id],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].method, 'QR');
  assert.equal(rows[0].photo_url, uploadData.url);
  assert.match(rows[0].photo_url, /^https?:\/\//);

  const [columns] = await pool.query(
    `SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'checkins'`,
  );
  const binaryTypes = new Set(['blob', 'tinyblob', 'mediumblob', 'longblob', 'binary', 'varbinary']);
  assert.ok(
    columns.every((column) => !binaryTypes.has(String(column.DATA_TYPE).toLowerCase())),
    'checkins 表不应存在二进制类型字段',
  );
});

test('SC-07 改签成功后旧时段释放、新时段同一座位占用', async () => {
  const bookingId = bookings.reschedule.id;
  const { status, data } = await api(`/bookings/${bookingId}/reschedule`, {
    method: 'POST',
    token: studentToken,
    body: { startAt: `${TOMORROW} 15:00`, endAt: `${TOMORROW} 16:00` },
  });
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.booking.rescheduleCount, 1);
  assert.equal(data.booking.seatId, bookings.reschedule.seatId);
  assert.ok(String(data.booking.startAt).startsWith(`${TOMORROW} 15:00`));

  const [oldSlots] = await pool.query(
    `SELECT COUNT(*) AS count FROM seat_slots
      WHERE booking_id = ? AND slot_start >= ? AND slot_start < ?`,
    [bookingId, `${TOMORROW} 14:00:00`, `${TOMORROW} 15:00:00`],
  );
  const [newSlots] = await pool.query(
    `SELECT COUNT(*) AS count FROM seat_slots
      WHERE booking_id = ? AND slot_start >= ? AND slot_start < ?`,
    [bookingId, `${TOMORROW} 15:00:00`, `${TOMORROW} 16:00:00`],
  );
  assert.equal(Number(oldSlots[0].count), 0);
  assert.equal(Number(newSlots[0].count), 2);

  const oldLayout = await api(
    `/resources/1/seats?date=${TOMORROW}&startAt=${encodeURIComponent(`${TOMORROW} 14:00`)}&endAt=${encodeURIComponent(`${TOMORROW} 15:00`)}`,
    { token: studentToken },
  );
  const newLayout = await api(
    `/resources/1/seats?date=${TOMORROW}&startAt=${encodeURIComponent(`${TOMORROW} 15:00`)}&endAt=${encodeURIComponent(`${TOMORROW} 16:00`)}`,
    { token: studentToken },
  );
  assert.equal(oldLayout.status, 200);
  assert.equal(newLayout.status, 200);
  assert.equal(
    oldLayout.data.seats.find((seat) => Number(seat.id) === bookings.reschedule.seatId).status,
    'AVAILABLE',
  );
  assert.equal(
    newLayout.data.seats.find((seat) => Number(seat.id) === bookings.reschedule.seatId).status,
    'OCCUPIED',
  );
});

test('SC-08 同一预约第二次改签返回 409 RESCHEDULE_NOT_ALLOWED', async () => {
  const { status, data } = await api(`/bookings/${bookings.reschedule.id}/reschedule`, {
    method: 'POST',
    token: studentToken,
    body: { startAt: `${TOMORROW} 16:00`, endAt: `${TOMORROW} 17:00` },
  });
  assert.equal(status, 409);
  assert.equal(data.error.code, 'RESCHEDULE_NOT_ALLOWED');
});

test('SC-09 管理员不能冒用学生签到码签到：预约码 403，场地码 404 并提示走辅助签到', async () => {
  const byBookingQr = await api('/bookings/checkin', {
    method: 'POST',
    token: managerToken,
    body: { qrToken: bookings.managerQr.qrToken },
  });
  assert.equal(byBookingQr.status, 403);
  assert.equal(byBookingQr.data.error.code, 'FORBIDDEN');

  const byVenueCode = await api('/bookings/checkin', {
    method: 'POST',
    token: managerToken,
    body: { qrToken: venueCode },
  });
  assert.equal(byVenueCode.status, 404);
  assert.equal(byVenueCode.data.error.code, 'INVALID_QR');
  assert.match(byVenueCode.data.error.message, /辅助签到/);
});

test('SC-10 场地管理员在非负责场地辅助签到返回 403 FORBIDDEN', async () => {
  const { status, data } = await api(
    `/admin/bookings/${bookings.outOfScope.id}/assisted-checkin`,
    { method: 'POST', token: managerToken, body: {} },
  );
  assert.equal(status, 403);
  assert.equal(data.error.code, 'FORBIDDEN');
});
