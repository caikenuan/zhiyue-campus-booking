import { pool } from '../db.js';
import { AppError, ErrorCodes } from '../utils/errors.js';
import {
  formatDate,
  formatDateTime,
  parseDate,
  parseDateTime,
} from '../utils/time.js';
import { getResourceOrThrow } from './availability.js';

const ACTIVE_BOOKING_STATUSES = "'PENDING', 'CHECKED_IN'";

function mapSeat(row, occupiedSeatIds, wholeResourceBooked) {
  let status = 'AVAILABLE';
  if (row.status === 'DISABLED') {
    status = 'DISABLED';
  } else if (wholeResourceBooked || occupiedSeatIds.has(Number(row.id))) {
    status = 'OCCUPIED';
  }
  return {
    id: Number(row.id),
    code: row.seat_code,
    area: row.area,
    row: Number(row.row_index),
    col: Number(row.col_index),
    status,
    // CHAIR 座椅 / DESK 学习桌位 / ROOM 独立房间 / COURT 独立球场
    shape: row.shape || 'CHAIR',
  };
}

/**
 * 查询场地座位布局及指定时段的实时占用状态。
 * 未传 startAt/endAt 时按整天计算，仅用于预览。
 */
export async function getSeatsForResource(resourceId, { date, startAt, endAt } = {}) {
  const resource = await getResourceOrThrow(pool, resourceId);
  const dateText = date || formatDate(new Date());
  const selectedDate = parseDate(dateText);
  if (!selectedDate) {
    throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'date 参数格式应为 YYYY-MM-DD');
  }

  let rangeStart = new Date(
    selectedDate.getFullYear(),
    selectedDate.getMonth(),
    selectedDate.getDate(),
    0, 0, 0, 0,
  );
  let rangeEnd = new Date(
    selectedDate.getFullYear(),
    selectedDate.getMonth(),
    selectedDate.getDate() + 1,
    0, 0, 0, 0,
  );
  const parsedStart = startAt ? parseDateTime(startAt) : null;
  const parsedEnd = endAt ? parseDateTime(endAt) : null;
  if (parsedStart && parsedEnd) {
    if (parsedStart >= parsedEnd) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, '结束时间必须晚于开始时间');
    }
    rangeStart = parsedStart;
    rangeEnd = parsedEnd;
  }

  const [seatRows] = await pool.query(
    `SELECT id, seat_code, area, row_index, col_index, status, shape
       FROM seats
      WHERE resource_id = ?
      ORDER BY row_index, col_index, id`,
    [resource.id],
  );

  const occupiedSeatIds = new Set();
  if (seatRows.length > 0) {
    const [occupiedRows] = await pool.query(
      `SELECT DISTINCT ss.seat_id
         FROM seat_slots ss
         JOIN seats s ON s.id = ss.seat_id
         JOIN bookings b ON b.id = ss.booking_id
        WHERE s.resource_id = ?
          AND ss.slot_start >= ? AND ss.slot_start < ?
          AND b.status IN (${ACTIVE_BOOKING_STATUSES})`,
      [resource.id, formatDateTime(rangeStart), formatDateTime(rangeEnd)],
    );
    for (const row of occupiedRows) {
      occupiedSeatIds.add(Number(row.seat_id));
    }
  }

  // 历史整场预约（没有 seat_id）会占用整个场地。
  const [legacyRows] = await pool.query(
    `SELECT COUNT(*) AS count
       FROM booking_slots bs
       JOIN bookings b ON b.id = bs.booking_id
      WHERE bs.resource_id = ?
        AND bs.slot_start >= ? AND bs.slot_start < ?
        AND b.seat_id IS NULL
        AND b.status IN (${ACTIVE_BOOKING_STATUSES})`,
    [resource.id, formatDateTime(rangeStart), formatDateTime(rangeEnd)],
  );
  const wholeResourceBooked = Number(legacyRows[0]?.count || 0) > 0;

  const seats = seatRows.map((row) => mapSeat(row, occupiedSeatIds, wholeResourceBooked));
  const maxRow = seats.reduce((max, seat) => Math.max(max, seat.row), 0);
  const maxCol = seats.reduce((max, seat) => Math.max(max, seat.col), 0);
  const rows = [];
  for (let rowIndex = 1; rowIndex <= maxRow; rowIndex += 1) {
    rows.push({
      index: rowIndex,
      seats: seats.filter((seat) => seat.row === rowIndex),
    });
  }

  return {
    resourceId: Number(resource.id),
    resourceName: resource.name,
    // 布局类型直接取场地类型：SEMINAR / STUDY / PIANO / ACTIVITY / SPORTS
    layoutType: resource.type,
    date: formatDate(selectedDate),
    startAt: formatDateTime(rangeStart),
    endAt: formatDateTime(rangeEnd),
    layout: { rows: maxRow, cols: maxCol },
    areas: Array.from(new Set(seats.map((seat) => seat.area))),
    seatCount: seats.length,
    availableCount: seats.filter((seat) => seat.status === 'AVAILABLE').length,
    wholeResourceBooked,
    rows,
    seats,
  };
}
