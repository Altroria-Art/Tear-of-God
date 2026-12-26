# แผนที่โค้ด Tear of God

เปิดไฟล์นี้ก่อนเมื่อหาไม่เจอว่าอะไรอยู่ตรงไหน

## 1. ระบบทำงานยังไง

```
เบราว์เซอร์                     Cloudflare
┌──────────────────┐  fetch   ┌───────────────────────┐     ┌──────────────┐
│ src/ (React)     │ ───────▶ │ functions/api/ (API)  │ ──▶ │ D1 ฐานข้อมูล  │
│ pages/           │          │ functions/lib/ (ตัวช่วย)│     └──────────────┘
│  └ lib/api.js    │ ◀─────── │                       │ ──▶ R2 (ที่เก็บรูป)
└──────────────────┘   JSON   └───────────────────────┘
```

หน้าเว็บไม่คุยกับฐานข้อมูลตรง ๆ ทุกอย่างผ่าน `src/lib/api.js` → `functions/api/*.js` → D1

ตัวอย่างตอนกด "โพสต์อันดับ": `pages/RankTierList.jsx` → `createRanking()` ใน `lib/api.js` → `functions/api/_middleware.js` (เช็คว่าล็อกอิน) → `functions/api/rankings.js` → เขียนหลายตารางพร้อมกันใน `db.batch()`

## 2. อยากแก้เรื่องนี้ ไปไฟล์ไหน

| เรื่อง | หน้าเว็บ (`src/`) | API (`functions/`) |
|---|---|---|
| สมัคร / ล็อกอิน / ลืมรหัส | `pages/Login.jsx`, `ForgotPassword.jsx`, `ResetPassword.jsx` | `api/auth.js`, `lib/session.js` |
| ฟีดหน้าแรก | `pages/HomeFeed.jsx` | `api/rankings.js`, `lib/home-feed.js`, `lib/pool-cache.js` |
| สร้างหัวข้อใหม่ | `pages/Create.jsx` | `api/rankings.js` |
| จัดอันดับจากหัวข้อ | `pages/RankTierList.jsx` | `api/rankings.js`, `lib/cooldown.js`, `lib/template-items.js` |
| หน้าโพสต์ / คอมเมนต์ / โหวต | `pages/PostDetail.jsx`, `components/post/` | `api/comments.js`, `api/votes.js` |
| หน้าหัวข้อ / ค่าเฉลี่ยชุมชน | `pages/TemplateDetailPage.jsx`, `CommunityAveragePage.jsx` | `api/templates.js`, `lib/community-average.js` |
| ค้นหา / Discover / แฮชแท็ก | `pages/Discover.jsx`, `PopularHashtags.jsx` | `api/discover-*.js`, `api/hashtags.js` |
| โปรไฟล์ / ติดตาม / ป้าย | `pages/Profile.jsx`, `components/user/` | `api/users.js`, `api/follows.js`, `lib/badges.js` |
| ดวลรสนิยม | `pages/DuelResultPage.jsx`, `lib/community/useStartDuel.js` | `api/duels.js`, `lib/similarity.js` |
| แจ้งเตือน | `components/layout/NotificationMenu.jsx` | `api/notifications.js`, `lib/notifications.js` |
| หลังบ้าน (แอดมิน) | `pages/admin/`, `components/admin/` | `api/admin/` |
| อัปโหลดรูป | `lib/profile/avatarUpload.js` | `api/upload.js` |
| เพดานอ่านฐานข้อมูลต่อวัน (ค้นหาและรายการยาว) | — | `lib/read-budget.js`, `lib/request-guard.js` |
| สถิติการใช้งาน | `lib/analytics.js`, `components/analytics/` | `api/analytics.js`, `api/admin/index.js` |
| ข้อความไทย/อังกฤษ | `locales/th.json`, `locales/en.json` | |
| สีและหน้าตารวม | `index.css` (บล็อก `@theme`) | |

## 3. โฟลเดอร์ระดับบนสุด

| ที่ | คืออะไร |
|---|---|
| `src/` | หน้าเว็บทั้งหมด |
| `functions/` | API และการใส่ข้อมูลพรีวิวเวลาแชร์ลิงก์ |
| `workers/notification-cleanup/` | Worker แยก ตั้งเวลาลบแจ้งเตือนที่อ่านแล้ว |
| `schema.sql` | โครงสร้างฐานข้อมูลทั้งหมด ใช้สร้างฐานใหม่หรือฐานในเครื่อง |
| `migrations-active/` | การเปลี่ยนโครงสร้างของฐานที่มีข้อมูลอยู่แล้ว **เพิ่มไฟล์ใหม่ที่นี่** |
| `migrations/` | migration รุ่นเก่า เก็บไว้เป็นประวัติ ห้ามเพิ่มไฟล์ที่นี่ |
| `config/` | ไฟล์ตั้งค่า wrangler เฉพาะตอนรัน migration (ไม่ใช้ตอนรันหรือ deploy เว็บ) |
| `tests/local/` | เทสอัตโนมัติ แยกตามเรื่อง รันทั้งหมดด้วย `npm test` |
| `tests/manual/` | เทสที่ต้องเตรียมเบราว์เซอร์หรือข้อมูลเองก่อน |
| `tests/scenarios/` | ทดสอบโหลดด้วย k6 |
| `scripts/` | สคริปต์ดูแลระบบ ใช้นาน ๆ ครั้ง |
| `public/` | ไฟล์ที่เสิร์ฟตรง ๆ เช่น ไอคอน |
| `docs/` | เอกสารแยกตามประเภท (ดู `docs/README.md`) |
| `wrangler.toml` | ตั้งค่า Cloudflare ที่ใช้จริง |
| `AGENTS.md` | กฎของโปรเจกต์สำหรับผู้ช่วย AI และคนใหม่ |
| `SDS.md` | เอกสารออกแบบระบบ |

## 4. หน้าเว็บ (`src/`)

| ที่ | คืออะไร |
|---|---|
| `main.jsx` | จุดเริ่มของเว็บ |
| `App.jsx` | ตารางเส้นทาง (URL ไหนเปิดหน้าไหน) |
| `pages/` | หนึ่งไฟล์ต่อหนึ่งหน้า |
| `components/layout/` | แถบบน แถบล่างมือถือ ค้นหา กระดิ่งแจ้งเตือน |
| `components/feed/` | การ์ดและชิ้นส่วนของฟีด |
| `components/tier/` | กระดานจัดอันดับ ลากวาง ป้าย tier |
| `components/template/` | การ์ดหัวข้อ ปุ่มบันทึก |
| `components/share/` | แชร์ลิงก์ QR และการ์ดส่งออกเป็นรูป |
| `components/ui/` | ชิ้นส่วนพื้นฐานใช้ซ้ำ เช่น Modal, Toast, รูปโปรไฟล์ |
| `context/` | ข้อมูลที่ทุกหน้าใช้ร่วมกัน: ผู้ใช้ ธีม รายการบันทึก |
| `lib/` | ฟังก์ชันไม่มีหน้าตา: ตัวกลาง (`api.js`, `analytics.js`, `firebase.js`) อยู่ชั้นบนสุด ที่เหลือแยกตามเรื่อง |
| `lib/editor/` | กระดานจัดอันดับ: tier, ลากวาง, ช่วงพัก |
| `lib/community/` | ค่าเฉลี่ยชุมชนและการเทียบรสนิยม |
| `lib/export/` | ส่งออกรูป, Excel และการแชร์ |
| `lib/refresh/` | ดึงข้อมูลใหม่เป็นรอบ และจำสิ่งที่เคยเห็น |
| `lib/profile/` | โปรไฟล์: ป้าย คณะ รูป |
| `lib/utils/` | ตัวช่วยทั่วไป: เวลา ลิงก์ แฮชแท็ก รูปภาพ |

แต่ละไฟล์มีบรรทัด `// หน้าที่:` อยู่บนสุด บอกว่าไฟล์นั้นทำอะไร

## 5. API (`functions/`)

ชื่อไฟล์คือ URL เช่น `functions/api/votes.js` คือ `/api/votes`

| ที่ | คืออะไร |
|---|---|
| `api/_middleware.js` | ทำงานก่อนทุก API: เช็ค session และใส่ header ความปลอดภัย |
| `api/*.js` | หนึ่งไฟล์ต่อหนึ่งเรื่อง |
| `api/admin/` | API หลังบ้าน ทุกตัวเช็ค role ก่อน |
| `lib/` | ตรรกะที่หลาย API ใช้ร่วมกัน |
| `post/`, `template/`, `rank.js` | ใส่ชื่อและรูปพรีวิวเวลาแชร์ลิงก์ |

`api/spotlights.js` และ `api/activity.js` หน้าเว็บปัจจุบันไม่ได้เรียกใช้

## 6. ฐานข้อมูล D1 (`schema.sql`)

ลำดับในตารางนี้ตรงกับหมวดใน `schema.sql` แต่ละตารางมี index และ trigger ของตัวเองอยู่ติดกัน

| หมวด | ตาราง | เก็บอะไร |
|---|---|---|
| บัญชีและการติดตาม | `profiles` | ผู้ใช้ |
| | `follows`, `topic_follows`, `profile_pins` | ติดตามคน ติดตามหัวข้อ และปักหมุด |
| ล็อกอิน | `auth_sessions`, `auth_attempts`, `auth_identities`, `password_resets` | session จำกัดความถี่ บัญชี Google และรีเซ็ตรหัส |
| หัวข้อ | `templates`, `items`, `template_items` | หัวข้อและของที่ให้จัด |
| | `template_views`, `template_bookmarks` | ยอดเข้าชมและการบันทึก |
| โพสต์จัดอันดับ | `rankings`, `ranking_items` | โพสต์ และของแต่ละชิ้นอยู่ tier ไหน |
| | `template_user_contributions` | คนละหนึ่งเสียงต่อหัวข้อ และช่วงพัก 7 วัน |
| | `duels` | ผลดวลรสนิยม |
| ค่าเฉลี่ยชุมชน | `ranking_item_scores` | คะแนนที่ล็อกไว้ตอนโพสต์ |
| | `template_reactions`, `template_comments` | ไลก์และคอมเมนต์ของค่าเฉลี่ย |
| โต้ตอบ | `votes`, `comments`, `notifications` | โหวต คอมเมนต์ของโพสต์ และแจ้งเตือน |
| รายงาน | `reports`, `report_actions` | รายงานเนื้อหาและประวัติการตัดสิน |
| สถิติ | `analytics_events`, `template_usage_counts` | การใช้งาน และจำนวนคนใช้หัวข้อ |
| โควต้า | `storage_usage` | พื้นที่ R2 ที่อัปโหลดไปแล้ว |

**VIEW** (`ranking_hashtags`, `template_hashtags`) แยกแฮชแท็กจากข้อความคั่นจุลภาคออกเป็นแถว
**TRIGGER** ทำงานเองเมื่อข้อมูลเปลี่ยน: เก็บหลักฐานรายงานก่อนเนื้อหาถูกลบ กันแก้เวลาพัก และนับจำนวนคนใช้หัวข้อ

### ที่เก็บรูป R2

| โฟลเดอร์ใน bucket | เก็บอะไร |
|---|---|
| `profiles/` | รูปโปรไฟล์ที่ผู้ใช้อัปโหลด (ชื่อไฟล์สุ่ม) |

ตอนนี้แอปอัปโหลดรูปประเภทเดียว ถ้าเพิ่มประเภทใหม่ให้ใช้โฟลเดอร์ของตัวเอง และต้องนับผ่าน `storage_usage`

## 7. จุดที่ต้องระวัง

- แก้โครงสร้างฐานข้อมูลต้องแก้สองที่: `schema.sql` และไฟล์ใหม่ใน `migrations-active/`
- `similarity.js` และรายการป้าย `badges.js` มีทั้งฝั่ง `src/lib/` (ในโฟลเดอร์ย่อย) และ `functions/lib/` แก้ฝั่งเดียวจะไม่ตรงกัน
- เวลาจากฐานข้อมูลเป็น UTC ต้องแปลงด้วย `parseDbDate()` ใน `src/lib/utils/format.js`
- สีของ tier มาจากข้อมูล ให้แสดงผ่าน `<TierLabel>` เท่านั้น
- ต้องอยู่ในแพลนฟรีของ Cloudflare (ดู `AGENTS.md`)
