/**
 * pages/detail/detail.js —— 预约详情页：查看预约状态，提供签到、取消、续约、改签入口。
 * 关系：调用 GET /bookings/:id；签到/取消/续约分别 POST /bookings/:id/checkin、/cancel、/renew；
 *   改签跳 booking?mode=reschedule。按钮显隐只是前端提示，真正校验在后端 services/booking.js。
 * 规则：仅 PENDING 可签到/取消/改签；改签需未改签过且距开始 >60 分钟；续约需有座位。
 */
const { get, post, showError } = require('../../utils/request');
const { ensureLogin, decorateBooking, statusLabel } = require('../../utils/util');
const { venueImage } = require('../../utils/venueImages');

const STATUS_TIPS = {
  PENDING: '到场后扫描场地签到码签到，签到窗口为开始后 15 分钟内；超时未签到将释放场地并记一次违约。',
  CHECKED_IN: '已签到，请按时使用场地。',
  COMPLETED: '本次预约已完成。',
  CANCELLED: '本次预约已取消，名额已释放。',
  RELEASED: '超时未签到，系统已自动释放场地并计入违约。如需说明情况，可到信用页提交申诉。',
  PENDING_APPROVAL: '预约正在等待管理员审批。',
  REJECTED: '预约未通过审批。',
};

function pad(value) {
  return value < 10 ? '0' + value : String(value);
}

function toDate(text) {
  return new Date(String(text).replace(' ', 'T'));
}

function formatDateTime(date) {
  return (
    date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
  );
}

function durationText(minutes) {
  if (minutes < 60) return minutes + ' 分钟';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? hours + ' 小时' : hours + ' 小时 ' + rest + ' 分钟';
}

Page({
  data: {
    id: null,
    loading: true,
    booking: {},
    statusTip: '',
    extendOptions: [],
    canRenew: false,
    canCheckin: false,
    canCancel: false,
    canReschedule: false,
    submitting: false,
    justCreated: false,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({
      id: options.id,
      justCreated: options.created === '1',
    });
    this.loadDetail();
  },

  onPullDownRefresh() {
    const that = this;
    this.loadDetail().finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  // 【输入】无（用页面里的 data.id 预约 id）。
  // 【输出】Promise；成功后填充预约详情、状态提示 statusTip，并算出四个按钮是否显示。
  // 【逻辑】调 GET /bookings/:id -> 补状态中文/时长/图片 -> 按规则计算按钮：
  //         canCheckin/canCancel 要求状态 PENDING；canReschedule 还要求改签次数 <1 且距开始 >60 分钟。
  // 【边界】rescheduleCount 为空按 0 次算；已开始或离开始不足 1 小时不让改签；最后调用 prepareRenew() 算续约。
  // 【参数扰动】改签次数上限（现 1 次）-> 数据库 bookings.reschedule_count + 后端改签校验 +
  //         本函数 canReschedule 的 < 1（detail.js 和 bookings.js 都要同步）。
  //         改提前 60 分钟限制 -> 本函数的 60*60*1000 + 后端对应校验。
  //         按钮只是前端提示，真正拦截在后端 services/booking.js。
  loadDetail() {
    const that = this;
    this.setData({ loading: true });
    return get('/bookings/' + this.data.id)
      .then(function (data) {
        const raw = data.booking;
        const booking = decorateBooking(raw);
        const minutes = Math.round(
          (toDate(raw.endAt).getTime() - toDate(raw.startAt).getTime()) / 60000,
        );
        const decorated = Object.assign(booking, {
          durationLabel: durationText(minutes),
          createdAtText: String(raw.createdAt || '').slice(0, 16),
          checkedInText: raw.checkedInAt ? String(raw.checkedInAt).slice(0, 16) : '',
          checkinPhotoUrl: raw.checkinPhotoUrl || '',
          cancelReason: raw.cancelReason || '',
          image: venueImage(raw.resourceId, raw.resourceType),
        });
        that.setData({
          booking: decorated,
          statusTip: STATUS_TIPS[raw.status] || '',
          canCheckin: raw.status === 'PENDING',
          canCancel: raw.status === 'PENDING',
          canReschedule:
            raw.status === 'PENDING' &&
            Number(raw.rescheduleCount || 0) < 1 &&
            toDate(raw.startAt).getTime() - Date.now() > 60 * 60 * 1000,
        });
        that.prepareRenew(raw);
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  // 【输入】raw：原始预约对象（含 status、seatId、resourceId、endAt）。
  // 【输出】无返回值；更新续约选项 extendOptions 和能否续约 canRenew。
  // 【逻辑】调 GET /resources/:id/availability 查当天空闲段 -> 找从原结束时间开始的空闲段 ->
  //         按 30 分钟一档生成最多 6 档（且最多 240 分钟）。
  // 【边界】状态不是 PENDING/CHECKED_IN、旧整场预约没座位（seatId 为空）、
  //         原结束时间之后没有空闲段、接口失败时，都隐藏续约按钮。
  // 【参数扰动】续约最长 240 分钟/最多 6 档 -> 本函数 Math.min(240, ...) 和 options.length < 6，
  //         以及后端 services/booking.js 的续约逻辑（时段写入 booking_slots、seat_slots）。
  prepareRenew(raw) {
    const that = this;
    if (raw.status !== 'PENDING' && raw.status !== 'CHECKED_IN') {
      this.setData({ extendOptions: [], canRenew: false });
      return;
    }
    // 旧版整场预约没有座位，不支持续约。
    if (!raw.seatId) {
      this.setData({ extendOptions: [], canRenew: false });
      return;
    }
    const date = String(raw.startAt).slice(0, 10);
    get('/resources/' + raw.resourceId + '/availability', { date: date })
      .then(function (data) {
        const segment = (data.segments || []).find(function (item) {
          return item.start === raw.endAt;
        });
        if (!segment) {
          that.setData({ extendOptions: [], canRenew: false });
          return;
        }
        const start = toDate(raw.endAt).getTime();
        const end = toDate(segment.end).getTime();
        const maxMinutes = Math.min(240, Math.round((end - start) / 60000));
        const options = [];
        for (let minutes = 30; minutes <= maxMinutes && options.length < 6; minutes += 30) {
          options.push({
            minutes: minutes,
            label: '延长 ' + durationText(minutes),
            endAt: formatDateTime(new Date(start + minutes * 60000)),
          });
        }
        that.setData({ extendOptions: options, canRenew: options.length > 0 });
      })
      .catch(function () {
        that.setData({ extendOptions: [], canRenew: false });
      });
  },

  // 【输入】无（用 data.id）。
  // 【输出】无返回值；成功后刷新详情。
  // 【逻辑】调 POST /bookings/:id/checkin {} 直接签到；状态是否 PENDING、是否在开始后 15 分钟内由后端校验。
  // 【边界】不在签到时间窗、预约已释放等失败时 showError 显示原因；submitting 防连点。
  checkin() {
    const that = this;
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    post('/bookings/' + this.data.id + '/checkin', {})
      .then(function () {
        wx.showToast({ title: '签到成功', icon: 'success' });
        that.loadDetail();
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ submitting: false });
      });
  },

  goScanCheckin() {
    wx.navigateTo({ url: '/pages/checkin/checkin' });
  },

  // 【输入】无（用 data.id）。
  // 【输出】无返回值；成功提示并刷新详情，状态变为 CANCELLED。
  // 【逻辑】弹窗二次确认 -> 调 POST /bookings/:id/cancel { reason: '用户主动取消' }。
  // 【边界】点“取消”关闭弹窗不请求；非 PENDING 预约后端会拒绝，showError 提示。
  cancel() {
    const that = this;
    wx.showModal({
      title: '取消预约',
      content: '确定取消这次预约吗？名额将立即释放。',
      success: function (result) {
        if (!result.confirm) return;
        post('/bookings/' + that.data.id + '/cancel', { reason: '用户主动取消' })
          .then(function () {
            wx.showToast({ title: '已取消', icon: 'success' });
            that.loadDetail();
          })
          .catch(function (error) {
            showError(error);
          });
      },
    });
  },

  // 【输入】用户在 ActionSheet 里选的延长时长（来自 prepareRenew 生成的 extendOptions）。
  // 【输出】无返回值；续约成功后跳到新的预约详情。
  // 【逻辑】调 POST /bookings/:id/renew { newEndAt }，后端生成新预约并延长时段槽位。
  // 【边界】没有可选时长直接返回；用户关闭弹窗不报错；所选时段被别人占了由后端返回错误。
  renew() {
    const that = this;
    const options = this.data.extendOptions;
    if (options.length === 0) return;
    wx.showActionSheet({
      itemList: options.map(function (item) {
        return item.label + '（至 ' + item.endAt.slice(11, 16) + '）';
      }),
      success: function (result) {
        const option = options[result.tapIndex];
        if (!option) return;
        post('/bookings/' + that.data.id + '/renew', { newEndAt: option.endAt })
          .then(function (data) {
            wx.showToast({ title: '续约成功', icon: 'success' });
            setTimeout(function () {
              wx.redirectTo({ url: '/pages/detail/detail?id=' + data.booking.id });
            }, 700);
          })
          .catch(function (error) {
            showError(error);
          });
      },
    });
  },

  previewPhoto() {
    const url = this.data.booking.checkinPhotoUrl;
    if (!url) return;
    wx.previewImage({ urls: [url], current: url });
  },

  // 跳改签页：复用 booking.js 的 mode=reschedule 模式，返回时上一页会自动刷新详情。
  goReschedule() {
    wx.navigateTo({
      url: '/pages/booking/booking?mode=reschedule&bookingId=' + this.data.id,
    });
  },

  goCredit() {
    wx.navigateTo({ url: '/pages/credit/credit' });
  },
});
