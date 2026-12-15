-- 002：座位选择 + 改签次数
-- 适用场景：已有数据库升级，不重建、不删除既有预约/用户/信用数据。
-- 用法（云上）：
--   docker exec -i zhiyue-mysql-1 sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" zhiyue' < 002_seats_and_reschedule.sql
-- 本迁移可重复执行。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS seats (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  resource_id BIGINT UNSIGNED NOT NULL,
  seat_code VARCHAR(16) NOT NULL,
  area VARCHAR(50) NOT NULL DEFAULT '普通区',
  row_index INT NOT NULL,
  col_index INT NOT NULL,
  status ENUM('AVAILABLE', 'DISABLED') NOT NULL DEFAULT 'AVAILABLE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_seats_resource_code (resource_id, seat_code),
  KEY idx_seats_resource_layout (resource_id, row_index, col_index),
  CONSTRAINT fk_seats_resource FOREIGN KEY (resource_id) REFERENCES resources (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 旧库补充 bookings.seat_id
SET @has_seat_id = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'seat_id'
);
SET @sql = IF(@has_seat_id = 0,
  'ALTER TABLE bookings ADD COLUMN seat_id BIGINT UNSIGNED NULL AFTER renewed_from_id, ADD KEY idx_bookings_seat (seat_id)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 旧库补充 bookings.reschedule_count
SET @has_reschedule = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'reschedule_count'
);
SET @sql = IF(@has_reschedule = 0,
  'ALTER TABLE bookings ADD COLUMN reschedule_count TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER seat_id',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 旧库补充外键
SET @has_seat_fk = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
   WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
     AND CONSTRAINT_NAME = 'fk_bookings_seat'
);
SET @sql = IF(@has_seat_fk = 0,
  'ALTER TABLE bookings ADD CONSTRAINT fk_bookings_seat FOREIGN KEY (seat_id) REFERENCES seats (id) ON DELETE SET NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS seat_slots (
  seat_id BIGINT UNSIGNED NOT NULL,
  slot_start DATETIME NOT NULL,
  booking_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (seat_id, slot_start),
  KEY idx_seat_slots_booking (booking_id),
  KEY idx_seat_slots_time (slot_start),
  CONSTRAINT fk_seat_slots_seat FOREIGN KEY (seat_id) REFERENCES seats (id) ON DELETE CASCADE,
  CONSTRAINT fk_seat_slots_booking FOREIGN KEY (booking_id) REFERENCES bookings (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 为 6 个现有场地补齐座位（仅当 seats 表为空时执行，避免把管理员已改过/改名的座位再次插回）；
-- 重复执行安全。
INSERT IGNORE INTO seats (resource_id, seat_code, area, row_index, col_index, status)
SELECT * FROM (
  SELECT 1 AS resource_id, 'A01' AS seat_code, '靠窗区' AS area, 1 AS row_index, 1 AS col_index, 'AVAILABLE' AS status
  UNION ALL SELECT 1, 'A02', '靠窗区', 1, 2, 'AVAILABLE'
  UNION ALL SELECT 1, 'A03', '讨论区', 1, 3, 'AVAILABLE'
  UNION ALL SELECT 1, 'A04', '讨论区', 1, 4, 'AVAILABLE'
  UNION ALL SELECT 1, 'A05', '靠窗区', 2, 1, 'AVAILABLE'
  UNION ALL SELECT 1, 'A06', '靠窗区', 2, 2, 'AVAILABLE'
  UNION ALL SELECT 1, 'A07', '讨论区', 2, 3, 'AVAILABLE'
  UNION ALL SELECT 1, 'A08', '讨论区', 2, 4, 'AVAILABLE'
  UNION ALL SELECT 2, 'B01', '靠窗区', 1, 1, 'AVAILABLE'
  UNION ALL SELECT 2, 'B02', '靠窗区', 1, 2, 'AVAILABLE'
  UNION ALL SELECT 2, 'B03', '安静区', 1, 3, 'AVAILABLE'
  UNION ALL SELECT 2, 'B04', '靠窗区', 2, 1, 'AVAILABLE'
  UNION ALL SELECT 2, 'B05', '靠窗区', 2, 2, 'AVAILABLE'
  UNION ALL SELECT 2, 'B06', '安静区', 2, 3, 'AVAILABLE'
  UNION ALL SELECT 3, 'C01', '安静区', 1, 1, 'AVAILABLE'
  UNION ALL SELECT 3, 'C02', '安静区', 1, 2, 'AVAILABLE'
  UNION ALL SELECT 3, 'C03', '安静区', 1, 3, 'AVAILABLE'
  UNION ALL SELECT 3, 'C04', '安静区', 1, 4, 'AVAILABLE'
  UNION ALL SELECT 3, 'C05', '安静区', 1, 5, 'AVAILABLE'
  UNION ALL SELECT 3, 'C06', '安静区', 1, 6, 'AVAILABLE'
  UNION ALL SELECT 3, 'C07', '安静区', 2, 1, 'AVAILABLE'
  UNION ALL SELECT 3, 'C08', '安静区', 2, 2, 'AVAILABLE'
  UNION ALL SELECT 3, 'C09', '安静区', 2, 3, 'AVAILABLE'
  UNION ALL SELECT 3, 'C10', '安静区', 2, 4, 'AVAILABLE'
  UNION ALL SELECT 3, 'C11', '安静区', 2, 5, 'AVAILABLE'
  UNION ALL SELECT 3, 'C12', '安静区', 2, 6, 'AVAILABLE'
  UNION ALL SELECT 3, 'C13', '安静区', 3, 1, 'AVAILABLE'
  UNION ALL SELECT 3, 'C14', '安静区', 3, 2, 'AVAILABLE'
  UNION ALL SELECT 3, 'C15', '安静区', 3, 3, 'AVAILABLE'
  UNION ALL SELECT 3, 'C16', '安静区', 3, 4, 'AVAILABLE'
  UNION ALL SELECT 3, 'C17', '安静区', 3, 5, 'AVAILABLE'
  UNION ALL SELECT 3, 'C18', '安静区', 3, 6, 'AVAILABLE'
  UNION ALL SELECT 3, 'C19', '协作区', 4, 1, 'AVAILABLE'
  UNION ALL SELECT 3, 'C20', '协作区', 4, 2, 'AVAILABLE'
  UNION ALL SELECT 3, 'C21', '协作区', 4, 3, 'AVAILABLE'
  UNION ALL SELECT 3, 'C22', '协作区', 4, 4, 'AVAILABLE'
  UNION ALL SELECT 3, 'C23', '协作区', 4, 5, 'AVAILABLE'
  UNION ALL SELECT 3, 'C24', '协作区', 4, 6, 'AVAILABLE'
  UNION ALL SELECT 3, 'C25', '协作区', 5, 1, 'AVAILABLE'
  UNION ALL SELECT 3, 'C26', '协作区', 5, 2, 'AVAILABLE'
  UNION ALL SELECT 3, 'C27', '协作区', 5, 3, 'AVAILABLE'
  UNION ALL SELECT 3, 'C28', '协作区', 5, 4, 'AVAILABLE'
  UNION ALL SELECT 3, 'C29', '协作区', 5, 5, 'AVAILABLE'
  UNION ALL SELECT 3, 'C30', '协作区', 5, 6, 'DISABLED'
  UNION ALL SELECT 4, 'D01', '琴房区', 1, 1, 'AVAILABLE'
  UNION ALL SELECT 4, 'D02', '琴房区', 1, 2, 'AVAILABLE'
  UNION ALL SELECT 5, 'E01', '活动区', 1, 1, 'AVAILABLE'
  UNION ALL SELECT 5, 'E02', '活动区', 1, 2, 'AVAILABLE'
  UNION ALL SELECT 5, 'E03', '活动区', 1, 3, 'AVAILABLE'
  UNION ALL SELECT 5, 'E04', '活动区', 1, 4, 'AVAILABLE'
  UNION ALL SELECT 5, 'E05', '活动区', 1, 5, 'AVAILABLE'
  UNION ALL SELECT 5, 'E06', '活动区', 2, 1, 'AVAILABLE'
  UNION ALL SELECT 5, 'E07', '活动区', 2, 2, 'AVAILABLE'
  UNION ALL SELECT 5, 'E08', '活动区', 2, 3, 'AVAILABLE'
  UNION ALL SELECT 5, 'E09', '活动区', 2, 4, 'AVAILABLE'
  UNION ALL SELECT 5, 'E10', '活动区', 2, 5, 'AVAILABLE'
  UNION ALL SELECT 5, 'E11', '辅助区', 3, 1, 'AVAILABLE'
  UNION ALL SELECT 5, 'E12', '辅助区', 3, 2, 'AVAILABLE'
  UNION ALL SELECT 5, 'E13', '辅助区', 3, 3, 'AVAILABLE'
  UNION ALL SELECT 5, 'E14', '辅助区', 3, 4, 'AVAILABLE'
  UNION ALL SELECT 5, 'E15', '辅助区', 3, 5, 'AVAILABLE'
  UNION ALL SELECT 5, 'E16', '辅助区', 4, 1, 'AVAILABLE'
  UNION ALL SELECT 5, 'E17', '辅助区', 4, 2, 'AVAILABLE'
  UNION ALL SELECT 5, 'E18', '辅助区', 4, 3, 'AVAILABLE'
  UNION ALL SELECT 5, 'E19', '辅助区', 4, 4, 'AVAILABLE'
  UNION ALL SELECT 5, 'E20', '辅助区', 4, 5, 'AVAILABLE'
  UNION ALL SELECT 6, 'F01', '比赛区', 1, 1, 'AVAILABLE'
  UNION ALL SELECT 6, 'F02', '比赛区', 1, 2, 'AVAILABLE'
  UNION ALL SELECT 6, 'F03', '候场区', 2, 1, 'AVAILABLE'
  UNION ALL SELECT 6, 'F04', '候场区', 2, 2, 'AVAILABLE'
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM seats);
