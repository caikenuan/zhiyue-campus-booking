/**
 * pages/ai/ai.js —— 智能找座页：输入自然语言需求，展示解析结果和可用场地候选。
 * 关系：POST /ai/find-seat -> 后端 services/ai.js 解析意图并查空闲（无大模型 key 时降级规则解析）；
 *   点击候选带场地/时间跳 booking 预约。不保存聊天记录，最终仍走普通预约接口。
 */
const { post, showError } = require('../../utils/request');
const { ensureLogin, dateLabel, typeLabel } = require('../../utils/util');
const { withVenueImages } = require('../../utils/venueImages');

const EXAMPLES = [
  '明天下午 3 点，4 个人，找个研讨室开 1 小时',
  '今天上午 10 点，2 个人，安静自习 2 小时',
  '明天晚上 7 点，6 个人，活动室',
];

function durationText(minutes) {
  if (minutes < 60) return minutes + ' 分钟';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? hours + ' 小时' : hours + ' 小时 ' + rest + ' 分钟';
}

Page({
  data: {
    examples: EXAMPLES,
    message: '',
    loading: false,
    loaded: false,
    interpretationText: '',
    sourceLabel: '',
    note: '',
    missing: [],
    candidates: [],
  },

  onLoad() {
    ensureLogin();
  },

  onInput(event) {
    this.setData({ message: event.detail.value });
  },

  useExample(event) {
    this.setData({ message: event.currentTarget.dataset.text });
  },

  // 【输入】data.message：用户输入的自然语言，如“明天下午 3 点，4 个人，找个研讨室开 1 小时”。
  // 【输出】无返回值；更新解析摘要 interpretationText、来源 sourceLabel 和候选场地 candidates。
  // 【逻辑】前端先检查至少 2 个字 -> POST /ai/find-seat -> 后端 services/ai.js 解析出
  //         场地类型/日期/开始时间/时长/人数并查空闲场地 -> 前端拼成中文摘要并补图片。
  // 【边界】请求失败 showError；解析不全时显示后端返回的 note 提示；loading 防重复请求。
  // 【AI 意图与边界】不保存聊天记录，只做一次“解析 + 查空闲”，下单仍走普通 POST /bookings；
  //         未配置大模型 key 时后端自动降级为规则解析，页面用 sourceLabel 区分“大模型解析/规则解析”。
  // 【参数扰动】改能识别的需求字段/提示词 -> 后端 services/ai.js；
  //         新增场地类型 -> resources.type ENUM + utils/util.js TYPE_LABELS + 本页展示；候选时间复用 availability。
  ask() {
    const message = this.data.message.trim();
    if (message.length < 2) {
      wx.showToast({ title: '请先描述想找的场地', icon: 'none' });
      return;
    }
    const that = this;
    this.setData({ loading: true });
    post('/ai/find-seat', { message: message })
      .then(function (result) {
        const intent = result.interpretation || {};
        const type = intent.resourceType ? typeLabel(intent.resourceType) : '不限类型';
        const area = intent.area ? ' · ' + intent.area : '';
        const interpretationText =
          dateLabel(intent.date) + ' ' + intent.startTime + ' · ' +
          durationText(intent.durationMinutes) + ' · ' + intent.people + ' 人 · ' + type + area;
        that.setData({
          loaded: true,
          interpretationText: interpretationText,
          sourceLabel: result.source === 'llm' ? '大模型解析' : '规则解析',
          note: result.note || '',
          missing: result.missing || [],
          candidates: withVenueImages(result.candidates || []).map(function (item) {
            return Object.assign({}, item, {
              timeText: item.startTime + ' - ' + item.endTime,
            });
          }),
        });
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  // 【输入】data-index：点击的候选下标；【输出】无。
  // 把候选的场地、日期、起止时间带给 booking.js，预约页会预选时间段，有座位则继续进选座页。
  goBooking(event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.candidates[index];
    if (!item) return;
    wx.navigateTo({
      url:
        '/pages/booking/booking?resourceId=' + item.resourceId +
        '&date=' + item.startAt.slice(0, 10) +
        '&segmentStart=' + encodeURIComponent(item.startAt) +
        '&segmentEnd=' + encodeURIComponent(item.endAt),
    });
  },

  goVenue(event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.candidates[index];
    if (!item) return;
    wx.navigateTo({ url: '/pages/venue/venue?id=' + item.resourceId });
  },
});
