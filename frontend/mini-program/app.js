App({
  globalData: {
    user: null,
    // 预约须知每次启动只弹一次，切换日期/时段/座位不重复弹出
    bookingNoticeShown: false,
  },

  onLaunch() {
    const user = wx.getStorageSync('user');
    if (user) {
      this.globalData.user = user;
    }
  },

  setUser(user) {
    this.globalData.user = user;
    wx.setStorageSync('user', user);
  },

  clearUser() {
    this.globalData.user = null;
    wx.removeStorageSync('user');
    wx.removeStorageSync('token');
  },
});
