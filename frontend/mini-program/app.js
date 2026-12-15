/**
 * app.js —— 全局入口：保存当前登录学生和“预约须知是否弹过”的状态。
 * 关系：各页面用 getApp() 读用户；业务数据由页面通过 utils/request.js 向后端获取。
 */
App({
  globalData: {
    user: null, // 当前登录用户，对应 users 表；未登录为 null
    bookingNoticeShown: false, // 预约须知每次启动只弹一次
  },

  // 【输入】无（小程序启动时自动调用）；【输出】无。
  // 逻辑：从本地缓存恢复登录用户；【边界】缓存为空保持 null，各页面由 ensureLogin() 引导去登录页。
  onLaunch() {
    const user = wx.getStorageSync('user');
    if (user) {
      this.globalData.user = user;
    }
  },

  // 【输入】user：登录接口返回的用户（对应 users 表）；【输出】无。
  // 同时写内存和本地缓存，切换页面后仍能读到。
  setUser(user) {
    this.globalData.user = user;
    wx.setStorageSync('user', user);
  },

  // 【输入】无；【输出】无。退出登录：清空内存用户、本地 user 和 token。
  clearUser() {
    this.globalData.user = null;
    wx.removeStorageSync('user');
    wx.removeStorageSync('token');
  },
});
