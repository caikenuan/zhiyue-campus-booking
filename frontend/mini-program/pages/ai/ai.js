const { post, showError } = require('../../utils/request');
const { ensureLogin, dateLabel, typeLabel } = require('../../utils/util');
const { withVenueImages, venueImage } = require('../../utils/venueImages');

const EXAMPLES = [
  '明天下午 3 点，4 个人，找个研讨室开 1 小时',
  '今天上午 10 点，2 个人，安静自习 2 小时',
  '明天晚上 7 点，6 个人，活动室',
];

const MISSING_LABELS = {
  date: '日期',
  startTime: '开始时间',
  duration: '使用时长',
  people: '人数',
};

const MISSING_QUESTIONS = {
  date: '想预约哪一天？',
  startTime: '想预约什么时间？',
  duration: '计划使用多久？',
  people: '一共几个人？',
};

const QUICK_REPLIES = {
  date: ['今天', '明天'],
  startTime: ['上午 10 点', '下午 3 点', '晚上 7 点'],
  duration: ['1 小时', '2 小时'],
  people: ['2 人', '4 人', '6 人'],
};

// 多轮对话时把新补充的信息拼到已有描述前，保证新说法优先被规则解析。
const DATE_TEST = /今天|今日|明天|明日|后天|\d{4}-\d{2}-\d{2}/;
const DATE_STRIP = /今天|今日|明天|明日|后天|\d{4}-\d{2}-\d{2}/g;
const TYPE_TEST = /琴|钢琴|研讨|讨论|开会|会议|小组作业|自习|学习|看书|安静|羽毛球|运动|打球|活动|社团|排练|聚会/;
const TYPE_STRIP = /琴|钢琴|研讨|讨论|开会|会议|小组作业|自习|学习|看书|安静|羽毛球|运动|打球|活动|社团|排练|聚会/g;

function durationText(minutes) {
  if (!minutes) return '未说明';
  if (minutes < 60) return minutes + ' 分钟';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? hours + ' 小时' : hours + ' 小时 ' + rest + ' 分钟';
}

function mergeContext(context, message) {
  let base = context || '';
  if (DATE_TEST.test(message)) base = base.replace(DATE_STRIP, '');
  if (TYPE_TEST.test(message)) base = base.replace(TYPE_STRIP, '');
  const merged = message + (base ? '，' + base : '');
  return merged.slice(0, 480);
}

Page({
  data: {
    examples: EXAMPLES,
    message: '',
    loading: false,
    loaded: false,
    errorText: '',
    sourceLabel: '',
    interpretationItems: [],
    missingLabels: [],
    followUpQuestions: [],
    quickReplies: [],
    trialTip: '',
    note: '',
    candidates: [],
    conversation: [],
    context: '',
  },

  onLoad() {
    ensureLogin();
  },

  onInput(event) {
    this.setData({ message: event.detail.value });
  },

  useExample(event) {
    this.resetResult();
    this.setData({ message: event.currentTarget.dataset.text });
  },

  useQuickReply(event) {
    const text = event.currentTarget.dataset.text;
    const current = this.data.message.trim();
    this.setData({ message: current ? current + ' ' + text : text });
  },

  appendMessage(role, text) {
    const conversation = this.data.conversation.concat([{ role: role, text: text }]);
    this.setData({ conversation: conversation.slice(-12) });
  },

  ask() {
    if (this.data.loading) return;
    const message = this.data.message.trim();
    if (message.length < 2) {
      wx.showToast({ title: '请先描述想找的场地', icon: 'none' });
      return;
    }
    const merged = mergeContext(this.data.context, message);
    const that = this;
    this.appendMessage('user', message);
    this.setData({ loading: true, errorText: '' });
    post('/ai/find-seat', { message: merged })
      .then(function (result) {
        that.setData({ context: merged, message: '' });
        that.applyResult(result);
      })
      .catch(function (error) {
        that.setData({ errorText: (error && error.message) || '搜索失败' });
        that.appendMessage('assistant', '请求失败了，请检查网络后重试。');
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },

  applyResult(result) {
    const intent = result.interpretation || {};
    const missing = result.missing || [];
    const has = {};
    missing.forEach(function (key) { has[key] = true; });

    const dateValue = has.date
      ? '待补充'
      : (intent.date ? dateLabel(intent.date) + ' ' + String(intent.date).slice(5) : '待补充');
    const interpretationItems = [
      { key: 'date', label: '日期', value: dateValue, missing: Boolean(has.date) },
      {
        key: 'startTime',
        label: '开始时间',
        value: has.startTime ? '待补充' : (intent.startTime || '待补充'),
        missing: Boolean(has.startTime),
      },
      {
        key: 'duration',
        label: '使用时长',
        value: has.duration ? '待补充' : durationText(intent.durationMinutes),
        missing: Boolean(has.duration),
      },
      {
        key: 'people',
        label: '人数',
        value: has.people ? '待补充' : ((intent.people || 1) + ' 人'),
        missing: Boolean(has.people),
      },
      {
        key: 'type',
        label: '场地类型',
        value: intent.resourceType ? typeLabel(intent.resourceType) : '不限类型',
        missing: false,
      },
    ];

    const missingLabels = missing.map(function (key) {
      return MISSING_LABELS[key] || key;
    });
    const followUpQuestions = missing.map(function (key) {
      return MISSING_QUESTIONS[key] || '';
    }).filter(Boolean);

    const quickReplies = [];
    missing.forEach(function (key) {
      (QUICK_REPLIES[key] || []).forEach(function (text) {
        if (quickReplies.indexOf(text) === -1) quickReplies.push(text);
      });
    });

    const candidates = withVenueImages(result.candidates || []).map(function (item) {
      return Object.assign({}, item, {
        timeText: item.startTime + ' - ' + item.endTime,
        remainingText: item.remaining === null || item.remaining === undefined
          ? ''
          : '剩余 ' + item.remaining + ' 个可约',
        // 后台图片 404 时回退到本地场地图，避免推荐卡片出现空白。
        fallbackImage: venueImage(item.resourceId, item.type),
      });
    });

    let assistantText;
    if (missing.length) {
      assistantText = '还需要确认：' + missingLabels.join('、') + '。补充后我会按完整条件重新匹配。';
    } else if (candidates.length) {
      assistantText = '已按你的需求找到 ' + candidates.length + ' 个候选场地。';
    } else {
      assistantText = result.note || '暂时没有匹配的空位，可以换个时间或场地类型试试。';
    }
    this.appendMessage('assistant', assistantText);

    this.setData({
      loaded: true,
      sourceLabel: result.source === 'llm' ? '大模型解析' : '规则匹配',
      interpretationItems: interpretationItems,
      missingLabels: missingLabels,
      followUpQuestions: followUpQuestions,
      quickReplies: quickReplies,
      trialTip: missing.length && candidates.length
        ? '以下结果按补充前的默认条件试算，补充信息后会自动重新匹配。'
        : '',
      note: result.note || '',
      candidates: candidates,
    });
  },

  research() {
    const text = this.data.message.trim() || this.data.context;
    if (!text) {
      wx.showToast({ title: '还没有搜索内容', icon: 'none' });
      return;
    }
    this.setData({ context: '', conversation: [], message: text });
    this.ask();
  },

  resetResult() {
    this.setData({
      loaded: false,
      errorText: '',
      sourceLabel: '',
      interpretationItems: [],
      missingLabels: [],
      followUpQuestions: [],
      quickReplies: [],
      trialTip: '',
      note: '',
      candidates: [],
    });
  },

  clearAll() {
    this.setData({ message: '', context: '', conversation: [] });
    this.resetResult();
  },

  retry() {
    const text = this.data.context || this.data.message.trim();
    if (!text) return;
    this.setData({ message: text, context: '', conversation: [] });
    this.ask();
  },

  goBooking(event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.candidates[index];
    if (!item) return;
    wx.navigateTo({
      url:
        '/pages/booking/booking?resourceId=' + item.resourceId +
        '&date=' + item.startAt.slice(0, 10) +
        '&segmentStart=' + encodeURIComponent(item.startAt) +
        '&segmentEnd=' + encodeURIComponent(item.endAt),
    });
  },

  goVenue(event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.candidates[index];
    if (!item) return;
    wx.navigateTo({ url: '/pages/venue/venue?id=' + item.resourceId });
  },

  onCandidateImageError(event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.candidates[index];
    if (!item || !item.fallbackImage || item.image === item.fallbackImage) return;
    const patch = {};
    patch['candidates[' + index + '].image'] = item.fallbackImage;
    this.setData(patch);
  },
});
