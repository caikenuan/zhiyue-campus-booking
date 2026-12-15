/**
 * utils/util.js —— 前端通用工具，被各页面引入。
 * 实现：状态/场地类型中文映射、日期格式化、预约展示字段补充、登录校验。
 * 注意：STATUS_LABELS/TYPE_LABELS 的键需与后端 bookings.status、resources.type 枚举一致。
 */
const STATUS_LABELS = {
  PENDING: '待签到',
  CHECKED_IN: '已签到',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  RELEASED: '已释放',
  PENDING_APPROVAL: '待审批',
  REJECTED: '已驳回',
};

const STATUS_CLASSES = {
  PENDING: 'tag-orange',
  CHECKED_IN: 'tag-green',
  COMPLETED: 'tag-gray',
  CANCELLED: 'tag-gray',
  RELEASED: 'tag-red',
  PENDING_APPROVAL: 'tag-orange',
  REJECTED: 'tag-red',
};

const TYPE_LABELS = {
  SEMINAR: '研讨室',
  STUDY: '自习区',
  PIANO: '琴房',
  ACTIVITY: '活动室',
  SPORTS: '运动场地',
};

function pad(value) {
  return value < 10 ? '0' + value : String(value);
}

function formatDate(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function today() {
  return formatDate(new Date());
}

function tomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return formatDate(date);
}

function dateLabel(dateText) {
  if (dateText === today()) return '今天';
  if (dateText === tomorrow()) return '明天';
  return dateText.slice(5);
}

function shortDateTime(value) {
  if (!value) return '-';
  return String(value).replace('T', ' ').slice(0, 16);
}

function statusLabel(status) {
  return STATUS_LABELS[status] || status;
}

function statusClass(status) {
  return STATUS_CLASSES[status] || 'tag-gray';
}

function typeLabel(type) {
  return TYPE_LABELS[type] || type;
}

// 【输入】booking：后端返回的预约对象；【输出】原对象浅拷贝，加 statusLabel（状态中文）、
// statusClass（颜色样式）、startText/endText（起止时间文本），WXML 直接用这些字段显示。
// 【边界】未知状态直接显示英文原值；结束时间缺失时 endText 为空字符串。
function decorateBooking(booking) {
  return Object.assign({}, booking, {
    statusLabel: statusLabel(booking.status),
    statusClass: statusClass(booking.status),
    startText: shortDateTime(booking.startAt),
    endText: String(booking.endAt || '').slice(11, 16),
  });
}

// 【输入】无；【输出】true 已登录 / false 未登录。
// 【逻辑】本地没有 token 就跳登录页并返回 false，避免未登录时各页面请求都报 401。
function ensureLogin() {
  const token = wx.getStorageSync('token');
  if (!token) {
    wx.reLaunch({ url: '/pages/login/login' });
    return false;
  }
  return true;
}

module.exports = {
  STATUS_LABELS: STATUS_LABELS,
  TYPE_LABELS: TYPE_LABELS,
  formatDate: formatDate,
  today: today,
  tomorrow: tomorrow,
  dateLabel: dateLabel,
  shortDateTime: shortDateTime,
  statusLabel: statusLabel,
  statusClass: statusClass,
  typeLabel: typeLabel,
  decorateBooking: decorateBooking,
  ensureLogin: ensureLogin,
};
