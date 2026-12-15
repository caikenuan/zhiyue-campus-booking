// 场地图片工具：按优先级选出场地封面图，并提供给列表数据批量补图。
const { getApiBase } = require('./config');

const DEFAULT_IMAGE = '/assets/venues/default.jpg';

const RESOURCE_IMAGES = {
  1: '/assets/venues/seminar-a201.jpg',
  2: '/assets/venues/seminar-a202.jpg',
  3: '/assets/venues/study-b101.jpg',
  4: '/assets/venues/piano-c105.jpg',
  5: '/assets/venues/activity-d301.jpg',
  6: '/assets/venues/badminton-court1.jpg',
};

const TYPE_IMAGES = {
  SEMINAR: '/assets/venues/seminar-a202.jpg',
  STUDY: '/assets/venues/study-b101.jpg',
  PIANO: '/assets/venues/piano-c105.jpg',
  ACTIVITY: '/assets/venues/activity-d301.jpg',
  SPORTS: '/assets/venues/sports-court.jpg',
};

// 后端返回的图片可能是相对路径（/uploads/...），这里补成完整地址。
function resolveRemoteImage(url) {
  if (!url) return '';
  const text = String(url).trim();
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  if (text.startsWith('/')) {
    return getApiBase().replace(/\/api\/?$/, '') + text;
  }
  return text;
}

// 【输入】resourceId 场地 id、type 场地类型、remoteUrl 后台配置的图片地址。
// 【输出】最终要显示的图片地址。
// 【逻辑】优先级：resources.image_url（后台配置/上传）> 按场地 id 的本地图 RESOURCE_IMAGES >
//         按类型的本地图 TYPE_IMAGES > 通用图 DEFAULT_IMAGE。
// 【边界】远程图相对路径会补成完整地址；没有远程图或上传失败时用本地图，保证不出现破图。
// 【参数扰动】替换场地图片来源 -> 数据库 resources.image_url + 本函数 venueImage()；
//         新增场地类型 -> TYPE_IMAGES + utils/util.js 的 TYPE_LABELS。
function venueImage(resourceId, type, remoteUrl) {
  const remote = resolveRemoteImage(remoteUrl);
  if (remote) return remote;
  const byId = RESOURCE_IMAGES[String(resourceId)];
  if (byId) return byId;
  if (type && TYPE_IMAGES[type]) return TYPE_IMAGES[type];
  return DEFAULT_IMAGE;
}

// 【输入】一条场地/推荐项；【输出】补上 image 字段的副本，WXML 直接渲染 item.image。
function withVenueImage(item) {
  if (!item) return item;
  const id = item.id !== undefined ? item.id : item.resourceId;
  return Object.assign({}, item, {
    image: venueImage(id, item.type, item.imageUrl),
  });
}

function withVenueImages(items) {
  return (items || []).map(withVenueImage);
}

module.exports = {
  DEFAULT_IMAGE,
  RESOURCE_IMAGES,
  TYPE_IMAGES,
  venueImage,
  withVenueImage,
  withVenueImages,
};
