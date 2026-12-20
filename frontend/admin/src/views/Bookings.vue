<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">预约审批</h2>
        <div class="page-subtitle">按日期、场地、用户、状态筛选；待签到预约可随时由管理员辅助签到</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="page-card">
      <div class="toolbar">
        <el-select v-model="filters.status" clearable placeholder="全部状态" style="width: 140px" @change="reload">
          <el-option v-for="(label, value) in STATUS_LABELS" :key="value" :label="label" :value="value" />
        </el-select>
        <el-select v-model="filters.resourceId" clearable placeholder="全部场地" style="width: 180px" @change="reload">
          <el-option v-for="item in resources" :key="item.id" :label="item.name" :value="item.id" />
        </el-select>
        <el-date-picker
          v-model="filters.date"
          type="date"
          value-format="YYYY-MM-DD"
          placeholder="按日期筛选"
          clearable
          @change="reload"
        />
        <el-input
          v-model="filters.keyword"
          placeholder="搜索学生姓名 / 学号"
          clearable
          style="width: 200px"
          @input="page = 1"
          @keyup.enter="page = 1"
        />
        <el-button @click="reload">查询</el-button>
        <el-button text @click="resetFilters">重置</el-button>
      </div>

      <el-table :data="pagedBookings" size="small" empty-text="暂无预约">
        <el-table-column prop="id" label="预约号" width="76" />
        <el-table-column label="学生" width="128">
          <template #default="{ row }">{{ row.userName }}<div class="muted mono">{{ row.studentNo }}</div></template>
        </el-table-column>
        <el-table-column label="场地" min-width="150">
          <template #default="{ row }">{{ row.resourceName }}<div class="muted">{{ row.building }} {{ row.room }}</div></template>
        </el-table-column>
        <el-table-column label="座位" width="132">
          <template #default="{ row }">
            <template v-if="row.seatCode">
              <span class="mono">{{ row.seatCode }}</span>
              <div class="muted">{{ row.seatArea || '-' }}</div>
            </template>
            <span v-else class="muted">整场（旧版）</span>
          </template>
        </el-table-column>
        <el-table-column label="时段" min-width="190">
          <template #default="{ row }">{{ shortDateTime(row.startAt) }} ~ {{ row.endAt.slice(11, 16) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="96">
          <template #default="{ row }">
            <el-tag :type="STATUS_TYPES[row.status]" size="small">{{ STATUS_LABELS[row.status] }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="280" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.status === 'PENDING'"
              type="warning"
              size="small"
              @click="assistedCheckin(row)"
            >辅助签到</el-button>
            <template v-if="row.status === 'PENDING_APPROVAL'">
              <el-button text type="success" size="small" @click="review(row, 'APPROVE')">通过</el-button>
              <el-button text type="danger" size="small" @click="review(row, 'REJECT')">驳回</el-button>
            </template>
            <el-button text type="primary" size="small" @click="showDetail(row)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="filteredBookings.length"
          layout="total, sizes, prev, pager, next"
          background
          size="small"
          @size-change="page = 1"
        />
      </div>
    </div>

    <el-drawer v-model="detailVisible" title="预约详情" size="460px">
      <template v-if="current">
        <el-descriptions :column="1" border size="small">
          <el-descriptions-item label="预约号">{{ current.id }}</el-descriptions-item>
          <el-descriptions-item label="学生">{{ current.userName }}（{{ current.studentNo }}）</el-descriptions-item>
          <el-descriptions-item label="场地">{{ current.resourceName }}</el-descriptions-item>
          <el-descriptions-item label="位置">{{ current.building }} {{ current.room }}</el-descriptions-item>
          <el-descriptions-item label="座位">
            {{ current.seatCode ? `${current.seatCode}${current.seatArea ? ' · ' + current.seatArea : ''}` : '整场预约（旧版）' }}
          </el-descriptions-item>
          <el-descriptions-item label="开始">{{ shortDateTime(current.startAt) }}</el-descriptions-item>
          <el-descriptions-item label="结束">{{ shortDateTime(current.endAt) }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="STATUS_TYPES[current.status]" size="small">{{ STATUS_LABELS[current.status] }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="改签次数">{{ current.rescheduleCount || 0 }}</el-descriptions-item>
          <el-descriptions-item label="来源">{{ current.source === 'ADMIN' ? '管理端' : '小程序' }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ shortDateTime(current.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="签到时间">{{ shortDateTime(current.checkedInAt) }}</el-descriptions-item>
          <el-descriptions-item label="签到照片">
            <el-image
              v-if="current.checkinPhotoUrl"
              :src="current.checkinPhotoUrl"
              :preview-src-list="[current.checkinPhotoUrl]"
              style="width: 120px; height: 90px; border-radius: 6px"
              fit="cover"
            />
            <span v-else class="muted">无</span>
          </el-descriptions-item>
          <el-descriptions-item label="取消原因">{{ current.cancelReason || '-' }}</el-descriptions-item>
        </el-descriptions>

        <div class="drawer-actions">
          <el-button
            v-if="current.status === 'PENDING'"
            type="warning"
            size="small"
            @click="assistedCheckin(current)"
          >辅助签到</el-button>
          <template v-if="current.status === 'PENDING_APPROVAL'">
            <el-button type="success" size="small" @click="review(current, 'APPROVE')">通过审批</el-button>
            <el-button type="danger" plain size="small" @click="review(current, 'REJECT')">驳回预约</el-button>
          </template>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { STATUS_LABELS, STATUS_TYPES } from '../constants';
import { shortDateTime } from '../utils/format';

const route = useRoute();
const loading = ref(false);
const bookings = ref([]);
const resources = ref([]);
const filters = reactive({
  status: typeof route.query.status === 'string' ? route.query.status : '',
  resourceId: '',
  date: typeof route.query.date === 'string' ? route.query.date : '',
  keyword: '',
});
const page = ref(1);
const pageSize = ref(20);
const detailVisible = ref(false);
const current = ref(null);

const filteredBookings = computed(() => {
  const keyword = filters.keyword.trim().toLowerCase();
  if (!keyword) return bookings.value;
  return bookings.value.filter((row) =>
    String(row.userName || '').toLowerCase().includes(keyword) ||
    String(row.studentNo || '').toLowerCase().includes(keyword),
  );
});

const pagedBookings = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredBookings.value.slice(start, start + pageSize.value);
});

async function load() {
  loading.value = true;
  try {
    const { data } = await api.get('/admin/bookings', {
      params: {
        status: filters.status || undefined,
        resourceId: filters.resourceId || undefined,
        date: filters.date || undefined,
      },
    });
    bookings.value = data.items;
    const maxPage = Math.max(1, Math.ceil(filteredBookings.value.length / pageSize.value));
    if (page.value > maxPage) page.value = maxPage;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}

function reload() {
  page.value = 1;
  load();
}

async function loadResources() {
  try {
    const { data } = await api.get('/admin/resources');
    resources.value = data.items;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  }
}

function resetFilters() {
  filters.status = '';
  filters.resourceId = '';
  filters.date = '';
  filters.keyword = '';
  reload();
}

function showDetail(row) {
  current.value = row;
  detailVisible.value = true;
}

async function assistedCheckin(row) {
  try {
    await ElMessageBox.confirm(
      `确认已线下核实 ${row.userName} 到场，并为其辅助签到？`,
      '辅助签到',
      { type: 'warning' },
    );
    await api.post(`/admin/bookings/${row.id}/assisted-checkin`);
    ElMessage.success('辅助签到成功');
    detailVisible.value = false;
    await load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(errorMessage(error));
  }
}

async function review(row, decision) {
  try {
    let reason = '';
    if (decision === 'REJECT') {
      const result = await ElMessageBox.prompt('请输入驳回原因', '驳回预约', {
        inputPlaceholder: '例如：场地临时检修',
        inputValidator: (value) => (value && value.trim() ? true : '请填写驳回原因'),
      });
      reason = (result.value || '').trim();
    } else {
      await ElMessageBox.confirm(`确认通过 ${row.userName} 的预约？`, '审批通过', { type: 'info' });
    }
    await api.post(`/admin/bookings/${row.id}/review`, { decision, reason });
    ElMessage.success(decision === 'APPROVE' ? '已通过' : '已驳回');
    detailVisible.value = false;
    await load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(errorMessage(error));
  }
}

watch(() => route.query, (query) => {
  filters.status = typeof query.status === 'string' ? query.status : '';
  filters.date = typeof query.date === 'string' ? query.date : '';
  filters.resourceId = '';
  filters.keyword = '';
  reload();
});

onMounted(() => {
  loadResources();
  load();
});
</script>

<style scoped>
.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
}

.drawer-actions {
  display: flex;
  gap: 10px;
  margin-top: 18px;
  justify-content: flex-end;
}
</style>
