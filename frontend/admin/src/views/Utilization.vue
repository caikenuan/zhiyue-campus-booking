<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">利用率统计</h2>
        <div class="page-subtitle">按场地的开放时长与实际预约时长计算，图表全部来自真实预约数据</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="page-card">
      <div class="toolbar">
        <el-date-picker
          v-model="range"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          :clearable="false"
          style="width: 300px; flex: none"
          @change="load"
        />
        <span class="muted">统计 {{ items[0]?.days || 0 }} 天</span>
      </div>

      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">预约总次数</div>
          <div class="stat-value">{{ totalBookings }}</div>
          <div class="stat-hint">所选日期范围内的有效预约</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">总预约时长</div>
          <div class="stat-value">{{ totalHours }}</div>
          <div class="stat-hint">小时</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">平均利用率</div>
          <div class="stat-value">{{ averageRate }}</div>
          <div class="stat-hint">各场地利用率的平均值</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">覆盖场地</div>
          <div class="stat-value">{{ items.length }}</div>
          <div class="stat-hint">场地管理员只统计自己负责的场地</div>
        </div>
      </div>
    </div>

    <div class="chart-grid">
      <ChartCard
        title="场地预约次数"
        tip="按所选日期范围统计"
        :option="countOption"
        :has-data="items.length > 0"
        empty-text="所选日期暂无预约数据"
      />
      <ChartCard
        title="场地使用率"
        tip="预约时长 / 开放时长"
        :option="rateOption"
        :has-data="items.length > 0"
        empty-text="所选日期暂无使用率数据"
      />
      <ChartCard
        title="场地类型占比"
        tip="按预约次数统计"
        :option="typeOption"
        :has-data="totalTypeCount > 0"
        empty-text="所选日期暂无类型数据"
      />
      <ChartCard
        title="近 7 天预约趋势"
        tip="每日预约量，不受上方日期范围影响"
        :option="dailyOption"
        :has-data="hasDaily"
        empty-text="近 7 天暂无预约"
      />
      <ChartCard
        title="高峰时段分布"
        tip="近 7 天按开始时间统计"
        :option="hourlyOption"
        :has-data="hasHourly"
        empty-text="近 7 天暂无时段数据"
      />
      <div class="chart-card insight-card">
        <div class="chart-head">
          <span class="chart-title">使用率排行</span>
          <span class="chart-tip">按利用率从高到低</span>
        </div>
        <div class="insight-list">
          <div v-for="(row, index) in rankedItems" :key="row.resourceId" class="insight-row">
            <div class="insight-rank">{{ index + 1 }}</div>
            <div class="insight-main">
              <div class="between">
                <span class="insight-name">{{ row.resourceName }}</span>
                <span class="insight-value">{{ percent(row.utilizationRate) }}</span>
              </div>
              <el-progress
                :percentage="Math.min(100, Number(row.utilizationRate || 0) * 100)"
                :stroke-width="8"
                :show-text="false"
                :color="row.utilizationRate >= 0.6 ? '#16a34a' : row.utilizationRate >= 0.3 ? '#3976d9' : '#f59e0b'"
              />
            </div>
          </div>
          <el-empty v-if="rankedItems.length === 0" description="暂无排行数据" :image-size="60" />
        </div>
      </div>
    </div>

    <div class="page-card" style="margin-top: 18px">
      <div class="page-header" style="margin-bottom: 10px">
        <h3 class="page-title" style="font-size: 20px">场地明细</h3>
        <span class="muted">利用率 = 实际预约分钟 / 开放分钟</span>
      </div>
      <el-table :data="items" size="small" empty-text="暂无统计数据">
        <el-table-column prop="resourceName" label="场地" min-width="160" />
        <el-table-column label="类型" width="100">
          <template #default="{ row }">{{ TYPE_LABELS[row.type] || row.type }}</template>
        </el-table-column>
        <el-table-column prop="bookingCount" label="预约数" width="90" />
        <el-table-column prop="bookedMinutes" label="预约分钟" width="110" />
        <el-table-column prop="capacityMinutes" label="可用分钟" width="110" />
        <el-table-column label="利用率" min-width="220">
          <template #default="{ row }">
            <el-progress
              :percentage="Math.min(100, Number(row.utilizationRate || 0) * 100)"
              :stroke-width="14"
              :format="() => percent(row.utilizationRate)"
            />
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!loading && items.length === 0" description="暂无统计数据" />
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { TYPE_LABELS } from '../constants';
import { percent } from '../utils/format';
import ChartCard from '../components/ChartCard.vue';

const PALETTE = ['#3976D9', '#5B9BD5', '#7FB2E5', '#A8C8F0', '#C9DCF5'];
const AXIS = { axisLine: { lineStyle: { color: '#E5E7EB' } }, axisLabel: { color: '#64748B' }, axisTick: { show: false } };
const SPLIT = { splitLine: { lineStyle: { color: '#F1F5F9' } } };

function formatDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const loading = ref(false);
const items = ref([]);
const charts = ref({ daily: [], hourly: [], typeDistribution: [], topResources: [] });
const range = ref([formatDate(new Date(Date.now() - 6 * 86400000)), formatDate(new Date())]);

const totalBookings = computed(() =>
  items.value.reduce((sum, item) => sum + Number(item.bookingCount || 0), 0),
);
const totalHours = computed(() => {
  const minutes = items.value.reduce((sum, item) => sum + Number(item.bookedMinutes || 0), 0);
  return (minutes / 60).toFixed(1);
});
const averageRate = computed(() => {
  if (items.value.length === 0) return '0.0%';
  const total = items.value.reduce((sum, item) => sum + Number(item.utilizationRate || 0), 0);
  return percent(total / items.value.length);
});

const rankedItems = computed(() =>
  [...items.value].sort((a, b) => Number(b.utilizationRate) - Number(a.utilizationRate)),
);

const hasDaily = computed(() => charts.value.daily.some((item) => item.count > 0));
const hasHourly = computed(() => charts.value.hourly.some((item) => item.count > 0));

const countOption = computed(() => {
  const rows = [...items.value].sort((a, b) => Number(a.bookingCount) - Number(b.bookingCount));
  return {
    grid: { left: 118, right: 40, top: 14, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value) => `${value} 次` },
    xAxis: { type: 'value', minInterval: 1, ...AXIS, ...SPLIT },
    yAxis: {
      type: 'category',
      data: rows.map((item) => item.resourceName),
      ...AXIS,
      axisLabel: { color: '#475569', width: 104, overflow: 'truncate' },
    },
    series: [{
      type: 'bar',
      data: rows.map((item) => Number(item.bookingCount || 0)),
      barWidth: 14,
      itemStyle: { color: '#3976D9', borderRadius: [0, 4, 4, 0] },
    }],
  };
});

const rateOption = computed(() => {
  const rows = [...items.value].sort((a, b) => Number(a.utilizationRate) - Number(b.utilizationRate));
  return {
    grid: { left: 118, right: 52, top: 14, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value) => `${value}%` },
    xAxis: {
      type: 'value',
      ...AXIS,
      ...SPLIT,
      axisLabel: { color: '#64748B', formatter: '{value}%' },
    },
    yAxis: {
      type: 'category',
      data: rows.map((item) => item.resourceName),
      ...AXIS,
      axisLabel: { color: '#475569', width: 104, overflow: 'truncate' },
    },
    series: [{
      type: 'bar',
      data: rows.map((item) => Number(((Number(item.utilizationRate) || 0) * 100).toFixed(1))),
      barWidth: 14,
      itemStyle: { color: '#5B9BD5', borderRadius: [0, 4, 4, 0] },
    }],
  };
});

const typeRows = computed(() => {
  const map = new Map();
  items.value.forEach((item) => {
    const key = item.type || 'UNKNOWN';
    map.set(key, (map.get(key) || 0) + Number(item.bookingCount || 0));
  });
  return [...map.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count);
});

const totalTypeCount = computed(() => typeRows.value.reduce((sum, item) => sum + item.count, 0));

const typeOption = computed(() => ({
  color: PALETTE,
  tooltip: { trigger: 'item', formatter: '{b}：{c} 次（{d}%）' },
  legend: { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: '#64748B', fontSize: 13 } },
  series: [{
    type: 'pie',
    radius: ['44%', '66%'],
    center: ['50%', '44%'],
    avoidLabelOverlap: true,
    itemStyle: { borderColor: '#fff', borderWidth: 2 },
    label: { show: false },
    data: typeRows.value.map((item) => ({
      name: TYPE_LABELS[item.type] || item.type,
      value: item.count,
    })),
  }],
}));

const dailyOption = computed(() => ({
  grid: { left: 40, right: 16, top: 20, bottom: 30 },
  tooltip: { trigger: 'axis', valueFormatter: (value) => `${value} 次` },
  xAxis: {
    type: 'category',
    data: charts.value.daily.map((item) => item.date.slice(5)),
    ...AXIS,
  },
  yAxis: { type: 'value', minInterval: 1, ...AXIS, ...SPLIT },
  series: [{
    type: 'bar',
    data: charts.value.daily.map((item) => item.count),
    barWidth: 18,
    itemStyle: { color: '#3976D9', borderRadius: [4, 4, 0, 0] },
  }],
}));

const hourlyOption = computed(() => {
  const hours = Array.from({ length: 24 }, (_, hour) => hour);
  const counts = new Map(charts.value.hourly.map((item) => [item.hour, item.count]));
  return {
    grid: { left: 40, right: 16, top: 20, bottom: 30 },
    tooltip: { trigger: 'axis', valueFormatter: (value) => `${value} 次` },
    xAxis: {
      type: 'category',
      data: hours.map((hour) => `${String(hour).padStart(2, '0')}:00`),
      ...AXIS,
      axisLabel: { color: '#64748B', interval: 2 },
    },
    yAxis: { type: 'value', minInterval: 1, ...AXIS, ...SPLIT },
    series: [{
      type: 'line',
      smooth: true,
      symbolSize: 6,
      data: hours.map((hour) => counts.get(hour) || 0),
      lineStyle: { color: '#3976D9', width: 2.5 },
      itemStyle: { color: '#3976D9' },
      areaStyle: { color: 'rgba(57, 118, 217, 0.14)' },
    }],
  };
});

async function load() {
  if (!range.value?.[0] || !range.value?.[1]) return;
  loading.value = true;
  try {
    const [utilization, chartData] = await Promise.all([
      api.get('/admin/stats/utilization', {
        params: { from: range.value[0], to: range.value[1] },
      }),
      api.get('/admin/stats/charts'),
    ]);
    items.value = utilization.data.items;
    charts.value = chartData.data;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.chart-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.insight-card {
  display: flex;
  flex-direction: column;
}

.insight-list {
  flex: 1;
  padding: 8px 2px 14px;
  overflow: auto;
}

.insight-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid #f1f5f9;
}

.insight-row:last-child {
  border-bottom: none;
}

.insight-rank {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: #edf4ff;
  color: #2563eb;
  font-size: 14px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 2px;
}

.insight-main {
  flex: 1;
  min-width: 0;
}

.insight-name {
  flex: 1;
  min-width: 0;
  margin-right: 10px;
  font-size: 15.5px;
  color: #33475f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.insight-value {
  font-size: 15.5px;
  font-weight: 600;
  color: #13203a;
  font-variant-numeric: tabular-nums;
}
</style>
