import { config } from '../config.js';
import { pool } from '../db.js';
import { getAvailability } from './availability.js';
import { getSeatsForResource } from './seats.js';
import { addDays, addMinutes, formatDate, formatTime, parseDate, startOfDay } from '../utils/time.js';

const TYPE_LABELS = {
  SEMINAR: '研讨室',
  STUDY: '自习区',
  PIANO: '琴房',
  ACTIVITY: '活动室',
  SPORTS: '运动场地',
};

const CHINESE_DIGITS = {
  零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4,
  五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};

function parseChineseNumber(text) {
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);
  if (text === '半') return 0.5;
  if (text.length === 1) return CHINESE_DIGITS[text] ?? null;
  if (text === '十') return 10;
  if (text.startsWith('十')) return 10 + (CHINESE_DIGITS[text.slice(1)] ?? 0);
  if (text.endsWith('十')) return (CHINESE_DIGITS[text[0]] ?? 0) * 10;
  if (text.includes('十')) {
    const [tens, ones] = text.split('十');
    return (CHINESE_DIGITS[tens] ?? 0) * 10 + (CHINESE_DIGITS[ones] ?? 0);
  }
  return null;
}

// 区域要求来自 seats.area 真实字段，优先匹配数据库里现有的区域名，再识别常见口语说法。
function parseAreaIntent(text, supportedAreas = []) {
  for (const area of supportedAreas) {
    if (area && text.includes(area)) return area;
  }
  if (/安静/.test(text)) return '安静区';
  if (/靠窗|窗边/.test(text)) return '靠窗区';
  if (/协作/.test(text)) return '协作区';
  return null;
}

function parseRuleIntent(message, supportedAreas = []) {
  const text = String(message || '').trim();
  const today = startOfDay(new Date());
  let date = null;

  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) {
    date = parseDate(iso[0]);
  } else if (/今天|今日/.test(text)) {
    date = today;
  } else if (/明天|明日/.test(text)) {
    date = addDays(today, 1);
  }
  if (!date) date = addDays(today, 1);

  let startTime = '14:00';
  const clock = /(\d{1,2}):(\d{2})/.exec(text);
  if (clock) {
    const hour = Math.min(23, Number(clock[1]));
    const minute = Math.min(59, Number(clock[2]));
    startTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  } else {
    // “三点半”“三点30”都算分钟；点后面的空格不算，避免把“4 个人”的 4 当成分钟。
    const spoken = /(上午|中午|下午|晚上)?\s*([0-9]{1,2}|[一二三四五六七八九十两]{1,3})\s*(?:点|时)(半|[0-9]{1,2}|[一二三四五六七八九十]{1,3})?/.exec(text);
    if (spoken) {
      const period = spoken[1] || '';
      let hour = parseChineseNumber(spoken[2]);
      const minutePart = spoken[3] ? parseChineseNumber(spoken[3]) : 0;
      if (hour !== null) {
        const minute = minutePart === 0.5 ? 30 : Number(minutePart || 0);
        if ((period === '下午' || period === '晚上') && hour < 12) hour += 12;
        if (period === '中午' && hour < 11) hour += 12;
        startTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      }
    }
  }

  let durationMinutes = 60;
  if (/半\s*个?\s*小时|半小时/.test(text)) {
    durationMinutes = 30;
  } else {
    const hourMatch = /([0-9]+|[一二两三四五六七八九十]+)\s*个?\s*小时/.exec(text);
    const minuteMatch = /([0-9]+|[一二两三四五六七八九十]+)\s*分钟/.exec(text);
    if (hourMatch) {
      const hours = parseChineseNumber(hourMatch[1]);
      if (hours) durationMinutes = Math.min(240, Math.round(hours * 60));
    } else if (minuteMatch) {
      const minutes = parseChineseNumber(minuteMatch[1]);
      if (minutes) durationMinutes = Math.min(240, Math.max(30, minutes));
    }
  }
  durationMinutes = Math.max(30, Math.ceil(durationMinutes / 30) * 30);

  const peopleMatch = /([0-9]+|[一二两三四五六七八九十]+)\s*个?\s*人/.exec(text);
  const people = peopleMatch ? parseChineseNumber(peopleMatch[1]) || 1 : 1;

  let resourceType = null;
  if (/琴|钢琴/.test(text)) resourceType = 'PIANO';
  else if (/研讨|讨论|开会|会议|小组作业/.test(text)) resourceType = 'SEMINAR';
  else if (/自习|学习|看书/.test(text)) resourceType = 'STUDY';
  else if (/羽毛球|球|运动|打球/.test(text)) resourceType = 'SPORTS';
  else if (/活动|社团|排练|聚会/.test(text)) resourceType = 'ACTIVITY';

  return {
    date: formatDate(date),
    startTime,
    durationMinutes,
    people: Math.max(1, Number(people) || 1),
    resourceType,
    // “安静区域”这类要求落到 seats.area，而不是只靠场地类型猜
    area: parseAreaIntent(text, supportedAreas),
    preference: text,
    // 供 AI 页面判断是否需要追问：用户是否明确说了这些信息
    explicitDate: Boolean(iso) || /今天|今日|明天|明日|后天/.test(text),
    explicitTime: /(\d{1,2}):(\d{2})/.test(text)
      || /(上午|中午|下午|晚上)?\s*([0-9]{1,2}|[一二三四五六七八九十两]{1,3})\s*(?:点|时)/.test(text),
    explicitDuration: /半\s*个?\s*小时|半小时/.test(text)
      || /([0-9]+|[一二两三四五六七八九十]+)\s*个?\s*小时/.test(text)
      || /([0-9]+|[一二两三四五六七八九十]+)\s*分钟/.test(text),
    explicitPeople: Boolean(peopleMatch),
  };
}

async function parseWithLlm(message, supportedAreas = []) {
  if (!config.llm.baseUrl || !config.llm.apiKey || !config.llm.model) return null;
  const today = formatDate(new Date());
  const tomorrow = formatDate(addDays(startOfDay(new Date()), 1));
  const areaHint = supportedAreas.length ? supportedAreas.join('、') : '安静区、靠窗区、协作区';
  const system = [
    '你是校园预约小程序的意图解析器。',
    '只输出 JSON，不要输出解释。',
    '字段：date(YYYY-MM-DD 或 null)、startTime(HH:mm 或 null)、durationMinutes(30-240，30 的倍数，或 null)、people(整数或 null)、resourceType(SEMINAR/STUDY/PIANO/ACTIVITY/SPORTS 或 null)、area(必须是这些真实区域之一：' + areaHint + '；没有要求则 null)、preference(字符串)。',
    `今天是 ${today}，明天是 ${tomorrow}。`,
    '用户没有提到的字段必须输出 null，不要自行编造日期、时间、时长或人数。',
    '不要判断有没有空位，只解析用户想约什么。',
  ].join('\n');

  try {
    const response = await fetch(`${config.llm.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.llm.apiKey}`,
      },
      body: JSON.stringify({
        model: config.llm.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: message },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    const cleaned = content.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    // 模型没解析出的字段保持“缺失”状态，交给 findSeats 提示用户补充，而不是编造默认值。
    const parsedDate = parseDate(parsed.date);
    const fallbackDate = addDays(startOfDay(new Date()), 1);
    const parsedTime = /^\d{2}:\d{2}$/.test(String(parsed.startTime || ''))
      ? String(parsed.startTime)
      : null;
    const durationValue = Number(parsed.durationMinutes);
    const peopleValue = Number(parsed.people);
    const areaValue = typeof parsed.area === 'string' ? parsed.area.trim() : '';
    const area = areaValue && (!supportedAreas.length || supportedAreas.includes(areaValue))
      ? areaValue
      : null;
    return {
      date: formatDate(parsedDate || fallbackDate),
      startTime: parsedTime || '14:00',
      durationMinutes: Number.isFinite(durationValue) && durationValue > 0
        ? Math.min(240, Math.max(30, Math.ceil(durationValue / 30) * 30))
        : 60,
      people: Number.isFinite(peopleValue) && peopleValue > 0 ? Math.max(1, peopleValue) : 1,
      resourceType: TYPE_LABELS[parsed.resourceType] ? parsed.resourceType : null,
      area,
      preference: String(parsed.preference || message),
      explicitDate: Boolean(parsedDate),
      explicitTime: Boolean(parsedTime),
      explicitDuration: Number.isFinite(durationValue) && durationValue > 0,
      explicitPeople: Number.isFinite(peopleValue) && peopleValue > 0,
    };
  } catch {
    return null;
  }
}

function requestedStart(intent) {
  const [hour, minute] = intent.startTime.split(':').map(Number);
  return { hour, minute };
}

export async function findSeats(message) {
  const [areaRows] = await pool.query(
    "SELECT DISTINCT area FROM seats WHERE area IS NOT NULL AND area <> '' ORDER BY area",
  );
  const supportedAreas = areaRows.map((row) => row.area);

  const llmIntent = await parseWithLlm(message, supportedAreas);
  const intent = llmIntent || parseRuleIntent(message, supportedAreas);
  const source = llmIntent ? 'llm' : 'rule';

  // 必要信息缺失时让 AI 页面追问，而不是默认编造。
  const missing = [];
  if (!intent.explicitDate) missing.push('date');
  if (!intent.explicitTime) missing.push('startTime');
  if (!intent.explicitDuration) missing.push('duration');
  if (!intent.explicitPeople) missing.push('people');
  if (missing.length > 0) {
    const missingLabels = { date: '日期', startTime: '开始时间', duration: '使用时长', people: '人数' };
    return {
      interpretation: intent,
      missing,
      candidates: [],
      source,
      fallback: source === 'rule',
      note: `还缺少${missing.map((key) => missingLabels[key]).join('、')}，请补充后再查询真实空位。`,
    };
  }

  const [resources] = await pool.query(
    "SELECT * FROM resources WHERE status = 'OPEN' ORDER BY capacity ASC, id ASC",
  );

  const date = parseDate(intent.date);
  if (!date) {
    return { interpretation: intent, missing, candidates: [], source, fallback: source === 'rule' };
  }

  const candidates = [];
  for (const resource of resources) {
    if (intent.resourceType && resource.type !== intent.resourceType) continue;
    if (Number(resource.capacity) < intent.people) continue;

    const availability = await getAvailability(resource.id, intent.date);
    const { hour, minute } = requestedStart(intent);
    const wanted = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0, 0);

    let best = null;
    for (const segment of availability.segments) {
      const segmentStart = new Date(segment.start.replace(' ', 'T'));
      const segmentEnd = new Date(segment.end.replace(' ', 'T'));
      let candidateStart = wanted > segmentStart ? wanted : segmentStart;
      const remainder = candidateStart.getMinutes() % 30;
      if (remainder !== 0) {
        candidateStart = addMinutes(candidateStart, 30 - remainder);
      }
      const candidateEnd = addMinutes(candidateStart, intent.durationMinutes);
      if (candidateEnd > segmentEnd) continue;
      if (!best || candidateStart < best.start) {
        best = { start: candidateStart, end: candidateEnd };
      }
    }
    if (!best) continue;

    const startAt = `${intent.date} ${formatTime(best.start)}:00`;
    const endAt = `${intent.date} ${formatTime(best.end)}:00`;
    // 数据库实时查询真实座位：已预约的座位在 seat_slots 中会被判为 OCCUPIED，
    // 再按用户要求的区域（seats.area）过滤；没有符合条件座位的场地不进入推荐。
    let matchedSeats = [];
    try {
      const seatData = await getSeatsForResource(resource.id, {
        date: intent.date,
        startAt,
        endAt,
      });
      matchedSeats = (seatData.seats || []).filter((seat) =>
        seat.status === 'AVAILABLE' && (!intent.area || seat.area === intent.area),
      );
    } catch {
      continue;
    }
    if (matchedSeats.length === 0) continue;

    const typeLabel = TYPE_LABELS[resource.type] || resource.type;
    const areaText = intent.area ? ` · ${intent.area}` : '';
    const seatPreview = matchedSeats.slice(0, 3).map((seat) => seat.code).join('、');
    candidates.push({
      resourceId: Number(resource.id),
      resourceName: resource.name,
      type: resource.type,
      typeLabel,
      building: resource.building,
      room: resource.room,
      capacity: Number(resource.capacity),
      imageUrl: resource.image_url || null,
      area: intent.area || null,
      availableSeats: matchedSeats.slice(0, 3).map((seat) => ({
        id: seat.id,
        code: seat.code,
        area: seat.area,
      })),
      remaining: matchedSeats.length,
      startAt,
      endAt,
      startTime: formatTime(best.start),
      endTime: formatTime(best.end),
      reason: `${typeLabel}${areaText}，可容纳 ${resource.capacity} 人，${formatTime(best.start)}-${formatTime(best.end)} 有空位（可约座位 ${seatPreview}${matchedSeats.length > 3 ? ` 等 ${matchedSeats.length} 个` : ''}）`,
      score: (intent.resourceType === resource.type ? 100 : 0) + Math.max(0, 30 - Number(resource.capacity)),
    });
  }

  candidates.sort((a, b) => b.score - a.score || a.startAt.localeCompare(b.startAt));
  return {
    interpretation: intent,
    missing,
    candidates: candidates.slice(0, 3),
    source,
    fallback: source === 'rule',
    note: candidates.length === 0
      ? `没有符合条件${intent.area ? `（${intent.area}）` : ''}的空闲座位，可以换个时间或条件试试。`
      : undefined,
  };
}

export function describeIntent(intent) {
  const type = intent.resourceType ? TYPE_LABELS[intent.resourceType] : '任意场地';
  const area = intent.area ? `，${intent.area}` : '';
  return `${intent.date} ${intent.startTime}，${intent.durationMinutes} 分钟，${intent.people} 人，${type}${area}`;
}
