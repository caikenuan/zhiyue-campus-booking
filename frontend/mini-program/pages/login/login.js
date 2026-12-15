/**
 * pages/login/login.js —— 登录页：校验学号密码，只允许学生（STUDENT）登录小程序。
 * 关系：调用 POST /auth/login，成功后保存 token/user 并进首页；管理员走 Web 管理端。
 */
const { post } = require('../../utils/request');
const { showError } = require('../../utils/request');

Page({
  data: {
    studentNo: '2024030202003',
    password: '123456',
    loading: false,
  },

  // 已登录且是学生则直接进首页，避免重复登录。
  onLoad() {
    const token = wx.getStorageSync('token');
    const user = wx.getStorageSync('user');
    if (token && user && user.role === 'STUDENT') {
      wx.switchTab({ url: '/pages/index/index' });
    }
  },

  onStudentNo(event) {
    this.setData({ studentNo: event.detail.value });
  },

  onPassword(event) {
    this.setData({ password: event.detail.value });
  },

  useDemo(event) {
    this.setData({
      studentNo: event.currentTarget.dataset.no,
      password: '123456',
    });
  },

  // 【输入】页面上填的 studentNo（学号）和 password（密码）。
  // 【输出】无返回值；成功保存 token 和 user 后跳首页。
  // 【逻辑】调 POST /auth/login 校验 -> 检查 users.role 必须是 STUDENT -> 写本地缓存和全局用户。
  // 【边界】学号/密码为空前端先拦截；管理员账号（非 STUDENT）提示“请使用学生账号”并留在登录页；
  //         账号被禁用或密码错误由后端返回原因，showError 显示。
  submit() {
    if (!this.data.studentNo || !this.data.password) {
      wx.showToast({ title: '请输入账号和密码', icon: 'none' });
      return;
    }
    this.setData({ loading: true });
    const that = this;
    post('/auth/login', {
      studentNo: this.data.studentNo,
      password: this.data.password,
    })
      .then(function (data) {
        // 角色来自 users.role：管理员走 Web 管理端。
        if (data.user.role !== 'STUDENT') {
          wx.showToast({ title: '请使用学生账号登录小程序', icon: 'none' });
          return;
        }
        wx.setStorageSync('token', data.token);
        wx.setStorageSync('user', data.user);
        getApp().setUser(data.user);
        wx.switchTab({ url: '/pages/index/index' });
      })
      .catch(function (error) {
        showError(error);
      })
      .finally(function () {
        that.setData({ loading: false });
      });
  },
});
