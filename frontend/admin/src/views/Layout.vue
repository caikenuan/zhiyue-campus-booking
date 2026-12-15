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
        <div class="menu-label">功能导航</div>
        <el-menu :default-active="route.path" router class="menu">
          <el-menu-item index="/dashboard">
            <el-icon><DataBoard /></el-icon><span>运营仪表盘</span>
          </el-menu-item>
          <el-menu-item index="/resources">
            <el-icon><OfficeBuilding /></el-icon><span>场地与时段</span>
          </el-menu-item>
          <el-menu-item index="/bookings">
            <el-icon><Calendar /></el-icon><span>预约审批</span>
          </el-menu-item>
          <el-menu-item v-if="auth.isCollegeAdmin" index="/users">
            <el-icon><User /></el-icon><span>用户与角色</span>
          </el-menu-item>
          <el-menu-item index="/no-shows">
            <el-icon><Warning /></el-icon><span>爽约名单</span>
          </el-menu-item>
          <el-menu-item index="/stats">
            <el-icon><TrendCharts /></el-icon><span>利用率统计</span>
          </el-menu-item>
          <el-menu-item index="/appeals">
            <el-icon><ChatLineSquare /></el-icon><span>申诉处理</span>
          </el-menu-item>
          <el-menu-item index="/logs">
            <el-icon><Document /></el-icon><span>操作日志</span>
          </el-menu-item>
          <el-menu-item index="/rules">
            <el-icon><Setting /></el-icon><span>规则参数</span>
          </el-menu-item>
        </el-menu>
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
import { useAuthStore } from '../stores/auth';
import { ROLE_LABELS } from '../constants';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const roleLabel = computed(() => ROLE_LABELS[auth.user?.role] || '');
const avatarLetter = computed(() => (auth.user?.name || '管理员').slice(0, 1));
const isProd = import.meta.env.PROD;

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
  padding-top: 14px;
}

.menu-label {
  margin: 0 22px 8px;
  font-size: 12.5px;
  letter-spacing: 1.5px;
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
  margin: 3px 12px;
  border-radius: 10px;
  height: 46px;
  line-height: 46px;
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
