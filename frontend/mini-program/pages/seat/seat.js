const { get, showError } = require('../../utils/request');
const { ensureLogin } = require('../../utils/util');

Page({
  data: {
    resourceId: null,
    date: '',
    startAt: '',
    endAt: '',
    timeText: '',
    resourceName: '',
    loading: true,
    layout: { rows: 0, cols: 0 },
    rows: [],
    areas: [],
    seats: [],
    seatCount: 0,
    availableCount: 0,
    selectedSeat: null,
    selectedId: null,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const startAt = decodeURIComponent(options.startAt || '');
    const endAt = decodeURIComponent(options.endAt || '');
    this.setData({
      resourceId: options.resourceId,
      date: options.date || '',
      startAt: startAt,
      endAt: endAt,
      timeText: startAt.slice(11, 16) + ' - ' + endAt.slice(11, 16),
      // 页面实例被复用时清掉旧选择，避免带入上一次的座位
      selectedSeat: null,
      selectedId: null,
    });
    this.loadSeats();
  },

  onPullDownRefresh() {
    this.loadSeats().finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  loadSeats() {
    const that = this;
    this.setData({ loading: true });
    return get('/resources/' + this.data.resourceId + '/seats', {
      date: this.data.date,
      startAt: this.data.startAt,
      endAt: this.data.endAt,
    })
      .then(function (data) {
        const selected = that.data.selectedSeat;
        let stillFree = null;
        if (selected) {
          const fresh = (data.seats || []).find(function (seat) {
            return seat.id === selected.id && seat.status === 'AVAILABLE';
          });
          if (fresh) stillFree = fresh;
        }
        that.setData({
          resourceName: data.resourceName,
          layout: data.layout || { rows: 0, cols: 0 },
          rows: data.rows || [],
          areas: data.areas || [],
          seats: data.seats || [],
          seatCount: data.seatCount || 0,
          availableCount: data.availableCount || 0,
          selectedSeat: stillFree,
          selectedId: stillFree ? stillFree.id : null,
        });
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  toggleSeat(event) {
    const id = Number(event.currentTarget.dataset.id);
    const status = event.currentTarget.dataset.status;
    if (status === 'OCCUPIED') {
      wx.showToast({ title: '该座位已被预约', icon: 'none' });
      return;
    }
    if (status === 'DISABLED') {
      wx.showToast({ title: '该座位暂不可用', icon: 'none' });
      return;
    }
    if (this.data.selectedId === id) {
      this.setData({ selectedSeat: null, selectedId: null });
      return;
    }
    const seat = this.data.seats.find(function (item) {
      return item.id === id;
    });
    if (!seat) return;
    this.setData({ selectedSeat: seat, selectedId: id });
  },

  confirmSeat() {
    if (!this.data.selectedSeat) {
      wx.showToast({ title: '请先选择一个座位', icon: 'none' });
      return;
    }
    const channel = this.getOpenerEventChannel && this.getOpenerEventChannel();
    if (channel && channel.emit) {
      channel.emit('seatSelected', this.data.selectedSeat);
    } else {
      wx.setStorageSync('zhiyue_selected_seat', this.data.selectedSeat);
    }
    wx.navigateBack();
  },
});
