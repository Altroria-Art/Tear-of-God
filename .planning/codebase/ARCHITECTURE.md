---
last_mapped_commit: 61fed267a64fba3407789a289b6bb9bbf5c07954
last_mapped_at: 2026-11-09
---
# Architecture

**Analysis Date:** 2026-11-09

## System Overview

Tear of God เป็นเว็บสำหรับสร้างและแชร์ tier list, ใช้ template, ดู Community Average และติดตามผู้ใช้หรือหัวข้อ. โค้ดส่งมอบเป็น React SPA กับ Pages Functions บน Cloudflare Pages. D1 เก็บข้อมูลหลักและ R2 เก็บภาพ.

## Component Responsibilities

| ส่วน | หน้าที่ | จุดอ้างอิง |
|---|---|---|
| App shell | Routing, lazy loading, theme, session, bookmarks และ toast | `src/main.jsx`, `src/App.jsx`, `src/context/` |
| Pages และ UI | Feed, Discover, Create, Rank, template, profile และ moderation | `src/pages/`, `src/components/` |
| API client | Same-origin fetch, handling session expiry และ API errors | `src/lib/api.js`, `src/lib/apiMessages.js` |
| API และ domain logic | Validation, auth, SQL, caches, scoring และ retention | `functions/api/`, `functions/lib/` |
| Persistence | Entities, relationships, indexes, views และ triggers | `schema.sql`, `migrations-active/`, `wrangler.toml` |

## Pattern Overview

- Routes render แบบ client-side. `src/App.jsx` โหลดแต่ละหน้าแบบ lazy และแยกส่วน admin. `functions/lib/page-meta.js` ใช้ปรับ HTML metadata สำหรับบาง deep links.
- Pages Functions dispatch ตาม path และ HTTP method. Handler ใช้ D1 ผ่าน binding และ shared helper ตาม domain.

## Layers

- Presentation เรียก API client จาก pages/context. `src/lib/` ยังรวม utility, hooks และ browser-specific helpers.
- Middleware ใน `functions/api/_middleware.js` ตรวจ mutation origin และ content type, อ่าน session, กำหนด cache policy และส่งต่อให้ handler.
- Handler ใช้ `functions/lib/request-guard.js` สำหรับ validation และ query D1 โดย bind parameter. `functions/api/admin/_check.js` ตรวจ admin role เพิ่มที่ server.

## Data Flow

### Publish และ Community Average

1. `/create` และ `/rank` รองรับการจัด draft ใน browser. หน้าจอเปิด auth prompt เมื่อ guest ต้อง publish.
2. `src/lib/api.js` ส่ง ranking payload ไปยัง `/api/rankings`. `functions/api/rankings.js` ยืนยัน actor จาก session และเขียน template เมื่อจำเป็นพร้อม ranking, items, scores และ counters ด้วย D1 batch.
3. `ranking_item_scores` เก็บคะแนนตามตำแหน่ง tier ตอน publish. `template_user_contributions` ติดตาม contribution รายผู้ใช้ต่อ template. `functions/api/templates.js` และ `functions/lib/community-average.js` สร้างผลรวมสำหรับหน้าชุมชน.

### Feed และ Social State

1. `src/pages/HomeFeed.jsx` ใช้ `src/lib/api.js` ขอข้อมูล feed และ social state. `/api/rankings` ส่งต่อเส้นทาง home feed ไปยัง `functions/lib/home-feed.js`.
2. Backend สร้างหน้าผลลัพธ์จาก cursor และใช้ cache เฉพาะข้อมูลที่เหมาะสม. Personalized overlays ผ่าน `functions/api/social-state.js`.

## Key Abstractions

- `functions/lib/session.js` สำหรับ identity และ session. `src/context/UserContext.jsx` จัดการสถานะ client.
- `functions/lib/home-feed.js`, `functions/lib/pool-cache.js`, `functions/lib/public-response-cache.js` และ `functions/lib/community-cache.js` แยกกลไกอ่านข้อมูลตาม use case.
- `src/components/tier/TierLabel.jsx` และ `src/lib/tiers.js` แสดง label และสีจากข้อมูล tier ที่บันทึก.

## Entry Points

- Browser `index.html` → `src/main.jsx` → `src/App.jsx`.
- API `functions/api/_middleware.js` → handler ตาม path. `functions/api/[[path]].js` คืน API 404.
- Share metadata `functions/post/[id].js`, `functions/template/[id].js`, `functions/template/[id]/community.js` และ `functions/rank.js`.
- Cron `workers/notification-cleanup/index.js`.

## Architectural Constraints

- Cloudflare Workers API ใช้ globals เช่น `Request`, `Response` และ `crypto.subtle`. Node APIs ใช้ใน tooling และ tests.
- Hashtag เป็น classification หลัก. `ranking_hashtags` และ `template_hashtags` ใช้ค้นราย tag. `/category/:categoryId` และ `/api/categories` รองรับ compatibility.
- แยก guest/shared responses ออกจาก viewer-specific responses. รักษา transaction boundary เมื่อแก้ publish, moderation หรือ counters.

## Error Handling

- API ส่ง JSON ตามสถานะ HTTP. `functions/lib/request-guard.js` แปลง validation errors และซ่อนรายละเอียด internal errors. Middleware จัดการ unhandled errors.
- `src/lib/apiMessages.js` แปลข้อความสำหรับ UI. `src/components/layout/ErrorBoundary.jsx` รองรับ render failures.

## Cross-Cutting Concerns

- ภาษาและ theme ใช้ `src/i18n.js`, `src/locales/` และ `src/context/ThemeContext.jsx`.
- เวลาจาก D1 แปลงด้วย `parseDbDate()` / `formatDbDate()` ใน `src/lib/format.js`.
- `public/_headers` และ API middleware กำหนด security headers แยกตามประเภท response.

*Architecture analysis: 2026-11-09*
