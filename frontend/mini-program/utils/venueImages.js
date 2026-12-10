// 场地图片映射：优先后台配置的图片（含管理员上传），
// 没有时按场地 ID、类型使用本地场景参考图，最后使用通用图。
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

// 后端返回的图片可能是相对路径（/uploads/...），小程序需要补成完整地址。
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

function venueImage(resourceId, type, remoteUrl) {
  // 后台配置/上传的图片优先，保证管理端替换后小程序同步生效。
  const remote = resolveRemoteImage(remoteUrl);
  if (remote) return remote;
  const byId = RESOURCE_IMAGES[String(resourceId)];
  if (byId) return byId;
  if (type && TYPE_IMAGES[type]) return TYPE_IMAGES[type];
  return DEFAULT_IMAGE;
}

// 给接口返回的场地/推荐项补充本地 image 字段，WXML 直接渲染 item.image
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
