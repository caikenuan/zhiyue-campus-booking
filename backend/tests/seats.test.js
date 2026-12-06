import { after, test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.API_BASE || 'http://127.0.0.1:3000/api';

function pad(value) {
  return value < 10 ? '0' + value : String(value);
}

function addDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

function formatDate(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

const TOMORROW = formatDate(addDays(1));

let token = null;
let seatC01 = null;
let seatC02 = null;
const createdIds = [];

async function api(path, { method = 'GET', body } = {}) {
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

after(async () => {
  for (const id of createdIds) {
    await api(`/bookings/${id}/cancel`, {
      method: 'POST',
      body: { reason: '座位自动化测试清理' },
    });
  }
});

test('座位接口返回排布、区域和不可用座位', async () => {
  const login = await api('/auth/login', {
    method: 'POST',
    body: { studentNo: '2024030202003', password: '123456' },
  });
  assert.equal(login.status, 200);
  token = login.data.token;

  const { status, data } = await api(
    `/resources/3/seats?date=${TOMORROW}&startAt=${encodeURIComponent(`${TOMORROW} 21:00`)}&endAt=${encodeURIComponent(`${TOMORROW} 22:00`)}`,
  );
  assert.equal(status, 200);
  assert.equal(data.layout.rows, 5);
  assert.equal(data.layout.cols, 6);
  assert.equal(data.seatCount, 30);
  assert.ok(data.areas.includes('安静区'));
  assert.ok(data.areas.includes('协作区'));
  assert.equal(data.seats.find((seat) => seat.code === 'C30').status, 'DISABLED');
  const firstSeat = data.seats.find((seat) => seat.code === 'C01');
  const secondSeat = data.seats.find((seat) => seat.code === 'C02');
  assert.equal(firstSeat.status, 'AVAILABLE');
  assert.equal(secondSeat.status, 'AVAILABLE');
  seatC01 = firstSeat.id;
  seatC02 = secondSeat.id;
});

test('未选择具体座位不能创建预约', async () => {
  const { status, data } = await api('/bookings', {
    method: 'POST',
    body: {
      resourceId: 3,
      startAt: `${TOMORROW} 21:00`,
      endAt: `${TOMORROW} 21:30`,
    },
  });
  assert.equal(status, 400);
  assert.equal(data.error.code, 'SEAT_REQUIRED');
});

test('同一时段不同座位可以分别预约', async () => {
  const first = await api('/bookings', {
    method: 'POST',
    body: {
      resourceId: 3,
      seatId: seatC01,
      startAt: `${TOMORROW} 21:00`,
      endAt: `${TOMORROW} 22:00`,
    },
  });
  assert.equal(first.status, 201);
  assert.equal(first.data.booking.seatCode, 'C01');
  createdIds.push(first.data.booking.id);

  const layout = await api(
    `/resources/3/seats?date=${TOMORROW}&startAt=${encodeURIComponent(`${TOMORROW} 21:00`)}&endAt=${encodeURIComponent(`${TOMORROW} 22:00`)}`,
  );
  assert.equal(layout.status, 200);
  assert.equal(layout.data.seats.find((seat) => seat.code === 'C01').status, 'OCCUPIED');
  assert.equal(layout.data.seats.find((seat) => seat.code === 'C02').status, 'AVAILABLE');
  assert.equal(layout.data.availableCount, 28);

  const second = await api('/bookings', {
    method: 'POST',
    body: {
      resourceId: 3,
      seatId: seatC02,
      startAt: `${TOMORROW} 21:00`,
      endAt: `${TOMORROW} 22:00`,
    },
  });
  assert.equal(second.status, 201);
  assert.equal(second.data.booking.seatCode, 'C02');
  createdIds.push(second.data.booking.id);
});

test('重复占用同一座位被拒绝', async () => {
  const { status, data } = await api('/bookings', {
    method: 'POST',
    body: {
      resourceId: 3,
      seatId: seatC01,
      startAt: `${TOMORROW} 21:00`,
      endAt: `${TOMORROW} 22:00`,
    },
  });
  assert.equal(status, 409);
  assert.equal(data.error.code, 'SEAT_CONFLICT');
});

test('空档接口按剩余座位计算可用性', async () => {
  const { status, data } = await api(`/resources/3/availability?date=${TOMORROW}`);
  assert.equal(status, 200);
  const slot = data.slots.find((item) => item.startTime === '21:30');
  assert.equal(slot.available, true);
  assert.equal(slot.seatsLeft, 27);
});

test('改签只改时间且每笔最多 1 次，旧座位时段释放', async () => {
  const bookingId = createdIds[0];
  const first = await api(`/bookings/${bookingId}/reschedule`, {
    method: 'POST',
    body: {
      startAt: `${TOMORROW} 22:00`,
      endAt: `${TOMORROW} 22:30`,
    },
  });
  assert.equal(first.status, 200);
  assert.equal(first.data.booking.rescheduleCount, 1);
  assert.equal(first.data.booking.seatCode, 'C01');

  const layout = await api(
    `/resources/3/seats?date=${TOMORROW}&startAt=${encodeURIComponent(`${TOMORROW} 21:00`)}&endAt=${encodeURIComponent(`${TOMORROW} 22:00`)}`,
  );
  assert.equal(layout.data.seats.find((seat) => seat.code === 'C01').status, 'AVAILABLE');

  const second = await api(`/bookings/${bookingId}/reschedule`, {
    method: 'POST',
    body: {
      startAt: `${TOMORROW} 22:30`,
      endAt: `${TOMORROW} 23:00`,
    },
  });
  assert.equal(second.status, 409);
  assert.equal(second.data.error.code, 'RESCHEDULE_NOT_ALLOWED');
});

test('取消预约释放座位', async () => {
  const bookingId = createdIds[0];
  const cancel = await api(`/bookings/${bookingId}/cancel`, {
    method: 'POST',
    body: { reason: '座位测试取消' },
  });
  assert.equal(cancel.status, 200);
  const index = createdIds.indexOf(bookingId);
  if (index >= 0) createdIds.splice(index, 1);

  const layout = await api(
    `/resources/3/seats?date=${TOMORROW}&startAt=${encodeURIComponent(`${TOMORROW} 22:00`)}&endAt=${encodeURIComponent(`${TOMORROW} 22:30`)}`,
  );
  assert.equal(layout.data.seats.find((seat) => seat.code === 'C01').status, 'AVAILABLE');
});
