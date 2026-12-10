<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">申诉处理</h2>
        <div class="page-subtitle">查看申诉详情、同意或驳回；通过后自动撤销对应爽约记录并恢复信用分</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="page-card">
      <div class="toolbar">
        <el-select v-model="statusFilter" clearable placeholder="全部状态" style="width: 140px" @change="page = 1">
          <el-option v-for="item in STATUS_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-input
          v-model="keyword"
          placeholder="搜索学生 / 场地 / 理由"
          clearable
          style="width: 220px"
          @keyup.enter="query"
        />
        <el-button type="primary" @click="query">查询</el-button>
        <el-button text @click="resetFilters">重置</el-button>
        <span class="muted">共 {{ filteredItems.length }} 条</span>
      </div>

      <el-table :data="pagedItems" size="small" empty-text="暂无申诉">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column label="学生" width="130">
          <template #default="{ row }">{{ row.student_name }}<div class="muted mono">{{ row.student_no }}</div></template>
        </el-table-column>
        <el-table-column prop="resource_name" label="场地" min-width="140" />
        <el-table-column label="预约时段" min-width="190">
          <template #default="{ row }">{{ shortDateTime(row.start_at) }} ~ {{ row.end_at.slice(11, 16) }}</template>
        </el-table-column>
        <el-table-column prop="reason" label="申诉理由" min-width="200" show-overflow-tooltip />
        <el-table-column label="状态" width="96">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 'PENDING' ? 'warning' : row.status === 'APPROVED' ? 'success' : 'info'">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="result" label="处理结果" min-width="150" show-overflow-tooltip />
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="openDetail(row)">详情</el-button>
            <el-button v-if="row.status === 'PENDING'" text type="warning" size="small" @click="openHandle(row)">处理</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50]"
          :total="filteredItems.length"
          layout="total, sizes, prev, pager, next"
          background
          size="small"
          @size-change="page = 1"
        />
      </div>
    </div>

    <el-drawer v-model="detailVisible" title="申诉详情" size="460px">
      <template v-if="current">
        <el-descriptions :column="1" border size="small">
          <el-descriptions-item label="申诉编号">{{ current.id }}</el-descriptions-item>
          <el-descriptions-item label="学生">{{ current.student_name }}（{{ current.student_no }}）</el-descriptions-item>
          <el-descriptions-item label="场地">{{ current.resource_name }}</el-descriptions-item>
          <el-descriptions-item label="预约时段">
            {{ shortDateTime(current.start_at) }} ~ {{ current.end_at.slice(11, 16) }}
          </el-descriptions-item>
          <el-descriptions-item label="申诉理由">{{ current.reason }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag size="small" :type="current.status === 'PENDING' ? 'warning' : current.status === 'APPROVED' ? 'success' : 'info'">
              {{ statusLabel(current.status) }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="提交时间">{{ shortDateTime(current.created_at) }}</el-descriptions-item>
          <el-descriptions-item label="处理时间">{{ shortDateTime(current.handled_at) }}</el-descriptions-item>
          <el-descriptions-item label="处理意见">{{ current.result || '-' }}</el-descriptions-item>
        </el-descriptions>
        <div v-if="current.status === 'PENDING'" class="drawer-actions">
          <el-button type="success" size="small" @click="openHandle(current)">同意并撤销爽约</el-button>
          <el-button type="danger" plain size="small" @click="openHandle(current, 'REJECTED')">驳回申诉</el-button>
        </div>
      </template>
    </el-drawer>

    <el-dialog v-model="dialogVisible" title="处理申诉" width="480px">
      <el-form :model="form" label-width="80px">
        <el-form-item label="申诉人">
          <span>{{ handling?.student_name }} · {{ handling?.resource_name }}</span>
        </el-form-item>
        <el-form-item label="决定">
          <el-radio-group v-model="form.decision">
            <el-radio value="APPROVED">通过并撤销爽约</el-radio>
            <el-radio value="REJECTED">驳回</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="处理意见" required>
          <el-input
            v-model="form.result"
            type="textarea"
            :rows="3"
            maxlength="255"
            show-word-limit
            placeholder="填写处理说明，将展示给学生"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">提交</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { shortDateTime } from '../utils/format';

const STATUS_OPTIONS = [
  { value: 'PENDING', label: '待处理' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '已驳回' },
];

const STATUS_LABELS = {
  PENDING: '待处理',
  APPROVED: '已通过',
  REJECTED: '已驳回',
};

const loading = ref(false);
const saving = ref(false);
const items = ref([]);
const statusFilter = ref('');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const dialogVisible = ref(false);
const detailVisible = ref(false);
const current = ref(null);
const handling = ref(null);
const form = reactive({ decision: 'APPROVED', result: '' });

const filteredItems = computed(() => {
  const text = keyword.value.trim().toLowerCase();
  return items.value.filter((row) => {
    if (statusFilter.value && row.status !== statusFilter.value) return false;
    if (!text) return true;
    return [row.student_name, row.student_no, row.resource_name, row.reason]
      .some((value) => String(value || '').toLowerCase().includes(text));
  });
});

const pagedItems = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredItems.value.slice(start, start + pageSize.value);
});

function statusLabel(status) {
  return STATUS_LABELS[status] || status;
}

async function load() {
  loading.value = true;
  try {
    const { data } = await api.get('/admin/appeals');
    items.value = data.items;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}

function resetFilters() {
  statusFilter.value = '';
  keyword.value = '';
  page.value = 1;
}

function query() {
  page.value = 1;
  load();
}

function openDetail(row) {
  current.value = row;
  detailVisible.value = true;
}

function openHandle(row, decision = 'APPROVED') {
  handling.value = row;
  form.decision = decision;
  form.result = '';
  dialogVisible.value = true;
}

async function submit() {
  const result = form.result.trim();
  if (!result) {
    ElMessage.warning('请填写处理意见');
    return;
  }
  saving.value = true;
  try {
    await api.post(`/admin/appeals/${handling.value.id}/handle`, {
      decision: form.decision,
      result,
    });
    ElMessage.success('申诉已处理');
    dialogVisible.value = false;
    detailVisible.value = false;
    await load();
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    saving.value = false;
  }
}

onMounted(load);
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
  justify-content: flex-end;
  margin-top: 18px;
}
</style>
