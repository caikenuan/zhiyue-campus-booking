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

  loadScore() {
    const that = this;
    get('/credit/me')
      .then(function (data) {
        that.setData({ score: data.user.creditScore });
      })
      .catch(function () {
        // 信用分加载失败不影响个人页其他功能
      });
  },

  onApiInput(event) {
    this.setData({ apiBase: event.detail.value });
  },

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

  // 消息通知由真实的预约与申诉数据生成，不引入假数据。
  openNotices() {
    this.setData({ noticeVisible: true, noticesLoading: true });
    this.loadNotices();
  },

  closeNotices() {
    this.setData({ noticeVisible: false });
  },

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
