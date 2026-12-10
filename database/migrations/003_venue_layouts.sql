-- 003：场地资源形态（shape）+ 默认场地图片
-- 适用场景：已有数据库升级，不重建、不删除既有预约/用户/信用数据。
-- 本迁移可重复执行。
--
-- shape 含义（前端按此渲染不同布局）：
--   CHAIR  普通座椅（研讨室、活动室）
--   DESK   学习桌位（自习区）
--   ROOM   独立房间/琴房（整间预约）
--   COURT  独立运动场地（按场地号预约）

SET NAMES utf8mb4;

-- 1. seats.shape
SET @has_shape = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'seats' AND COLUMN_NAME = 'shape'
);
SET @sql = IF(@has_shape = 0,
  "ALTER TABLE seats ADD COLUMN shape ENUM('CHAIR','DESK','ROOM','COURT') NOT NULL DEFAULT 'CHAIR' AFTER status",
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. 按场地类型回填 shape
UPDATE seats s
  JOIN resources r ON r.id = s.resource_id
   SET s.shape = CASE r.type
     WHEN 'STUDY' THEN 'DESK'
     WHEN 'PIANO' THEN 'ROOM'
     WHEN 'SPORTS' THEN 'COURT'
     ELSE 'CHAIR'
   END;

-- 3. 琴房、运动场地使用更直观的编号（只在旧编号仍存在时更新）
UPDATE seats SET seat_code = '琴房01' WHERE resource_id = 4 AND seat_code = 'D01';
UPDATE seats SET seat_code = '琴房02' WHERE resource_id = 4 AND seat_code = 'D02';
UPDATE seats SET seat_code = '1号场' WHERE resource_id = 6 AND seat_code = 'F01';
UPDATE seats SET seat_code = '2号场' WHERE resource_id = 6 AND seat_code = 'F02';
UPDATE seats SET seat_code = '3号场' WHERE resource_id = 6 AND seat_code = 'F03';
UPDATE seats SET seat_code = '4号场' WHERE resource_id = 6 AND seat_code = 'F04';

-- 4. 为 6 个种子场地补默认图片（仅当为空；管理员在后台上传后会覆盖）
UPDATE resources SET image_url = '/uploads/images/seed/seminar-a201.jpg'
 WHERE id = 1 AND (image_url IS NULL OR image_url = '');
UPDATE resources SET image_url = '/uploads/images/seed/seminar-a202.jpg'
 WHERE id = 2 AND (image_url IS NULL OR image_url = '');
UPDATE resources SET image_url = '/uploads/images/seed/study-b101.jpg'
 WHERE id = 3 AND (image_url IS NULL OR image_url = '');
UPDATE resources SET image_url = '/uploads/images/seed/piano-c105.jpg'
 WHERE id = 4 AND (image_url IS NULL OR image_url = '');
UPDATE resources SET image_url = '/uploads/images/seed/activity-d301.jpg'
 WHERE id = 5 AND (image_url IS NULL OR image_url = '');
UPDATE resources SET image_url = '/uploads/images/seed/badminton-court1.jpg'
 WHERE id = 6 AND (image_url IS NULL OR image_url = '');
