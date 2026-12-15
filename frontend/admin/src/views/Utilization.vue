<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">利用率统计</h2>
        <div class="page-subtitle">按所选日期范围统计各场地的开放时长、预约时长与利用率</div>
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

      <div class="stat-grid utilization-stats">
        <div class="stat-card">
          <div class="stat-top">
            <div class="stat-label">预约总次数</div>
            <div class="stat-icon"><el-icon><Tickets /></el-icon></div>
          </div>
          <div class="stat-value">{{ totalBookings }}</div>
          <div class="stat-hint">所选日期范围内的有效预约</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <div class="stat-label">总预约时长</div>
            <div class="stat-icon"><el-icon><Timer /></el-icon></div>
          </div>
          <div class="stat-value">{{ totalHours }}</div>
          <div class="stat-hint">小时</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <div class="stat-label">平均利用率</div>
            <div class="stat-icon"><el-icon><TrendCharts /></el-icon></div>
          </div>
          <div class="stat-value">{{ averageRate }}</div>
          <div class="stat-hint">各场地利用率的平均值</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <div class="stat-label">覆盖场地</div>
            <div class="stat-icon"><el-icon><OfficeBuilding /></el-icon></div>
          </div>
          <div class="stat-value">{{ items.length }}</div>
          <div class="stat-hint">场地管理员只统计自己负责的场地</div>
        </div>
      </div>
    </div>

    <div class="chart-grid">
      <ChartCard
        title="场地使用率"
        tip="预约时长 / 开放时长（绿≥60% · 紫≥30% · 蓝<30%）"
        :option="rateOption"
        :has-data="items.length > 0"
        empty-text="所选日期暂无使用率数据"
      />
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
              :color="row.utilizationRate >= 0.6 ? '#22c55e' : row.utilizationRate >= 0.3 ? '#8b5cf6' : '#2f6fed'"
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
import { OfficeBuilding, Refresh, Tickets, Timer, TrendCharts } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { TYPE_LABELS } from '../constants';
import { percent } from '../utils/format';
import ChartCard from '../components/ChartCard.vue';

const AXIS = { axisLine: { lineStyle: { color: '#dbe5f1' } }, axisLabel: { color: '#7b8aa0' }, axisTick: { show: false } };
const SPLIT = { splitLine: { lineStyle: { color: '#edf2f9' } } };

function formatDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const loading = ref(false);
const items = ref([]);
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

const rateOption = computed(() => {
  const rows = [...items.value].sort((a, b) => Number(a.utilizationRate) - Number(b.utilizationRate));
  return {
    grid: { left: 118, right: 56, top: 16, bottom: 26 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value) => `${value}%` },
    xAxis: {
      type: 'value',
      ...AXIS,
      ...SPLIT,
      axisLabel: { color: '#7b8aa0', formatter: '{value}%' },
    },
    yAxis: {
      type: 'category',
      data: rows.map((item) => item.resourceName),
      ...AXIS,
      axisLabel: { color: '#4b5d78', width: 104, overflow: 'truncate' },
    },
    series: [{
      type: 'bar',
      barWidth: 18,
      showBackground: true,
      backgroundStyle: { color: '#f1f5fb', borderRadius: [0, 8, 8, 0] },
      data: rows.map((item) => {
        const rate = Number(item.utilizationRate || 0);
        const color = rate >= 0.6 ? '#22c55e' : rate >= 0.3 ? '#8b5cf6' : '#2f6fed';
        return {
          value: Number((rate * 100).toFixed(1)),
          itemStyle: { color, borderRadius: [0, 8, 8, 0] },
        };
      }),
    }],
  };
});

async function load() {
  if (!range.value?.[0] || !range.value?.[1]) return;
  loading.value = true;
  try {
    const { data } = await api.get('/admin/stats/utilization', {
      params: { from: range.value[0], to: range.value[1] },
    });
    items.value = data.items;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.utilization-stats {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.chart-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  margin-top: 18px;
}
@media (max-width: 1100px) {
  .utilization-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 600px) {
  .utilization-stats {
    grid-template-columns: 1fr;
  }
}
</style>
