/**
 * pages/booking/booking.js —— 预约/改签页：选日期、开始时间、时长和座位，确认后提交预约。
 * 流程：先拿空闲段 -> 生成开始时间/时长选项 -> 必要时进 seat 选座回传 -> submit() 调接口下单或改签。
 * 关系：从 venue/ai/index 进入新建（POST /bookings），从 detail/bookings 进入改签（POST /bookings/:id/reschedule）。
 * 时长规则在本文件 STEP_MINUTES/MAX_MINUTES/DEFAULT_MINUTES 和后端 services/booking.js。
 */
const app = getApp();
const { get, post, showError } = require('../../utils/request');
const { ensureLogin, today, tomorrow, dateLabel, typeLabel } = require('../../utils/util');
const { venueImage } = require('../../utils/venueImages');

// 预约时长规则：最小步长 30 分钟，单笔最长 240 分钟（4 小时），默认 120 分钟（2 小时）。
// 【参数扰动】改时长规则要改三处：
//   1) 本文件这三个常量，以及 rebuildDurations() 里的默认时长选择；
//   2) 后端 backend/src/services/booking.js 的时长校验；
//   3) 数据库表 bookings 的 start_at/end_at 字段，以及记录时段槽位的 booking_slots、seat_slots 表。
const STEP_MINUTES = 30;
const MAX_MINUTES = 240;
const DEFAULT_MINUTES = 120;

function pad(value) {
  return value < 10 ? '0' + value : String(value);
}

function toDate(text) {
  return new Date(String(text).replace(' ', 'T'));
}

// 预约时间合法性判断：统一使用设备本地时间，与后端 +08:00 时区的“当前时间”比较。
function isPastTimestamp(timestamp) {
  return !(timestamp > Date.now());
}

function isPastDate(dateText) {
  return String(dateText) < today();
}

function formatDateTime(date) {
  return (
    date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
  );
}

function timeText(date) {
  return pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function durationText(minutes) {
  if (minutes < 60) return minutes + ' 分钟';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? hours + ' 小时' : hours + ' 小时 ' + rest + ' 分钟';
}

Page({
  data: {
    mode: 'create',
    bookingId: null,
    resourceId: null,
    resource: {},
    image: '',
    fallbackImage: '',
    date: '',
    dateTabs: [],
    loading: true,
    segments: [],
    startOptions: [],
    startIndex: 0,
    durationOptions: [],
    durationIndex: 0,
    selectedSeat: null,
    seatRequired: false,
    originalBooking: {},
    summary: '',
    confirm: {},
    noticeVisible: false,
    submitting: false,
  },

  // 【输入】页面参数 options：mode（create 新建 / reschedule 改签）、resourceId 或 bookingId、date、起止时间。
  // 【输出】无返回值，初始化页面数据并加载场地和空闲时段。
  // 【逻辑】mode=reschedule 走改签加载原预约；否则按新建加载场地和可用时段，并弹一次预约须知。
  // 【边界】mode 不是 reschedule 时一律当新建；segmentStart/segmentEnd 没传时按默认时长处理。
  onLoad(options) {
    if (!ensureLogin()) return;
    const mode = options.mode === 'reschedule' ? 'reschedule' : 'create';
    const requestedDate = options.date || today();
    const dateText = isPastDate(requestedDate) ? today() : requestedDate;
    if (options.date && isPastDate(requestedDate)) {
      wx.showToast({ title: '不能选择已经过去的日期，已切换到今天', icon: 'none' });
    }
    this.setData({
      mode: mode,
      bookingId: options.bookingId || null,
      resourceId: options.resourceId || null,
      date: dateText,
      dateTabs: [
        { value: today(), label: '今天', short: today().slice(5) },
        { value: tomorrow(), label: '明天', short: tomorrow().slice(5) },
      ],
      noticeVisible: mode === 'create' && !app.globalData.bookingNoticeShown,
    });
    wx.setNavigationBarTitle({ title: mode === 'reschedule' ? '改签预约' : '预约场地' });

    if (mode === 'reschedule') {
      this.loadRescheduleBooking(options.bookingId);
    } else {
      this.loadResource();
      const segmentStart = decodeURIComponent(options.segmentStart || '');
      const segmentEnd = decodeURIComponent(options.segmentEnd || '');
      let preferredMinutes = 0;
      if (segmentStart && segmentEnd) {
        preferredMinutes = Math.round(
          (toDate(segmentEnd).getTime() - toDate(segmentStart).getTime()) / 60000,
        );
      }
      this.loadAvailability(dateText, segmentStart, preferredMinutes);
    }
  },

  onPullDownRefresh() {
    const that = this;
    this.loadAvailability(this.data.date).finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  // 【输入】bookingId（要改签的原预约 id）。
  // 【输出】Promise；成功后回填场地、日期、座位并加载可用时段。
  // 【逻辑】GET /bookings/:id 拿原预约 -> 尽量默认选回原来的开始时间和时长，供用户修改。
  // 【边界】旧整场预约没有 seatId，座位保持空；查询失败 showError 提示。
  loadRescheduleBooking(bookingId) {
    const that = this;
    this.setData({ loading: true });
    get('/bookings/' + bookingId)
      .then(function (data) {
        const booking = data.booking;
        const startDate = String(booking.startAt).slice(0, 10);
        that.setData({
          resourceId: booking.resourceId,
          resource: {
            name: booking.resourceName,
            building: booking.building,
            room: booking.room,
            type: booking.resourceType,
            typeLabel: typeLabel(booking.resourceType),
          },
          image: venueImage(booking.resourceId, booking.resourceType),
          fallbackImage: venueImage(booking.resourceId, booking.resourceType),
          date: startDate,
          originalBooking: booking,
          selectedSeat: booking.seatId
            ? {
                id: booking.seatId,
                code: booking.seatCode,
                area: booking.seatArea,
                status: 'AVAILABLE',
              }
            : null,
        });
        const originalMinutes = Math.round(
          (toDate(booking.endAt).getTime() - toDate(booking.startAt).getTime()) / 60000,
        );
        return that.loadAvailability(
          startDate,
          String(booking.startAt).slice(11, 16),
          originalMinutes,
        );
      })
      .catch(function (error) {
        showError(error);
      });
  },

  loadResource() {
    const that = this;
    get('/resources/' + this.data.resourceId)
      .then(function (data) {
        that.setData({
          resource: Object.assign({}, data.resource, {
            typeLabel: typeLabel(data.resource.type),
          }),
          image: venueImage(data.resource.id, data.resource.type, data.resource.imageUrl),
          fallbackImage: venueImage(data.resource.id, data.resource.type),
        });
      })
      .catch(function (error) {
        showError(error);
      });
  },

  // 【输入】dateText（日期 YYYY-MM-DD）、preferredStart（预选开始时间，可不传）、
  //         preferredMinutes（预选时长，改签/从详情进入时带）。
  // 【输出】Promise；成功后更新 segments（空闲段）、startOptions（可选开始时间）、startIndex、seatRequired。
  // 【逻辑】调 GET /resources/:id/availability 拿空闲段 -> 每 30 分钟切一个可选开始时间，
  //         并记下该开始时间最多能约多久（不超出空闲段、不超过 4 小时）。
  // 【边界】当天没有空闲段时 startOptions 为空，不能提交；预选时间找不到就选第一项；
  //         seatCount=0 的场地不需要选座（seatRequired=false）。
  // 【参数扰动】空闲时段计算在后端 services/availability.js（涉及表 maintenance_windows、bookings、
  //         booking_slots、seat_slots）；前端可选时间逻辑在本函数。
  loadAvailability(dateText, preferredStart, preferredMinutes) {
    if (isPastDate(dateText)) {
      wx.showToast({ title: '不能选择已经过去的日期', icon: 'none' });
      this.setData({
        loading: false,
        segments: [],
        startOptions: [],
        durationOptions: [],
        summary: '',
        confirm: {},
      });
      return Promise.resolve();
    }
    const that = this;
    this.setData({ loading: true, date: dateText, segments: [] });
    return get('/resources/' + this.data.resourceId + '/availability', { date: dateText })
      .then(function (data) {
        const segments = (data.segments || []).map(function (segment) {
          return {
            start: segment.start,
            end: segment.end,
            startTime: segment.startTime,
            endTime: segment.endTime,
          };
        });
        const options = [];
        segments.forEach(function (segment) {
          const segmentStart = toDate(segment.start).getTime();
          const segmentEnd = toDate(segment.end).getTime();
          for (
            let cursor = segmentStart;
            cursor + STEP_MINUTES * 60000 <= segmentEnd;
            cursor += STEP_MINUTES * 60000
          ) {
            const start = new Date(cursor);
            options.push({
              value: formatDateTime(start),
              label: timeText(start),
              timestamp: cursor,
              maxMinutes: Math.min(MAX_MINUTES, Math.round((segmentEnd - cursor) / 60000)),
            });
          }
        });

        // 过滤已经过去的开始时间：今天只保留当前时间之后的时段，未来日期不受影响。
        const availableOptions = options.filter(function (item) {
          return !isPastTimestamp(item.timestamp);
        });

        let startIndex = 0;
        if (preferredStart) {
          // segmentStart 可能是完整时间（YYYY-MM-DD HH:mm:ss），这里统一取 HH:mm 比较。
          const preferredTime = preferredStart.length > 5
            ? preferredStart.slice(11, 16)
            : preferredStart;
          const found = availableOptions.findIndex(function (item) {
            return item.value.slice(11, 16) === preferredTime;
          });
          if (found >= 0) startIndex = found;
        }
        that.setData({
          segments: segments,
          startOptions: availableOptions,
          startIndex: startIndex,
          seatRequired: Number(data.seatCount || 0) > 0,
          selectedSeat: that.data.mode === 'reschedule' ? that.data.selectedSeat : null,
        });
        that.rebuildDurations(startIndex, preferredMinutes);
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  // 【输入】startIndex（开始时间下标）、preferredMinutes（预选时长，可不传）。
  // 【输出】无返回值；更新 durationOptions（时长选项）和 durationIndex（选中时长），并刷新确认卡片。
  // 【逻辑】从 30 分钟起按 30 分钟递增，最多到该开始时间所在空闲段剩余时长或 240 分钟；
  //         默认选 2 小时，不够 2 小时就选最大可选时长。
  // 【边界】离闭馆越近可选时长越少（如只剩 30 分钟就只能选 30 分钟）；没有开始时间时清空选项。
  // 【参数扰动】改默认/最长时长 -> DEFAULT_MINUTES/MAX_MINUTES + 后端 services/booking.js 校验。
  rebuildDurations(startIndex, preferredMinutes) {
    const start = this.data.startOptions[startIndex];
    if (!start) {
      this.setData({ durationOptions: [], durationIndex: 0, summary: '', confirm: {} });
      return;
    }
    const options = [];
    for (
      let minutes = STEP_MINUTES;
      minutes <= start.maxMinutes && minutes <= MAX_MINUTES;
      minutes += STEP_MINUTES
    ) {
      options.push({
        minutes: minutes,
        label: durationText(minutes),
        end: formatDateTime(new Date(start.timestamp + minutes * 60000)),
      });
    }
    let durationIndex = 0;
    if (preferredMinutes) {
      const found = options.findIndex(function (item) { return item.minutes === preferredMinutes; });
      if (found >= 0) durationIndex = found;
    } else {
      const twoHours = options.findIndex(function (item) { return item.minutes === DEFAULT_MINUTES; });
      durationIndex = twoHours >= 0 ? twoHours : Math.max(0, options.length - 1);
    }
    this.setData({ durationOptions: options, durationIndex: durationIndex });
    this.updateConfirm(startIndex, durationIndex);
  },

  // 【输入】startIndex（开始时间下标）、durationIndex（时长下标）。
  // 【输出】无返回值；把日期、时间、座位汇总成确认卡片数据 confirm 和 summary。
  // 【边界】没选座位时按场景显示“未选择 / 无需选座 / 整场预约（无固定座位）”。
  updateConfirm(startIndex, durationIndex) {
    const start = this.data.startOptions[startIndex];
    const duration = this.data.durationOptions[durationIndex];
    const seat = this.data.selectedSeat;
    if (!start || !duration) {
      this.setData({ summary: '', confirm: {} });
      return;
    }
    const time = start.label + ' - ' + duration.end.slice(11, 16);
    const confirm = {
      resourceName: this.data.resource.name || '场地',
      location: (this.data.resource.building || '') + ' ' + (this.data.resource.room || ''),
      dateText: dateLabel(this.data.date) + ' ' + this.data.date,
      timeText: time,
      seatText: seat
        ? seat.code + (seat.area ? ' · ' + seat.area : '')
        : (this.data.mode === 'reschedule' ? '整场预约（无固定座位）' : (this.data.seatRequired ? '未选择' : '无需选座')),
    };
    this.setData({
      summary: confirm.dateText + ' ' + time + (seat ? ' · 座位 ' + seat.code : ''),
      confirm: confirm,
    });
  },

  setDate(event) {
    const dateText = event.currentTarget.dataset.date;
    if (isPastDate(dateText)) {
      wx.showToast({ title: '不能选择已经过去的日期', icon: 'none' });
      return;
    }
    if (dateText === this.data.date) return;
    if (this.data.mode === 'create') {
      this.setData({ selectedSeat: null });
    }
    this.loadAvailability(dateText);
  },

  setStart(event) {
    const index = Number(event.currentTarget.dataset.index);
    const option = this.data.startOptions[index];
    if (!option) return;
    if (isPastTimestamp(option.timestamp)) {
      wx.showToast({ title: '该时段已过去，请重新选择当前时间之后的时段', icon: 'none' });
      this.loadAvailability(this.data.date);
      return;
    }
    this.setData({
      startIndex: index,
      selectedSeat: this.data.mode === 'create' ? null : this.data.selectedSeat,
    });
    this.rebuildDurations(index);
  },

  setDuration(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({
      durationIndex: index,
      selectedSeat: this.data.mode === 'create' ? null : this.data.selectedSeat,
    });
    this.updateConfirm(this.data.startIndex, index);
  },

  currentSelection() {
    const start = this.data.startOptions[this.data.startIndex];
    const duration = this.data.durationOptions[this.data.durationIndex];
    if (!start || !duration) return null;
    return { start: start, duration: duration };
  },

  // 【输入】无（读当前选中的时间）。
  // 【输出】无返回值；跳到 pages/seat/seat 选座，选好通过 eventChannel 的 seatSelected 事件传回。
  // 【逻辑】把场地、日期、开始/结束时间带给选座页；选座页可能同时改时间，回传后由 applySeatSelection() 同步。
  // 【边界】还没选时间时提示先选时间；改签只允许改时间不允许换座，直接提示并返回。
  // 【参数扰动】选座页地址与事件名 seatSelected 需与 pages/seat/seat.js 的 confirm() 保持一致。
  chooseSeat() {
    const selected = this.currentSelection();
    if (!selected) {
      wx.showToast({ title: '请先选择预约时间', icon: 'none' });
      return;
    }
    if (isPastTimestamp(toDate(selected.start.value).getTime())) {
      wx.showToast({ title: '所选时间已过去，请重新选择当前时间之后的时段', icon: 'none' });
      this.loadAvailability(this.data.date);
      return;
    }
    if (this.data.mode === 'reschedule') {
      wx.showToast({ title: '改签只调整时间，不更换座位', icon: 'none' });
      return;
    }
    const that = this;
    wx.navigateTo({
      url:
        '/pages/seat/seat?resourceId=' + this.data.resourceId +
        '&date=' + this.data.date +
        '&startAt=' + encodeURIComponent(selected.start.value) +
        '&endAt=' + encodeURIComponent(selected.duration.end) +
        '&return=1',
      events: {
        seatSelected: function (payload) {
          that.applySeatSelection(payload);
        },
      },
    });
  },

  // 【输入】payload：选座页回传的 { seat 座位, date 日期, startAt 开始, endAt 结束 }。
  // 【输出】无返回值；把选中的座位和可能变化的时间同步回预约页。
  // 【逻辑】日期或开始时间变了 -> 重新拉可用时段并恢复座位；只有时长变了 -> 重建时长选项；
  //         都没变 -> 直接更新确认卡片。
  // 【边界】同时兼容直接传 seat 对象的旧写法。
  applySeatSelection(payload) {
    const that = this;
    const seat = payload && payload.seat ? payload.seat : payload;
    if (!seat) return;
    const date = (payload && payload.date) || this.data.date;
    const startAt = (payload && payload.startAt) || '';
    const endAt = (payload && payload.endAt) || '';
    const currentStart = this.data.startOptions[this.data.startIndex];
    const currentDuration = this.data.durationOptions[this.data.durationIndex];
    const startChanged = Boolean(startAt) && (
      date !== this.data.date ||
      !currentStart ||
      startAt.slice(0, 16) !== currentStart.value.slice(0, 16)
    );
    const minutes = startAt && endAt
      ? Math.round((toDate(endAt).getTime() - toDate(startAt).getTime()) / 60000)
      : 0;

    const apply = function () {
      that.setData({ selectedSeat: seat });
      that.updateConfirm(that.data.startIndex, that.data.durationIndex);
    };

    if (startChanged) {
      this.loadAvailability(date, startAt.slice(11, 16), minutes).then(apply);
      return;
    }
    if (minutes && currentDuration && endAt.slice(0, 16) !== currentDuration.end.slice(0, 16)) {
      this.rebuildDurations(this.data.startIndex, minutes);
    }
    apply();
  },

  acknowledgeNotice() {
    app.globalData.bookingNoticeShown = true;
    this.setData({ noticeVisible: false });
  },

  onImageError() {
    if (this.data.fallbackImage && this.data.image !== this.data.fallbackImage) {
      this.setData({ image: this.data.fallbackImage });
    }
  },

  openNotice() {
    this.setData({ noticeVisible: true });
  },

  noop() {},

  // 【输入】页面当前选中的开始时间、时长和座位（data 里）。
  // 【输出】无返回值；成功后提示并跳预约详情（改签则返回上一页并刷新详情）。
  // 【逻辑】新建调 POST /bookings（传 resourceId、startAt、endAt、seatId）；
  //         改签调 POST /bookings/:id/reschedule（只传 startAt、endAt）。
  // 【边界】submitting 防连点；新建且有座位但没选座时，提示并自动打开选座页；
  //         座位/时段被别人先占，后端返回 409，这里 showError 展示后端提示。
  // 【参数扰动】比如新增“备注”字段：本函数 payload、后端 routes/bookings.js 校验、
  //         bookings 表加列（database/schema.sql + 迁移脚本）三处都要改。
  submit() {
    if (this.data.submitting) return;
    const selected = this.currentSelection();
    if (!selected) {
      wx.showToast({ title: '请先选择预约时间', icon: 'none' });
      return;
    }
    // 提交前再次校验：页面停留过久或页面参数携带了过去的日期/时段，都不能提交。
    if (isPastDate(this.data.date) || isPastTimestamp(toDate(selected.start.value).getTime())) {
      wx.showToast({ title: '不能预约已经过去的时段，请选择当前时间之后的时段', icon: 'none' });
      this.loadAvailability(isPastDate(this.data.date) ? today() : this.data.date);
      return;
    }
    if (this.data.mode === 'create' && this.data.seatRequired && !this.data.selectedSeat) {
      wx.showToast({ title: '请先选择座位', icon: 'none' });
      this.chooseSeat();
      return;
    }

    const that = this;
    const payload = {
      startAt: selected.start.value,
      endAt: selected.duration.end,
    };
    this.setData({ submitting: true });
    const request = this.data.mode === 'reschedule'
      ? post('/bookings/' + this.data.bookingId + '/reschedule', payload)
      : post('/bookings', Object.assign({}, payload, {
          resourceId: Number(this.data.resourceId),
          seatId: this.data.selectedSeat ? this.data.selectedSeat.id : null,
        }));

    request
      .then(function (data) {
        wx.showToast({
          title: that.data.mode === 'reschedule' ? '改签成功' : '预约成功',
          icon: 'success',
          duration: 800,
        });
        setTimeout(function () {
          if (that.data.mode === 'reschedule') {
            const pages = getCurrentPages();
            const previous = pages[pages.length - 2];
            if (previous && typeof previous.loadDetail === 'function') {
              previous.loadDetail();
            }
            wx.navigateBack();
            return;
          }
          wx.redirectTo({ url: '/pages/detail/detail?id=' + data.booking.id + '&created=1' });
        }, 800);
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ submitting: false });
      });
  },
});
