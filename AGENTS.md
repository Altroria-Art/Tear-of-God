# AGENTS.md

Social tier-list app. React 19 + Vite 8 (ESM, `.jsx`), Tailwind CSS 4 (`@tailwindcss/vite` plugin), React Router v7. Backend is hand-written serverless functions on Cloudflare Pages Functions (`functions/api/`), running on the Workers runtime (not Node.js — no `fs`, no raw TCP, no Node-only packages). Database is Cloudflare D1 (SQLite), accessed via the `env.tear_of_god_db` binding, no ORM. Standalone regressions live in `tests/local/`; k6 scenarios live in `tests/scenarios/`. There is no typecheck. Design source of truth: `SDS.md` (Thai; schema in §6, screen inventory in §7, open decisions in §9); `schema.sql` and the implementation define current database behavior. Dated plans/reports describe their recorded versions, not necessarily the current UI.

## Commands

- `npm run dev` — Vite dev server (UI only; `/api/*` calls will 404 or fall through to index.html, so API-backed pages show empty/error states)
- `npm run build` — production build
- `npm run lint` — oxlint only (config: `.oxlintrc.json`)
- `npm run preview` — serve built output
- `npx wrangler pages dev dist --local` — full stack: serves the build AND runs `functions/api/*` against local D1
- `npx wrangler d1 execute tear-of-god-db --local --file=./schema.sql` — (re)apply schema to local D1

`npm test` runs every script under `tests/local/<area>/` on local Miniflare (about 12 minutes); `npm test -- <text>` filters by path. There is no typecheck script. A single check also runs with `node tests/local/<area>/<name>.mjs`. Scripts that need a browser or prepared data live in `tests/manual/`. Fixtures, helpers and k6 scenarios are not standalone Node tests. Browser/real-flow/rehearsal checks require their documented setup; do not count source inspection as Browser QA.

## Cloudflare Free plan (hard rule)

Everything must stay within the Cloudflare Free plan. Do not enable a paid plan or paid feature. Before adding anything that costs requests, D1 rows read/written, or R2 storage/operations, check the current limits and state the estimate. This covers tests and one-off checks too: run tests against local simulations, and when a check must touch the real account, keep it read-only where possible and report rows read/written.

As checked on 2026-12-26: Pages Functions 100,000 requests/day; D1 5M rows read and 100,000 rows written/day (index writes count), 5 GB. Exceeding these fails requests rather than billing. R2 free tier is 10 GB-month, 1M Class A and 10M Class B operations/month; **usage above it can be billed**, and budget alerts only notify.

`functions/api/upload.js` stops R2 uploads at 8 GB total using the `storage_usage` table. Apply `migrations-active/0030_storage_usage.sql` to an existing database **before** deploying that code, or uploads fail. Any new code that writes to R2 must go through the same counter.

## Backend (functions/api/)

Each file exports `onRequest` (or method-specific `onRequestGet`/`onRequestPost`) and receives `{ request, env }`. `env.tear_of_god_db` is the D1 binding (see `wrangler.toml`). Query with `db.prepare(sql).bind(...).all()` / `.first()` / `.run()`, never string-interpolate user input into SQL. `crypto.randomUUID()` and `crypto.subtle` are available as Workers globals — do not `import crypto from 'crypto'` (Node built-in, unavailable here). Node-only packages have been cleaned up and do not run in this runtime.

## Env

Auth for email/password lives in `functions/api/auth.js` against the `profiles` table in D1 — there is no Supabase client anywhere in `src/`. Google sign-in goes through Firebase Auth (`src/lib/firebase.js`, config currently hardcoded inline, not env-driven). `.env.example` is already clean (comments only) — all runtime config lives in Cloudflare Workers bindings (D1 `tear_of_god_db`, R2 `STORAGE`) and the hardcoded Firebase config; there are no `VITE_*` env vars in use. Do not introduce `VITE_*`/dotenv usage for new features.

## Conventions

- `CODE_MAP.md` (Thai) maps folders, features and tables. Each source file starts with a `// หน้าที่:` line; keep both current when adding or moving files.

- Components are default-exported with `.jsx` extension; import paths are extension-less (`./TierRow`).
- Pages in `src/pages/`, components grouped by area in `src/components/<area>/`. `src/lib/` keeps only the shared clients at its top level; put other modules in `lib/{editor,community,export,refresh,profile,utils}/`.
- Put new tests in `tests/local/<area>/` and new documents in `docs/<type>/`; do not add loose files at the top of either.
- Design tokens are custom Tailwind 4 theme colors defined in `src/index.css` (`@theme`): `bg-canvas`, `text-ink`, `bg-tier-s`, etc. These are not stock Tailwind colors — add new ones to `@theme`, don't inline hex.
- Tier names are data, not a fixed 5-value set — templates can define custom tier labels (including Thai). Tier color must always come from the tier's own `color` field via `resolveTierColor()` in `src/lib/editor/tiers.js`, applied as an inline `style`, never looked up by indexing a map with the display label (colors are stored as `bg-[#hex]` and are not Tailwind classes the build can see). Render every tier badge through the shared `<TierLabel>` component (`src/components/tier/TierLabel.jsx`) — don't re-derive tier color/markup per screen. See `docs/plans/tier-list-ui-fix-plan.md` for the full investigation.
- Icons primarily come from `lucide-react`. Legacy hand-rolled inline SVGs exist in `src/components/ui/Icons.jsx` but new icons should prefer `lucide-react` for consistency.
- Pages call the real backend through `src/lib/api.js`; `src/data/mockFeed.js` and `FeedProvider.jsx` have been removed. Synthetic fixtures belong in `tests/`, not in the production feed.
- D1 returns `created_at`/`updated_at` as `"YYYY-MM-DD HH:MM:SS"` in **UTC with no timezone marker**. Never pass one to `new Date()` directly — a zone-less date-time string is parsed as local time, not UTC, which shifted every fresh row by the viewer's UTC offset (was visible as newly-created tier lists showing "7 hours ago" in Feed). Always parse through `parseDbDate()` / `formatDbDate()` in `src/lib/utils/format.js`. See `docs/plans/tier-list-feed-timestamp-fix-plan.md` for the full investigation.

## Repo state / gotchas

- Classification uses `hashtags` only; do not read/write a `category` column or
  infer a primary category from the first hashtag. `ranking_hashtags` and
  `template_hashtags` are normalized SQL views for per-tag queries. Existing DBs
  require staged migrations 0009 then app deployment then 0010; see
  `docs/guides/hashtags-only-migration.md`. Legacy category URLs/filters are compatibility
  aliases only. Historical migrations/fixtures intentionally retain old columns.

- Feature work happens on branches merged via PRs (`Create`, `Feed`, `Main_Page`, `Profile.v2`, `backend`, `create.v2`, `discover`, `docker`, `home.v1/longin.v1`, `intemplate`, `profile/create`, `template`), not directly on `main`.
