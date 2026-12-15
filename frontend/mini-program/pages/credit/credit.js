/**
 * pages/credit/credit.js —— 信用与申诉页：展示信用分、违约流水、超时释放记录和申诉处理结果。
 * 关系：并行调 GET /credit/me、GET /bookings/mine?status=RELEASED、GET /credit/appeals；
 *   提交申诉走 POST /credit/appeals { bookingId, reason }。
 * 规则：扣分/封禁/签到窗等由后端 credit.js、scheduler.js 计算，前端只展示；等级阈值 90/80/70 在 levelInfo()。
 */
const { get, post, showError } = require('../../utils/request');
const { ensureLogin } = require('../../utils/util');

const APPEAL_LABELS = {
  PENDING: '待处理',
  APPROVED: '已通过',
  REJECTED: '已驳回',
};

// 【输入】score：信用分（数字）。
// 【输出】{ label: 等级中文, className: 徽章样式类 }。
// 【逻辑】>=90 优秀，>=80 良好，>=70 一般，其余待改善。
// 【边界】空值或非数字按 0 处理；【参数扰动】改等级阈值就改这里的 90/80/70。
function levelInfo(score) {
  const value = Number(score) || 0;
  if (value >= 90) return { label: '优秀', className: 'level-good' };
  if (value >= 80) return { label: '良好', className: 'level-fair' };
  if (value >= 70) return { label: '一般', className: 'level-watch' };
  return { label: '待改善', className: 'level-risk' };
}

// 【输入】record：一条信用流水（credit_records 表的一行，含 type、status）。
// 【输出】{ typeLabel 类型中文, deltaText 分数变化文案, deltaClass 颜色类 }。
// 【逻辑】NO_SHOW（超时未签到）扣 10 分；APPEAL_REVOKE（申诉撤销）加 10 分；其余是管理员调整。
// 【边界】status=REVOKED 表示违约已被撤销，显示“已恢复”；
// 【参数扰动】改扣分值/新增流水类型 -> 数据库 credit_records.type/status + 后端 services/credit.js + 本函数。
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

  // 【输入】无；【输出】Promise（下拉刷新收尾用），同时更新页面上的信用分、流水、可申诉记录、申诉列表。
  // 【逻辑】三个接口并行：GET /credit/me（信用分/违约次数/流水）、GET /bookings/mine?status=RELEASED
  //         （超时释放的预约）、GET /credit/appeals（已提交申诉）。
  //         再算是否封禁（suspended_until 是否晚于现在），并过滤掉已经申诉过的预约。
  // 【边界】suspendedUntil 为空表示没被封禁；接口失败 showError。
  // 【参数扰动】扣 10 分、3 次封禁 7 天、签到窗 15 分钟 -> 后端 services/credit.js 和 scheduler.js；
  //         表字段：users.credit_score、users.suspended_until、credit_records、appeals。
  //         哪些数据可申诉 -> 后端 /bookings/mine?status=RELEASED 与本函数。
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

  // 【输入】data-id：要申诉的预约 id。
  // 【输出】无返回值；成功后刷新页面数据。
  // 【逻辑】弹可编辑输入框填理由 -> 前端检查至少 5 个字 -> POST /credit/appeals { bookingId, reason }。
  // 【边界】点“取消”关闭弹窗不请求；不足 5 字提示；重复申诉同一预约由后端拦截并提示。
  // 【参数扰动】改申诉理由最少字数 -> 本函数 reason.length < 5 + 后端校验；
  //         申诉字段/处理状态 -> 数据库 appeals（status、result、handled_by 等）。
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
