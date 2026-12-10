const { get, post, showError } = require('../../utils/request');
const { ensureLogin, today, tomorrow, typeLabel } = require('../../utils/util');

const STEP_MINUTES = 30;
const DEFAULT_MINUTES = 60;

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

function durationLabel(minutes) {
  if (!minutes) return '60 分钟';
  if (minutes < 60) return minutes + ' 分钟';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? hours + ' 小时' : hours + ' 小时 ' + rest + ' 分钟';
}

function sortSeats(seats) {
  return seats.slice().sort(function (a, b) {
    if (a.row !== b.row) return a.row - b.row;
    if (a.col !== b.col) return a.col - b.col;
    return a.id - b.id;
  });
}

function rowsFromSeats(seats) {
  const order = [];
  const map = {};
  sortSeats(seats).forEach(function (seat) {
    const key = seat.row;
    if (!map[key]) {
      map[key] = { index: key, seats: [] };
      order.push(key);
    }
    map[key].seats.push(seat);
  });
  return order.map(function (key) { return map[key]; });
}

function sectionsByArea(seats) {
  const areas = [];
  const map = {};
  sortSeats(seats).forEach(function (seat) {
    const area = seat.area || '普通区';
    if (!map[area]) {
      map[area] = [];
      areas.push(area);
    }
    map[area].push(seat);
  });
  return areas.map(function (area) {
    return { area: area, rows: rowsFromSeats(map[area]) };
  });
}

function statusText(status) {
  if (status === 'OCCUPIED') return '已被预约';
  if (status === 'DISABLED') return '停用维护';
  return '可预约';
}

function statusClass(status) {
  if (status === 'OCCUPIED') return 'status-occupied';
  if (status === 'DISABLED') return 'status-disabled';
  return 'status-free';
}

function buildStartOptions(segments) {
  const options = [];
  (segments || []).forEach(function (segment) {
    const segmentStart = toDate(segment.start).getTime();
    const segmentEnd = toDate(segment.end).getTime();
    for (
      let cursor = segmentStart;
      cursor + STEP_MINUTES * 60000 <= segmentEnd || cursor < segmentEnd;
      cursor += STEP_MINUTES * 60000
    ) {
      if (cursor >= segmentEnd) break;
      const start = new Date(cursor);
      options.push({
        value: formatDateTime(start),
        label: timeText(start),
        startMs: cursor,
        segmentEnd: segmentEnd,
      });
      if (options.length >= 60) break;
    }
  });
  return options;
}

function buildView(layoutType, seats, rows) {
  const view = {
    seminarTop: [],
    seminarBottom: [],
    studySections: [],
    activitySections: [],
    activityRooms: [],
    rooms: [],
    courtRows: [],
    genericRows: [],
  };
  if (!seats.length) return view;

  if (layoutType === 'SEMINAR') {
    const allRows = rowsFromSeats(seats);
    const half = Math.ceil(allRows.length / 2);
    view.seminarTop = allRows.slice(0, half);
    view.seminarBottom = allRows.slice(half);
    return view;
  }

  if (layoutType === 'STUDY') {
    view.studySections = sectionsByArea(seats);
    return view;
  }

  if (layoutType === 'PIANO') {
    view.rooms = sortSeats(seats).map(function (seat) {
      return Object.assign({}, seat, {
        kind: 'piano',
        statusText: statusText(seat.status),
        statusClass: statusClass(seat.status),
      });
    });
    return view;
  }

  if (layoutType === 'ACTIVITY') {
    const rooms = seats.filter(function (seat) { return seat.shape === 'ROOM'; });
    const chairs = seats.filter(function (seat) { return seat.shape !== 'ROOM'; });
    view.activityRooms = sortSeats(rooms).map(function (seat) {
      return Object.assign({}, seat, {
        kind: 'activity',
        statusText: statusText(seat.status),
        statusClass: statusClass(seat.status),
      });
    });
    view.activitySections = sectionsByArea(chairs);
    return view;
  }

  if (layoutType === 'SPORTS') {
    view.courtRows = rowsFromSeats(seats).map(function (row) {
      return {
        index: row.index,
        seats: row.seats.map(function (seat) {
          return Object.assign({}, seat, {
            statusText: statusText(seat.status),
            statusClass: statusClass(seat.status),
          });
        }),
      };
    });
    return view;
  }

  view.genericRows = rowsFromSeats(seats);
  return view;
}

Page({
  data: {
    resourceId: null,
    resourceName: '',
    layoutType: '',
    typeName: '',
    date: '',
    dateShort: '',
    dateTabs: [],
    startAt: '',
    endAt: '',
    timeText: '',
    durationMinutes: DEFAULT_MINUTES,
    durationLabel: '1 小时',
    startOptions: [],
    startIndex: 0,
    startScrollInto: '',
    layout: { rows: 0, cols: 0 },
    areas: [],
    seats: [],
    seatCount: 0,
    availableCount: 0,
    view: {
      seminarTop: [],
      seminarBottom: [],
      studySections: [],
      activitySections: [],
      activityRooms: [],
      rooms: [],
      courtRows: [],
      genericRows: [],
    },
    loading: true,
    loadError: '',
    selectedSeat: null,
    selectedId: null,
    returnMode: true,
    submitting: false,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const startAt = decodeURIComponent(options.startAt || '');
    const endAt = decodeURIComponent(options.endAt || '');
    const dateText = options.date || (startAt ? startAt.slice(0, 10) : today());
    let minutes = DEFAULT_MINUTES;
    if (startAt && endAt) {
      minutes = Math.round((toDate(endAt).getTime() - toDate(startAt).getTime()) / 60000);
    }
    if (!minutes || minutes < STEP_MINUTES) minutes = DEFAULT_MINUTES;
    if (minutes > 240) minutes = 240;

    this.setData({
      resourceId: options.resourceId,
      date: dateText,
      dateShort: dateText.slice(5),
      startAt: startAt,
      endAt: endAt,
      durationMinutes: minutes,
      durationLabel: durationLabel(minutes),
      returnMode: options.return !== '0',
      dateTabs: [
        { value: today(), label: '今天', short: today().slice(5) },
        { value: tomorrow(), label: '明天', short: tomorrow().slice(5) },
      ],
      selectedSeat: null,
      selectedId: null,
    });
    wx.setNavigationBarTitle({ title: '选择座位' });
    this.refreshAll();
  },

  onPullDownRefresh() {
    this.refreshAll().finally(function () {
      wx.stopPullDownRefresh();
    });
  },

  refreshAll() {
    const that = this;
    this.setData({ loading: true, loadError: '' });
    return this.loadAvailability(this.data.date)
      .then(function () {
        that.applyStartTime(true);
        return that.loadSeats();
      })
      .catch(function (error) {
        that.setData({ loadError: (error && error.message) || '座位加载失败' });
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  loadAvailability(dateText) {
    const that = this;
    return get('/resources/' + this.data.resourceId + '/availability', { date: dateText })
      .then(function (data) {
        const options = buildStartOptions(data.segments || []);
        that.setData({
          resourceName: data.resourceName || that.data.resourceName,
          startOptions: options,
        });
        return options;
      });
  },

  // 根据当前开始时间选项计算 startAt/endAt；时长不变，超出空闲段时截断。
  applyStartTime(resetIndex) {
    const options = this.data.startOptions;
    if (!options.length) {
      if (!this.data.startAt) {
        const start = new Date(this.data.date + 'T08:00:00');
        this.setData({
          startAt: formatDateTime(start),
          endAt: formatDateTime(new Date(start.getTime() + this.data.durationMinutes * 60000)),
        });
      }
      this.setData({ timeText: '当天已无空闲时段' });
      return;
    }
    let index = this.data.startIndex;
    if (resetIndex || index < 0 || index >= options.length) {
      const preferred = this.data.startAt
        ? this.data.startAt.slice(0, 16)
        : '';
      const found = options.findIndex(function (item) {
        return item.value.slice(0, 16) === preferred;
      });
      index = found >= 0 ? found : 0;
    }
    const option = options[index];
    let endMs = option.startMs + this.data.durationMinutes * 60000;
    if (endMs > option.segmentEnd) endMs = option.segmentEnd;
    if (endMs <= option.startMs) {
      endMs = Math.min(option.segmentEnd, option.startMs + STEP_MINUTES * 60000);
    }
    const startDate = new Date(option.startMs);
    this.setData({
      startIndex: index,
      startAt: formatDateTime(startDate),
      endAt: formatDateTime(new Date(endMs)),
      timeText: timeText(startDate) + ' - ' + timeText(new Date(endMs)),
    });
    // 等时间 chip 渲染完成后，再把选中的时间滚动到可视区域。
    const that = this;
    setTimeout(function () {
      that.setData({ startScrollInto: 'start-' + index });
    }, 150);
  },

  loadSeats() {
    const that = this;
    if (!this.data.startAt || !this.data.endAt) {
      return Promise.resolve();
    }
    return get('/resources/' + this.data.resourceId + '/seats', {
      date: this.data.date,
      startAt: this.data.startAt,
      endAt: this.data.endAt,
    })
      .then(function (data) {
        that.applySeatData(data);
      })
      .catch(function (error) {
        that.setData({ loadError: (error && error.message) || '座位加载失败' });
        throw error;
      });
  },

  applySeatData(data) {
    const seats = (data.seats || []).map(function (seat) {
      return Object.assign({}, seat);
    });
    const layoutType = data.layoutType || '';
    const rows = data.rows || rowsFromSeats(seats).map(function (row) {
      return { index: row.index, seats: row.seats };
    });
    const layout = data.layout || { rows: 0, cols: 0 };
    const selected = this.data.selectedSeat;
    let stillFree = null;
    if (selected) {
      const fresh = seats.find(function (seat) {
        return seat.id === selected.id && seat.status === 'AVAILABLE';
      });
      if (fresh) stillFree = fresh;
    }
    const maxCol = seats.reduce(function (max, seat) {
      return Math.max(max, seat.col || 0);
    }, layout.cols || 0);
    this.setData({
      resourceName: data.resourceName || this.data.resourceName,
      layoutType: layoutType,
      typeName: typeLabel(layoutType),
      layout: { rows: layout.rows || rows.length, cols: maxCol },
      areas: data.areas || [],
      seats: seats,
      seatCount: typeof data.seatCount === 'number' ? data.seatCount : seats.length,
      availableCount: typeof data.availableCount === 'number'
        ? data.availableCount
        : seats.filter(function (seat) { return seat.status === 'AVAILABLE'; }).length,
      view: buildView(layoutType, seats, rows),
      selectedSeat: stillFree,
      selectedId: stillFree ? stillFree.id : null,
      loading: false,
      loadError: '',
    });
  },

  setDate(event) {
    const dateText = event.currentTarget.dataset.date;
    if (!dateText || dateText === this.data.date) return;
    const that = this;
    this.setData({
      date: dateText,
      dateShort: dateText.slice(5),
      selectedSeat: null,
      selectedId: null,
      loading: true,
      loadError: '',
      startOptions: [],
      startIndex: 0,
    });
    this.loadAvailability(dateText)
      .then(function () {
        that.setData({ startAt: '', endAt: '' });
        that.applyStartTime(true);
        return that.loadSeats();
      })
      .catch(function (error) {
        that.setData({ loadError: (error && error.message) || '座位加载失败' });
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  setStart(event) {
    const index = Number(event.currentTarget.dataset.index);
    if (index === this.data.startIndex) return;
    const that = this;
    this.setData({ startIndex: index, selectedSeat: null, selectedId: null, loading: true });
    this.applyStartTime(false);
    this.loadSeats()
      .catch(function () {})
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  toggleSeat(event) {
    const dataset = event.currentTarget.dataset;
    const id = Number(dataset.id);
    const status = dataset.status;
    if (status === 'OCCUPIED') {
      wx.showToast({ title: (dataset.code || '该座位') + ' 已被预约', icon: 'none' });
      return;
    }
    if (status === 'DISABLED') {
      wx.showToast({ title: (dataset.code || '该座位') + ' 停用维护中', icon: 'none' });
      return;
    }
    if (this.data.selectedId === id) {
      this.setData({ selectedSeat: null, selectedId: null });
      return;
    }
    const seat = this.data.seats.find(function (item) {
      return item.id === id;
    });
    if (!seat) return;
    this.setData({ selectedSeat: seat, selectedId: id });
  },

  confirm() {
    if (this.data.submitting) return;
    if (!this.data.selectedSeat) {
      wx.showToast({ title: '请先选择一个座位', icon: 'none' });
      return;
    }
    if (this.data.returnMode) {
      const channel = this.getOpenerEventChannel && this.getOpenerEventChannel();
      const payload = {
        seat: this.data.selectedSeat,
        date: this.data.date,
        startAt: this.data.startAt,
        endAt: this.data.endAt,
      };
      if (channel && channel.emit) {
        channel.emit('seatSelected', payload);
      } else {
        wx.setStorageSync('zhiyue_selected_seat', payload);
      }
      wx.navigateBack();
      return;
    }
    this.submitBooking();
  },

  submitBooking() {
    const that = this;
    this.setData({ submitting: true });
    post('/bookings', {
      resourceId: Number(this.data.resourceId),
      startAt: this.data.startAt,
      endAt: this.data.endAt,
      seatId: this.data.selectedSeat.id,
    })
      .then(function (data) {
        wx.showToast({ title: '预约成功', icon: 'success', duration: 800 });
        that.setData({ selectedSeat: null, selectedId: null });
        setTimeout(function () {
          wx.redirectTo({ url: '/pages/bookings/bookings' });
        }, 800);
        return data;
      })
      .catch(function (error) {
        showError(error);
        that.loadSeats().catch(function () {});
      })
      .finally(function () {
        that.setData({ submitting: false });
      });
  },

  retryLoad() {
    this.refreshAll();
  },
});
