-- 已有数据库升级：场地固定签到码（管理员设置/生成，张贴在场地现场）。
-- 新库直接执行 schema.sql 即可，无需本文件。
-- 本迁移可重复执行：
--   mysql -u zhiyue -p zhiyue < database/migrations/005_resource_checkin_code.sql

SET NAMES utf8mb4;

SET @has_checkin_code = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resources' AND COLUMN_NAME = 'checkin_code'
);
SET @sql = IF(@has_checkin_code = 0,
  'ALTER TABLE resources ADD COLUMN checkin_code VARCHAR(64) NULL AFTER image_url',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 历史场地默认用房间号（门牌号）作为签到码。
-- 若存在重复房间号，可先手动改成唯一值再建唯一索引。
UPDATE resources
   SET checkin_code = room
 WHERE checkin_code IS NULL;

SET @has_checkin_code_uk = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resources'
     AND INDEX_NAME = 'uk_resources_checkin_code'
);
SET @sql = IF(@has_checkin_code_uk = 0,
  'ALTER TABLE resources ADD UNIQUE KEY uk_resources_checkin_code (checkin_code)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
