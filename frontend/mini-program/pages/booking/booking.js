const app = getApp();
const { get, post, showError } = require('../../utils/request');
const { ensureLogin, today, tomorrow, dateLabel, typeLabel } = require('../../utils/util');
const { venueImage } = require('../../utils/venueImages');

const STEP_MINUTES = 30;
const MAX_MINUTES = 240;
const DEFAULT_MINUTES = 120;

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

  onLoad(options) {
    if (!ensureLogin()) return;
    const mode = options.mode === 'reschedule' ? 'reschedule' : 'create';
    const dateText = options.date || today();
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

  loadAvailability(dateText, preferredStart, preferredMinutes) {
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

        let startIndex = 0;
        if (preferredStart) {
          // segmentStart 可能是完整时间（YYYY-MM-DD HH:mm:ss），这里统一取 HH:mm 比较。
          const preferredTime = preferredStart.length > 5
            ? preferredStart.slice(11, 16)
            : preferredStart;
          const found = options.findIndex(function (item) {
            return item.value.slice(11, 16) === preferredTime;
          });
          if (found >= 0) startIndex = found;
        }
        that.setData({
          segments: segments,
          startOptions: options,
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
    if (dateText === this.data.date) return;
    if (this.data.mode === 'create') {
      this.setData({ selectedSeat: null });
    }
    this.loadAvailability(dateText);
  },

  setStart(event) {
    const index = Number(event.currentTarget.dataset.index);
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

  chooseSeat() {
    const selected = this.currentSelection();
    if (!selected) {
      wx.showToast({ title: '请先选择预约时间', icon: 'none' });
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

  // 选座页可能同时调整了日期/时间，这里把结果同步回确认页。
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

  submit() {
    if (this.data.submitting) return;
    const selected = this.currentSelection();
    if (!selected) {
      wx.showToast({ title: '请先选择预约时间', icon: 'none' });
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
