import { randomUUID } from 'node:crypto';
import { RULES } from '../config.js';
import { pool, withTransaction } from '../db.js';
import { AppError, ErrorCodes } from '../utils/errors.js';
import {
  addDays,
  addMinutes,
  formatDate,
  formatDateTime,
  isOnGrid,
  isSameDay,
  minutesBetween,
  now,
  parseDate,
  parseDateTime,
  startOfDay,
} from '../utils/time.js';
import { writeLog } from './audit.js';
import {
  assertNoMaintenanceConflict,
  getManagedResourceIds,
  getResourceOrThrow,
} from './availability.js';

function newQrToken() {
  return randomUUID().replace(/-/g, '');
}

function mapBooking(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    userName: row.user_name,
    studentNo: row.student_no,
    resourceId: Number(row.resource_id),
    resourceName: row.resource_name,
    building: row.building,
    room: row.room,
    resourceType: row.resource_type,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
    source: row.source,
    qrToken: row.qr_token,
    checkedInAt: row.checked_in_at,
    checkinPhotoUrl: row.checkin_photo_url || null,
    checkinMethod: row.checkin_method || null,
    cancelledAt: row.cancelled_at,
    cancelReason: row.cancel_reason,
    renewedFromId: row.renewed_from_id ? Number(row.renewed_from_id) : null,
    seatId: row.seat_id ? Number(row.seat_id) : null,
    seatCode: row.seat_code || null,
    seatArea: row.seat_area || null,
    rescheduleCount: Number(row.reschedule_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const BOOKING_SELECT = `
  SELECT b.*, u.name AS user_name, u.student_no,
         r.name AS resource_name, r.building, r.room, r.type AS resource_type,
         s.seat_code, s.area AS seat_area,
         c.photo_url AS checkin_photo_url, c.method AS checkin_method
    FROM bookings b
    JOIN users u ON u.id = b.user_id
    JOIN resources r ON r.id = b.resource_id
    LEFT JOIN seats s ON s.id = b.seat_id
    LEFT JOIN checkins c ON c.booking_id = b.id
`;

export async function getBookingRow(executor, bookingId) {
  const [rows] = await executor.query(`${BOOKING_SELECT} WHERE b.id = ? LIMIT 1`, [bookingId]);
  return rows[0] || null;
}

export async function assertBookingAccess(executor, actor, booking) {
  if (actor.role === 'COLLEGE_ADMIN') return;
  if (actor.role === 'VENUE_ADMIN') {
    const managed = await getManagedResourceIds(executor, actor.id);
    if (!managed.includes(Number(booking.resource_id))) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, '只能查看本人负责场地的预约');
    }
    return;
  }
  if (Number(booking.user_id) !== Number(actor.id)) {
    throw new AppError(403, ErrorCodes.FORBIDDEN, '只能查看本人的预约');
  }
}

async function assertActiveUser(executor, userId, at) {
  const [rows] = await executor.query(
    'SELECT id, status, suspended_until FROM users WHERE id = ? LIMIT 1',
    [userId],
  );
  const user = rows[0];
  if (!user) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, '用户不存在');
  }
  if (user.status !== 'ACTIVE') {
    throw new AppError(403, ErrorCodes.FORBIDDEN, '账号已被停用');
  }
  if (user.suspended_until && parseDateTime(user.suspended_until) > at) {
    throw new AppError(403, ErrorCodes.USER_SUSPENDED, `账号停权中，截止 ${user.suspended_until}`);
  }
}

export async function validateBookingInput({ userId, resourceId, startAt, endAt }, executor = pool) {
  const start = parseDateTime(startAt);
  const end = parseDateTime(endAt);
  if (!start || !end) {
    throw new AppError(400, ErrorCodes.VALIDATION_ERROR, '时间格式应为 YYYY-MM-DD HH:mm');
  }
  if (start >= end) {
    throw new AppError(400, ErrorCodes.VALIDATION_ERROR, '结束时间必须晚于开始时间');
  }
  if (!isSameDay(start, end)) {
    throw new AppError(400, ErrorCodes.CROSS_DAY_INVALID, '不允许跨天预约');
  }
  if (!isOnGrid(start) || !isOnGrid(end)) {
    throw new AppError(400, ErrorCodes.GRANULARITY_INVALID, '开始与结束时间必须是 30 分钟的整数倍');
  }
  const duration = minutesBetween(start, end);
  if (duration > RULES.maxBookingMinutes) {
    throw new AppError(400, ErrorCodes.DURATION_EXCEEDED, '单笔预约最长 4 小时');
  }

  // 提交时再次校验（部署时区固定 Asia/Shanghai，与 db.js 的 +08:00 一致）：
  // 先拦截过去的日期，再拦截今天已经过去的时段，开始时间必须晚于当前时间。
  const current = now();
  if (startOfDay(start) < startOfDay(current)) {
    throw new AppError(400, ErrorCodes.BOOKING_WINDOW_INVALID, '不能预约已经过去的日期');
  }
  if (start <= current) {
    throw new AppError(400, ErrorCodes.BOOKING_WINDOW_INVALID, '不能预约已经过去的时段，请选择当前时间之后的时段');
  }
  const latestDate = addDays(startOfDay(current), RULES.advanceDays);
  if (startOfDay(start) > latestDate) {
    throw new AppError(400, ErrorCodes.BOOKING_WINDOW_INVALID, '只能预约今天和明天');
  }

  const resource = await getResourceOrThrow(executor, resourceId);
  if (resource.status !== 'OPEN') {
    throw new AppError(409, ErrorCodes.RESOURCE_CLOSED, '该场地当前未开放');
  }

  const [openHour, openMinute] = resource.open_from.split(':').map(Number);
  const [closeHour, closeMinute] = resource.open_to.split(':').map(Number);
  const openStart = new Date(start.getFullYear(), start.getMonth(), start.getDate(), openHour, openMinute, 0, 0);
  const openEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate(), closeHour, closeMinute, 0, 0);
  if (start < openStart || end > openEnd) {
    throw new AppError(400, ErrorCodes.BOOKING_WINDOW_INVALID, '预约时间必须在场地开放时间内');
  }

  await assertActiveUser(executor, userId, current);
  await assertNoMaintenanceConflict(executor, resourceId, start, end);

  return { start, end, duration, resource };
}

async function lockSeat(executor, seatId, resourceId) {
  const [rows] = await executor.query(
    `SELECT id, seat_code, area, resource_id, status
       FROM seats WHERE id = ? FOR UPDATE`,
    [seatId],
  );
  const seat = rows[0];
  if (!seat || Number(seat.resource_id) !== Number(resourceId)) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, '座位不存在或不属于该场地');
  }
  if (seat.status !== 'AVAILABLE') {
    throw new AppError(409, ErrorCodes.SEAT_UNAVAILABLE, '该座位暂不可用，请选择其他座位');
  }
  return seat;
}

async function assertNoLegacyConflict(executor, resourceId, start, end, excludeBookingId = null) {
  const params = [resourceId, formatDateTime(end), formatDateTime(start)];
  let exclude = '';
  if (excludeBookingId) {
    exclude = 'AND bs.booking_id <> ?';
    params.push(excludeBookingId);
  }
  const [rows] = await executor.query(
    `SELECT bs.booking_id
       FROM booking_slots bs
       JOIN bookings b ON b.id = bs.booking_id
      WHERE bs.resource_id = ?
        AND bs.slot_start < ? AND bs.slot_start >= ?
        AND b.seat_id IS NULL
        AND b.status IN ('PENDING', 'CHECKED_IN')
        ${exclude}
      LIMIT 1`,
    params,
  );
  if (rows.length > 0) {
    throw new AppError(409, ErrorCodes.SLOT_CONFLICT, '该时段已被整场预约占用，请选择其他时段');
  }
}

async function assertNoSeatConflictForWholeVenue(executor, resourceId, start, end, excludeBookingId = null) {
  const params = [resourceId, formatDateTime(end), formatDateTime(start)];
  let exclude = '';
  if (excludeBookingId) {
    exclude = 'AND ss.booking_id <> ?';
    params.push(excludeBookingId);
  }
  const [rows] = await executor.query(
    `SELECT ss.booking_id
       FROM seat_slots ss
       JOIN seats s ON s.id = ss.seat_id
       JOIN bookings b ON b.id = ss.booking_id
      WHERE s.resource_id = ?
        AND ss.slot_start < ? AND ss.slot_start >= ?
        AND b.status IN ('PENDING', 'CHECKED_IN')
        ${exclude}
      LIMIT 1`,
    params,
  );
  if (rows.length > 0) {
    throw new AppError(409, ErrorCodes.SLOT_CONFLICT, '该场地已启用座位预约，请选择具体座位');
  }
}

async function insertSeatSlots(executor, seatId, bookingId, start, end) {
  for (let cursor = start; cursor < end; cursor = addMinutes(cursor, RULES.slotMinutes)) {
    await executor.query(
      'INSERT INTO seat_slots (seat_id, slot_start, booking_id) VALUES (?, ?, ?)',
      [seatId, formatDateTime(cursor), bookingId],
    );
  }
}

async function insertLegacySlots(executor, resourceId, bookingId, start, end) {
  for (let cursor = start; cursor < end; cursor = addMinutes(cursor, RULES.slotMinutes)) {
    await executor.query(
      'INSERT INTO booking_slots (resource_id, slot_start, booking_id) VALUES (?, ?, ?)',
      [resourceId, formatDateTime(cursor), bookingId],
    );
  }
}

export async function createBooking({
  actor,
  resourceId,
  startAt,
  endAt,
  source = 'MINI_PROGRAM',
  renewedFromId = null,
  seatId = null,
}) {
  try {
    return await withTransaction(async (connection) => {
      const { start, end } = await validateBookingInput(
        { userId: actor.id, resourceId, startAt, endAt },
        connection,
      );

      // 座位预约是唯一入口：前端不做“假成功”，后端也不接受无座位的整场预约。
      if (!seatId) {
        throw new AppError(400, ErrorCodes.SEAT_REQUIRED, '请选择具体座位后再预约');
      }
      const seat = await lockSeat(connection, seatId, resourceId);
      await assertNoLegacyConflict(connection, resourceId, start, end);

      const [insertResult] = await connection.query(
        `INSERT INTO bookings
           (user_id, resource_id, start_at, end_at, status, source, qr_token, renewed_from_id, seat_id)
         VALUES (?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)`,
        [
          actor.id, resourceId, formatDateTime(start), formatDateTime(end),
          source, newQrToken(), renewedFromId, seat.id,
        ],
      );
      const bookingId = insertResult.insertId;

      // 主键冲突说明有人抢先占用同一座位，事务整体回滚。
      await insertSeatSlots(connection, seat.id, bookingId, start, end);

      await writeLog(connection, {
        actorId: actor.id,
        action: 'BOOKING_CREATED',
        targetType: 'booking',
        targetId: bookingId,
        resourceId,
        detail: {
          resourceId,
          startAt: formatDateTime(start),
          endAt: formatDateTime(end),
          seatId: Number(seat.id),
          seatCode: seat.seat_code,
        },
      });

      const row = await getBookingRow(connection, bookingId);
      return mapBooking(row);
    });
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, ErrorCodes.SEAT_CONFLICT, '该座位在所选时段已被预约，请选择其他座位');
    }
    throw error;
  }
}

export async function getBookingDetail(actor, bookingId) {
  const row = await getBookingRow(pool, bookingId);
  if (!row) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, '预约不存在');
  }
  await assertBookingAccess(pool, actor, row);
  return mapBooking(row);
}

export async function listMyBookings(userId, { status, from, to } = {}) {
  const conditions = ['b.user_id = ?'];
  const params = [userId];
  if (status) {
    conditions.push('b.status = ?');
    params.push(status);
  }
  if (from) {
    conditions.push('b.start_at >= ?');
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    conditions.push('b.start_at < ?');
    const endDate = new Date(`${to}T00:00:00`);
    endDate.setDate(endDate.getDate() + 1);
    params.push(formatDateTime(endDate));
  }
  const [rows] = await pool.query(
    `${BOOKING_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY b.start_at DESC LIMIT 100`,
    params,
  );
  return rows.map(mapBooking);
}

export async function cancelBooking(actor, bookingId, reason) {
  const row = await getBookingRow(pool, bookingId);
  if (!row) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, '预约不存在');
  }
  const isOwner = Number(row.user_id) === Number(actor.id);
  if (!isOwner && actor.role !== 'COLLEGE_ADMIN') {
    throw new AppError(403, ErrorCodes.FORBIDDEN, '只能取消本人的预约');
  }
  await assertBookingAccess(pool, actor, row);
  if (row.status !== 'PENDING') {
    throw new AppError(409, ErrorCodes.INVALID_STATE, '只有待签到的预约可以取消');
  }
  if (parseDateTime(row.start_at) <= now()) {
    throw new AppError(409, ErrorCodes.INVALID_STATE, '预约已开始，不能取消；未签到将由系统自动释放');
  }

  await withTransaction(async (connection) => {
    const [result] = await connection.query(
      `UPDATE bookings
          SET status = 'CANCELLED', cancelled_at = NOW(), cancel_reason = ?
        WHERE id = ? AND status = 'PENDING'`,
      [reason || null, bookingId],
    );
    if (result.affectedRows !== 1) {
      throw new AppError(409, ErrorCodes.INVALID_STATE, '预约状态已变化，请刷新后重试');
    }
    await connection.query('DELETE FROM booking_slots WHERE booking_id = ?', [bookingId]);
    await connection.query('DELETE FROM seat_slots WHERE booking_id = ?', [bookingId]);
    await writeLog(connection, {
      actorId: actor.id,
      action: 'BOOKING_CANCELLED',
      targetType: 'booking',
      targetId: bookingId,
      resourceId: row.resource_id,
      detail: { reason: reason || null },
    });
  });

  return getBookingDetail(actor, bookingId);
}

export async function renewBooking(actor, bookingId, newEndAt) {
  const row = await getBookingRow(pool, bookingId);
  if (!row) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, '预约不存在');
  }
  if (Number(row.user_id) !== Number(actor.id)) {
    throw new AppError(403, ErrorCodes.FORBIDDEN, '只能续约本人的预约');
  }
  if (!['PENDING', 'CHECKED_IN'].includes(row.status)) {
    throw new AppError(409, ErrorCodes.INVALID_STATE, '当前预约状态不能续约');
  }
  if (!row.seat_id) {
    throw new AppError(409, ErrorCodes.SEAT_REQUIRED, '该预约为旧版整场预约，请重新选择座位预约');
  }

  const [existingRenewal] = await pool.query(
    `SELECT id FROM bookings
      WHERE renewed_from_id = ? AND status IN ('PENDING', 'CHECKED_IN')
      LIMIT 1`,
    [bookingId],
  );
  if (existingRenewal.length > 0) {
    throw new AppError(409, ErrorCodes.CONFLICT, '该预约已经续约过');
  }

  const newEnd = parseDateTime(newEndAt);
  if (!newEnd) {
    throw new AppError(400, ErrorCodes.VALIDATION_ERROR, '续约结束时间格式应为 YYYY-MM-DD HH:mm');
  }
  if (!isSameDay(parseDateTime(row.start_at), newEnd)) {
    throw new AppError(400, ErrorCodes.CROSS_DAY_INVALID, '不允许跨天续约');
  }

  // 续约视为一笔新的相邻预约：从上一笔结束时刻开始，每笔仍受 4 小时上限约束。
  return createBooking({
    actor,
    resourceId: row.resource_id,
    startAt: row.end_at,
    endAt: newEnd,
    source: 'MINI_PROGRAM',
    renewedFromId: bookingId,
    seatId: row.seat_id || null,
  });
}

/**
 * 改签：仅限本人、待签到预约，最多 1 次，只调整时间（座位不变），
 * 且必须在原预约开始前 1 小时以上操作。
 */
export async function rescheduleBooking(actor, bookingId, { startAt, endAt }) {
  try {
    return await withTransaction(async (connection) => {
      const [bookingRows] = await connection.query(
        'SELECT * FROM bookings WHERE id = ? FOR UPDATE',
        [bookingId],
      );
      const row = bookingRows[0];
      if (!row) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, '预约不存在');
      }
      if (Number(row.user_id) !== Number(actor.id)) {
        throw new AppError(403, ErrorCodes.FORBIDDEN, '只能改签本人的预约');
      }
      if (row.status !== 'PENDING') {
        throw new AppError(409, ErrorCodes.RESCHEDULE_NOT_ALLOWED, '只有待签到的预约可以改签');
      }
      if (Number(row.reschedule_count) >= 1) {
        throw new AppError(409, ErrorCodes.RESCHEDULE_NOT_ALLOWED, '每笔预约最多改签 1 次');
      }
      const originalStart = parseDateTime(row.start_at);
      if (originalStart.getTime() - now().getTime() < 60 * 60_000) {
        throw new AppError(
          409,
          ErrorCodes.RESCHEDULE_NOT_ALLOWED,
          '预约开始前 1 小时内不能改签，请直接取消后重新预约',
        );
      }

      const { start, end } = await validateBookingInput(
        { userId: actor.id, resourceId: row.resource_id, startAt, endAt },
        connection,
      );
      if (start.getTime() === originalStart.getTime() && end.getTime() === parseDateTime(row.end_at).getTime()) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, '新时间与当前预约相同');
      }

      if (row.seat_id) {
        // 锁住座位，避免与并发预约同时抢占。
        await lockSeat(connection, row.seat_id, row.resource_id);
        await assertNoLegacyConflict(connection, row.resource_id, start, end, bookingId);
      } else {
        await assertNoSeatConflictForWholeVenue(connection, row.resource_id, start, end, bookingId);
      }

      await connection.query('DELETE FROM booking_slots WHERE booking_id = ?', [bookingId]);
      await connection.query('DELETE FROM seat_slots WHERE booking_id = ?', [bookingId]);

      const [result] = await connection.query(
        `UPDATE bookings
            SET start_at = ?, end_at = ?, reschedule_count = reschedule_count + 1
          WHERE id = ? AND status = 'PENDING' AND reschedule_count = 0`,
        [formatDateTime(start), formatDateTime(end), bookingId],
      );
      if (result.affectedRows !== 1) {
        throw new AppError(409, ErrorCodes.RESCHEDULE_NOT_ALLOWED, '预约状态已变化，请刷新后重试');
      }

      if (row.seat_id) {
        await insertSeatSlots(connection, row.seat_id, bookingId, start, end);
      } else {
        await insertLegacySlots(connection, row.resource_id, bookingId, start, end);
      }

      await writeLog(connection, {
        actorId: actor.id,
        action: 'BOOKING_RESCHEDULED',
        targetType: 'booking',
        targetId: bookingId,
        resourceId: row.resource_id,
        detail: {
          oldStartAt: row.start_at,
          oldEndAt: row.end_at,
          newStartAt: formatDateTime(start),
          newEndAt: formatDateTime(end),
          seatId: row.seat_id ? Number(row.seat_id) : null,
        },
      });

      const updated = await getBookingRow(connection, bookingId);
      return mapBooking(updated);
    });
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, ErrorCodes.SEAT_CONFLICT, '新时段与已有预约冲突，请选择其他时间');
    }
    throw error;
  }
}

async function assertCheckInPermission(executor, actor, booking, method) {
  if (Number(booking.user_id) === Number(actor.id)) return;
  if (actor.role === 'COLLEGE_ADMIN') return;
  if (actor.role === 'VENUE_ADMIN' && method === 'ASSISTED') {
    const managed = await getManagedResourceIds(executor, actor.id);
    if (managed.includes(Number(booking.resource_id))) return;
    throw new AppError(403, ErrorCodes.FORBIDDEN, '只能为本场地的预约辅助签到');
  }
  throw new AppError(403, ErrorCodes.FORBIDDEN, '只能签到本人的预约');
}

// 场地签到码（管理员设置、张贴在场地现场）：解析出场地后，
// 取当前用户在该场地最近的一条待签到预约，交给后面的时间窗校验。
async function resolveVenueCheckinCode(actor, code) {
  const [resources] = await pool.query(
    'SELECT id FROM resources WHERE checkin_code = ? LIMIT 1',
    [code],
  );
  if (resources.length === 0) return { matched: false, row: null };

  const resourceId = Number(resources[0].id);
  if (actor.role !== 'STUDENT') return { matched: true, row: null };

  const [rows] = await pool.query(
    `${BOOKING_SELECT}
      WHERE b.resource_id = ? AND b.user_id = ? AND b.status = 'PENDING'
      ORDER BY b.start_at DESC`,
    [resourceId, actor.id],
  );
  if (rows.length === 0) return { matched: true, row: null };

  const current = now();
  const inWindow = rows.find((candidate) => {
    const start = parseDateTime(candidate.start_at);
    return current >= start && current <= addMinutes(start, RULES.checkinGraceMinutes);
  });
  if (inWindow) return { matched: true, row: inWindow };

  // 不在窗口内时取时间最近的一条，让后续校验返回“未到时间/已超时”的准确提示。
  const nearest = rows.reduce((best, candidate) => {
    const diff = Math.abs(current - parseDateTime(candidate.start_at));
    if (!best || diff < best.diff) return { row: candidate, diff };
    return best;
  }, null);
  return { matched: true, row: nearest.row };
}

export async function checkIn(actor, { bookingId, qrToken, method = 'QR', photoUrl = null }) {
  let row = null;
  if (qrToken) {
    const [rows] = await pool.query(`${BOOKING_SELECT} WHERE b.qr_token = ? LIMIT 1`, [qrToken]);
    row = rows[0];
    if (!row) {
      const venue = await resolveVenueCheckinCode(actor, qrToken);
      if (venue.matched) {
        if (!venue.row) {
          throw new AppError(
            404,
            ErrorCodes.INVALID_QR,
            actor.role === 'STUDENT'
              ? '该场地当前没有你的待签到预约'
              : '管理员请使用「辅助签到」为现场学生签到',
          );
        }
        row = venue.row;
      }
    }
  } else if (bookingId) {
    row = await getBookingRow(pool, bookingId);
  }
  if (!row) {
    throw new AppError(404, ErrorCodes.INVALID_QR, '签到码无效或预约不存在');
  }

  await assertCheckInPermission(pool, actor, row, method);
  if (row.status === 'RELEASED') {
    throw new AppError(409, ErrorCodes.INVALID_STATE, '预约已被自动释放，不能补记正常签到，请提交异常申诉');
  }
  if (row.status !== 'PENDING') {
    throw new AppError(409, ErrorCodes.INVALID_STATE, '当前预约状态不能签到');
  }

  // 学生扫码/自助签到必须落在“开始后 15 分钟内”的时间窗；
  // 管理员辅助签到不限时间，只要预约仍处于待签到状态即可随时补签。
  if (method !== 'ASSISTED') {
    const start = parseDateTime(row.start_at);
    const current = now();
    if (current < start) {
      throw new AppError(409, ErrorCodes.INVALID_STATE, '尚未到预约开始时间');
    }
    const deadline = addMinutes(start, RULES.checkinGraceMinutes);
    if (current > deadline) {
      throw new AppError(409, ErrorCodes.CHECKIN_EXPIRED, '已超过开始后 15 分钟，签到窗口已关闭');
    }
  }

  await withTransaction(async (connection) => {
    const [result] = await connection.query(
      `UPDATE bookings SET status = 'CHECKED_IN', checked_in_at = NOW()
        WHERE id = ? AND status = 'PENDING'`,
      [row.id],
    );
    if (result.affectedRows !== 1) {
      throw new AppError(409, ErrorCodes.INVALID_STATE, '预约状态已变化，请刷新后重试');
    }
    await connection.query(
      `INSERT INTO checkins (booking_id, method, operator_id, checked_in_at, photo_url)
       VALUES (?, ?, ?, NOW(), ?)`,
      [row.id, method, method === 'ASSISTED' ? actor.id : null, photoUrl || null],
    );
    await writeLog(connection, {
      actorId: actor.id,
      action: method === 'ASSISTED' ? 'BOOKING_ASSISTED_CHECKIN' : 'BOOKING_CHECKIN',
      targetType: 'booking',
      targetId: row.id,
      resourceId: row.resource_id,
      detail: { method },
    });
  });

  return getBookingDetail(actor, row.id);
}

export async function listBookingsForAdmin(actor, filters = {}) {
  const conditions = [];
  const params = [];

  if (actor.role === 'VENUE_ADMIN') {
    const managed = await getManagedResourceIds(pool, actor.id);
    if (managed.length === 0) return [];
    conditions.push('b.resource_id IN (?)');
    params.push(managed);
  } else if (actor.role !== 'COLLEGE_ADMIN') {
    throw new AppError(403, ErrorCodes.FORBIDDEN, '没有管理权限');
  }

  if (filters.status) {
    conditions.push('b.status = ?');
    params.push(filters.status);
  }
  if (filters.resourceId) {
    conditions.push('b.resource_id = ?');
    params.push(filters.resourceId);
  }
  if (filters.date) {
    conditions.push('DATE(b.start_at) = ?');
    params.push(filters.date);
  }
  if (filters.userId) {
    conditions.push('b.user_id = ?');
    params.push(filters.userId);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows] = await pool.query(
    `${BOOKING_SELECT} ${where} ORDER BY b.start_at DESC LIMIT 200`,
    params,
  );
  return rows.map(mapBooking);
}

export async function reviewBooking(actor, bookingId, { decision, reason }) {
  if (!['VENUE_ADMIN', 'COLLEGE_ADMIN'].includes(actor.role)) {
    throw new AppError(403, ErrorCodes.FORBIDDEN, '没有审批权限');
  }
  const row = await getBookingRow(pool, bookingId);
  if (!row) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, '预约不存在');
  }
  await assertBookingAccess(pool, actor, row);
  if (row.status !== 'PENDING_APPROVAL') {
    throw new AppError(409, ErrorCodes.INVALID_STATE, '只有待审批的预约可以审批');
  }

  if (decision === 'APPROVE') {
    await withTransaction(async (connection) => {
      await connection.query(
        "UPDATE bookings SET status = 'PENDING' WHERE id = ? AND status = 'PENDING_APPROVAL'",
        [bookingId],
      );
      await writeLog(connection, {
        actorId: actor.id,
        action: 'BOOKING_APPROVED',
        targetType: 'booking',
        targetId: bookingId,
        resourceId: row.resource_id,
        detail: { reason: reason || null },
      });
    });
  } else {
    await withTransaction(async (connection) => {
      await connection.query(
        `UPDATE bookings
            SET status = 'REJECTED', cancelled_at = NOW(), cancel_reason = ?
          WHERE id = ? AND status = 'PENDING_APPROVAL'`,
        [reason || '管理员驳回', bookingId],
      );
      await connection.query('DELETE FROM booking_slots WHERE booking_id = ?', [bookingId]);
      await connection.query('DELETE FROM seat_slots WHERE booking_id = ?', [bookingId]);
      await writeLog(connection, {
        actorId: actor.id,
        action: 'BOOKING_REJECTED',
        targetType: 'booking',
        targetId: bookingId,
        resourceId: row.resource_id,
        detail: { reason: reason || null },
      });
    });
  }
  return getBookingDetail(actor, bookingId);
}

export async function getBookingsForResourceOnDate(resourceId, dateText) {
  const date = parseDate(dateText);
  if (!date) return [];
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const [rows] = await pool.query(
    `${BOOKING_SELECT}
      WHERE b.resource_id = ? AND b.start_at < ? AND b.end_at > ?
        AND b.status IN ('PENDING', 'CHECKED_IN', 'PENDING_APPROVAL')
      ORDER BY b.start_at`,
    [resourceId, formatDateTime(next), `${formatDate(date)} 00:00:00`],
  );
  return rows.map(mapBooking);
}
