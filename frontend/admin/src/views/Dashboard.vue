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
        <div class="stat-label">今日超时释放</div>
        <div class="stat-value">{{ stats.releasedToday }}</div>
        <div class="stat-hint">超过 15 分钟未签到</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">待审批</div>
        <div class="stat-value">{{ stats.pendingApproval }}</div>
        <div class="stat-hint">等待管理员审核</div>
      </div>
    </div>

    <div class="chart-grid">
      <ChartCard
        title="近 7 天预约趋势"
        tip="每日预约量"
        :option="dailyOption"
        :has-data="hasDaily"
        empty-text="近 7 天暂无预约"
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
import { STATUS_LABELS, STATUS_TYPES } from '../constants';
import { shortDateTime } from '../utils/format';
import ChartCard from '../components/ChartCard.vue';

const AXIS = { axisLine: { lineStyle: { color: '#dbe5f1' } }, axisLabel: { color: '#7b8aa0' }, axisTick: { show: false } };
const SPLIT = { splitLine: { lineStyle: { color: '#edf2f9' } } };

const loading = ref(false);
const stats = ref({
  todayBookings: 0,
  pendingCheckin: 0,
  pendingApproval: 0,
  checkedInToday: 0,
  releasedToday: 0,
});
const recentBookings = ref([]);
const charts = ref({ daily: [] });

const hasDaily = computed(() => charts.value.daily.some((item) => item.count > 0));

const dailyOption = computed(() => ({
  grid: { left: 44, right: 20, top: 24, bottom: 32 },
  tooltip: { trigger: 'axis', valueFormatter: (value) => `${value} 次` },
  xAxis: {
    type: 'category',
    data: charts.value.daily.map((item) => item.date.slice(5)),
    ...AXIS,
  },
  yAxis: { type: 'value', minInterval: 1, ...AXIS, ...SPLIT },
  series: [{
    type: 'line',
    smooth: true,
    symbolSize: 8,
    data: charts.value.daily.map((item) => item.count),
    lineStyle: { color: '#2f6fed', width: 3 },
    itemStyle: { color: '#2f6fed' },
    areaStyle: { color: 'rgba(47, 111, 237, 0.12)' },
  }],
}));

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
.chart-grid {
  margin-top: 18px;
}
@media (max-width: 1200px) {
  .dashboard-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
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
