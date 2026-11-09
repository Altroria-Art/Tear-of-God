---
last_mapped_commit: 61fed267a64fba3407789a289b6bb9bbf5c07954
last_mapped_at: 2026-11-09
---
# Codebase Structure

**Analysis Date:** 2026-11-09

## Directory Layout

```text
Tear-of-God/
├── src/                React SPA
│   ├── pages/          Route-level UI, including admin/
│   ├── components/     Feature and shared UI
│   ├── context/        Session, bookmark and theme state
│   ├── lib/            API client, hooks and utilities
│   └── locales/        Thai and English translation resources
├── functions/          Pages Functions, metadata routes and backend helpers
├── workers/            Standalone scheduled Worker
├── public/             Static assets and Pages headers
├── migrations-active/  Active baseline and incremental migration files
├── migrations/         Historical SQL migrations
├── scripts/            Operational tooling and SQL
├── tests/              Standalone regressions, fixtures and k6 scenarios
└── docs/               Feature notes, QA records, benchmarks and runbooks
```

## Directory Purposes

- `src/components/` แยกตามหน้าที่ เช่น `layout/`, `feed/`, `template/`, `tier/`, `post/`, `auth/`, `admin/` และ `ui/`.
- `functions/api/` ใช้ file-based routing. `functions/api/admin/` แยก moderation handlers. `functions/lib/` เก็บ logic ร่วม.
- `tests/local/helpers/` เก็บ harness สำหรับ test. `tests/fixtures/` เก็บ SQL fixtures. `tests/scenarios/` ใช้ k6.

## Key File Locations

| เรื่อง | จุดเริ่มอ่าน |
|---|---|
| Routes และ providers | `src/App.jsx`, `src/context/UserContext.jsx` |
| UI และ design contract | `src/index.css`, `SDS.md`, `AGENTS.md` |
| Publish / remix | `src/pages/Create.jsx`, `src/pages/RankTierList.jsx`, `functions/api/rankings.js` |
| Discover / community | `src/pages/Discover.jsx`, `src/pages/CommunityAveragePage.jsx`, `functions/api/discover-pulse.js`, `functions/api/templates.js` |
| Session / auth | `src/lib/api.js`, `functions/api/auth.js`, `functions/lib/session.js` |
| Schema / migration | `schema.sql`, `migrations-active/`, `docs/production-d1-migration-runbook.md` |
| Build and runtime config | `package.json`, `vite.config.js`, `wrangler.toml`, `public/_headers` |

## Naming Conventions

- React components และ pages ใช้ PascalCase และ `.jsx`. Frontend utilities ใช้ `.js`. API endpoints ใช้ชื่อ path เช่น `template-comments.js`.
- Tests ใช้ `.mjs` และตั้งชื่อตาม behavior. SQL migrations ใช้เลขลำดับกับคำอธิบาย.

## Where to Add New Code

- Route ใหม่อยู่ใน `src/pages/` และผูกใน `src/App.jsx`. ข้อความ UI เพิ่มใน `src/locales/th.json` และ `src/locales/en.json`.
- API route อยู่ใน `functions/api/` และ client wrapper ใน `src/lib/api.js`. Logic ที่หลาย handler ใช้ร่วมกันอยู่ใน `functions/lib/`.
- Regression แบบ standalone อยู่ใน `tests/local/`. ใช้ fixtures และ helpers ที่มีอยู่ตามบริบท.

## Special Directories

- `dist/`, `node_modules/`, `.wrangler/` และ D1 backup artifacts เป็น local/generated ตาม `.gitignore`.
- `.planning/codebase/` เป็น GSD snapshot อ้างอิงโค้ด ณ commit ที่ระบุใน frontmatter.

*Structure analysis: 2026-11-09*
