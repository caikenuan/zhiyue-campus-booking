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
