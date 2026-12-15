/**
 * pages/checkin/checkin.js —— 签到页：支持扫码/手输签到码、现场拍照签到、直接签到三种方式。
 * 关系：扫码/手输调 POST /bookings/checkin { qrToken }；拍照先上传照片再 POST /bookings/:id/checkin { photoUrl }；
 *   直接签到 POST /bookings/:id/checkin {}。签到码可以是 bookings.qr_token 或场地 resources.checkin_code。
 * 规则：必须是本人 PENDING 预约且在开始后 15 分钟内签到，校验由后端 services/booking.js 完成。
 */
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

// 签到结果在页面顶部，提交后滚回顶部让用户立即看到结果。
// 【AI 调整处】原先结果在下方容易看不到，提交后统一加了这个滚动（答辩演示签到成功反馈）。
function scrollToResult() {
  if (wx.pageScrollTo) {
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  }
}

Page({
  data: {
    token: '',
    submitting: false,
    loading: true,
    pending: [],
    result: null,
  },

  // 每次进入/返回本页都刷新待签到列表，签到成功后该预约会从列表消失。
  onShow() {
    if (!ensureLogin()) return;
    this.loadPending();
  },

  // 【输入】无。
  // 【输出】无返回值；更新待签到列表 data.pending。
  // 【逻辑】调 GET /bookings/mine?status=PENDING，把每条预约拼上时间文本和座位文本。
  // 【边界】列表为空显示空态；请求失败 showError，保留原列表。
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

  // 【输入】无；调用微信扫一扫（只扫二维码）。
  // 【输出】无；扫码结果字符串交给 submitToken()。
  // 【边界】用户主动取消扫码（errMsg 含 cancel）不弹错误提示。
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

  // 【输入】输入框里的签到码；【输出】无。先判空，再走与扫码相同的 submitToken()；
  // 方便答辩演示或相机不可用时手输。
  manualSubmit() {
    const token = this.data.token.trim();
    if (!token) {
      wx.showToast({ title: '请输入签到码', icon: 'none' });
      return;
    }
    this.submitToken(token);
  },

  // 【输入】token：扫码结果或手输签到码，可以是预约的 bookings.qr_token，也可以是场地的 resources.checkin_code。
  // 【输出】无返回值；结果写入 data.result（成功含预约摘要，失败含后端返回的原因）。
  // 【逻辑】调 POST /bookings/checkin { qrToken } -> 成功显示成功卡片并刷新待签到列表。
  // 【边界】submitting 防重复扫码/连点；签到码无效、不在开始后 15 分钟内、预约已释放都会显示失败原因。
  // 【参数扰动】签到时间窗 15 分钟 -> 后端 services/booking.js；场地签到码字段 -> resources.checkin_code；
  //         预约二维码 -> bookings.qr_token；签到记录表 -> checkins（photo_url、method）。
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
        scrollToResult();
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
        scrollToResult();
      })
      .finally(function () {
        that.setData({ submitting: false });
      });
  },

  // 【输入】data-id：要签到的预约 id。
  // 【输出】无返回值；结果写 data.result 并滚到顶部。
  // 【逻辑】wx.chooseMedia 仅相机拍照 -> upload() 上传得到照片 URL -> POST /bookings/:id/checkin { photoUrl }。
  // 【边界】用户取消拍照不报错；上传失败或签到失败都会显示失败原因。
  // 【参数扰动】照片存在 checkins.photo_url 字段，上传接口在 routes/uploads.js + services/storage.js。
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
            scrollToResult();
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
            scrollToResult();
            showError(error);
          })
          .finally(function () {
            that.setData({ submitting: false });
          });
      },
    });
  },

  // 【输入】data-id：要签到的预约 id。
  // 【输出】无返回值；结果写 data.result 并滚到顶部。
  // 【逻辑】调 POST /bookings/:id/checkin {}，后端校验是否本人、状态是否 PENDING、是否在 15 分钟签到窗内。
  // 【边界】不在签到时间窗或预约状态不对时显示失败原因。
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
        scrollToResult();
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
        scrollToResult();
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
