<template>
  <div v-loading="loading" class="resources-page">
    <div class="page-header">
      <div>
        <h2 class="page-title">场地与时段</h2>
        <div class="page-subtitle">维护场地信息、开放时间与维护窗口</div>
      </div>
      <div class="toolbar" style="margin: 0">
        <el-button :icon="Refresh" @click="load">刷新</el-button>
        <el-button v-if="auth.isCollegeAdmin" type="primary" :icon="Plus" @click="openCreate">
          新增场地
        </el-button>
      </div>
    </div>

    <div class="page-card resources-card">
      <el-table :data="resources" size="small" class="resources-table">
        <el-table-column prop="id" label="ID" width="44" />
        <el-table-column label="场地" min-width="148">
          <template #default="{ row }">
            <div class="venue-name">{{ row.name }}</div>
            <div class="venue-sub">{{ row.building }} {{ row.room }}</div>
          </template>
        </el-table-column>
        <el-table-column label="图片" width="156">
          <template #default="{ row }">
            <el-image
              v-if="row.imageUrl"
              :src="row.imageUrl"
              :preview-src-list="[row.imageUrl]"
              preview-teleported
              fit="cover"
              style="width: 128px; height: 84px; border-radius: 12px; border: 1px solid #e6eef8; background: #f8fbff"
            />
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
        <el-table-column label="类型 / 容量" width="108">
          <template #default="{ row }">
            <el-tag size="small">{{ row.typeLabel }}</el-tag>
            <div class="venue-sub">{{ row.capacity }} 人</div>
          </template>
        </el-table-column>
        <el-table-column label="开放时间" width="126">
          <template #default="{ row }">{{ row.openFrom }} - {{ row.openTo }}</template>
        </el-table-column>
        <el-table-column label="状态" width="68">
          <template #default="{ row }">
            <el-tag :type="row.status === 'OPEN' ? 'success' : 'info'" size="small">
              {{ row.status === 'OPEN' ? '开放' : '关闭' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="签到码" width="130">
          <template #default="{ row }">
            <span v-if="row.checkinCode" class="checkin-code">{{ row.checkinCode }}</span>
            <span v-else class="muted">未设置</span>
            <el-button
              v-if="row.checkinCode"
              text
              type="primary"
              size="small"
              @click="openQr(row)"
            >签到牌</el-button>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="320" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button text type="primary" size="small" @click="openLayout(row)">座位布局</el-button>
            <el-button text type="warning" size="small" @click="openMaintenance(row)">维护时段</el-button>
            <el-button
              v-if="auth.isCollegeAdmin"
              text
              type="danger"
              size="small"
              @click="remove(row)"
            >删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog v-model="dialogVisible" :title="editingId ? '编辑场地' : '新增场地'" width="560px">
      <el-form :model="form" label-width="90px">
        <el-form-item label="名称"><el-input v-model="form.name" /></el-form-item>
        <el-form-item label="类型">
          <el-select v-model="form.type" style="width: 100%">
            <el-option v-for="(label, value) in TYPE_LABELS" :key="value" :label="label" :value="value" />
          </el-select>
        </el-form-item>
        <el-form-item label="楼栋"><el-input v-model="form.building" /></el-form-item>
        <el-form-item label="房间"><el-input v-model="form.room" /></el-form-item>
        <el-form-item label="容量"><el-input-number v-model="form.capacity" :min="1" :max="500" /></el-form-item>
        <el-form-item label="开放时间">
          <el-time-picker v-model="form.openFrom" format="HH:mm" value-format="HH:mm" placeholder="开始" />
          <span style="margin: 0 8px">至</span>
          <el-time-picker v-model="form.openTo" format="HH:mm" value-format="HH:mm" placeholder="结束" />
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="form.status">
            <el-radio value="OPEN">开放</el-radio>
            <el-radio value="CLOSED">关闭</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="说明"><el-input v-model="form.description" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="场地图片">
          <div class="upload-row">
            <el-upload
              :show-file-list="false"
              :http-request="uploadImage"
              accept="image/jpeg,image/png,image/webp,image/gif"
            >
              <el-image
                v-if="form.imageUrl"
                :src="form.imageUrl"
                fit="cover"
                style="width: 280px; height: 180px; border-radius: 10px"
              />
              <el-button v-else :icon="Upload">上传图片</el-button>
            </el-upload>
            <el-button v-if="form.imageUrl" text type="danger" @click="form.imageUrl = ''">
              移除
            </el-button>
            <span class="muted upload-tip">jpg / png / webp，≤ 5 MB</span>
          </div>
        </el-form-item>
        <el-form-item label="签到码">
          <div class="upload-row">
            <el-input
              v-model="form.checkinCode"
              maxlength="32"
              placeholder="留空默认用房间号，如 A-201"
              style="width: 220px"
            />
            <el-button @click="form.checkinCode = randomCheckinCode()">随机生成</el-button>
          </div>
          <div class="muted upload-tip">
            默认使用房间号（门牌号）作为签到码，并张贴在场地现场；学生扫码或输入该码签到。
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="qrVisible" title="场地签到牌" width="420px">
      <div v-loading="qrLoading" class="qr-panel">
        <div class="qr-resource">{{ qrResource?.name }}</div>
        <img v-if="qrDataUrl" :src="qrDataUrl" class="qr-image" alt="场地签到二维码" />
        <div class="qr-code">{{ qrResource?.checkinCode }}</div>
        <div class="muted">打印后张贴在场地现场；学生用小程序「扫码签到」扫描，或在签到页输入上方签到码。</div>
      </div>
    </el-dialog>

    <el-drawer v-model="maintenanceVisible" :title="`维护时段 · ${currentResource?.name || ''}`" size="520px">
      <el-form :model="maintenanceForm" label-width="90px" class="maintenance-form">
        <el-form-item label="开始">
          <el-date-picker
            v-model="maintenanceForm.startAt"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            placeholder="选择开始时间"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="结束">
          <el-date-picker
            v-model="maintenanceForm.endAt"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            placeholder="选择结束时间"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="原因"><el-input v-model="maintenanceForm.reason" /></el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="maintenanceSaving" @click="addMaintenance">添加维护时段</el-button>
        </el-form-item>
      </el-form>
      <el-table :data="maintenanceList" size="small">
        <el-table-column label="开始" min-width="150">
          <template #default="{ row }">{{ shortDateTime(row.start_at) }}</template>
        </el-table-column>
        <el-table-column label="结束" min-width="150">
          <template #default="{ row }">{{ shortDateTime(row.end_at) }}</template>
        </el-table-column>
        <el-table-column prop="reason" label="原因" min-width="100" />
        <el-table-column label="操作" width="70">
          <template #default="{ row }">
            <el-button text type="danger" size="small" @click="removeMaintenance(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <el-drawer v-model="layoutVisible" :title="`座位 / 资源布局 · ${layoutResource?.name || ''}`" size="720px">
      <div v-loading="layoutLoading">
        <el-alert
          :title="layoutHint"
          type="info"
          :closable="false"
          show-icon
          style="margin-bottom: 12px"
        />

        <div class="layout-tools">
          <el-input-number v-model="batchForm.rows" :min="1" :max="50" controls-position="right" />
          <span class="muted">行 ×</span>
          <el-input-number v-model="batchForm.cols" :min="1" :max="50" controls-position="right" />
          <el-input v-model="batchForm.prefix" placeholder="编号前缀" style="width: 110px" />
          <el-input v-model="batchForm.area" placeholder="区域名称" style="width: 130px" />
          <el-button :icon="Grid" @click="batchGenerate">批量生成</el-button>
          <el-button type="primary" :icon="Plus" @click="addSeat">新增一个</el-button>
        </div>

        <el-table :data="layoutSeats" size="small" max-height="calc(100vh - 320px)">
          <el-table-column label="编号" width="120">
            <template #default="{ row }">
              <el-input v-model="row.code" size="small" maxlength="16" />
            </template>
          </el-table-column>
          <el-table-column label="区域" min-width="120">
            <template #default="{ row }">
              <el-input v-model="row.area" size="small" maxlength="50" />
            </template>
          </el-table-column>
          <el-table-column label="行" width="80">
            <template #default="{ row }">
              <el-input-number v-model="row.row" :min="1" :max="50" size="small" controls-position="right" />
            </template>
          </el-table-column>
          <el-table-column label="列" width="80">
            <template #default="{ row }">
              <el-input-number v-model="row.col" :min="1" :max="50" size="small" controls-position="right" />
            </template>
          </el-table-column>
          <el-table-column label="形态" width="110">
            <template #default="{ row }">
              <el-select v-model="row.shape" size="small">
                <el-option v-for="(label, value) in SHAPE_LABELS" :key="value" :label="label" :value="value" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-select v-model="row.status" size="small">
                <el-option label="可预约" value="AVAILABLE" />
                <el-option label="停用" value="DISABLED" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="70">
            <template #default="{ $index }">
              <el-button text type="danger" size="small" @click="layoutSeats.splice($index, 1)">
                删除
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="layout-footer">
          <span class="muted">共 {{ layoutSeats.length }} 个资源（1–200）</span>
          <div>
            <el-button @click="layoutVisible = false">取消</el-button>
            <el-button type="primary" :loading="layoutSaving" @click="saveLayout">保存布局</el-button>
          </div>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Grid, Plus, Refresh, Upload } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';
import { useAuthStore } from '../stores/auth';
import { TYPE_LABELS } from '../constants';
import { shortDateTime } from '../utils/format';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const resources = ref([]);
const dialogVisible = ref(false);
const editingId = ref(null);
const form = reactive(defaultForm());
const qrVisible = ref(false);
const qrLoading = ref(false);
const qrResource = ref(null);
const qrDataUrl = ref('');

const maintenanceVisible = ref(false);
const currentResource = ref(null);
const maintenanceList = ref([]);
const maintenanceForm = reactive({ startAt: '', endAt: '', reason: '' });
const maintenanceSaving = ref(false);

// 座位 / 资源布局配置
const SHAPE_LABELS = {
  CHAIR: '座椅',
  DESK: '学习桌位',
  ROOM: '独立房间',
  COURT: '独立球场',
};
const SHAPE_BY_TYPE = {
  SEMINAR: 'CHAIR',
  STUDY: 'DESK',
  PIANO: 'ROOM',
  ACTIVITY: 'ROOM',
  SPORTS: 'COURT',
};
const LAYOUT_HINTS = {
  SEMINAR: '研讨室按座椅配置，小程序会以会议桌布局渲染。',
  STUDY: '自习区按学习桌位配置，建议用“批量生成”按行列铺开。',
  PIANO: '琴房每个资源代表一间独立琴房，编号建议“琴房01”。',
  ACTIVITY: '活动室按房间或座位配置，整间预约请用“独立房间”。',
  SPORTS: '运动场每个资源代表一片场地，编号建议“1号场”。',
};
const layoutVisible = ref(false);
const layoutLoading = ref(false);
const layoutSaving = ref(false);
const layoutResource = ref(null);
const layoutSeats = ref([]);
const batchForm = reactive({ rows: 2, cols: 4, prefix: 'A', area: '普通区' });

const layoutHint = computed(() => {
  const type = layoutResource.value?.type;
  return LAYOUT_HINTS[type] || '按实际资源逐个配置编号、区域与行列位置，小程序选座页会按此渲染。';
});

async function openLayout(row) {
  layoutResource.value = row;
  layoutVisible.value = true;
  layoutLoading.value = true;
  layoutSeats.value = [];
  Object.assign(batchForm, {
    rows: 2,
    cols: 4,
    prefix: 'A',
    area: typeArea(row.type),
  });
  try {
    const { data } = await api.get(`/admin/resources/${row.id}/layout`);
    layoutSeats.value = data.seats.map((seat) => ({ ...seat }));
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    layoutLoading.value = false;
  }
}

function typeArea(type) {
  return {
    SEMINAR: '讨论区',
    STUDY: '普通区',
    PIANO: '琴房区',
    ACTIVITY: '活动区',
    SPORTS: '比赛区',
  }[type] || '普通区';
}

function addSeat() {
  const type = layoutResource.value?.type || 'SEMINAR';
  const shape = SHAPE_BY_TYPE[type] || 'CHAIR';
  const index = layoutSeats.value.length + 1;
  const prefix = type === 'PIANO' ? '琴房' : type === 'SPORTS' ? '' : batchForm.prefix || 'A';
  layoutSeats.value.push({
    code: type === 'SPORTS' ? `${index}号场` : `${prefix}${String(index).padStart(2, '0')}`,
    area: batchForm.area || typeArea(type),
    row: Math.ceil(index / (batchForm.cols || 1)),
    col: ((layoutSeats.value.length) % (batchForm.cols || 1)) + 1,
    shape,
    status: 'AVAILABLE',
  });
}

function batchGenerate() {
  const { rows, cols, prefix, area } = batchForm;
  if (!rows || !cols) return;
  const type = layoutResource.value?.type || 'SEMINAR';
  const shape = SHAPE_BY_TYPE[type] || 'CHAIR';
  const start = layoutSeats.value.length;
  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= cols; c += 1) {
      const index = start + (r - 1) * cols + c;
      layoutSeats.value.push({
        code: `${prefix || 'A'}${String(index).padStart(2, '0')}`,
        area: area || typeArea(type),
        row: r,
        col: c,
        shape,
        status: 'AVAILABLE',
      });
    }
  }
}

async function saveLayout() {
  if (layoutSeats.value.length === 0) {
    ElMessage.warning('至少保留一个资源');
    return;
  }
  if (layoutSeats.value.length > 200) {
    ElMessage.warning('单个场地最多 200 个资源');
    return;
  }
  const codes = new Set();
  for (const seat of layoutSeats.value) {
    const code = String(seat.code || '').trim();
    if (!code) {
      ElMessage.warning('资源编号不能为空');
      return;
    }
    if (codes.has(code)) {
      ElMessage.warning(`资源编号重复：${code}`);
      return;
    }
    codes.add(code);
  }
  layoutSaving.value = true;
  try {
    await api.put(`/admin/resources/${layoutResource.value.id}/layout`, {
      seats: layoutSeats.value.map((seat) => ({
        id: seat.id,
        code: String(seat.code).trim(),
        area: seat.area,
        row: seat.row,
        col: seat.col,
        shape: seat.shape,
        status: seat.status,
      })),
    });
    ElMessage.success('布局已保存，小程序选座页已同步');
    layoutVisible.value = false;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    layoutSaving.value = false;
  }
}

function defaultForm() {
  return {
    name: '',
    type: 'SEMINAR',
    building: '',
    room: '',
    capacity: 4,
    openFrom: '08:00',
    openTo: '22:00',
    status: 'OPEN',
    description: '',
    imageUrl: '',
    checkinCode: '',
  };
}

function randomCheckinCode() {
  return 'ZY-' + Math.random().toString(36).slice(2, 10).toUpperCase();
}

function resetForm(data = defaultForm()) {
  Object.assign(form, data);
}

async function load() {
  loading.value = true;
  try {
    const { data } = await api.get('/admin/resources');
    resources.value = data.items;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editingId.value = null;
  resetForm();
  dialogVisible.value = true;
}

function openEdit(row) {
  editingId.value = row.id;
  resetForm({
    name: row.name,
    type: row.type,
    building: row.building,
    room: row.room,
    capacity: row.capacity,
    openFrom: row.openFrom,
    openTo: row.openTo,
    status: row.status,
    description: row.description || '',
    imageUrl: row.imageUrl || '',
    checkinCode: row.checkinCode || '',
  });
  dialogVisible.value = true;
}

async function openQr(row) {
  qrResource.value = row;
  qrDataUrl.value = '';
  qrVisible.value = true;
  qrLoading.value = true;
  try {
    const { data } = await api.get(`/admin/resources/${row.id}/checkin-qr`);
    qrResource.value = { ...row, checkinCode: data.checkinCode };
    qrDataUrl.value = data.dataUrl;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    qrLoading.value = false;
  }
}

async function uploadImage(options) {
  const payload = new FormData();
  payload.append('file', options.file);
  try {
    const { data } = await api.post('/uploads', payload);
    form.imageUrl = data.url;
    ElMessage.success('图片已上传');
    options.onSuccess?.(data);
  } catch (error) {
    ElMessage.error(errorMessage(error));
    options.onError?.(error);
  }
}

async function save() {
  saving.value = true;
  try {
    if (editingId.value) {
      await api.put(`/admin/resources/${editingId.value}`, form);
      ElMessage.success('场地已更新');
    } else {
      await api.post('/admin/resources', form);
      ElMessage.success('场地已新增');
    }
    dialogVisible.value = false;
    await load();
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    saving.value = false;
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(`确认删除「${row.name}」？已有预约的场地不能删除。`, '删除场地', {
      type: 'warning',
    });
    await api.delete(`/admin/resources/${row.id}`);
    ElMessage.success('已删除');
    await load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(errorMessage(error));
  }
}

async function openMaintenance(row) {
  currentResource.value = row;
  maintenanceVisible.value = true;
  Object.assign(maintenanceForm, { startAt: '', endAt: '', reason: '' });
  await loadMaintenance();
}

async function loadMaintenance() {
  try {
    const { data } = await api.get(`/admin/resources/${currentResource.value.id}/maintenance`);
    maintenanceList.value = data.items;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  }
}

async function addMaintenance() {
  if (!maintenanceForm.startAt || !maintenanceForm.endAt) {
    ElMessage.warning('请选择开始和结束时间');
    return;
  }
  maintenanceSaving.value = true;
  try {
    await api.post(`/admin/resources/${currentResource.value.id}/maintenance`, maintenanceForm);
    ElMessage.success('维护时段已添加');
    Object.assign(maintenanceForm, { startAt: '', endAt: '', reason: '' });
    await loadMaintenance();
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    maintenanceSaving.value = false;
  }
}

async function removeMaintenance(row) {
  try {
    await ElMessageBox.confirm('确认删除该维护时段？', '删除维护时段', { type: 'warning' });
    await api.delete(`/admin/maintenance/${row.id}`);
    ElMessage.success('已删除');
    await loadMaintenance();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(errorMessage(error));
  }
}

onMounted(load);
</script>

<style scoped>
.resources-page {
  min-height: 100%;
}
.resources-page .page-header {
  margin-bottom: 14px;
}
.resources-card {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 136px);
  padding: 18px 16px;
}
.resources-table {
  flex: 1;
  font-size: 17px;
}
.resources-table :deep(.el-table__cell) {
  padding: 12px 0;
}
.resources-table :deep(.el-button--small) {
  font-size: 15.5px;
  min-height: 34px;
  padding: 4px 8px;
}
.resources-table :deep(.el-button + .el-button) {
  margin-left: 4px;
}
.venue-name {
  font-size: 18px;
  font-weight: 600;
  color: #17243a;
  line-height: 1.45;
}
.venue-sub {
  margin-top: 4px;
  color: var(--zy-text-2);
  font-size: 15px;
  line-height: 1.45;
}
.maintenance-form {
  margin-bottom: 8px;
}

.upload-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.upload-tip {
  font-size: 14px;
}

.checkin-code {
  display: inline-block;
  margin-right: 6px;
  font-family: "JetBrains Mono", Consolas, Monaco, monospace;
  font-size: 16px;
  font-weight: 600;
  color: #2563eb;
}

.qr-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
}

.qr-resource {
  font-size: 18px;
  font-weight: 600;
}

.qr-image {
  width: 260px;
  height: 260px;
}

.qr-code {
  font-family: "JetBrains Mono", Consolas, Monaco, monospace;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #2563eb;
}

.layout-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.layout-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 14px;
}
</style>
