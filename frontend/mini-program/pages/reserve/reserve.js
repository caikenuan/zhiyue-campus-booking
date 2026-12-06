const { get, showError } = require('../../utils/request');
const { ensureLogin, today, typeLabel } = require('../../utils/util');

Page({
  data: {
    resources: [],
    filtered: [],
    activeType: '',
    loading: true,
    todayText: '',
    types: [
      { value: '', label: '全部' },
      { value: 'SEMINAR', label: '研讨室' },
      { value: 'STUDY', label: '自习区' },
      { value: 'PIANO', label: '琴房' },
      { value: 'ACTIVITY', label: '活动室' },
      { value: 'SPORTS', label: '运动场地' },
    ],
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

  loadResources() {
    const that = this;
    this.setData({ loading: true });
    return get('/resources')
      .then(function (data) {
        const items = (data.items || []).map(function (item) {
          return Object.assign({}, item, { typeLabel: typeLabel(item.type) });
        });
        that.setData({ resources: items });
        that.applyFilter(items, that.data.activeType);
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
