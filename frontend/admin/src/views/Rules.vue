<template>
  <div v-loading="loading">
    <div class="page-header">
      <div>
        <h2 class="page-title">规则参数</h2>
        <div class="page-subtitle">本组业务规则卡参数，学期内只读，不得在页面修改</div>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="当前生效的规则参数（只读）"
      description="以下参数来自后端规则接口，页面内不可修改；如需调整，请联系管理员修改配置并重启服务。"
      style="margin-bottom: 18px"
    />

    <div class="rule-grid">
      <div v-for="item in ruleItems" :key="item.label" class="rule-card">
        <div class="rule-label">{{ item.label }}</div>
        <div class="rule-value">{{ item.value }}</div>
        <div class="rule-note">{{ item.note }}</div>
      </div>
    </div>

    <div class="page-card" style="margin-top: 18px">
      <h3 class="section-title">补充业务规则</h3>
      <ul class="rule-list">
        <li>禁止跨天预约，预约起止必须在同一自然日内。</li>
        <li>场地维护时段内禁止预约；维护时段由授权管理员设置。</li>
        <li>同一场地预约不得重叠，但允许前一笔结束时刻等于后一笔开始时刻。</li>
        <li>续约视为相邻的新预约，每笔仍不超过 {{ maxBookingHours }} 小时，连续使用可超过 {{ maxBookingHours }} 小时。</li>
        <li>管理员核实学生到场后可随时辅助签到（不限开始前或开始后 15 分钟）；预约已自动释放的不得补记正常签到，只能走异常申诉（C-09）。</li>
      </ul>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { api, errorMessage } from '../api';

const loading = ref(false);
const rules = ref({});

function ruleNumber(key, fallback) {
  const value = Number(rules.value[key]);
  return Number.isFinite(value) ? value : fallback;
}

const slotMinutes = computed(() => ruleNumber('slotMinutes', 30));
const maxBookingHours = computed(() => {
  const minutes = ruleNumber('maxBookingMinutes', 240);
  return Number((minutes / 60).toFixed(2));
});
const advanceDays = computed(() => ruleNumber('advanceDays', 1));
const checkinGraceMinutes = computed(() => ruleNumber('checkinGraceMinutes', 15));
const noShowLimit = computed(() => ruleNumber('noShowLimit', 3));
const noShowWindowDays = computed(() => ruleNumber('noShowWindowDays', 30));
const suspensionDays = computed(() => ruleNumber('suspensionDays', 7));
const adjacentLabel = computed(() => rules.value.adjacentLabel || '允许首尾相接');
const advanceDaysLabel = computed(() => rules.value.advanceDaysLabel || '仅可预约今日及明日');

const ruleItems = computed(() => [
  {
    label: '最小预约粒度',
    value: `${slotMinutes.value} 分钟`,
    note: `开始与结束必须是 ${slotMinutes.value} 分钟整数倍`,
  },
  {
    label: '单次最长时长',
    value: `${maxBookingHours.value} 小时`,
    note: `续约另计，每笔仍不超过 ${maxBookingHours.value} 小时`,
  },
  {
    label: '相邻时段',
    value: adjacentLabel.value,
    note: '10:00-11:00 与 11:00-12:00 可共存',
  },
  {
    label: '提前预约窗口',
    value: `${advanceDays.value} 天`,
    note: advanceDaysLabel.value,
  },
  {
    label: '未签到自动释放',
    value: `${checkinGraceMinutes.value} 分钟`,
    note: '定时任务按分钟级扫描',
  },
  {
    label: '爽约停权',
    value: `${noShowLimit.value} 次 / ${suspensionDays.value} 天`,
    note: `统计窗口：近 ${noShowWindowDays.value} 天`,
  },
]);

async function load() {
  loading.value = true;
  try {
    const { data } = await api.get('/admin/rules');
    rules.value = data.rules;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.rule-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
@media (max-width: 1100px) {
  .rule-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 700px) {
  .rule-grid {
    grid-template-columns: 1fr;
  }
}
.rule-card {
  position: relative;
  background: linear-gradient(160deg, #ffffff 0%, #fbfdff 100%);
  border: 1px solid var(--zy-border);
  border-radius: 16px;
  padding: 20px 22px;
  box-shadow: 0 6px 20px rgba(23, 43, 84, 0.05);
  overflow: hidden;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.rule-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 3px;
  background: linear-gradient(90deg, var(--zy-primary), transparent 85%);
  opacity: 0.85;
}
.rule-card:hover {
  transform: translateY(-2px);
  border-color: #cfdff7;
  box-shadow: 0 12px 28px rgba(23, 43, 84, 0.09);
}
.rule-label {
  color: var(--zy-text-2);
  font-size: 16px;
}
.rule-value {
  font-size: 27px;
  font-weight: 700;
  margin: 8px 0;
  color: var(--zy-primary-dark);
  line-height: 1.25;
}
.rule-note {
  color: var(--zy-text-3);
  font-size: 14.5px;
  line-height: 1.55;
}
.section-title {
  margin: 0 0 14px;
  font-size: 20px;
  font-weight: 600;
  color: #1a2940;
}
.rule-list {
  margin: 0;
  padding-left: 22px;
  color: #4b5d78;
  font-size: 16px;
  line-height: 2;
}
</style>
