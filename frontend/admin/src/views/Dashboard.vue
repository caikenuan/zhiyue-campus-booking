<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">运营仪表盘</h2>
        <div class="page-subtitle">今日预约、签到、审批与场地概况</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="stat-grid dashboard-stats">
      <div class="stat-card">
        <div class="stat-label">今日预约</div>
        <div class="stat-value">{{ stats.todayBookings }}</div>
        <div class="stat-hint">含待签到、已签到与已释放</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">待签到</div>
        <div class="stat-value">{{ stats.pendingCheckin }}</div>
        <div class="stat-hint">今日开始、尚未签到</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">已签到（今日）</div>
        <div class="stat-value">{{ stats.checkedInToday }}</div>
        <div class="stat-hint">已完成扫码或辅助签到</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">待审批</div>
        <div class="stat-value">{{ stats.pendingApproval }}</div>
        <div class="stat-hint">等待管理员审核</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">今日超时释放</div>
        <div class="stat-value">{{ stats.releasedToday }}</div>
        <div class="stat-hint">超过 15 分钟未签到</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">开放场地</div>
        <div class="stat-value">{{ stats.activeResources }}</div>
        <div class="stat-hint">当前开放中的场地</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">停权用户</div>
        <div class="stat-value">{{ stats.suspendedUsers }}</div>
        <div class="stat-hint">停权期内的账号</div>
      </div>
    </div>

    <div class="chart-grid">
      <ChartCard
        title="高峰时段分布"
        tip="近 7 天按开始时间统计"
        :option="hourlyOption"
        :has-data="hasHourly"
        empty-text="暂无时段数据"
      />
      <ChartCard
        title="场地类型占比"
        tip="近 30 天预约构成"
        :option="typeOption"
        :has-data="charts.typeDistribution.length > 0"
        empty-text="暂无类型数据"
      />
      <ChartCard
        title="热门场地 Top 5"
        tip="近 30 天预约次数"
        :option="topOption"
        :has-data="charts.topResources.length > 0"
        empty-text="暂无场地数据"
      />
    </div>

    <div class="page-card" style="margin-top: 18px">
      <div class="page-header" style="margin-bottom: 8px">
        <h3 class="page-title" style="font-size: 20px">最近预约</h3>
        <el-button text type="primary" @click="$router.push('/bookings')">查看全部</el-button>
      </div>
      <el-table :data="recentBookings" size="small" empty-text="暂无预约">
        <el-table-column prop="id" label="预约号" width="80" />
        <el-table-column prop="user_name" label="学生" width="110" />
        <el-table-column prop="resource_name" label="场地" min-width="150" />
        <el-table-column label="时段" min-width="190">
          <template #default="{ row }">{{ shortDateTime(row.start_at) }} ~ {{ row.end_at.slice(11, 16) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="STATUS_TYPES[row.status]" size="small">{{ STATUS_LABELS[row.status] }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { STATUS_LABELS, STATUS_TYPES, TYPE_LABELS } from '../constants';
import { shortDateTime } from '../utils/format';
import ChartCard from '../components/ChartCard.vue';

const PALETTE = ['#3976D9', '#5B9BD5', '#7FB2E5', '#A8C8F0', '#C9DCF5'];
const AXIS = { axisLine: { lineStyle: { color: '#E5E7EB' } }, axisLabel: { color: '#64748B' }, axisTick: { show: false } };
const SPLIT = { splitLine: { lineStyle: { color: '#F1F5F9' } } };

const loading = ref(false);
const stats = ref({
  todayBookings: 0,
  pendingCheckin: 0,
  pendingApproval: 0,
  checkedInToday: 0,
  releasedToday: 0,
  activeResources: 0,
  suspendedUsers: 0,
});
const recentBookings = ref([]);
const charts = ref({ hourly: [], typeDistribution: [], topResources: [] });

const hasHourly = computed(() => charts.value.hourly.some((item) => item.count > 0));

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

const typeOption = computed(() => ({
  color: PALETTE,
  tooltip: { trigger: 'item', formatter: '{b}：{c} 次（{d}%）' },
  legend: { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: '#64748B', fontSize: 13 } },
  series: [{
    type: 'pie',
    radius: ['46%', '68%'],
    center: ['50%', '44%'],
    avoidLabelOverlap: true,
    itemStyle: { borderColor: '#fff', borderWidth: 2 },
    label: { show: false },
    data: charts.value.typeDistribution.map((item) => ({
      name: TYPE_LABELS[item.type] || item.type,
      value: item.count,
    })),
  }],
}));

const topOption = computed(() => {
  const items = [...charts.value.topResources].reverse();
  return {
    grid: { left: 96, right: 30, top: 16, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value) => `${value} 次` },
    xAxis: { type: 'value', minInterval: 1, ...AXIS, ...SPLIT },
    yAxis: {
      type: 'category',
      data: items.map((item) => item.name),
      ...AXIS,
      axisLabel: { color: '#475569', width: 88, overflow: 'truncate' },
    },
    series: [{
      type: 'bar',
      data: items.map((item) => item.count),
      barWidth: 14,
      itemStyle: { color: '#5B9BD5', borderRadius: [0, 4, 4, 0] },
    }],
  };
});

async function load() {
  loading.value = true;
  try {
    const [dashboard, chartData] = await Promise.all([
      api.get('/admin/dashboard'),
      api.get('/admin/stats/charts'),
    ]);
    stats.value = dashboard.data.stats;
    recentBookings.value = dashboard.data.recentBookings;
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
.dashboard-stats {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.chart-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
  gap: 16px;
  margin-top: 18px;
}
@media (max-width: 1100px) {
  .dashboard-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .dashboard-stats {
    grid-template-columns: 1fr;
  }
}
</style>
