---
last_mapped_commit: 61fed267a64fba3407789a289b6bb9bbf5c07954
last_mapped_at: 2026-11-09
---
# Technology Stack

**Analysis Date:** 2026-11-09

## Languages

- JavaScript ESM และ JSX สำหรับ frontend และ Pages Functions ตาม `package.json`, `src/` และ `functions/`.
- CSS ใช้ Tailwind 4 กับ design tokens ใน `src/index.css`. SQL สำหรับ SQLite/D1 อยู่ใน `schema.sql` และ `migrations-active/`.

## Runtime

- Browser รัน React SPA. API และ scheduled cleanup ใช้ Cloudflare Workers runtime โดยอาศัย Fetch และ Web Crypto.
- Node.js ใช้สำหรับ build, lint, Wrangler และ standalone tests. `package-lock.json` ระบุ Node `^20.19.0 || >=22.12.0` สำหรับ Vite และ `>=22.0.0` สำหรับ Wrangler. ตรวจสอบรอบนี้ด้วย Node `v24.21.0`.
- `README.md` ใช้ `npm install` สำหรับ setup. ใช้ `npm ci` เมื่อต้องการติดตั้งตาม `package-lock.json`.

## Frameworks

- React และ React DOM `19.2.8`, React Router DOM `7.18.2`, Vite `8.1.5`, Tailwind CSS `4.3.3` และ Wrangler `4.136.1` ตาม `package-lock.json`.
- `vite.config.js` ใช้ `@vitejs/plugin-react` กับ `@tailwindcss/vite`. Build output คือ `dist/`.
- Oxlint ตรวจ JavaScript และ JSX ผ่าน `.oxlintrc.json`. Standalone tests ใช้ `node:assert/strict` และบางชุดใช้ Miniflare ที่มาพร้อม Wrangler.

## Key Dependencies

- Firebase `12.17.1` สำหรับ Google sign-in ใน `src/lib/firebase.js`.
- i18next และ react-i18next สำหรับภาษาไทยและอังกฤษใน `src/i18n.js` และ `src/locales/`.
- lucide-react สำหรับไอคอน. html-to-image, qrcode และ xlsx รองรับภาพแชร์ QR และ export ตารางผ่าน `src/components/ui/ShareExportModal.jsx` และ `src/lib/communityExcelExport.js`.
- Backend ใช้ D1 prepared statements และ `db.batch()` โดยตรง. ดู `functions/api/rankings.js` สำหรับตัวอย่าง mutation หลายตาราง.

## Configuration

- `wrangler.toml` กำหนด Pages build output, Workers compatibility date และ bindings แยก local, preview และ production.
- `workers/notification-cleanup/wrangler.toml` กำหนด cron แยกจาก Pages.
- `.env.example` เป็นเอกสารประกอบ. ตั้งค่า runtime ผ่าน Workers bindings และใช้ Firebase public config จาก `src/lib/firebaseConfig.js`.

## Platform Requirements

- `npm run dev` สำหรับ UI. Full-stack local ใช้ build แล้วรัน `npx wrangler pages dev dist --local` พร้อม local D1.
- Deploy ผ่าน Cloudflare Pages ตาม `README.md`. การจัดการ D1 มีขั้นตอนแยกใน `docs/production-d1-migration-runbook.md`.

*Stack analysis: 2026-11-09*
