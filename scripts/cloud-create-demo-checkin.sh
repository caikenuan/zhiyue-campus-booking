#!/usr/bin/env bash
# 演示前 1 分钟执行：在云上数据库创建一条“5 分钟前开始”的待签到预约，
# 用学生账号 2024030202003 / 123456 登录小程序，即可演示自助签到。
# 用法：bash scripts/cloud-create-demo-checkin.sh
set -euo pipefail

HOST="${ZHIYUE_HOST:-root@8.163.120.126}"

SQL=$(cat <<'SQL'
DELETE FROM bookings WHERE qr_token LIKE 'demo-live-%';
SET @sid = (SELECT id FROM seats WHERE resource_id = 5 AND status = 'AVAILABLE' ORDER BY id LIMIT 1);
INSERT INTO bookings (user_id, resource_id, seat_id, start_at, end_at, status, source, qr_token, created_at)
VALUES (3, 5, @sid, DATE_FORMAT(NOW() - INTERVAL 5 MINUTE, '%Y-%m-%d %H:%i:00'), DATE_FORMAT(NOW() + INTERVAL 55 MINUTE, '%Y-%m-%d %H:%i:00'), 'PENDING', 'MINI_PROGRAM', CONCAT('demo-live-', UNIX_TIMESTAMP()), NOW());
SET @bid = LAST_INSERT_ID();
INSERT INTO seat_slots (seat_id, slot_start, booking_id) VALUES (@sid, DATE_FORMAT(NOW() - INTERVAL 5 MINUTE, '%Y-%m-%d %H:%i:00'), @bid);
INSERT INTO seat_slots (seat_id, slot_start, booking_id) VALUES (@sid, DATE_FORMAT(NOW() + INTERVAL 25 MINUTE, '%Y-%m-%d %H:%i:00'), @bid);
SELECT b.id, b.start_at, b.end_at, b.status, s.seat_code
  FROM bookings b JOIN seats s ON s.id = b.seat_id WHERE b.id = @bid;
SQL
)

ssh -o StrictHostKeyChecking=no "$HOST" \
  'docker exec -i zhiyue-mysql-1 sh -c "exec mysql -uroot -p\"\$MYSQL_ROOT_PASSWORD\" zhiyue"' <<< "$SQL" 2>&1 | grep -v "Using a password"

echo "演示签到预约已创建。请用学生账号 2024030202003 / 123456 登录小程序，在“我的预约”里签到。"
