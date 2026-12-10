-- 已有数据库升级：场地固定签到码（管理员设置/生成，张贴在场地现场）。
-- 新库直接执行 schema.sql 即可，无需本文件。执行一次：
--   mysql -u zhiyue -p zhiyue < database/migrations/004_resource_checkin_code.sql
-- 若字段/索引已存在会报 Duplicate，可忽略后继续执行下一条。

ALTER TABLE resources
  ADD COLUMN checkin_code VARCHAR(64) NULL AFTER image_url;

-- 历史场地默认用房间号（门牌号）作为签到码。
-- 若存在重复房间号，可先手动改成唯一值再建唯一索引。
UPDATE resources
   SET checkin_code = room
 WHERE checkin_code IS NULL;

ALTER TABLE resources
  ADD UNIQUE KEY uk_resources_checkin_code (checkin_code);
