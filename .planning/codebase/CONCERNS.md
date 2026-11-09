---
last_mapped_commit: 61fed267a64fba3407789a289b6bb9bbf5c07954
last_mapped_at: 2026-11-09
---
# Codebase Concerns

**Analysis Date:** 2026-11-09

ข้อสังเกตจาก source และ local checks ณ baseline นี้. สถานะ deploy, production D1 และ quota จริงต้องยืนยันแยกตาม environment.

## Tech Debt

- `functions/api/rankings.js` รวม feed variants, detail, publish และ deletion. `src/lib/api.js` รวม client contracts หลาย domain. เมื่อแก้ให้ไล่ entry point และ branch ของ flow ที่เกี่ยวข้อง พร้อมรัน regression เฉพาะจุด.
- `migrations/` มี historical files ที่ใช้เลขซ้ำ. `migrations-active/` เป็นชุดปัจจุบันตาม `README.md` และ runbook. `schema.sql` ใช้สร้างฐานใหม่ ส่วน upgrade ฐานเดิมใช้ลำดับ migration ที่ตรวจแล้ว.
- `AGENTS.md` ยังระบุว่า Firebase config อยู่ inline ใน `src/lib/firebase.js`. ปัจจุบันอยู่ใน shared `src/lib/firebaseConfig.js`. ใช้ไฟล์ implementation เป็นหลักเมื่อตรวจ auth.

## Known Bugs

- รอบ mapping ยังไม่ยืนยัน functional bug ใหม่. D1 regression ที่ลองหยุดเพราะ sandbox ปิด loopback. รายงานเก่าใน `docs/` ใช้เป็นบริบทของ release ที่ระบุ.

## Security Considerations

- `functions/api/_middleware.js` อนุญาต guest mutation สำหรับ auth/analytics ตาม design. Handler validation และ rate limits ใน `functions/api/auth.js`, `functions/api/analytics.js` และ `functions/lib/session.js` เป็นส่วนสำคัญของขอบเขตนี้.
- `tests/local/security-headers.mjs` บันทึกว่า CSP/HSTS ถูก defer. Security headers ปัจจุบันมาจาก `public/_headers` และ middleware.
- `npm run db:pull` เข้าถึง production export ตาม `package.json` และ `.gitignore` ระบุว่า snapshot มีข้อมูลบัญชีจริง. `db:clean`, `db:reset` และ `db:restore` ลบ state ของ local D1.

## Performance Bottlenecks

- Feed, Discover และ community reads ขึ้นกับ indexes, cache keys, TTL และขนาด query. จุดเริ่มอ่านอยู่ที่ `functions/lib/home-feed.js`, `functions/lib/pool-cache.js`, `functions/api/discover-pulse.js` และ `functions/api/template-participants.js`.
- Build รอบนี้มี chunk `xlsx` ประมาณ 425 kB ก่อน gzip. `src/lib/communityExcelExport.js` และ callers เป็นจุดอ้างอิงเมื่อเปลี่ยน export และ route loading.

## Fragile Areas

- Publish ต้องคงความสอดคล้องระหว่าง ranking, template, items, score rows และ counters. ดู `functions/api/rankings.js`, `schema.sql` และ `tests/local/ranking-atomicity.mjs`.
- Auth transition และ cache scope มีผลต่อ viewer-specific fields. ดู `src/context/UserContext.jsx`, `src/lib/api.js`, `functions/api/_middleware.js` และ `tests/local/client-request-regression.mjs`.
- Migration hashtag มีลำดับ 0009 → deploy app → 0010 ตาม `docs/hashtags-only-migration.md`. การเปิด usage/unread counters ต้องตรวจ schema และ data readiness ของ environment ก่อน.

## Scaling Limits

- D1 read/write quota ขึ้นกับ workload. `docs/cloudflare-quota-optimization.md` และ `docs/benchmarks/` ให้ baseline ตามชุดทดสอบที่บันทึก. ยังไม่มีตัวเลข production ใหม่จาก mapping รอบนี้.

## Dependencies at Risk

- Local verification พึ่ง Node, Wrangler และ Miniflare ตาม lockfile. Wrangler และ Miniflare ระบุ Node ตั้งแต่ 22 และ D1 harness ต้องเชื่อม loopback.

## Missing Critical Features

- ไม่มี automated CI workflow ที่ติดตามใน Git หรือ unified test command. Build, lint และ regression scripts มี entry points แยกกัน.

## Test Coverage Gaps

- รอบ mapping ยังไม่รัน Browser QA, live Google/Brevo/R2 หรือ production smoke. `TESTING.md` ระบุ checks ที่ผ่านจริงและข้อจำกัดของ D1.

*Concerns analysis: 2026-11-09*
