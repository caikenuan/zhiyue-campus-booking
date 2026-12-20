<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">运营仪表盘</h2>
        <div class="page-subtitle">今日预约、签到与审批概况</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="stat-grid dashboard-stats">
      <div class="stat-card clickable" role="button" tabindex="0" @click="goBookings({ date: today })" @keyup.enter="goBookings({ date: today })">
        <div class="stat-top">
          <div class="stat-label">今日预约</div>
          <div class="stat-icon"><el-icon><Calendar /></el-icon></div>
        </div>
        <div class="stat-value">{{ stats.todayBookings }}</div>
        <div class="stat-hint">含待签到、已签到与已释放</div>
      </div>
      <div class="stat-card clickable" role="button" tabindex="0" @click="goBookings({ status: 'PENDING', date: today })" @keyup.enter="goBookings({ status: 'PENDING', date: today })">
        <div class="stat-top">
          <div class="stat-label">待签到</div>
          <div class="stat-icon"><el-icon><Clock /></el-icon></div>
        </div>
        <div class="stat-value">{{ stats.pendingCheckin }}</div>
        <div class="stat-hint">今日开始、尚未签到</div>
      </div>
      <div class="stat-card clickable" role="button" tabindex="0" @click="goBookings({ status: 'CHECKED_IN', date: today })" @keyup.enter="goBookings({ status: 'CHECKED_IN', date: today })">
        <div class="stat-top">
          <div class="stat-label">已签到（今日）</div>
          <div class="stat-icon"><el-icon><CircleCheck /></el-icon></div>
        </div>
        <div class="stat-value">{{ stats.checkedInToday }}</div>
        <div class="stat-hint">已完成扫码或辅助签到</div>
      </div>
      <div class="stat-card clickable" role="button" tabindex="0" @click="goBookings({ status: 'RELEASED' })" @keyup.enter="goBookings({ status: 'RELEASED' })">
        <div class="stat-top">
          <div class="stat-label">今日超时释放</div>
          <div class="stat-icon"><el-icon><Timer /></el-icon></div>
        </div>
        <div class="stat-value">{{ stats.releasedToday }}</div>
        <div class="stat-hint">超过 15 分钟未签到</div>
      </div>
      <div class="stat-card clickable" role="button" tabindex="0" @click="goBookings({ status: 'PENDING_APPROVAL' })" @keyup.enter="goBookings({ status: 'PENDING_APPROVAL' })">
        <div class="stat-top">
          <div class="stat-label">待审批</div>
          <div class="stat-icon"><el-icon><Tickets /></el-icon></div>
        </div>
        <div class="stat-value">{{ stats.pendingApproval }}</div>
        <div class="stat-hint">等待管理员审核</div>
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
    </div>

    <div class="page-card recent-card">
      <div class="page-header recent-head">
        <div>
          <h3 class="section-title">最近预约</h3>
          <div class="section-sub">最新提交的预约记录</div>
        </div>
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
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { Calendar, CircleCheck, Clock, Refresh, Tickets, Timer } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { STATUS_LABELS, STATUS_TYPES, TYPE_LABELS } from '../constants';
import { shortDateTime } from '../utils/format';
import ChartCard from '../components/ChartCard.vue';

const TYPE_COLORS = ['#2f6fed', '#22c55e', '#f59e0b', '#8b5cf6', '#06b6d4'];
const AXIS = { axisLine: { lineStyle: { color: '#dbe5f1' } }, axisLabel: { color: '#7b8aa0' }, axisTick: { show: false } };
const SPLIT = { splitLine: { lineStyle: { color: '#edf2f9' } } };

const router = useRouter();
const loading = ref(false);
const stats = ref({
  todayBookings: 0,
  pendingCheckin: 0,
  pendingApproval: 0,
  checkedInToday: 0,
  releasedToday: 0,
});
const recentBookings = ref([]);
const charts = ref({ hourly: [], typeDistribution: [] });

const hasHourly = computed(() => charts.value.hourly.some((item) => item.count > 0));
const typeTotal = computed(() =>
  charts.value.typeDistribution.reduce((sum, item) => sum + Number(item.count || 0), 0),
);

const hourlyOption = computed(() => {
  const hours = Array.from({ length: 24 }, (_, hour) => hour);
  const counts = new Map(charts.value.hourly.map((item) => [item.hour, item.count]));
  return {
    grid: { left: 44, right: 18, top: 22, bottom: 30 },
    tooltip: { trigger: 'axis', valueFormatter: (value) => `${value} 次` },
    xAxis: {
      type: 'category',
      data: hours.map((hour) => `${String(hour).padStart(2, '0')}:00`),
      ...AXIS,
      axisLabel: { color: '#7b8aa0', interval: 2 },
    },
    yAxis: { type: 'value', minInterval: 1, ...AXIS, ...SPLIT },
    series: [{
      type: 'line',
      smooth: true,
      symbolSize: 6,
      data: hours.map((hour) => counts.get(hour) || 0),
      lineStyle: { color: '#2f6fed', width: 3 },
      itemStyle: { color: '#ffffff', borderColor: '#2f6fed', borderWidth: 2 },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(47, 111, 237, 0.24)' },
            { offset: 1, color: 'rgba(47, 111, 237, 0.02)' },
          ],
        },
      },
    }],
  };
});

const typeOption = computed(() => ({
  color: TYPE_COLORS,
  title: {
    text: String(typeTotal.value),
    subtext: '近 30 天',
    left: 'center',
    top: '34%',
    itemGap: 2,
    textStyle: { fontSize: 24, fontWeight: 700, color: '#16233a' },
    subtextStyle: { fontSize: 12, color: '#93a1b5' },
  },
  tooltip: { trigger: 'item', formatter: '{b}：{c} 次（{d}%）' },
  legend: {
    bottom: 0,
    left: 'center',
    itemWidth: 10,
    itemHeight: 10,
    itemGap: 14,
    textStyle: { color: '#5f6f86', fontSize: 13 },
  },
  series: [{
    type: 'pie',
    radius: ['46%', '68%'],
    center: ['50%', '42%'],
    avoidLabelOverlap: true,
    itemStyle: { borderColor: '#ffffff', borderWidth: 3, borderRadius: 6 },
    label: { show: false },
    data: charts.value.typeDistribution.map((item) => ({
      name: TYPE_LABELS[item.type] || item.type,
      value: item.count,
    })),
  }],
}));

const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

function goBookings(query) {
  router.push({ path: '/bookings', query });
}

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
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
.clickable {
  cursor: pointer;
}
.clickable:focus-visible {
  outline: 2px solid #2f6fed;
  outline-offset: 2px;
}
.chart-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin-top: 18px;
}
.recent-card {
  margin-top: 18px;
}
.recent-head {
  margin-bottom: 10px;
}
.section-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: #1a2940;
}
.section-sub {
  margin-top: 4px;
  font-size: 14px;
  color: var(--zy-text-3);
}
@media (max-width: 1200px) {
  .dashboard-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 900px) {
  .chart-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 760px) {
  .dashboard-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 520px) {
  .dashboard-stats {
    grid-template-columns: 1fr;
  }
}
</style>
