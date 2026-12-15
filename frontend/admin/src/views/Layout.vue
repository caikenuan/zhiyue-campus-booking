<template>
  <el-container class="layout">
    <el-aside width="232px" class="aside">
      <div class="brand">
        <div class="brand-mark">智约</div>
        <div>
          <div class="brand-name">智约 · 管理后台</div>
          <div class="brand-sub">校园共享空间预约平台</div>
        </div>
      </div>

      <div class="menu-wrap">
        <div v-for="group in menuGroups" :key="group.title" class="menu-group">
          <div class="menu-label">{{ group.title }}</div>
          <el-menu :default-active="route.path" router class="menu">
            <el-menu-item v-for="item in group.items" :key="item.path" :index="item.path">
              <el-icon><component :is="item.icon" /></el-icon><span>{{ item.label }}</span>
            </el-menu-item>
          </el-menu>
        </div>
      </div>

      <div class="aside-footer">
        <div class="env-tag">
          <span class="env-dot"></span>
          {{ isProd ? '云端部署环境' : '本地演示环境' }}
        </div>
        <div class="user-card">
          <div class="user-avatar">{{ avatarLetter }}</div>
          <div class="user-info">
            <div class="user-name">{{ auth.user?.name || '管理员' }}</div>
            <div class="user-role">{{ roleLabel }}</div>
          </div>
          <button class="logout-btn" type="button" @click="logout">退出</button>
        </div>
      </div>
    </el-aside>

    <el-main class="main">
      <router-view />
    </el-main>
  </el-container>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Calendar,
  ChatLineSquare,
  DataBoard,
  Document,
  OfficeBuilding,
  Setting,
  TrendCharts,
  User,
  Warning,
} from '@element-plus/icons-vue';
import { useAuthStore } from '../stores/auth';
import { ROLE_LABELS } from '../constants';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const roleLabel = computed(() => ROLE_LABELS[auth.user?.role] || '');
const avatarLetter = computed(() => (auth.user?.name || '管理员').slice(0, 1));
const isProd = import.meta.env.PROD;

const allMenuGroups = [
  {
    title: '概览',
    items: [
      { path: '/dashboard', label: '运营仪表盘', icon: DataBoard },
    ],
  },
  {
    title: '业务管理',
    items: [
      { path: '/resources', label: '场地与时段', icon: OfficeBuilding },
      { path: '/bookings', label: '预约审批', icon: Calendar },
    ],
  },
  {
    title: '用户与信用',
    items: [
      { path: '/users', label: '用户与角色', icon: User, collegeOnly: true },
      { path: '/no-shows', label: '爽约名单', icon: Warning },
      { path: '/appeals', label: '申诉处理', icon: ChatLineSquare },
    ],
  },
  {
    title: '数据与系统',
    items: [
      { path: '/stats', label: '利用率统计', icon: TrendCharts },
      { path: '/logs', label: '操作日志', icon: Document },
      { path: '/rules', label: '规则参数', icon: Setting },
    ],
  },
];

const menuGroups = computed(() =>
  allMenuGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.collegeOnly || auth.isCollegeAdmin),
    }))
    .filter((group) => group.items.length > 0),
);

function logout() {
  auth.logout();
  router.push('/login');
}
</script>

<style scoped>
.layout {
  height: 100vh;
  background: var(--zy-page);
}

.aside {
  background: #ffffff;
  color: #33475f;
  display: flex;
  flex-direction: column;
  border-right: 1px solid #e8eef7;
  box-shadow: 4px 0 24px rgba(31, 61, 115, 0.04);
}

.brand {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 22px 20px 18px;
  border-bottom: 1px solid #eef3fa;
  background: linear-gradient(180deg, #f8fbff 0%, #ffffff 100%);
}

.brand-mark {
  width: 42px;
  height: 42px;
  border-radius: 13px;
  background: linear-gradient(135deg, #5b9aff 0%, #2f6fed 55%, #2563eb 100%);
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 1px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 18px rgba(47, 111, 237, 0.24);
  flex-shrink: 0;
}

.brand-name {
  font-size: 18px;
  font-weight: 700;
  color: #16233a;
  letter-spacing: 0.3px;
  white-space: nowrap;
}

.brand-sub {
  font-size: 12.5px;
  color: #93a1b5;
  margin-top: 3px;
  letter-spacing: 0.2px;
  white-space: nowrap;
}

.menu-wrap {
  flex: 1;
  overflow-y: auto;
  padding: 12px 0 10px;
}

.menu-group + .menu-group {
  margin-top: 10px;
}

.menu-label {
  margin: 0 22px 6px;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 1.2px;
  color: #a3b0c4;
}

.menu {
  border-right: none;
  background: transparent;
  --el-menu-bg-color: transparent;
  --el-menu-text-color: #516178;
  --el-menu-hover-bg-color: #f4f8ff;
  --el-menu-active-color: #2f6fed;
  --el-menu-item-font-size: 16px;
}

.menu :deep(.el-menu-item) {
  position: relative;
  margin: 2px 12px;
  border-radius: 10px;
  height: 44px;
  line-height: 44px;
  font-size: 16px;
  transition: background 0.18s ease, color 0.18s ease;
}

.menu :deep(.el-menu-item .el-icon) {
  font-size: 18px;
  margin-right: 10px;
}

.menu :deep(.el-menu-item:hover) {
  color: #2f6fed;
  background: #f4f8ff;
}

.menu :deep(.el-menu-item.is-active) {
  background: linear-gradient(90deg, #eaf2ff, #f5f9ff);
  color: #2f6fed;
  font-weight: 600;
}

.menu :deep(.el-menu-item.is-active::before) {
  content: "";
  position: absolute;
  left: -12px;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 0 4px 4px 0;
  background: #2f6fed;
}

.aside-footer {
  padding: 14px 16px 18px;
  border-top: 1px solid #eef3fa;
  background: #ffffff;
}

.env-tag {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 10px;
  padding: 5px 10px;
  border-radius: 999px;
  background: #f4f8ff;
  border: 1px solid #e3eefb;
  color: #5f7190;
  font-size: 13px;
}

.env-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #22c55e;
  box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.14);
}

.user-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  border-radius: 12px;
  background: #f8fbff;
  border: 1px solid #e9f0fa;
}

.user-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: linear-gradient(135deg, #6aa5ff, #2f6fed);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.user-info {
  min-width: 0;
  flex: 1;
}

.user-name {
  font-size: 15px;
  font-weight: 600;
  color: #1a2940;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.user-role {
  font-size: 12.5px;
  color: #93a1b5;
  margin-top: 2px;
}

.logout-btn {
  flex-shrink: 0;
  border: 1px solid #dbe6f4;
  background: #ffffff;
  color: #4f617c;
  border-radius: 8px;
  padding: 4px 8px;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease;
}

.logout-btn:hover {
  background: #f4f8ff;
  border-color: #b9d2f7;
  color: #2f6fed;
}

.main {
  padding: 26px 30px 30px;
  overflow-y: auto;
  background: transparent;
  min-width: 0;
}
</style>
