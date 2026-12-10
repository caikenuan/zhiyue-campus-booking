-- 修复资源 1（研讨室 A-201）座位区域名称（一次性数据修复）
UPDATE seats SET area = '靠窗区' WHERE resource_id = 1 AND seat_code IN ('A01', 'A02', 'A05', 'A06');
UPDATE seats SET area = '讨论区' WHERE resource_id = 1 AND seat_code IN ('A03', 'A04', 'A07', 'A08');
