/**
 * pages/seat/seat.js —— 选座页：展示某时段场地座位和占用状态，供用户选座。
 * 流程：GET /resources/:id/availability 求可选时间 -> GET /resources/:id/seats 查座位占用；
 *   从 booking 进入时用 eventChannel 回传所选座位（seatSelected），直接进入则在本页下单。
 * 调整说明：AI 原先按场地类型生成多套布局，现在统一改为普通版按排展示（buildView）；
 *   后端仍返回兼容字段，但不再使用废弃的 seats.shape 字段。
 */
const { get, post, showError } = require('../../utils/request');
const { ensureLogin, today, tomorrow, typeLabel } = require('../../utils/util');

// 选座页时间步长 30 分钟、默认时长 60 分钟。
// 【参数扰动】改步长/默认时长 -> 本文件这两个常量，并同步 booking.js 和后端 services/booking.js。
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

// 【输入】segments：available 接口返回的空闲段 [{ start, end }]。
// 【输出】开始时间选项数组 [{ value:完整时间, label:HH:mm, startMs, segmentEnd }]，最多 60 个。
// 【逻辑】每个空闲段按 30 分钟步长切出可选开始时间，不超出段尾。
// 【边界】没有空闲段时返回空数组；段很短时至少能切出开头一个时间。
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

// 【输入】seats：后端返回的座位数组，每项含 id/code/area/row/col/status。
// 【输出】{ plainRows: [{ index: 排号, seats: 这一排的座位 }] }，WXML 按 plainRows 渲染。
// 【逻辑】调用 rowsFromSeats() 先按 row 再按 col 排序后分行。
// 【AI 调整处】原 AI 按场地类型做了研讨室桌、自习桌、琴房、球场等多套布局，太复杂；
//   按需求改成普通版：所有场地统一按排展示座位格。
function buildView(seats) {
  return {
    plainRows: rowsFromSeats(seats),
  };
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
      plainRows: [],
    },
    loading: true,
    loadError: '',
    selectedSeat: null,
    selectedId: null,
    returnMode: true,
    submitting: false,
  },

  // 【输入】页面参数 options：resourceId、date、startAt、endAt、return（1 返回预约页 / 0 直接下单）。
  // 【输出】无返回值；初始化日期和时长后调用 refreshAll() 加载空闲时间和座位。
  // 【边界】时间没传或算出的时长不足 30 分钟时用默认 60 分钟；超过 240 分钟按 240 分钟算。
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

  // 统一刷新入口：先拉空闲时段（loadAvailability），算好当前起止时间（applyStartTime），
  // 再拉这个时段的座位占用（loadSeats）；失败时写 loadError，页面可点重试。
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

  // 【输入】dateText（日期）。
  // 【输出】Promise，返回开始时间选项；同时更新顶部可选时间 startOptions。
  // 【逻辑】调 GET /resources/:id/availability，再用 buildStartOptions() 切成时间选项。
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

  // 【输入】resetIndex：true 表示优先匹配页面带来的开始时间，否则沿用当前下标。
  // 【输出】无返回值；算出当前 startAt（开始）和 endAt（结束）。
  // 【逻辑】保持已选时长；如果结束时间超出这个空闲段，就截断到段尾。
  // 【边界】当天没有空闲时段时不改时间，提示“当天已无空闲时段”。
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

  // 【输入】无（用页面里的 resourceId、date、startAt、endAt）。
  // 【输出】Promise；成功后用 applySeatData() 更新座位列表。
  // 【逻辑】调 GET /resources/:id/seats，后端查 seat_slots + bookings 状态，
  //         给每个座位算出 AVAILABLE（可选）/ OCCUPIED（已占）/ DISABLED（停用）。
  // 【参数扰动】占用判定在 backend/src/services/seats.js 的 getSeatsForResource()+mapSeat()，
  //         涉及表 seats（座位）、seat_slots（座位时段）、bookings（预约）。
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

  // 【输入】data：seats 接口返回（含 resourceName、layout、areas、seats、seatCount、availableCount）。
  // 【输出】无返回值；写入页面座位数据并生成普通版按排视图 view。
  // 【逻辑】把座位数组交给 buildView() 分行；计算可选座位数。
  // 【边界】重新拉取后，如果原来选中的座位变成 OCCUPIED 或 DISABLED，就清空已选座位。
  // 【参数扰动】座位字段改这里+后端：表 seats 的 seat_code/area/row_index/col_index/status；
  //         后端 services/seats.js 的 getSeatsForResource()/mapSeat()；前端本函数和 buildView()/rowsFromSeats()。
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
      view: buildView(seats),
      selectedSeat: stillFree,
      selectedId: stillFree ? stillFree.id : null,
      loading: false,
      loadError: '',
    });
  },

  // 切日期：清空已选座位，重新拉可用时段和座位；重复点同一天直接返回。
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

  // 切开始时间：清空已选座位，重算结束时间并重新查座位占用。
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

  // 【输入】点击座位事件上的 data-id、data-status、data-code。
  // 【输出】无返回值；更新 selectedSeat / selectedId。
  // 【逻辑】AVAILABLE 的座位点一下选中，再点一下取消；OCCUPIED 提示已被预约，DISABLED 提示停用维护中。
  // 【边界】页面数据里找不到该座位 id 时直接忽略，不报错。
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

  // 【输入】无（读页面上选中的座位和时间）。
  // 【输出】无返回值；从预约页进入时回传事件后返回上一页；直接进入时在本页提交预约。
  // 【逻辑】returnMode=true：通过 eventChannel 发 seatSelected 事件，把 { seat, date, startAt, endAt }
  //         回传给 booking.js（事件通道不可用时降级写本地缓存 zhiyue_selected_seat）。
  // 【边界】没选座位时提示；submitting 防连点。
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

  // 【输入】页面里的 resourceId、startAt、endAt、selectedSeat。
  // 【输出】无返回值；成功后跳“我的预约”。
  // 【逻辑】调 POST /bookings { resourceId, startAt, endAt, seatId } 下单。
  // 【边界】如果座位刚被别人抢走，后端返回 409，这里提示并重新 loadSeats() 刷新真实占用。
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
