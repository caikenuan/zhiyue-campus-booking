<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">用户与角色</h2>
        <div class="page-subtitle">查询用户、查看信用与历史预约；仅学院管理员可调整角色和账号状态</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="page-card">
      <div class="toolbar">
        <el-input
          v-model="filters.keyword"
          placeholder="搜索姓名或学号"
          clearable
          style="width: 220px"
          @keyup.enter="reload"
        />
        <el-select v-model="filters.role" clearable placeholder="全部角色" style="width: 150px" @change="reload">
          <el-option v-for="(label, value) in ROLE_LABELS" :key="value" :label="label" :value="value" />
        </el-select>
        <el-button type="primary" @click="reload">查询</el-button>
        <el-button text @click="resetFilters">重置</el-button>
      </div>

      <el-table :data="pagedUsers" size="small" empty-text="暂无用户">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="student_no" label="账号 / 学号" width="150" />
        <el-table-column prop="name" label="姓名" width="120" />
        <el-table-column label="角色" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="row.role === 'COLLEGE_ADMIN' ? 'danger' : row.role === 'VENUE_ADMIN' ? 'warning' : 'info'">
              {{ ROLE_LABELS[row.role] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
              {{ row.status === 'ACTIVE' ? '正常' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="credit_score" label="信用分" width="80" />
        <el-table-column label="停权截止" min-width="150">
          <template #default="{ row }">{{ shortDateTime(row.suspended_until) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="openDetail(row)">详情</el-button>
            <el-button text size="small" @click="openEdit(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50]"
          :total="users.length"
          layout="total, sizes, prev, pager, next"
          background
          size="small"
          @size-change="page = 1"
        />
      </div>
    </div>

    <el-drawer v-model="detailVisible" title="用户详情" size="560px">
      <template v-if="detail">
        <div class="user-head">
          <div>
            <div class="user-name">{{ detail.name }}</div>
            <div class="muted">{{ detail.student_no }}</div>
          </div>
          <div class="user-tags">
            <el-tag size="small" :type="detail.role === 'COLLEGE_ADMIN' ? 'danger' : detail.role === 'VENUE_ADMIN' ? 'warning' : 'info'">
              {{ ROLE_LABELS[detail.role] }}
            </el-tag>
            <el-tag size="small" :type="detail.status === 'ACTIVE' ? 'success' : 'info'">
              {{ detail.status === 'ACTIVE' ? '正常' : '停用' }}
            </el-tag>
          </div>
        </div>

        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="用户 ID">{{ detail.id }}</el-descriptions-item>
          <el-descriptions-item label="信用分">{{ detail.credit_score }}</el-descriptions-item>
          <el-descriptions-item label="停权截止">{{ shortDateTime(detail.suspended_until) }}</el-descriptions-item>
          <el-descriptions-item label="注册时间">{{ shortDateTime(detail.created_at) }}</el-descriptions-item>
        </el-descriptions>

        <div class="block-card">
          <div class="block-title">账号状态</div>
          <div class="status-row">
            <el-switch
              v-model="detailStatus"
              active-value="ACTIVE"
              inactive-value="DISABLED"
              active-text="正常"
              inactive-text="停用"
              :disabled="detail.id === auth.user?.id"
              :loading="statusSaving"
              @change="changeStatus"
            />
            <span v-if="detail.id === auth.user?.id" class="muted">不能修改自己的账号状态</span>
            <span v-else class="muted">停用后该账号无法登录和预约</span>
          </div>
        </div>

        <div class="block-card">
          <div class="block-title">信用与违约</div>
          <div class="credit-grid">
            <div class="credit-cell">
              <div class="credit-value">{{ detail.credit_score }}</div>
              <div class="muted">当前信用分</div>
            </div>
            <div class="credit-cell">
              <div class="credit-value">{{ creditInfo.noShowCount }}</div>
              <div class="muted">30 天内有效爽约</div>
            </div>
            <div class="credit-cell">
              <div class="credit-value small">{{ shortDateTime(creditInfo.lastNoShowAt) }}</div>
              <div class="muted">最近爽约时间</div>
            </div>
          </div>
          <div class="muted credit-tip">规则：每次爽约扣 10 分；30 天内累计 3 次暂停预约 7 天。</div>
        </div>

        <div class="block-card">
          <div class="between block-head">
            <div class="block-title" style="margin: 0">历史预约</div>
            <div class="muted">最近 {{ detailBookings.length }} 条</div>
          </div>
          <el-table v-loading="detailLoading" :data="detailBookings" size="small" empty-text="暂无预约记录" max-height="320">
            <el-table-column prop="id" label="号" width="50" />
            <el-table-column label="场地" min-width="110">
              <template #default="{ row }">{{ row.resourceName }}</template>
            </el-table-column>
            <el-table-column label="时段" min-width="150">
              <template #default="{ row }">{{ shortDateTime(row.startAt) }}</template>
            </el-table-column>
            <el-table-column label="座位" width="70">
              <template #default="{ row }">{{ row.seatCode || '整场' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="82">
              <template #default="{ row }">
                <el-tag :type="STATUS_TYPES[row.status]" size="small">{{ STATUS_LABELS[row.status] }}</el-tag>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <div class="block-card">
          <div class="between block-head">
            <div class="block-title" style="margin: 0">违约相关预约</div>
            <div class="muted">{{ releasedBookings.length }} 条</div>
          </div>
          <el-table :data="releasedBookings" size="small" empty-text="暂无爽约释放记录" max-height="220">
            <el-table-column prop="id" label="号" width="50" />
            <el-table-column label="场地" min-width="110">
              <template #default="{ row }">{{ row.resourceName }}</template>
            </el-table-column>
            <el-table-column label="原时段" min-width="150">
              <template #default="{ row }">{{ shortDateTime(row.startAt) }}</template>
            </el-table-column>
            <el-table-column label="原因" min-width="120">
              <template #default="{ row }">超时未签到自动释放</template>
            </el-table-column>
          </el-table>
        </div>
      </template>
    </el-drawer>

    <el-dialog v-model="dialogVisible" title="编辑用户" width="440px">
      <el-form :model="form" label-width="80px">
        <el-form-item label="姓名"><el-input v-model="form.name" /></el-form-item>
        <el-form-item label="角色">
          <el-select v-model="form.role" style="width: 100%" :disabled="editingId === auth.user?.id">
            <el-option v-for="(label, value) in ROLE_LABELS" :key="value" :label="label" :value="value" />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="form.status" :disabled="editingId === auth.user?.id">
            <el-radio value="ACTIVE">正常</el-radio>
            <el-radio value="DISABLED">停用</el-radio>
          </el-radio-group>
        </el-form-item>
        <div v-if="editingId === auth.user?.id" class="muted">不能修改自己的角色或状态。</div>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { ROLE_LABELS, STATUS_LABELS, STATUS_TYPES } from '../constants';
import { shortDateTime } from '../utils/format';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const users = ref([]);
const filters = reactive({ keyword: '', role: '' });
const page = ref(1);
const pageSize = ref(20);
const dialogVisible = ref(false);
const editingId = ref(null);
const form = reactive({ name: '', role: 'STUDENT', status: 'ACTIVE' });

const detailVisible = ref(false);
const detail = ref(null);
const detailStatus = ref('ACTIVE');
const statusSaving = ref(false);
const detailLoading = ref(false);
const detailBookings = ref([]);
const noShowItems = ref(null);

const pagedUsers = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return users.value.slice(start, start + pageSize.value);
});

const creditInfo = computed(() => {
  const hit = (noShowItems.value || []).find((item) => item.id === detail.value?.id);
  return {
    noShowCount: hit ? Number(hit.no_show_count || 0) : 0,
    lastNoShowAt: hit ? hit.last_no_show_at : null,
  };
});

const releasedBookings = computed(() =>
  detailBookings.value.filter((row) => row.status === 'RELEASED'),
);

async function load() {
  loading.value = true;
  try {
    const { data } = await api.get('/admin/users', {
      params: {
        keyword: filters.keyword || undefined,
        role: filters.role || undefined,
      },
    });
    users.value = data.items;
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

function resetFilters() {
  filters.keyword = '';
  filters.role = '';
  reload();
}

async function openDetail(row) {
  detail.value = row;
  detailStatus.value = row.status;
  detailVisible.value = true;
  detailLoading.value = true;
  detailBookings.value = [];
  try {
    const requests = [
      api.get('/admin/bookings', { params: { userId: row.id } }),
    ];
    if (!noShowItems.value) {
      requests.push(api.get('/admin/no-shows'));
    }
    const results = await Promise.all(requests);
    detailBookings.value = results[0].data.items;
    if (results[1]) noShowItems.value = results[1].data.items;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    detailLoading.value = false;
  }
}

async function changeStatus(value) {
  const row = detail.value;
  if (!row) return;
  statusSaving.value = true;
  try {
    const { data } = await api.patch(`/admin/users/${row.id}`, { status: value });
    Object.assign(row, data.user);
    detailStatus.value = data.user.status;
    ElMessage.success(value === 'ACTIVE' ? '账号已启用' : '账号已停用');
    await load();
  } catch (error) {
    detailStatus.value = row.status;
    ElMessage.error(errorMessage(error));
  } finally {
    statusSaving.value = false;
  }
}

function openEdit(row) {
  editingId.value = row.id;
  Object.assign(form, { name: row.name, role: row.role, status: row.status });
  dialogVisible.value = true;
}

async function save() {
  saving.value = true;
  try {
    const payload = { name: form.name };
    if (editingId.value !== auth.user?.id) {
      payload.role = form.role;
      payload.status = form.status;
    }
    await api.patch(`/admin/users/${editingId.value}`, payload);
    ElMessage.success('用户已更新');
    dialogVisible.value = false;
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

.user-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.user-name {
  font-size: 22px;
  font-weight: 600;
  color: #13203a;
}

.user-tags {
  display: flex;
  gap: 8px;
}

.block-card {
  margin-top: 16px;
  padding: 18px;
  border: 1px solid #e4ebf5;
  border-radius: 12px;
  background: #f8fbff;
}

.block-head {
  margin-bottom: 10px;
}

.block-title {
  font-size: 16px;
  font-weight: 600;
  color: #1a2940;
  margin-bottom: 10px;
}

.status-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.credit-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.credit-cell {
  background: #ffffff;
  border: 1px solid #e4ebf5;
  border-radius: 10px;
  padding: 12px;
  text-align: center;
}

.credit-value {
  font-size: 30px;
  font-weight: 700;
  color: #13203a;
  font-variant-numeric: tabular-nums;
}

.credit-value.small {
  font-size: 15px;
  line-height: 36px;
  font-weight: 600;
}

.credit-tip {
  margin-top: 10px;
  font-size: 14.5px;
}
</style>
