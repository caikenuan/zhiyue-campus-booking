const { get, post, showError } = require('../../utils/request');
const { ensureLogin } = require('../../utils/util');

const APPEAL_LABELS = {
  PENDING: '待处理',
  APPROVED: '已通过',
  REJECTED: '已驳回',
};

function levelInfo(score) {
  const value = Number(score) || 0;
  if (value >= 90) return { label: '优秀', className: 'level-good' };
  if (value >= 80) return { label: '良好', className: 'level-fair' };
  if (value >= 70) return { label: '一般', className: 'level-watch' };
  return { label: '待改善', className: 'level-risk' };
}

function recordTypeInfo(record) {
  if (record.type === 'NO_SHOW') {
    return {
      typeLabel: '超时未签到',
      deltaText: record.status === 'REVOKED' ? '已恢复' : '-10 分',
      deltaClass: record.status === 'REVOKED' ? 'delta-muted' : 'delta-down',
    };
  }
  if (record.type === 'APPEAL_REVOKE') {
    return { typeLabel: '申诉撤销违约', deltaText: '+10 分', deltaClass: 'delta-up' };
  }
  return { typeLabel: '管理员调整', deltaText: '手动调整', deltaClass: 'delta-muted' };
}

Page({
  data: {
    loading: true,
    score: 100,
    levelLabel: '',
    levelClass: '',
    student: {},
    noShowCount: 0,
    noShowLimit: 3,
    suspended: false,
    suspendedText: '',
    records: [],
    released: [],
    appeals: [],
    submitting: false,
    section: '',
  },

  onLoad(options) {
    this.setData({ section: options.section || '' });
  },

  onShow() {
    if (!ensureLogin()) return;
    this.loadAll();
  },

  onPullDownRefresh() {
    const that = this;
    this.loadAll().finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  loadAll() {
    const that = this;
    this.setData({ loading: true });
    return Promise.all([
      get('/credit/me'),
      get('/bookings/mine', { status: 'RELEASED' }),
      get('/credit/appeals'),
    ])
      .then(function (results) {
        const summary = results[0];
        const suspendedUntil = summary.user.suspendedUntil;
        const suspended = suspendedUntil
          ? new Date(String(suspendedUntil).replace(' ', 'T')).getTime() > Date.now()
          : false;
        const level = levelInfo(summary.user.creditScore);
        const appealItems = results[2].items || [];
        const appealedBookingIds = {};
        appealItems.forEach(function (appeal) {
          if (appeal.booking_id) appealedBookingIds[Number(appeal.booking_id)] = true;
        });
        that.setData({
          score: summary.user.creditScore,
          levelLabel: level.label,
          levelClass: level.className,
          student: summary.user,
          noShowCount: summary.noShowCount,
          noShowLimit: summary.noShowLimit,
          suspended: suspended,
          suspendedText: suspended ? String(suspendedUntil).slice(0, 16) : '',
          records: (summary.records || []).map(function (record) {
            const typeInfo = recordTypeInfo(record);
            return Object.assign({}, record, {
              occurredText: String(record.occurred_at || '').slice(0, 16),
              typeLabel: typeInfo.typeLabel,
              deltaText: typeInfo.deltaText,
              deltaClass: typeInfo.deltaClass,
              statusLabel: record.status === 'REVOKED' ? '已撤销' : '有效',
              canAppeal: record.status === 'VALID' && record.booking_id,
            });
          }),
          released: (results[1].items || [])
            .filter(function (booking) {
              // 已经提交过申诉的预约不再重复展示申诉入口。
              return !appealedBookingIds[Number(booking.id)];
            })
            .map(function (booking) {
              return Object.assign({}, booking, {
                timeText: String(booking.startAt).slice(5, 16),
              });
            }),
          appeals: appealItems.map(function (appeal) {
            return Object.assign({}, appeal, {
              statusLabel: APPEAL_LABELS[appeal.status] || appeal.status,
              createdText: String(appeal.created_at || '').slice(0, 16),
            });
          }),
        });
        that.scrollToSection();
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  scrollToSection() {
    const section = this.data.section;
    if (!section) return;
    const selector = section === 'appeals' ? '#appeals-section' : (section === 'records' ? '#records-section' : '');
    if (!selector) return;
    setTimeout(function () {
      const query = wx.createSelectorQuery();
      query.select(selector).boundingClientRect();
      query.selectViewport().scrollOffset();
      query.exec(function (res) {
        if (res[0] && res[1]) {
          wx.pageScrollTo({
            scrollTop: res[0].top + res[1].scrollTop - 20,
            duration: 300,
          });
        }
      });
    }, 500);
  },

  appeal(event) {
    const that = this;
    const bookingId = Number(event.currentTarget.dataset.id);
    wx.showModal({
      title: '提交申诉',
      editable: true,
      placeholderText: '请说明未签到原因（至少 5 个字）',
      success: function (result) {
        if (!result.confirm) return;
        const reason = (result.content || '').trim();
        if (reason.length < 5) {
          wx.showToast({ title: '申诉理由至少 5 个字', icon: 'none' });
          return;
        }
        post('/credit/appeals', { bookingId: bookingId, reason: reason })
          .then(function () {
            wx.showToast({ title: '申诉已提交', icon: 'success' });
            that.loadAll();
          })
          .catch(function (error) {
            showError(error);
          });
      },
    });
  },
});
