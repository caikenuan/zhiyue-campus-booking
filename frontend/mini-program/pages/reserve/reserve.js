/**
 * pages/reserve/reserve.js —— 场地列表页：展示全部场地并支持按类型筛选。
 * 关系：GET /resources 拉数据，点卡片跳 venue 详情或 booking 预约页。
 */
const { get, showError } = require('../../utils/request');
const { ensureLogin, today, typeLabel } = require('../../utils/util');
const { withVenueImages } = require('../../utils/venueImages');

const TYPE_ORDER = ['SEMINAR', 'STUDY', 'PIANO', 'ACTIVITY', 'SPORTS'];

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

Page({
  data: {
    resources: [],
    filtered: [],
    activeType: '',
    loading: true,
    todayText: '',
    types: [{ value: '', label: '全部' }],
  },

  onShow() {
    if (!ensureLogin()) return;
    this.setData({ todayText: today() });
    this.loadResources();
  },

  onPullDownRefresh() {
    this.loadResources().finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  // 【输入】无；【输出】Promise，更新 resources/types/filtered。
  // 【逻辑】GET /resources 拉全部场地 -> 补类型名和图片 -> 生成筛选项 -> 按当前类型过滤。
  // 【边界】无场地时 filtered 为空；接口失败 showError。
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

  // 【输入】items 全部场地、activeType 当前类型；【输出】无，更新 filtered。
  // 逻辑与首页 index.js 的 applyFilter() 相同，空类型表示全部。
  applyFilter(items, activeType) {
    const filtered = activeType
      ? items.filter(function (item) { return item.type === activeType; })
      : items;
    this.setData({ filtered: filtered, activeType: activeType });
  },

  setType(event) {
    this.applyFilter(this.data.resources, event.currentTarget.dataset.type);
  },

  goBook(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({
      url: '/pages/booking/booking?resourceId=' + id + '&date=' + today(),
    });
  },

  goVenue(event) {
    wx.navigateTo({ url: '/pages/venue/venue?id=' + event.currentTarget.dataset.id });
  },

  goAi() {
    wx.switchTab({ url: '/pages/ai/ai' });
  },
});
