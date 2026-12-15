/**
 * pages/profile/profile.js —— “我的”页：展示个人信息、信用分，提供消息通知、API 地址设置和退出登录。
 * 关系：GET /credit/me 读信用分；通知由 GET /bookings/mine 和 GET /credit/appeals 的真实数据生成；
 *   API 地址读写 utils/config.js；退出登录清 token/user 后回登录页。
 */
const { get, showError } = require('../../utils/request');
const { ensureLogin } = require('../../utils/util');
const { getApiBase, setApiBase, DEFAULT_API_BASE } = require('../../utils/config');

const ROLE_LABELS = {
  STUDENT: '学生',
  VENUE_ADMIN: '场地管理员',
  COLLEGE_ADMIN: '学院管理员',
};

const APPEAL_STATUS_LABELS = {
  PENDING: '处理中',
  APPROVED: '已通过',
  REJECTED: '已驳回',
};

Page({
  data: {
    user: {},
    avatarText: '智',
    roleLabel: '',
    score: null,
    apiBase: '',
    defaultApiBase: DEFAULT_API_BASE,
    noticeVisible: false,
    noticesLoading: false,
    notices: [],
  },

  onShow() {
    if (!ensureLogin()) return;
    const user = wx.getStorageSync('user') || {};
    this.setData({
      user: user,
      avatarText: user.name ? String(user.name).slice(0, 1) : '智',
      roleLabel: ROLE_LABELS[user.role] || user.role || '学生',
      apiBase: getApiBase(),
    });
    this.loadScore();
  },

  // 【输入】无；【输出】无，更新页面上的信用分 score。
  // 调 GET /credit/me 读取 users.credit_score；失败静默忽略，不影响其他功能。
  loadScore() {
    const that = this;
    get('/credit/me')
      .then(function (data) {
        that.setData({ score: data.user.creditScore });
      })
      .catch(function () {});
  },

  onApiInput(event) {
    this.setData({ apiBase: event.detail.value });
  },

  // 【输入】输入框里的 API 地址；【输出】无。检查 http(s):// 开头，去掉末尾斜杠后调用
  // utils/config.js 的 setApiBase() 保存，用于答辩时在本地后端和阿里云后端之间切换。
  // 【参数扰动】默认地址改 utils/config.js 的 DEFAULT_API_BASE；清除覆盖改本页 resetApiBase()。
  saveApiBase() {
    const value = this.data.apiBase.trim();
    if (!/^https?:\/\//.test(value)) {
      wx.showToast({ title: '请填写 http(s) 开头的地址', icon: 'none' });
      return;
    }
    setApiBase(value.replace(/\/+$/, ''));
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  resetApiBase() {
    setApiBase(DEFAULT_API_BASE);
    this.setData({ apiBase: DEFAULT_API_BASE });
    wx.showToast({ title: '已恢复默认', icon: 'success' });
  },

  // 【输入】无；【输出】无。弹窗确认后清除 token、user 缓存并回到登录页。
  logout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后需要重新输入学号和密码。',
      success: function (result) {
        if (!result.confirm) return;
        wx.removeStorageSync('token');
        wx.removeStorageSync('user');
        wx.reLaunch({ url: '/pages/login/login' });
      },
    });
  },

  goBookings() {
    wx.navigateTo({ url: '/pages/bookings/bookings' });
  },

  goCredit() {
    wx.navigateTo({ url: '/pages/credit/credit' });
  },

  goRecords() {
    wx.navigateTo({ url: '/pages/credit/credit?section=records' });
  },

  goAppeals() {
    wx.navigateTo({ url: '/pages/credit/credit?section=appeals' });
  },

  goCheckin() {
    wx.navigateTo({ url: '/pages/checkin/checkin' });
  },

  goSettings() {
    const query = wx.createSelectorQuery();
    query.select('#settings-card').boundingClientRect();
    query.selectViewport().scrollOffset();
    query.exec(function (res) {
      if (res[0] && res[1]) {
        wx.pageScrollTo({
          scrollTop: res[0].top + res[1].scrollTop - 20,
          duration: 300,
        });
      }
    });
  },

  openNotices() {
    this.setData({ noticeVisible: true, noticesLoading: true });
    this.loadNotices();
  },

  closeNotices() {
    this.setData({ noticeVisible: false });
  },

  // 【输入】无；【输出】无，更新通知列表 data.notices。
  // 【逻辑】并行调 GET /bookings/mine 和 GET /credit/appeals，由真实数据生成通知：
  //         PENDING -> 待签到提醒；PENDING_APPROVAL -> 待审批；RELEASED -> 超时释放可申诉；
  //         申诉记录 -> 处理中/已通过/已驳回。按时间倒序最多取 20 条。
  // 【边界】接口失败 showError 并清空通知，不造假数据。
  // 【参数扰动】新增通知规则 -> 本函数按 bookings.status / appeals.status 分支；
  //         改通知文案/条数 -> 本函数及 loadNotices() 末尾 slice(0, 20)。
  loadNotices() {
    const that = this;
    Promise.all([
      get('/bookings/mine'),
      get('/credit/appeals'),
    ])
      .then(function (results) {
        const notices = [];
        (results[0].items || []).forEach(function (booking) {
          const startText = String(booking.startAt || '').slice(5, 16);
          const name = booking.resourceName || '场地';
          if (booking.status === 'PENDING') {
            notices.push({
              id: 'b' + booking.id,
              type: 'todo',
              title: '待签到提醒',
              text: name + ' ' + startText + ' 开始，请在开始后 15 分钟内完成签到。',
              timeText: startText,
              time: String(booking.startAt || ''),
              bookingId: booking.id,
            });
          } else if (booking.status === 'PENDING_APPROVAL') {
            notices.push({
              id: 'b' + booking.id,
              type: 'pending',
              title: '预约待审批',
              text: name + ' ' + startText + ' 的预约正在等待管理员审批。',
              timeText: startText,
              time: String(booking.startAt || ''),
              bookingId: booking.id,
            });
          } else if (booking.status === 'RELEASED') {
            notices.push({
              id: 'b' + booking.id,
              type: 'danger',
              title: '预约已超时释放',
              text: name + ' ' + startText + ' 超时未签到，已自动释放并记违约，可在信用页申诉。',
              timeText: startText,
              time: String(booking.startAt || ''),
              bookingId: booking.id,
            });
          }
        });
        (results[1].items || []).forEach(function (appeal) {
          const label = APPEAL_STATUS_LABELS[appeal.status] || appeal.status;
          notices.push({
            id: 'a' + appeal.id,
            type: appeal.status === 'REJECTED' ? 'danger' : (appeal.status === 'APPROVED' ? 'success' : 'pending'),
            title: '申诉' + label,
            text: (appeal.resource_name || '预约') + '：' + label +
              (appeal.result ? '，处理意见：' + appeal.result : ''),
            timeText: String(appeal.created_at || '').slice(5, 16),
            time: String(appeal.handled_at || appeal.created_at || ''),
            bookingId: null,
          });
        });
        notices.sort(function (a, b) {
          return String(b.time).localeCompare(String(a.time));
        });
        that.setData({ notices: notices.slice(0, 20) });
      })
      .catch(function (error) {
        showError(error);
        that.setData({ notices: [] });
      })
      .finally(function () {
        that.setData({ noticesLoading: false });
      });
  },

  goNoticeBooking(event) {
    const bookingId = event.currentTarget.dataset.bookingId;
    if (!bookingId) return;
    this.setData({ noticeVisible: false });
    wx.navigateTo({ url: '/pages/detail/detail?id=' + bookingId });
  },

  noop() {},

  about() {
    wx.showModal({
      title: '智约 · 校园共享空间预约平台',
      content: '专业基础实践课程项目\n30 分钟一档 · 单笔最长 4 小时 · 提前 1 天预约',
      showCancel: false,
    });
  },
});
