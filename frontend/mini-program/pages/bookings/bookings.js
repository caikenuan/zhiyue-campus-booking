const { get, post, showError } = require('../../utils/request');
const { ensureLogin, decorateBooking } = require('../../utils/util');
const { venueImage } = require('../../utils/venueImages');

const TABS = [
  { value: 'ALL', label: '全部', statuses: [] },
  { value: 'PENDING', label: '待签到', statuses: ['PENDING', 'PENDING_APPROVAL'] },
  { value: 'DONE', label: '已完成', statuses: ['CHECKED_IN', 'COMPLETED'] },
  { value: 'CANCELLED', label: '已取消', statuses: ['CANCELLED', 'REJECTED'] },
  { value: 'EXPIRED', label: '已过期', statuses: ['RELEASED'] },
];

function toDate(text) {
  return new Date(String(text).replace(' ', 'T'));
}

function decorateItem(booking) {
  const decorated = decorateBooking(booking);
  const startMs = toDate(booking.startAt).getTime();
  const now = Date.now();
  const seatText = booking.seatCode
    ? booking.seatCode + (booking.seatArea ? ' · ' + booking.seatArea : '')
    : '整场预约';
  return Object.assign(decorated, {
    image: venueImage(booking.resourceId, booking.resourceType),
    dateText: String(booking.startAt).slice(0, 10),
    timeText: String(booking.startAt).slice(11, 16) + ' - ' + String(booking.endAt).slice(11, 16),
    seatText: seatText,
    canCheckin: booking.status === 'PENDING',
    canCancel: booking.status === 'PENDING',
    canReschedule:
      booking.status === 'PENDING' &&
      Number(booking.rescheduleCount || 0) < 1 &&
      startMs - now > 60 * 60 * 1000,
    canAppeal: booking.status === 'RELEASED',
  });
}

Page({
  data: {
    tabs: TABS,
    status: 'ALL',
    loading: true,
    errorText: '',
    items: [],
  },

  onShow() {
    if (!ensureLogin()) return;
    this.loadBookings();
  },

  onPullDownRefresh() {
    this.loadBookings().finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  setStatus(event) {
    const status = event.currentTarget.dataset.status;
    if (status === this.data.status) return;
    this.setData({ status: status, items: [] });
    this.loadBookings();
  },

  loadBookings() {
    const that = this;
    const tab = TABS.find(function (item) {
      return item.value === that.data.status;
    }) || TABS[0];
    this.setData({ loading: true, errorText: '' });
    const requests = tab.statuses.length
      ? tab.statuses.map(function (status) {
          return get('/bookings/mine', { status: status });
        })
      : [get('/bookings/mine')];
    return Promise.all(requests)
      .then(function (results) {
        const merged = [];
        results.forEach(function (data) {
          (data.items || []).forEach(function (booking) {
            merged.push(booking);
          });
        });
        merged.sort(function (a, b) {
          return String(b.startAt).localeCompare(String(a.startAt));
        });
        that.setData({ items: merged.map(decorateItem) });
      })
      .catch(function (error) {
        that.setData({ errorText: (error && error.message) || '预约加载失败' });
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  noop() {},

  goDetail(event) {
    wx.navigateTo({ url: '/pages/detail/detail?id=' + event.currentTarget.dataset.id });
  },

  goCheckin() {
    wx.navigateTo({ url: '/pages/checkin/checkin' });
  },

  goReschedule(event) {
    wx.navigateTo({
      url: '/pages/booking/booking?mode=reschedule&bookingId=' + event.currentTarget.dataset.id,
    });
  },

  goAppeal() {
    wx.navigateTo({ url: '/pages/credit/credit?section=appeals' });
  },

  cancelBooking(event) {
    const id = event.currentTarget.dataset.id;
    const that = this;
    wx.showModal({
      title: '取消预约',
      content: '确定取消这次预约吗？名额将立即释放。',
      success: function (result) {
        if (!result.confirm) return;
        post('/bookings/' + id + '/cancel', { reason: '用户主动取消' })
          .then(function () {
            wx.showToast({ title: '已取消', icon: 'success' });
            that.loadBookings();
          })
          .catch(function (error) {
            showError(error);
          });
      },
    });
  },
});
