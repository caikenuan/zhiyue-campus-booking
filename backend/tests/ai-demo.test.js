import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

// “AI 帮倒忙”答辩演示的回归用例：预约时间过去校验 + AI 找位真实条件过滤。
const BASE = process.env.API_BASE || 'http://127.0.0.1:3000/api';

function pad(value) {
  return value < 10 ? '0' + value : String(value);
}

function formatDate(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function formatTime(date) {
  return pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

const NOW = new Date();
const TODAY = formatDate(NOW);
const YESTERDAY = formatDate(addDays(NOW, -1));
const TOMORROW = formatDate(addDays(NOW, 1));

let token = null;
const createdIds = [];

async function api(path, { method = 'GET', auth = token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) headers.Authorization = 'Bearer ' + auth;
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

async function findSeat(resourceId, dateText, startAt, endAt, predicate = () => true) {
  const seats = await api(
    `/resources/${resourceId}/seats?date=${dateText}` +
      `&startAt=${encodeURIComponent(startAt)}&endAt=${encodeURIComponent(endAt)}`,
  );
  assert.equal(seats.status, 200, `查询座位失败：${JSON.stringify(seats.data)}`);
  return seats.data.seats.find(
    (seat) => seat.status === 'AVAILABLE' && predicate(seat),
  );
}

async function createBooking(resourceId, seatId, startAt, endAt) {
  const { status, data } = await api('/bookings', {
    method: 'POST',
    body: { resourceId, seatId, startAt, endAt },
  });
  assert.equal(status, 201, `创建预约失败：${JSON.stringify(data)}`);
  createdIds.push(data.booking.id);
  return data.booking;
}

before(async () => {
  const login = await api('/auth/login', {
    method: 'POST',
    auth: null,
    body: { studentNo: '2024030202003', password: '123456' },
  });
  assert.equal(login.status, 200, `登录失败：${JSON.stringify(login.data)}`);
  token = login.data.token;
});

after(async () => {
  for (const id of createdIds) {
    await api(`/bookings/${id}/cancel`, {
      method: 'POST',
      body: { reason: 'AI 演示用例清理' },
    });
  }
});

// ---------- 案例一：预约时间合法性 ----------

test('案例一：过去日期不能预约，后端返回清晰中文提示', async () => {
  const { status, data } = await api('/bookings', {
    method: 'POST',
    body: {
      resourceId: 5,
      startAt: `${YESTERDAY} 10:00`,
      endAt: `${YESTERDAY} 10:30`,
    },
  });
  assert.equal(status, 400);
  assert.equal(data.error.code, 'BOOKING_WINDOW_INVALID');
  assert.match(data.error.message, /已经过去的日期/);
});

test('案例一：今天已经过去的时间不能预约', async () => {
  const now = new Date();
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  let startAt;
  let endAt;
  if (minutesNow >= 60) {
    const past = new Date(now);
    past.setMinutes(0, 0, 0);
    past.setTime(past.getTime() - 60 * 60000);
    startAt = `${TODAY} ${formatTime(past)}`;
    endAt = `${TODAY} ${formatTime(new Date(past.getTime() + 30 * 60000))}`;
  } else {
    startAt = `${TODAY} 00:00`;
    endAt = `${TODAY} 00:30`;
  }
  const { status, data } = await api('/bookings', {
    method: 'POST',
    body: { resourceId: 5, startAt, endAt },
  });
  assert.equal(status, 400);
  assert.equal(data.error.code, 'BOOKING_WINDOW_INVALID');
  assert.match(data.error.message, /已经过去的时段/);
});

test('案例一：今天未来有效时段可以正常预约', async (t) => {
  const now = new Date();
  const { status, data } = await api(`/resources/5/availability?date=${TODAY}`);
  assert.equal(status, 200);
  for (const segment of data.segments) {
    const segmentStart = new Date(segment.start.replace(' ', 'T'));
    const segmentEnd = new Date(segment.end.replace(' ', 'T'));
    let start = new Date(Math.ceil(now.getTime() / 30 / 60000) * 30 * 60000);
    if (segmentStart > start) start = segmentStart;
    const end = new Date(start.getTime() + 60 * 60000);
    if (end > segmentEnd || start <= now) continue;
    const seat = await findSeat(5, TODAY, `${TODAY} ${formatTime(start)}`, `${TODAY} ${formatTime(end)}`);
    if (!seat) continue;
    const booking = await createBooking(
      5,
      seat.id,
      `${TODAY} ${formatTime(start)}`,
      `${TODAY} ${formatTime(end)}`,
    );
    assert.equal(booking.status, 'PENDING');
    return;
  }
  t.skip('当前时间附近没有可验证的今天未来时段（例如已过开放时间）');
});

test('案例一：未来日期可以正常预约', async () => {
  const startAt = `${TOMORROW} 09:00`;
  const endAt = `${TOMORROW} 10:00`;
  const seat = await findSeat(5, TOMORROW, startAt, endAt);
  assert.ok(seat, '明天 09:00-10:00 应有空闲座位');
  const booking = await createBooking(5, seat.id, startAt, endAt);
  assert.equal(booking.status, 'PENDING');
});

// ---------- 案例二：AI 找位真实条件过滤 ----------

test('案例二：安静区域要求能解析为 seats.area 并只返回安静区座位', async () => {
  const { status, data } = await api('/ai/find-seat', {
    method: 'POST',
    body: { message: `${TOMORROW} 09:00，2个人，安静区域，1小时` },
  });
  assert.equal(status, 200);
  assert.equal(data.interpretation.area, '安静区');
  assert.equal(data.interpretation.people, 2);
  assert.ok(data.candidates.length > 0);
  assert.ok(data.candidates.length <= 3);
  for (const candidate of data.candidates) {
    assert.equal(candidate.area, '安静区');
    assert.ok(candidate.availableSeats.length > 0);
    assert.ok(candidate.availableSeats.every((seat) => seat.area === '安静区'));
  }
});

test('案例二：人数要求按场地容量过滤', async () => {
  const { status, data } = await api('/ai/find-seat', {
    method: 'POST',
    body: { message: `${TOMORROW} 09:00，8个人，研讨室，1小时` },
  });
  assert.equal(status, 200);
  assert.equal(data.interpretation.people, 8);
  assert.equal(data.interpretation.resourceType, 'SEMINAR');
  // A-202 只能容纳 6 人，不应出现；A-201 可容纳 8 人，符合条件。
  assert.ok(data.candidates.length >= 1);
  assert.ok(data.candidates.every((item) => item.capacity >= 8));
  assert.ok(data.candidates.some((item) => item.resourceName === '研讨室 A-201'));
  assert.ok(!data.candidates.some((item) => item.resourceName === '研讨室 A-202'));
});

test('案例二：已预约座位不会被推荐；全部约满时明确提示无匹配结果', async () => {
  const startAt = `${TOMORROW} 18:00`;
  const endAt = `${TOMORROW} 19:00`;
  const firstSeat = await findSeat(2, TOMORROW, startAt, endAt, (seat) => seat.area === '安静区');
  assert.ok(firstSeat, 'A-202 应有安静区座位');
  await createBooking(2, firstSeat.id, startAt, endAt);

  const ask = () => api('/ai/find-seat', {
    method: 'POST',
    body: { message: `${TOMORROW} 18:00，2个人，研讨室，安静区域，1小时` },
  });

  const partial = await ask();
  assert.equal(partial.status, 200);
  assert.ok(partial.data.candidates.length > 0);
  for (const candidate of partial.data.candidates) {
    assert.ok(!candidate.availableSeats.some((seat) => seat.code === firstSeat.code));
  }

  const seats = await api(
    `/resources/2/seats?date=${TOMORROW}&startAt=${encodeURIComponent(startAt)}&endAt=${encodeURIComponent(endAt)}`,
  );
  const secondSeat = seats.data.seats.find(
    (seat) => seat.status === 'AVAILABLE' && seat.area === '安静区',
  );
  assert.ok(secondSeat, 'A-202 应有第二个安静区座位');
  await createBooking(2, secondSeat.id, startAt, endAt);

  const full = await ask();
  assert.equal(full.status, 200);
  assert.equal(full.data.candidates.length, 0);
  assert.ok(full.data.note && /没有符合条件/.test(full.data.note));
});

test('案例二：缺少日期/时间/时长时不编造推荐，提示用户补充', async () => {
  const { status, data } = await api('/ai/find-seat', {
    method: 'POST',
    body: { message: '帮我找一个安静区域、适合 2 个人使用的空闲座位。' },
  });
  assert.equal(status, 200);
  assert.equal(data.interpretation.area, '安静区');
  assert.equal(data.interpretation.people, 2);
  assert.equal(data.candidates.length, 0);
  assert.deepEqual(data.missing, ['date', 'startTime', 'duration']);
  assert.match(data.note, /还缺少/);
});

test('案例二：最多返回 3 个真实候选结果', async () => {
  const { status, data } = await api('/ai/find-seat', {
    method: 'POST',
    body: { message: `${TOMORROW} 09:00，1个人，1小时` },
  });
  assert.equal(status, 200);
  assert.ok(data.candidates.length > 0);
  assert.ok(data.candidates.length <= 3);
  for (const candidate of data.candidates) {
    assert.ok(candidate.resourceId > 0);
    assert.ok(candidate.availableSeats.length > 0);
  }
});
