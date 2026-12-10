const { get, post, upload, showError } = require('../../utils/request');
const { ensureLogin } = require('../../utils/util');

function bookingSummary(booking) {
  if (!booking) return null;
  return {
    id: booking.id,
    name: booking.resourceName,
    timeText: String(booking.startAt || '').slice(0, 16) + ' - ' + String(booking.endAt || '').slice(11, 16),
    seatText: booking.seatCode
      ? booking.seatCode + (booking.seatArea ? ' · ' + booking.seatArea : '')
      : '整场预约',
  };
}

Page({
  data: {
    token: '',
    submitting: false,
    loading: true,
    pending: [],
    result: null,
  },

  onShow() {
    if (!ensureLogin()) return;
    this.loadPending();
  },

  loadPending() {
    const that = this;
    this.setData({ loading: true });
    get('/bookings/mine', { status: 'PENDING' })
      .then(function (data) {
        that.setData({
          pending: (data.items || []).map(function (item) {
            return Object.assign({}, item, {
              timeText: String(item.startAt).slice(5, 16) + ' - ' + String(item.endAt).slice(11, 16),
              seatText: item.seatCode
                ? item.seatCode + (item.seatArea ? ' · ' + item.seatArea : '')
                : '整场预约',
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

  onTokenInput(event) {
    this.setData({ token: event.detail.value });
  },

  scan() {
    const that = this;
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ['qrCode'],
      success: function (result) {
        that.submitToken(result.result);
      },
      fail: function (error) {
        const message = (error && error.errMsg) || '';
        if (message.indexOf('cancel') === -1) {
          wx.showToast({ title: '扫码失败，请重试', icon: 'none' });
        }
      },
    });
  },

  manualSubmit() {
    const token = this.data.token.trim();
    if (!token) {
      wx.showToast({ title: '请输入签到码', icon: 'none' });
      return;
    }
    this.submitToken(token);
  },

  submitToken(token) {
    const that = this;
    if (this.data.submitting) return;
    this.setData({ submitting: true, result: null });
    post('/bookings/checkin', { qrToken: token })
      .then(function (data) {
        that.setData({
          token: '',
          result: {
            type: 'success',
            title: '签到成功',
            message: '已记录本次签到，请按时使用场地。',
            booking: bookingSummary(data.booking),
          },
        });
        that.loadPending();
      })
      .catch(function (error) {
        that.setData({
          result: {
            type: 'error',
            title: '签到失败',
            message: (error && error.message) || '签到码无效或不在签到时间内',
            booking: null,
          },
        });
      })
      .finally(function () {
        that.setData({ submitting: false });
      });
  },

  photoCheckin(event) {
    const that = this;
    const id = event.currentTarget.dataset.id;
    if (this.data.submitting) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera'],
      sizeType: ['compressed'],
      success: function (result) {
        const file = result.tempFiles && result.tempFiles[0];
        if (!file) return;
        that.setData({ submitting: true, result: null });
        upload(file.tempFilePath)
          .then(function (data) {
            return post('/bookings/' + id + '/checkin', { photoUrl: data.url });
          })
          .then(function (data) {
            that.setData({
              result: {
                type: 'success',
                title: '签到成功',
                message: '已上传现场照片并完成签到。',
                booking: bookingSummary(data.booking),
              },
            });
            that.loadPending();
          })
          .catch(function (error) {
            that.setData({
              result: {
                type: 'error',
                title: '签到失败',
                message: (error && error.message) || '照片签到失败，请重试',
                booking: null,
              },
            });
            showError(error);
          })
          .finally(function () {
            that.setData({ submitting: false });
          });
      },
    });
  },

  selfCheckin(event) {
    const that = this;
    const id = event.currentTarget.dataset.id;
    if (this.data.submitting) return;
    this.setData({ submitting: true, result: null });
    post('/bookings/' + id + '/checkin', {})
      .then(function (data) {
        that.setData({
          result: {
            type: 'success',
            title: '签到成功',
            message: '已完成本次签到。',
            booking: bookingSummary(data.booking),
          },
        });
        that.loadPending();
      })
      .catch(function (error) {
        that.setData({
          result: {
            type: 'error',
            title: '签到失败',
            message: (error && error.message) || '签到失败，请重试',
            booking: null,
          },
        });
        showError(error);
      })
      .finally(function () {
        that.setData({ submitting: false });
      });
  },

  resetResult() {
    this.setData({ result: null });
  },

  goDetail() {
    const booking = this.data.result && this.data.result.booking;
    if (!booking) return;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + booking.id });
  },
});
