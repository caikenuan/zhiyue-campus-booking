// 场地本地图片映射：优先按场地 ID，其次按类型，最后使用通用图。
// 图片均为符合场地类型的场景参考图（示意图），不冒充实拍。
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

function venueImage(resourceId, type, remoteUrl) {
  const byId = RESOURCE_IMAGES[String(resourceId)];
  if (byId) return byId;
  if (type && TYPE_IMAGES[type]) return TYPE_IMAGES[type];
  return remoteUrl || DEFAULT_IMAGE;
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
