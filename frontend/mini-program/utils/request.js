/**
 * utils/request.js —— 统一网络请求层：所有页面通过它调用后端 /api/*。
 * 统一做三件事：拼接 API 地址并带 token、把后端错误转成 Error、401 时清登录态回登录页。
 */
const { getApiBase } = require('./config');

// 【输入】path：接口路径（如 '/resources/1/seats'，不含 /api）；options：method/data 等参数。
// 【输出】Promise：成功返回后端 JSON，失败返回 Error(message)。
// 【逻辑】拼上 getApiBase() 地址，自动带 Authorization: Bearer token 发 wx.request；
//         2xx 直接返回数据；401 清 token/user 并跳登录页；其他状态取后端 error.message 报错。
// 【边界】网络断开/超时走 fail 分支，提示检查后端是否启动。
function request(path, options) {
  const opts = options || {};
  return new Promise(function (resolve, reject) {
    const token = wx.getStorageSync('token');
    const header = { 'Content-Type': 'application/json' };
    if (token) {
      header.Authorization = 'Bearer ' + token;
    }
    wx.request({
      url: getApiBase() + path,
      method: opts.method || 'GET',
      data: opts.data || {},
      header: header,
      timeout: 15000,
      success: function (res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
          return;
        }
        // 401：token 过期或未登录，清理登录态并回到登录页。
        if (res.statusCode === 401) {
          wx.removeStorageSync('token');
          wx.removeStorageSync('user');
          wx.reLaunch({ url: '/pages/login/login' });
        }
        let message = '请求失败（' + res.statusCode + '）';
        if (res.data && res.data.error && res.data.error.message) {
          message = res.data.error.message;
        }
        reject(new Error(message));
      },
      fail: function (error) {
        reject(new Error(error.errMsg || '网络请求失败，请检查后端是否启动'));
      },
    });
  });
}

function get(path, data) {
  return request(path, { method: 'GET', data: data });
}

function post(path, data) {
  return request(path, { method: 'POST', data: data });
}

function put(path, data) {
  return request(path, { method: 'PUT', data: data });
}

function del(path, data) {
  return request(path, { method: 'DELETE', data: data });
}

// 【输入】filePath：本地图片临时路径；【输出】Promise<{ url }> 上传后的图片地址。
// 【逻辑】wx.uploadFile 上传到 /uploads；它返回的是字符串，所以手动 JSON.parse。
// 【边界】非 2xx 或网络失败时 reject，页面 catch 后提示。
function upload(filePath) {
  return new Promise(function (resolve, reject) {
    const token = wx.getStorageSync('token');
    const header = {};
    if (token) {
      header.Authorization = 'Bearer ' + token;
    }
    wx.uploadFile({
      url: getApiBase() + '/uploads',
      filePath: filePath,
      name: 'file',
      header: header,
      timeout: 30000,
      success: function (res) {
        let data = {};
        try {
          data = JSON.parse(res.data || '{}');
        } catch (error) {
          data = {};
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data);
          return;
        }
        const message = (data.error && data.error.message) || '图片上传失败（' + res.statusCode + '）';
        reject(new Error(message));
      },
      fail: function (error) {
        reject(new Error(error.errMsg || '图片上传失败，请检查网络'));
      },
    });
  });
}

// 【输入】error（可为空）；【输出】无；页面 catch 里统一调用，弹 2.5 秒错误提示。
function showError(error) {
  wx.showToast({
    title: (error && error.message) || '操作失败',
    icon: 'none',
    duration: 2500,
  });
}

module.exports = {
  request: request,
  get: get,
  post: post,
  put: put,
  del: del,
  upload: upload,
  showError: showError,
};
