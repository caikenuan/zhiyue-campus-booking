/**
 * utils/config.js —— API 地址配置：所有网络请求的统一地址来源。
 * 默认本机 3000 端口；个人页可改成阿里云地址，切换本地/线上后端。
 */
const DEFAULT_API_BASE = 'http://localhost:3000/api';
const API_BASE_KEY = 'zhiyue_api_base';

// 【输入】无；【输出】当前生效的 API 根地址（本地缓存优先，否则用 DEFAULT_API_BASE）。
// 【参数扰动】换默认后端地址 -> 改 DEFAULT_API_BASE；缓存键名是 zhiyue_api_base。
function getApiBase() {
  return wx.getStorageSync(API_BASE_KEY) || DEFAULT_API_BASE;
}

// 【输入】value：用户填的 API 地址；【输出】处理后的地址。
// 【逻辑】去掉首尾空格和末尾 / 写入本地缓存；【边界】传空值时清除覆盖，恢复默认地址。
function setApiBase(value) {
  const normalized = String(value || '').trim().replace(/\/+$/, '');
  if (!normalized) {
    wx.removeStorageSync(API_BASE_KEY);
    return DEFAULT_API_BASE;
  }
  wx.setStorageSync(API_BASE_KEY, normalized);
  return normalized;
}

module.exports = {
  DEFAULT_API_BASE,
  getApiBase,
  setApiBase,
};
