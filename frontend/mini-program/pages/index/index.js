/**
 * pages/index/index.js —— 首页：展示用户信息、场地列表（可按类型筛选）和快捷入口。
 * 关系：onShow 调 GET /resources 拉场地，点卡片跳 venue 详情或 booking 预约页。
 */
const { get, showError } = require('../../utils/request');
const { ensureLogin, today, typeLabel } = require('../../utils/util');
const { withVenueImages } = require('../../utils/venueImages');

const TYPE_ORDER = ['SEMINAR', 'STUDY', 'PIANO', 'ACTIVITY', 'SPORTS'];

// 【输入】items：场地列表（来自 GET /resources，每项有 type/typeLabel）。
// 【输出】筛选项数组 [{ value 类型值, label 中文名 }]，第一项固定是“全部”。
// 【逻辑】按 TYPE_ORDER 固定顺序生成，数据库里新增的未知类型追加到末尾。
// 【边界】列表为空时只剩“全部”；【参数扰动】新增场地类型 -> utils/util.js TYPE_LABELS + 本页 TYPE_ORDER。
function buildTypes(items) {
  const labels = {};
  (items || []).forEach(function (item) {
    if (item.type) labels[item.type] = item.typeLabel || typeLabel(item.type);
  });
  const types = [{ value: '', label: '全部' }];
  TYPE_ORDER.forEach(function (type) {
    if (labels[type]) types.push({ value: type, label: labels[type] });
  });
  Object.keys(labels).forEach(function (type) {
    if (TYPE_ORDER.indexOf(type) === -1) types.push({ value: type, label: labels[type] });
  });
  return types;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

Page({
  data: {
    user: {},
    avatarText: '智',
    resources: [],
    filtered: [],
    activeType: '',
    loading: true,
    todayText: '',
    types: [{ value: '', label: '全部' }],
  },

  onShow() {
    if (!ensureLogin()) return;
    const now = new Date();
    const user = wx.getStorageSync('user') || {};
    this.setData({
      user: user,
      avatarText: user.name ? String(user.name).slice(0, 1) : '智',
      todayText: today() + ' 周' + WEEKDAYS[now.getDay()],
    });
    this.loadResources();
  },

  onPullDownRefresh() {
    this.loadResources().finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  // 【输入】无；【输出】Promise（下拉刷新收尾用），更新 resources/types/filtered。
  // 【逻辑】调 GET /resources 拿全部场地 -> 补类型中文名和封面图（venueImages）-> buildTypes() 生成筛选项
  //         -> applyFilter() 按当前选中类型过滤。
  // 【边界】没有场地时 filtered 为空数组，页面显示空态；接口失败 showError。
  loadResources() {
    const that = this;
    this.setData({ loading: true });
    return get('/resources')
      .then(function (data) {
        const items = withVenueImages((data.items || []).map(function (item) {
          return Object.assign({}, item, { typeLabel: typeLabel(item.type) });
        }));
        const types = buildTypes(items);
        const activeType = types.some(function (item) { return item.value === that.data.activeType; })
          ? that.data.activeType
          : '';
        that.setData({ resources: items, types: types });
        that.applyFilter(items, activeType);
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  // 【输入】items 全部场地、activeType 当前类型（空字符串表示全部）；
  // 【输出】无，更新 filtered 列表；【边界】类型为空不过滤，返回全部。
  applyFilter(items, activeType) {
    const filtered = activeType
      ? items.filter(function (item) { return item.type === activeType; })
      : items;
    this.setData({ filtered: filtered, activeType: activeType });
  },

  setType(event) {
    this.applyFilter(this.data.resources, event.currentTarget.dataset.type);
  },

  goVenue(event) {
    wx.navigateTo({ url: '/pages/venue/venue?id=' + event.currentTarget.dataset.id });
  },

  goBook(event) {
    wx.navigateTo({
      url: '/pages/booking/booking?resourceId=' + event.currentTarget.dataset.id + '&date=' + today(),
    });
  },

  goAi() {
    wx.switchTab({ url: '/pages/ai/ai' });
  },

  goCheckin() {
    wx.navigateTo({ url: '/pages/checkin/checkin' });
  },

  goBookings() {
    wx.navigateTo({ url: '/pages/bookings/bookings' });
  },

  goCredit() {
    wx.navigateTo({ url: '/pages/credit/credit' });
  },
});
