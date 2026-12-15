<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">操作日志</h2>
        <div class="page-subtitle">只读审计记录，支持按操作类型、关键词和日期筛选</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="page-card">
      <div class="toolbar">
        <el-select v-model="actionFilter" clearable filterable placeholder="全部操作类型" style="width: 190px" @change="page = 1">
          <el-option v-for="(label, value) in ACTION_LABELS" :key="value" :label="label" :value="value" />
        </el-select>
        <el-input
          v-model="keyword"
          placeholder="搜索操作人 / 对象 / 场地"
          clearable
          style="width: 230px"
          @keyup.enter="page = 1"
        />
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          :clearable="true"
          style="width: 280px; flex: none"
          @change="page = 1"
        />
        <el-select v-model="limit" style="width: 152px" @change="reload">
          <el-option label="最近 100 条" :value="100" />
          <el-option label="最近 200 条" :value="200" />
          <el-option label="最近 500 条" :value="500" />
        </el-select>
        <el-button type="primary" @click="reload">查询</el-button>
        <el-button text @click="resetFilters">重置</el-button>
        <span class="muted">命中 {{ filteredItems.length }} 条</span>
      </div>

      <el-table :data="pagedItems" size="small" empty-text="暂无日志">
        <el-table-column type="expand">
          <template #default="{ row }">
            <pre class="detail">{{ pretty(row.detail) }}</pre>
          </template>
        </el-table-column>
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column label="操作" width="140">
          <template #default="{ row }">{{ ACTION_LABELS[row.action] || row.action }}</template>
        </el-table-column>
        <el-table-column label="操作人" width="110">
          <template #default="{ row }">{{ row.actor_name || '系统' }}</template>
        </el-table-column>
        <el-table-column label="对象" width="150">
          <template #default="{ row }">{{ row.target_type }} #{{ row.target_id }}</template>
        </el-table-column>
        <el-table-column label="场地" min-width="140">
          <template #default="{ row }">{{ row.resource_name || '-' }}</template>
        </el-table-column>
        <el-table-column label="时间" min-width="160">
          <template #default="{ row }">{{ shortDateTime(row.created_at) }}</template>
        </el-table-column>
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="filteredItems.length"
          layout="total, sizes, prev, pager, next"
          background
          size="small"
          @size-change="page = 1"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { ACTION_LABELS } from '../constants';
import { shortDateTime } from '../utils/format';

const loading = ref(false);
const items = ref([]);
const actionFilter = ref('');
const keyword = ref('');
const dateRange = ref(null);
const limit = ref(200);
const page = ref(1);
const pageSize = ref(20);

const filteredItems = computed(() => {
  const text = keyword.value.trim().toLowerCase();
  return items.value.filter((row) => {
    if (actionFilter.value && row.action !== actionFilter.value) return false;
    if (dateRange.value?.[0] && dateRange.value?.[1]) {
      const day = String(row.created_at || '').slice(0, 10);
      if (day < dateRange.value[0] || day > dateRange.value[1]) return false;
    }
    if (!text) return true;
    const haystack = [
      row.actor_name,
      row.target_type,
      row.target_id,
      row.resource_name,
      row.action,
      typeof row.detail === 'string' ? row.detail : JSON.stringify(row.detail || ''),
    ].join(' ').toLowerCase();
    return haystack.includes(text);
  });
});

const pagedItems = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredItems.value.slice(start, start + pageSize.value);
});

function pretty(detail) {
  if (!detail) return '无附加信息';
  try {
    return JSON.stringify(typeof detail === 'string' ? JSON.parse(detail) : detail, null, 2);
  } catch {
    return String(detail);
  }
}

async function load() {
  loading.value = true;
  try {
    const { data } = await api.get('/admin/logs', { params: { limit: limit.value } });
    items.value = data.items;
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
  actionFilter.value = '';
  keyword.value = '';
  dateRange.value = null;
  page.value = 1;
}

onMounted(load);
</script>

<style scoped>
.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
}

.detail {
  margin: 0;
  padding: 14px 18px;
  background: #0f1d36;
  color: #e2ecfa;
  border-radius: 10px;
  font-size: 14.5px;
  line-height: 1.7;
  overflow: auto;
}
</style>
