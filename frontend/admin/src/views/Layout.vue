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
  background: linear-gradient(180deg, #12233f 0%, #0d1b33 55%, #0a1529 100%);
  color: #e5edf9;
  display: flex;
  flex-direction: column;
  box-shadow: 2px 0 14px rgba(15, 29, 54, 0.12);
}

.brand {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 24px 20px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.brand-mark {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: linear-gradient(135deg, #4b8df8, #2563eb);
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 1px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.28);
  flex-shrink: 0;
}

.brand-name {
  font-size: 18px;
  font-weight: 600;
  color: #f8fbff;
  letter-spacing: 0.4px;
  white-space: nowrap;
}

.brand-sub {
  font-size: 12.5px;
  color: rgba(226, 238, 255, 0.55);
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
  color: rgba(206, 224, 248, 0.42);
}

.menu {
  border-right: none;
  background: transparent;
  --el-menu-bg-color: transparent;
  --el-menu-text-color: #b9c9e0;
  --el-menu-hover-bg-color: rgba(255, 255, 255, 0.07);
  --el-menu-active-color: #ffffff;
  --el-menu-item-font-size: 16px;
}

.menu :deep(.el-menu-item) {
  margin: 2px 12px;
  border-radius: 10px;
  height: 44px;
  line-height: 44px;
  font-size: 16px;
  transition: background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
}

.menu :deep(.el-menu-item .el-icon) {
  font-size: 18px;
  margin-right: 10px;
}

.menu :deep(.el-menu-item:hover) {
  color: #f4f9ff;
  background: rgba(255, 255, 255, 0.07);
}

.menu :deep(.el-menu-item.is-active) {
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: #ffffff;
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.28);
}

.aside-footer {
  padding: 14px 16px 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.env-tag {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 10px;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: #b6c8e2;
  font-size: 13px;
}

.env-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.16);
}

.user-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.07);
}

.user-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: linear-gradient(135deg, #60a5fa, #2563eb);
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
  color: #f3f8ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.user-role {
  font-size: 12.5px;
  color: rgba(214, 228, 248, 0.58);
  margin-top: 2px;
}

.logout-btn {
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: transparent;
  color: #cbdaf0;
  border-radius: 8px;
  padding: 4px 8px;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease;
}

.logout-btn:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.32);
  color: #fff;
}

.main {
  padding: 26px 30px 30px;
  overflow-y: auto;
  background: transparent;
  min-width: 0;
}
</style>
