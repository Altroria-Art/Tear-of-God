---
last_mapped_commit: 61fed267a64fba3407789a289b6bb9bbf5c07954
last_mapped_at: 2026-11-09
---
# External Integrations

**Analysis Date:** 2026-11-09

## APIs & External Services

- Firebase Auth / Google sign-in. `src/lib/firebase.js` รับ ID token จาก popup และ `functions/api/auth.js` ตรวจ token กับ Firebase Identity Toolkit ก่อนสร้าง session ของแอป.
- Brevo transactional email ส่งรหัส reset password เมื่อมี `BREVO_API_KEY`. Sender ใช้ `BREVO_FROM_EMAIL` และ `BREVO_FROM_NAME` ใน `functions/api/auth.js`. Preview มีเงื่อนไขแยกจาก production.
- `functions/api/auth.js` ใช้ DiceBear เป็น default avatar สำหรับบัญชีที่ลงทะเบียนด้วยอีเมล. `index.html` โหลดฟอนต์ Prompt จาก Google Fonts.

## Data Storage

- Cloudflare D1 ผ่าน `env.tear_of_god_db`. `schema.sql` เป็นฐานของ local ใหม่. ดู `migrations-active/` และ `docs/production-d1-migration-runbook.md` สำหรับฐานที่มีข้อมูลอยู่แล้ว.
- Cloudflare R2 ผ่าน `env.STORAGE`. `functions/api/upload.js` ตรวจ session, ขนาดและ signature ก่อนเขียนภาพ และประกอบ URL จาก `R2_PUBLIC_URL` หรือค่า default. Preview ใช้ bucket แยกและปิด upload เว้นแต่เปิด flag.
- Browser storage เก็บ theme, ภาษา, draft และสัญญาณ sync ข้ามแท็บ. ดู `src/context/ThemeContext.jsx`, `src/i18n.js`, `src/pages/Create.jsx`, `src/pages/RankTierList.jsx` และ `src/context/UserContext.jsx`.

## Authentication & Identity

- Email/password ใช้บัญชีใน D1. Google identity ผูกกับ profile และใช้ session mechanism เดียวกัน.
- `functions/lib/session.js` เก็บ digest ของ token ใน `auth_sessions` และใช้ HttpOnly cookie. `functions/api/_middleware.js` โหลด verified session และ `functions/api/admin/_check.js` ตรวจ role จาก D1.

## Monitoring & Observability

- First-party analytics ใช้ `src/lib/analytics.js`, `functions/api/analytics.js` และตาราง `analytics_events`. Admin อ่านสรุปผ่าน `functions/api/admin/index.js`.
- `functions/lib/pool-cache.js` มี sampled metrics สำหรับ feed pool และ spotlights. เอกสาร benchmark ใน `docs/benchmarks/` เป็นผลจากช่วงเวลาที่บันทึกไว้.

## CI/CD & Deployment

- `package.json` มี build, lint และ Pages deploy scripts. ไม่มี workflow CI ที่ติดตามใน Git ณ baseline นี้.
- `workers/notification-cleanup/index.js` เป็น scheduled Worker แยกสำหรับลบ notification ที่อ่านแล้วครบ 24 ชั่วโมง. `workers/notification-cleanup/wrangler.toml` ผูก production D1 และรันทุกนาทีตาม config.

## Environment Configuration

- `wrangler.toml` แยก D1, R2 และ `APP_ENV` ตาม environment. ตรวจ resource binding และ migration ก่อนเปิด flag เช่น `TEMPLATE_USAGE_COUNTERS` หรือ `NOTIFICATION_UNREAD_COUNTS`.
- เก็บค่า credential จริงไว้ใน Workers secrets. `src/lib/firebaseConfig.js` เป็น public client config ที่ backend นำไปใช้อ้างอิงด้วย.

## Webhooks & Callbacks

- Google sign-in คืนผลผ่าน Firebase popup. งานตามเวลาเข้าทาง `scheduled()` ของ notification cleanup Worker.

*Integrations analysis: 2026-11-09*
