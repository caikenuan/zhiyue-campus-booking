/**
 * pages/venue/venue.js —— 场地详情页：展示场地信息、设施、维护封场和今明两天空闲时段。
 * 关系：并行调 GET /resources/:id 和 GET /resources/:id/availability；点空闲段带时间进 booking 预约。
 * 数据：场地字段来自 resources；封场来自 maintenance_windows，由后端 availability 计算时扣除。
 */
const { get, showError } = require('../../utils/request');
const { ensureLogin, today, tomorrow, dateLabel, typeLabel, shortDateTime } = require('../../utils/util');
const { venueImage } = require('../../utils/venueImages');

const FACILITIES = {
  SEMINAR: ['白板', '投屏设备', '研讨桌椅'],
  STUDY: ['独立书桌', '电源插座', '照明'],
  PIANO: ['钢琴', '隔音空间', '座椅'],
  ACTIVITY: ['可移动桌椅', '活动空间', '照明'],
  SPORTS: ['运动场地', '基础器材'],
};

Page({
  data: {
    id: null,
    loading: true,
    resource: {},
    facilities: [],
    maintenance: [],
    date: '',
    dateTabs: [],
    slots: [],
    segments: [],
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const todayText = today();
    this.setData({
      id: options.id,
      date: todayText,
      dateTabs: [
        { value: todayText, label: '今天', short: todayText.slice(5) },
        { value: tomorrow(), label: '明天', short: tomorrow().slice(5) },
      ],
    });
    this.loadResource();
    this.loadAvailability();
  },

  onPullDownRefresh() {
    const that = this;
    Promise.all([this.loadResource(), this.loadAvailability()]).finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  // 【输入】无（用 data.id 场地 id）。
  // 【输出】Promise；成功后填充场地信息 resource、设施 facilities、维护封场 maintenance。
  // 【逻辑】调 GET /resources/:id -> 补类型名和图片 -> 按 resources.type 从 FACILITIES 映射设施列表。
  // 【边界】未知类型设施为空数组；维护窗口时间截成 YYYY-MM-DD HH:mm。
  // 【参数扰动】场地字段（name/capacity/open_from/open_to/image_url）在表 resources；
  //         维护封场在表 maintenance_windows（resource_id/start_at/end_at），
  //         由后端 services/availability.js 计算空闲段时扣除。
  loadResource() {
    const that = this;
    return get('/resources/' + this.data.id)
      .then(function (data) {
        that.setData({
          resource: Object.assign({}, data.resource, {
            typeLabel: typeLabel(data.resource.type),
            image: venueImage(data.resource.id, data.resource.type, data.resource.imageUrl),
          }),
          facilities: FACILITIES[data.resource.type] || [],
          maintenance: (data.maintenance || []).map(function (item) {
            return Object.assign({}, item, {
              startAtText: shortDateTime(item.startAt),
              endAtText: shortDateTime(item.endAt),
            });
          }),
        });
      })
      .catch(function (error) {
        showError(error);
      });
  },

  // 【输入】无（用 data.id 场地 id、data.date 日期）。
  // 【输出】Promise；更新 segments（连续空闲段，含分钟数）和 slots（30 分钟粒度槽位）。
  // 【逻辑】调 GET /resources/:id/availability?date=YYYY-MM-DD，按起止时间算每段多少分钟。
  // 【边界】当天没有空闲时段时 segments 为空数组，页面显示无可约时段。
  loadAvailability() {
    const that = this;
    this.setData({ loading: true });
    return get('/resources/' + this.data.id + '/availability', { date: this.data.date })
      .then(function (data) {
        const segments = (data.segments || []).map(function (segment) {
          const start = new Date(segment.start.replace(' ', 'T')).getTime();
          const end = new Date(segment.end.replace(' ', 'T')).getTime();
          return Object.assign({}, segment, {
            minutes: Math.round((end - start) / 60000),
          });
        });
        that.setData({
          slots: data.slots || [],
          segments: segments,
        });
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  setDate(event) {
    const date = event.currentTarget.dataset.date;
    if (date === this.data.date) return;
    this.setData({ date: date });
    this.loadAvailability();
  },

  // 【输入】点击的空闲段 data-start、data-end；【输出】无。
  // 跳 booking.js 时带上场地、日期和这段起止时间，预约页会据此预选开始时间和时长。
  goBooking(event) {
    const start = event.currentTarget.dataset.start;
    const end = event.currentTarget.dataset.end;
    wx.navigateTo({
      url:
        '/pages/booking/booking?resourceId=' + this.data.id +
        '&date=' + this.data.date +
        '&segmentStart=' + encodeURIComponent(start) +
        '&segmentEnd=' + encodeURIComponent(end),
    });
  },
});
