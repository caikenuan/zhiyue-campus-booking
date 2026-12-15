<template>
  <div class="login-page">
    <div class="login-card">
      <div class="brand">
        <div class="logo">智约</div>
        <h1>校园共享空间管理后台</h1>
        <p>《专业基础实践》课程项目 · 校园共享空间预约</p>
      </div>

      <el-form :model="form" label-position="top" @submit.prevent="submit">
        <el-form-item label="账号">
          <el-input v-model="form.studentNo" size="large" placeholder="管理员账号" autocomplete="username" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            v-model="form.password"
            size="large"
            type="password"
            show-password
            placeholder="密码"
            autocomplete="current-password"
            @keyup.enter="submit"
          />
        </el-form-item>
        <el-button type="primary" size="large" class="submit" :loading="loading" @click="submit">
          登录
        </el-button>
      </el-form>

      <div class="demo">
        <div class="demo-title">演示账号</div>
        <button class="demo-row" @click="fill('admin', 'admin123')">
          <span>学院管理员</span><code>admin / admin123</code>
        </button>
        <button class="demo-row" @click="fill('manager', 'manager123')">
          <span>场地管理员</span><code>manager / manager123</code>
        </button>
      </div>
      <p class="note">学生端请使用微信开发者工具打开 <code>frontend/mini-program</code>。</p>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth';
import { errorMessage } from '../api';

const router = useRouter();
const route = useRoute();
const auth = useAuthStore();
const loading = ref(false);
const form = reactive({ studentNo: 'admin', password: 'admin123' });

function fill(studentNo, password) {
  form.studentNo = studentNo;
  form.password = password;
}

async function submit() {
  if (!form.studentNo || !form.password) {
    ElMessage.warning('请输入账号和密码');
    return;
  }
  loading.value = true;
  try {
    const user = await auth.login(form.studentNo, form.password);
    if (user.role === 'STUDENT') {
      auth.logout();
      ElMessage.error('学生账号请使用小程序端');
      return;
    }
    ElMessage.success(`欢迎，${user.name}`);
    router.push(route.query.redirect || '/dashboard');
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login-page {
  position: relative;
  min-height: 100vh;
  display: grid;
  place-items: center;
  overflow: hidden;
  padding: 24px;
  background:
    radial-gradient(720px 420px at 12% 12%, rgba(59, 130, 246, 0.16), transparent 62%),
    radial-gradient(680px 420px at 88% 86%, rgba(14, 165, 233, 0.12), transparent 62%),
    linear-gradient(160deg, #f8fbff 0%, #eef5fd 100%);
}
.login-page::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background:
    linear-gradient(rgba(47, 111, 237, 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(47, 111, 237, 0.035) 1px, transparent 1px);
  background-size: 42px 42px;
  mask-image: radial-gradient(circle at 50% 45%, #000 20%, transparent 78%);
}
.login-page::after {
  content: "";
  position: absolute;
  z-index: 0;
  width: 460px;
  height: 460px;
  border-radius: 50%;
  border: 1px solid rgba(47, 111, 237, 0.12);
  box-shadow: 0 0 0 48px rgba(47, 111, 237, 0.025), 0 0 0 96px rgba(47, 111, 237, 0.015);
  pointer-events: none;
}
.login-card {
  position: relative;
  z-index: 1;
  width: min(450px, 100%);
  background: #ffffff;
  border: 1px solid rgba(47, 111, 237, 0.12);
  border-radius: 22px;
  padding: 38px 36px 30px;
  box-shadow: 0 24px 60px rgba(30, 64, 140, 0.12), 0 2px 8px rgba(30, 64, 140, 0.05);
}
.login-card::before {
  content: "";
  position: absolute;
  left: 32px;
  right: 32px;
  top: 0;
  height: 3px;
  border-radius: 0 0 4px 4px;
  background: linear-gradient(90deg, transparent, #3b82f6, #0ea5e9, transparent);
  opacity: 0.85;
}
.brand {
  text-align: center;
  margin-bottom: 26px;
}
.logo {
  width: 68px;
  height: 68px;
  margin: 0 auto 14px;
  border-radius: 20px;
  background: linear-gradient(135deg, #4b8df8, #2563eb);
  color: #fff;
  font-size: 26px;
  font-weight: 700;
  display: grid;
  place-items: center;
  letter-spacing: 2px;
  box-shadow: 0 12px 26px rgba(37, 99, 235, 0.26);
}
h1 {
  font-size: 24px;
  margin: 0 0 8px;
  color: #13203a;
  letter-spacing: 0.4px;
}
p {
  margin: 0;
  color: #64748b;
  font-size: 15px;
}
.submit {
  width: 100%;
  height: 46px;
  margin-top: 8px;
  font-size: 17px;
  font-weight: 600;
}
.demo {
  margin-top: 24px;
  border-top: 1px dashed #dfe8f3;
  padding-top: 18px;
}
.demo-title {
  font-size: 14px;
  color: #8b99ad;
  margin-bottom: 10px;
}
.demo-row {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  border: 1px solid #e3ebf5;
  background: #f8fbff;
  border-radius: 10px;
  padding: 10px 12px;
  margin-bottom: 9px;
  cursor: pointer;
  font-size: 15px;
  color: #33475f;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.demo-row:hover {
  border-color: #9dbcf5;
  background: #eef5ff;
}
.demo-row code {
  color: #2563eb;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 14px;
}
.note {
  margin-top: 16px;
  font-size: 14px;
  color: #94a3b8;
  line-height: 1.7;
  text-align: center;
}
.note code {
  color: #2563eb;
}
</style>
