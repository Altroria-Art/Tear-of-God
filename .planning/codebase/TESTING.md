---
last_mapped_commit: 61fed267a64fba3407789a289b6bb9bbf5c07954
last_mapped_at: 2026-11-09
---
# Testing Patterns

**Analysis Date:** 2026-11-09

## Test Framework

- ใช้ `node:assert/strict` ใน standalone ESM scripts. รันจาก repo root ด้วย `node tests/local/<name>.mjs`.
- `npm run lint` และ `npm run build` เป็น static/build checks. `package.json` ไม่มี unified test runner หรือ typecheck script.
- ใช้ Miniflare จำลอง D1 สำหรับ SQL integration. ใช้ k6 สำหรับ smoke/load/stress/spike/soak.

## Test File Organization

- `tests/local/` รวม source regressions, handler tests, SQL integration, browser scripts และ rehearsal. ดู prerequisites ของแต่ละไฟล์ก่อนรัน.
- `tests/local/helpers/` มี `sql.mjs`, `component-harness.mjs`, `chromium.mjs` และ fixture helpers.
- `tests/scenarios/` และ `tests/config.js` เป็น k6 entry points/config. ใช้คำสั่งใน `README.md` และคง loopback-only mutation guard.

## Test Structure

- Handler checks import `onRequest` หรือ method-specific export แล้วสร้าง `Request` และ context. ตัวอย่างใน `tests/local/preview-isolation-safety.mjs` และ `tests/local/security-headers.mjs`.
- SQL integration ใช้ schema ใน Miniflare และ assert state ก่อน/หลัง. ตัวอย่างใน `tests/local/ranking-atomicity.mjs` และ `tests/local/hashtags-only.mjs`.

## Mocking

- `tests/local/helpers/component-harness.mjs` รองรับ page tests ที่ mock API และ router.
- Browser scripts ใช้ Chromium harness หรือ setup ตามไฟล์. Full-stack flows ใช้ Wrangler/fixture server ตาม `docs/local-browser-qa.md` และคู่มือของ flow นั้น.

## Fixtures and Factories

- `tests/fixtures/schema-before-hashtags.sql` และ `tests/fixtures/production-schema-before-0017.sql` แทน schema เก่าสำหรับ migration tests.
- `tests/fixtures/preview-seed.sql` เป็น synthetic preview data. `tests/local/helpers/contributions.mjs` เตรียม contribution rows สำหรับ test.

## Coverage

- มี regression สำหรับ auth, feed/cache, publish, template/community, notifications, moderation, migration และ frontend interactions.
- ไม่มีตัวเลข coverage รวม. ผล source checks ใช้ยืนยัน contract ที่ assert ไว้ ส่วน Browser QA ต้องรันใน browser ตาม setup.

## Test Types

| ขอบเขต | ตัวอย่าง |
|---|---|
| API security / config | `tests/local/security-headers.mjs`, `tests/local/preview-isolation-safety.mjs` |
| Client request state | `tests/local/client-request-regression.mjs` |
| D1 transaction and auth | `tests/local/ranking-atomicity.mjs`, `tests/local/verified-session-mutations.mjs` |
| Browser and live flows | `tests/local/discover-profile-comments-browser.mjs`, `tests/local/rank-your-vibe-real-flow.mjs` |
| Load guard | `tests/local/k6-auth-safety.mjs`, `tests/scenarios/smoke.js` |

## Common Patterns

- ทดสอบ both success และ rejection ของ mutation แล้ว assert ผลในฐานข้อมูล. ใช้ fixture/DB local ที่แยกจากฐานใช้งาน.
- Baseline รอบ mapping ผ่าน build, lint (4 warnings) และ standalone `preview-isolation-safety`, `security-headers`, `client-request-regression`, `k6-auth-safety`.
- `hashtags-only` หยุดตอน Miniflare เชื่อม loopback ด้วย `EACCES` ใน sandbox. รอบนี้ยังไม่มีผล D1 integration หรือ Browser QA.

*Testing analysis: 2026-11-09*
