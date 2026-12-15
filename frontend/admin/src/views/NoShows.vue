<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">爽约名单</h2>
        <div class="page-subtitle">近 30 天累计 3 次爽约自动停权 7 天；支持查询、详情与关联预约</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="page-card">
      <div class="toolbar">
        <el-input
          v-model="keyword"
          placeholder="搜索姓名或学号"
          clearable
          style="width: 220px"
          @keyup.enter="query"
        />
        <el-button type="primary" @click="query">查询</el-button>
        <el-button text @click="resetFilters">重置</el-button>
        <span class="muted">共 {{ filteredItems.length }} 人</span>
      </div>

      <el-table :data="pagedItems" size="small" empty-text="暂无爽约记录">
        <el-table-column prop="student_no" label="学号" width="150" />
        <el-table-column prop="name" label="姓名" width="120" />
        <el-table-column prop="no_show_count" label="有效爽约次数" width="120" />
        <el-table-column prop="credit_score" label="信用分" width="90" />
        <el-table-column label="最近爽约" min-width="150">
          <template #default="{ row }">{{ shortDateTime(row.last_no_show_at) }}</template>
        </el-table-column>
        <el-table-column label="停权截止" min-width="160">
          <template #default="{ row }">
            <el-tag v-if="row.suspended_until" type="danger" size="small">
              {{ shortDateTime(row.suspended_until) }}
            </el-tag>
            <span v-else class="muted">未停权</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="openDetail(row)">详情</el-button>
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

    <el-drawer v-model="detailVisible" title="爽约详情" size="520px">
      <template v-if="current">
        <div class="user-head">
          <div>
            <div class="user-name">{{ current.name }}</div>
            <div class="muted">{{ current.student_no }}</div>
          </div>
          <el-tag v-if="current.suspended_until" type="danger">停权至 {{ shortDateTime(current.suspended_until) }}</el-tag>
          <el-tag v-else type="success">正常</el-tag>
        </div>

        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="用户 ID">{{ current.id }}</el-descriptions-item>
          <el-descriptions-item label="当前信用分">{{ current.credit_score }}</el-descriptions-item>
          <el-descriptions-item label="有效爽约次数">{{ current.no_show_count }}</el-descriptions-item>
          <el-descriptions-item label="最近爽约">{{ shortDateTime(current.last_no_show_at) }}</el-descriptions-item>
        </el-descriptions>

        <div class="block-card">
          <div class="block-title">信用变化</div>
          <div class="credit-line">
            <span class="credit-num">{{ current.credit_score }}</span>
            <span class="muted">当前信用分</span>
          </div>
          <div class="rule-line">
            有效爽约 {{ current.no_show_count }} 次 × 每次扣 10 分；30 天内累计 3 次将暂停预约 7 天。
          </div>
          <div class="rule-line muted">
            如申诉通过，对应爽约记录会撤销并恢复信用分。
          </div>
        </div>

        <div class="block-card">
          <div class="between block-head">
            <div class="block-title" style="margin: 0">关联预约（超时释放）</div>
            <div class="muted">{{ relatedBookings.length }} 条</div>
          </div>
          <el-table v-loading="bookingsLoading" :data="relatedBookings" size="small" empty-text="暂无关联预约" max-height="360">
            <el-table-column prop="id" label="号" width="50" />
            <el-table-column label="场地" min-width="110">
              <template #default="{ row }">{{ row.resourceName }}</template>
            </el-table-column>
            <el-table-column label="时段" min-width="150">
              <template #default="{ row }">{{ shortDateTime(row.startAt) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="82">
              <template #default="{ row }">
                <el-tag :type="STATUS_TYPES[row.status]" size="small">{{ STATUS_LABELS[row.status] }}</el-tag>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { STATUS_LABELS, STATUS_TYPES } from '../constants';
import { shortDateTime } from '../utils/format';

const loading = ref(false);
const items = ref([]);
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);

const detailVisible = ref(false);
const current = ref(null);
const bookingsLoading = ref(false);
const relatedBookings = ref([]);

const filteredItems = computed(() => {
  const text = keyword.value.trim().toLowerCase();
  if (!text) return items.value;
  return items.value.filter((row) =>
    String(row.name || '').toLowerCase().includes(text) ||
    String(row.student_no || '').toLowerCase().includes(text),
  );
});

const pagedItems = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredItems.value.slice(start, start + pageSize.value);
});

async function load() {
  loading.value = true;
  try {
    const { data } = await api.get('/admin/no-shows');
    items.value = data.items;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}

function resetFilters() {
  keyword.value = '';
  page.value = 1;
}

function query() {
  page.value = 1;
  load();
}

async function openDetail(row) {
  current.value = row;
  detailVisible.value = true;
  bookingsLoading.value = true;
  relatedBookings.value = [];
  try {
    const { data } = await api.get('/admin/bookings', { params: { userId: row.id } });
    relatedBookings.value = data.items.filter((booking) => booking.status === 'RELEASED');
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    bookingsLoading.value = false;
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

.credit-line {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.credit-num {
  font-size: 34px;
  font-weight: 700;
  color: #13203a;
  font-variant-numeric: tabular-nums;
}

.rule-line {
  margin-top: 8px;
  font-size: 15.5px;
  color: #4b5d78;
  line-height: 1.7;
}
</style>
