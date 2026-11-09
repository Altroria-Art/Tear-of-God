---
last_mapped_commit: 61fed267a64fba3407789a289b6bb9bbf5c07954
last_mapped_at: 2026-11-09
---
# Coding Conventions

**Analysis Date:** 2026-11-09

## Naming Patterns

- ใช้ PascalCase สำหรับ React components และ `use...` สำหรับ hooks เช่น `src/lib/useLiveRefresh.js`. Helpers ใช้ camelCase และ constants ใช้ UPPER_SNAKE_CASE เมื่อเหมาะสม.
- ใช้ Pages Functions exports `onRequest` หรือ method-specific exports เช่น `onRequestGet` ตาม `functions/api/templates.js`.

## Code Style

- ทำตาม conventions ใน `AGENTS.md` และสไตล์ไฟล์เดิม. `npm run lint` ใช้ Oxlint กับ `.oxlintrc.json`.
- ใช้ Tailwind theme tokens จาก `src/index.css`. สี tier มาจาก `resolveTierColor()` ใน `src/lib/tiers.js` และใช้ `<TierLabel>` จาก `src/components/tier/TierLabel.jsx`.
- ใช้ lucide-react สำหรับไอคอนใหม่. ข้อความที่ผู้ใช้เห็นควรผ่าน i18next resources ใน `src/locales/`.

## Import Organization

- Frontend ใช้ default exports สำหรับ page/component ตาม `AGENTS.md`. ใช้ extension-less imports ตามไฟล์รอบข้างใน `src/`.
- Worker imports เป็น ESM. ใช้ `.js` ตาม pattern ของ `functions/api/` และ globals ของ Workers สำหรับ UUID, crypto และ HTTP.

## Error Handling

- ใช้ `RequestError`, `readJsonBody()` และ validators ใน `functions/lib/request-guard.js` เพื่อจำกัด payload และส่ง HTTP status ที่เหมาะสม.
- ให้ `src/lib/api.js` จัดการ fetch และ session expiry. ใช้ `src/lib/apiMessages.js` สำหรับข้อความแสดงผล.

## Logging

- `functions/api/_middleware.js` บันทึกข้อมูล error ฝั่ง server และส่งข้อความทั่วไปกลับ client. `functions/lib/pool-cache.js` ใช้ sampled cache metrics. หลีกเลี่ยงบันทึก payload, cookie หรือ token ใน log ใหม่.

## Comments

- ระบุ invariant หรือ compatibility reason เช่น format ของ D1 UTC และเงื่อนไข cache ที่ข้าม session lookup.
- ใช้ `SDS.md` เป็น design reference. ตรวจ implementation และ schema เมื่อนำรายงานหรือแผนที่มีวันที่มาใช้อ้างอิง.

## Function Design

- ใช้ `context.data.user` เป็น actor สำหรับ mutation และ recheck admin role ที่ backend. Bind ข้อมูลผู้ใช้ผ่าน `db.prepare(...).bind(...)`.
- ใช้ `db.batch()` เมื่อต้องคง invariant ข้ามตาราง. ตรวจผลต่อ counters และ cascades เมื่อแก้ publish/delete.
- แปลงวันเวลาที่อ่านจาก D1 ผ่าน `src/lib/format.js`. ใช้ hashtag views สำหรับ per-tag query.

## Module Design

- Pages เรียก backend ผ่าน `src/lib/api.js`. ย้ายส่วนที่ใช้ซ้ำไป helper ที่รับผิดชอบ domain นั้นเมื่อช่วยลด duplication.
- วาง test-only fixtures ไว้ใน `tests/`. Shared UI อยู่ใน `src/components/` ตาม feature หรือ `ui/`.

*Convention analysis: 2026-11-09*
