# 智约 UI 改版 · 图片与图标资源清单

> 更新日期：2026-12-08　负责人：蔡珂暖
> 所有场地图片均为符合场地类型的**场景参考图（示意图）**，不是实际拍摄照片；页面中已标注“示意图”。

## 1. 场地图片（`frontend/mini-program/assets/venues/`）

统一裁剪为 1200×675（16:9），单张 75–175KB。

| 文件 | 对应场地 | 类型 | 来源（Unsplash） |
|---|---|---|---|
| `seminar-a201.jpg` | 研讨室 A-201 | SEMINAR | https://images.unsplash.com/photo-1517502884422-41eaead166d4 |
| `seminar-a202.jpg` | 研讨室 A-202 | SEMINAR | https://images.unsplash.com/photo-1497366811353-6870744d04b2 |
| `study-b101.jpg` | 自习区 B-101 | STUDY | https://images.unsplash.com/photo-1499750310107-5fef28a66643 |
| `piano-c105.jpg` | 琴房 C-105 | PIANO | https://images.unsplash.com/photo-1520523839897-bd0b52f945a0 |
| `activity-d301.jpg` | 活动室 D-301 | ACTIVITY | https://images.unsplash.com/photo-1524758631624-e2822e304c36 |
| `badminton-court1.jpg` | 羽毛球场 1 号 | SPORTS | https://images.unsplash.com/photo-1626224583764-f87db24ac4ea |
| `sports-court.jpg` | 新增运动场地兜底 | SPORTS | https://images.unsplash.com/photo-1519861531473-9200262188bf |
| `default.jpg` | 未知场地兜底 | — | https://images.unsplash.com/photo-1522202176988-66273c2fd55f |

许可：图片来自 Unsplash，遵循 [Unsplash License](https://unsplash.com/license)，可免费用于商业和非商业项目，无需署名；本项目仍在此记录来源。

映射逻辑见 `frontend/mini-program/utils/venueImages.js`：优先按场地 ID → 其次按类型 → 最后通用图。

## 2. 底部导航图标（`frontend/mini-program/assets/tabbar/`）

| 文件 | 入口 | 颜色 |
|---|---|---|
| `venue-normal.png` / `venue-active.png` | 找场地 | #89847D / #A47B55 |
| `booking-normal.png` / `booking-active.png` | 去预约 | 同上 |
| `ai-normal.png` / `ai-active.png` | AI 找位 | 同上 |
| `profile-normal.png` / `profile-active.png` | 我的 | 同上 |

均为 81×81 透明 PNG，细线性风格，由项目内 Pillow 脚本绘制（非第三方图标库）。

## 3. 首页快捷图标（`frontend/mini-program/assets/icons/`）

| 文件 | 用途 | 尺寸 |
|---|---|---|
| `quick-scan.png` | 扫码签到 | 96×96 |
| `quick-credit.png` | 信用分 | 96×96 |

“我的预约”快捷入口复用 `assets/tabbar/booking-active.png`。

## 4. 版权与合规说明

- 不使用任何带明显品牌标识、人物肖像特写或需授权素材作为场地主图。
- 图片仅作空间类型示意，页面已明确标注“示意图 / 场景示意图”。
- 若后续获得学校场地实拍照片，直接替换同名文件即可，无需改代码。
