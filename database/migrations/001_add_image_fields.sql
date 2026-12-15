-- 已有数据库升级到“图片只存 URL”的版本（新库直接执行 schema.sql 即可，无需本文件）。
-- 本迁移可重复执行：
--   mysql -u zhiyue -p zhiyue < database/migrations/001_add_image_fields.sql

SET NAMES utf8mb4;

SET @has_resources_image_url = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resources' AND COLUMN_NAME = 'image_url'
);
SET @sql = IF(@has_resources_image_url = 0,
  'ALTER TABLE resources ADD COLUMN image_url VARCHAR(500) NULL AFTER description',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_checkins_photo_url = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'checkins' AND COLUMN_NAME = 'photo_url'
);
SET @sql = IF(@has_checkins_photo_url = 0,
  'ALTER TABLE checkins ADD COLUMN photo_url VARCHAR(500) NULL AFTER checked_in_at',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
