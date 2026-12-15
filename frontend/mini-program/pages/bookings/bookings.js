/**
 * pages/bookings/bookings.js —— “我的预约”列表页：按状态分 Tab 展示预约，支持取消、改签、申诉入口。
 * 关系：调 GET /bookings/mine（多状态 Tab 并行请求后合并倒序）；点卡片进 detail，取消走 POST /bookings/:id/cancel。
 * Tab 与 bookings.status 映射见 TABS：ALL 全部；PENDING 含 PENDING_APPROVAL；DONE 含 CHECKED_IN/COMPLETED；
 *   CANCELLED 含 CANCELLED/REJECTED；EXPIRED 对应 RELEASED。
 */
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

// 【输入】booking：后端返回的一条预约（含 status、startAt、endAt、seatCode、rescheduleCount 等）。
// 【输出】补上显示字段（状态中文、时间文本、座位文本、图片）和四个按钮开关
//         （canCheckin 签到、canCancel 取消、canReschedule 改签、canAppeal 申诉）。
// 【逻辑】PENDING 可签到/取消；改签还需改签次数 <1 且距开始 >1 小时；RELEASED（超时释放）可申诉。
// 【边界】旧整场预约没有座位号（seatCode 为空）显示“整场预约”。
// 【参数扰动】改按钮规则这里只是显示，真正校验在后端；改签阈值要和 detail.js 保持一致。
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

  // 【输入】无（用当前选中的 Tab data.status）。
  // 【输出】Promise；更新页面列表 data.items。
  // 【逻辑】按 TABS 映射：一个 Tab 对应一个或多个 bookings.status；多个状态就并行调
  //         GET /bookings/mine?status=xxx -> 合并 -> 按开始时间倒序 -> decorateItem() 补按钮。
  // 【边界】某个 Tab 没有数据时显示空态；接口失败写 errorText 并 showError。
  // 【参数扰动】新增预约状态 -> 数据库 bookings.status ENUM + 本文件 TABS +
  //         utils/util.js 的 STATUS_LABELS/CLASSES + 后端状态流转逻辑。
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

  // 【输入】data-id：要取消的预约 id。
  // 【输出】无返回值；成功后刷新当前 Tab 列表。
  // 【逻辑】弹窗确认 -> POST /bookings/:id/cancel，与详情页的取消是同一个后端接口。
  // 【边界】点“取消”关闭弹窗不请求；后端拒绝时 showError 提示。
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
