# Software Design Specification: Tear of God

**Social Platform for Creating and Ranking Tier Lists**
(แพลตฟอร์มโซเชียลสำหรับการสร้างและจัดอันดับเทียร์ลิสต์)

| | |
|---|---|
| **Advisor** | ดร. ณัฐพล หาญสมุทร |
| **Team** | 67025044 รินรพัชร แสนคำ · 67022928 สมพล หยดย้อย · 67023019 อภิทรัพย์ ภาระหันต์ |
| **Version** | 1.0 |
| **Date** | 16 July 2026 |
| **Status** | Draft — ต้องให้ทีมรีวิว [Section 9](#9-design-decisions--open-assumptions) ก่อน finalize |

> เอกสารฉบับนี้จัดทำต่อยอดจาก Project Proposal ของทีม โดยมี Claude (Anthropic) ช่วยร่างตามคำสั่งงานที่ให้ใช้ AI ช่วยเขียน SDS

---

## 1. Introduction

### 1.1 Purpose
เอกสารนี้อธิบาย **การออกแบบ** ของระบบ Tear of God ในระดับที่ทำให้ผู้อ่าน (ผู้สอน, เพื่อนร่วมทีม, หรือ dev ที่เข้ามาใหม่) เข้าใจสถาปัตยกรรม โครงสร้างข้อมูล และ flow การทำงานหลัก โดยไม่ต้องไล่อ่านโค้ด ต่างจาก Project Proposal ที่เน้นตอบคำถามว่า "ทำไมถึงทำ" และ "ระบบทำอะไรได้บ้าง" เอกสารนี้เน้นตอบคำถามว่า **"ระบบถูกออกแบบมาให้ทำงานแบบนั้นได้อย่างไร"**

### 1.2 Scope
ระบบเป็นเว็บแอปพลิเคชันโซเชียลขนาดเล็กที่มี core feature คือการสร้าง Tier List (จัดอันดับตาม Tier เช่น S/A/B/C/D หรือกำหนดเอง), การ remix Tier List ของผู้อื่น, การมีปฏิสัมพันธ์ (like/comment/share) และการรวบรวมผลโหวตมาแสดงเป็นสถิติ/เทรนด์ ครอบคลุมทั้งฝั่ง User ทั่วไปและฝั่ง Admin

### 1.3 Definitions
| คำศัพท์ | ความหมาย |
|---|---|
| **Template** | ชุด item pool + metadata (ชื่อ, hashtags, คำอธิบาย) ที่ผู้สร้างคนแรกกำหนดไว้ ใช้เป็นต้นแบบให้คนอื่น remix ได้ |
| **Ranking** (Tier List) | การจัดอันดับ item ของ Template หนึ่ง ๆ โดยผู้ใช้คนใดคนหนึ่ง (อาจเป็นผู้สร้าง Template เองหรือคน remix) |
| **Remix** | การที่ผู้ใช้หยิบ Template ของคนอื่นมาสร้าง Ranking ในแบบของตัวเอง |
| **Tier Label** | ชื่อระดับการจัดอันดับที่ผู้สร้าง Template กำหนดเองได้ (ค่าเริ่มต้น S/A/B/C/D, ใส่ชื่อภาษาไทยได้) เก็บเป็นข้อมูลใน `templates.tiers` (JSON) — ไม่ใช่ชุดตายตัว 5 ค่า |

### 1.4 References
- Project Proposal — `proposal.pdf` (เอกสารต้นฉบับที่แนบมา)
- UI/UX Mockup — Google Stitch: `https://stitch.withgoogle.com/projects/2992567517623773020` (ต้องล็อกอินเพื่อดู ไม่สามารถดึงเนื้อหามาอ้างอิงในเอกสารนี้ได้โดยตรง — อ้างอิง wireframe จาก proposal.pdf หน้า 8–16 แทน)

---

## 2. System Overview

### 2.1 Product Perspective
Tear of God เป็นระบบแบบ **feed-based social app** (คล้าย pattern ของ short-form content feed ทั่วไป) แต่หน่วยเนื้อหาคือ "Tier List" แทนที่จะเป็นวิดีโอ/รูปภาพ จุดต่างจากเว็บจัดอันดับทั่วไปคือมี layer สถิติ/เทรนด์ที่รวบรวมจากพฤติกรรมโหวตของผู้ใช้ทั้งหมด

### 2.2 User Classes
| Actor | คำอธิบาย |
|---|---|
| **Guest** | ผู้ใช้ที่ยังไม่ล็อกอิน ดูฟีดหลักและเทรนด์ได้ แต่สร้าง/โหวต/คอมเมนต์ไม่ได้ |
| **User** | สมาชิกที่ล็อกอินแล้ว ทำได้ทุกอย่างใน scope 4.1 |
| **Admin** | ผู้ดูแลระบบ เข้าถึงหน้าหลังบ้านเพื่อจัดการเนื้อหาและผู้ใช้ |

### 2.3 Operating Environment
Responsive web application รันบน browser สมัยใหม่ (Chrome/Edge/Safari ล่าสุด) ไม่มีการระบุแอปมือถือแยกใน proposal — ถือว่า responsive design ครอบคลุม mobile web ตาม wireframe ที่ออกแบบใน Google Stitch

**Deployment & Backend — สภาพจริงปัจจุบัน:** React 19 + Vite (ESM, `.jsx`) SPA รันบน Cloudflare Pages ฝั่ง backend เป็น serverless Pages Functions ในโฟลเดอร์ `functions/api/` (Workers runtime — ไม่มี Node-only package ใช้ได้) เชื่อม Cloudflare D1 ผ่าน binding `tear_of_god_db` เขียน SQL ด้วยมือทั้งหมด ไม่มี ORM และไม่ได้พึ่ง Supabase/BaaS อีกต่อไป (เดิมแพลนไว้ตาม Section 9 ข้อ 1) Static deep links ใช้ SPA fallback ของ Pages โดยไม่มี catch-all `_redirects`; `/api/*` ยังคงเข้า Pages Functions และ asset ที่มีอยู่ถูก serve โดยตรง เส้นทาง API หลัก:

| Route | หน้าที่ |
|---|---|
| `/api/auth` | restore session / register / login / logout / forgot_password / verify_reset_code / reset_password / google_sync / update_profile |
| `/api/rankings` | GET feed (แบ่งหน้า + filter hashtag/author/user/template/sort/feed_type; category เดิมเป็น alias ของ hashtag) · POST สร้าง/ลบ ranking |
| `/api/votes`, `/api/comments` | like/dislike + คอมเมนต์ของ ranking |
| `/api/templates` | GET (template + item pool + community average ตามช่วง popularity ผ่าน `days`/`from`/`to`) · POST (บันทึก view แบบ dedup สำหรับผู้ใช้ที่ล็อกอิน) |
| `/api/template-votes`, `/api/template-comments` | like/dislike + คอมเมนต์ของ Community Average (ผูก template_id) |
| `/api/users`, `/api/follows` | โปรไฟล์สาธารณะ + ระบบติดตาม |
| `/api/hashtags`, `/api/categories` | catalog hashtag; categories เป็น compatibility alias ของ hashtags |
| `/api/discover-pulse`, `/api/social-state` | กิจกรรมล่าสุดสำหรับ Discover และค่าคอมเมนต์/โหวตปัจจุบันสำหรับ live refresh |
| `/api/report` | รายงาน template/โพสต์เข้าหลังบ้าน |
| `/api/upload` | อัปโหลดอวาตาร์/รูป item ไป R2 (`env.STORAGE.put`) |
| `/api/admin/*` | หลังบ้าน: stats / users / rankings / templates / reports (ทุก handler ทำ role check ผ่าน `_check.js`) |

**ภาษา (i18n):** รองรับไทย/English สลับจากปุ่มบน Navbar ผ่าน `react-i18next` — key ทั้งหมดอยู่ใน `src/locales/{en,th}.json`, component ไม่มี hardcoded string

**Tier labels เป็นข้อมูล:** ชุด labels ของแต่ละ Template เก็บในคอลัมน์ `templates.tiers` (JSON) — ผู้สร้างกำหนดเองได้ (รวมชื่อไทย) สีของ tier มาจาก field `color` ของแต่ละ label เอง (apply เป็น inline style ผ่าน component `<TierLabel>` เดียว ไม่ใช้วิธี index แผนที่ด้วยชื่อ label — ดู `docs/plans/tier-list-ui-fix-plan.md`)

---

## 3. Functional Requirements

| ID | Requirement | รายละเอียด | Actor | Proposal Ref |
|---|---|---|---|---|
| FR-1 | Register | สมัครบัญชีด้วยอีเมล/รหัสผ่าน | Guest | 4.1.1 |
| FR-2 | Login / Forgot Password | ล็อกอิน และรีเซ็ตรหัสผ่านผ่านอีเมลกรณีลืม | Guest, User | 4.1.1 |
| FR-3 | Edit Profile | เปลี่ยนชื่อผู้ใช้และรูปโปรไฟล์ | User | 4.1.2 |
| FR-4 | View My Templates & Rankings | ดูรายการ Template ที่สร้าง และ Ranking ที่เคยเข้าร่วม | User | 4.1.2 |
| FR-5 | Browse Home Feed | เลื่อนดูฟีดแบบ Infinite Scroll พร้อม Trending Topics | Guest, User | 4.1.3 |
| FR-6 | Create Tier List | ตั้งชื่อ/แฮชแท็ก/คำอธิบาย, เพิ่ม item ผ่าน Quick Add (text-to-item) แล้วจัดลง tier (ค่าเริ่มต้น S/A/B/C/D หรือกำหนดเอง) | User | 4.1.4 |
| FR-7 | Remix Template | นำ Template ผู้อื่นมาจัด Ranking ใหม่, เพิ่ม item ใหม่ได้, **แก้ tier label ไม่ได้** | User | 4.1.5 |
| FR-8 | View Statistics | ดูสถิติภาพรวมของ Template และของ Ranking ย่อย พร้อมจำนวนผู้ใช้ที่ใช้ Template นั้น | User | 4.1.6 |
| FR-9 | Like / Comment / Share | กดถูกใจ, คอมเมนต์, และคัดลอกลิงก์แชร์ Ranking | User | 4.1.7 |
| FR-10 | Admin Login | ล็อกอินเข้าระบบหลังบ้านแยกจากผู้ใช้ทั่วไป | Admin | 4.2.1 |
| FR-11 | Content Moderation | ตรวจสอบข้อมูลภาพรวม, ลบ/แก้ไข Ranking และลบคอมเมนต์ที่ผิดกฎ | Admin | 4.2.2 |
| FR-12 | Ban User | ระงับบัญชีผู้ใช้งาน | Admin | 4.2.2 |
| FR-13 | Personalized Feed | ปรับลำดับเนื้อหาในฟีดตาม hashtag และหัวข้อที่ผู้ใช้ติดตาม/มีปฏิสัมพันธ์ | User | 4.3.1 |

---

## 4. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-1 | Performance | Home Feed ใช้ cursor-based pagination (ไม่ใช้ large `OFFSET`) เพื่อรองรับ Infinite Scroll โดยไม่หน่วง |
| NFR-2 | Security | D1 (SQLite) ไม่มี Row Level Security ในตัวแบบ Postgres — enforce สิทธิ์ที่ชั้น API แทน: middleware อ่านเจ้าของ session จาก D1, mutation ไม่เชื่อ `user_id` จาก client และ admin API ตรวจ `profiles.role` จาก D1 ทุก request |
| NFR-3 | Data Integrity | Tier labels เป็นข้อมูลที่กำหนดเองได้จาก `templates.tiers` (JSON) — คะแนนของแต่ละ ranking ถูก freeze ณ เวลาสร้างผ่านตาราง `ranking_item_scores` (จับ `tier_index` + `score` ไว้) เพื่อให้ Community Average ย้อนหลังตามช่วงเวลาได้ถูกต้องแม้ template จะถูกแก้ไข tier ทีหลัง |
| NFR-4 | Usability | Responsive layout ให้ตรงกับ wireframe ที่ออกแบบใน Google Stitch ทั้ง desktop และ mobile web |
| NFR-5 | Scalability | Query สำหรับ trending/personalized feed ออกแบบให้ปรับเป็น materialized view ได้ภายหลังหากจำนวนผู้ใช้เพิ่มขึ้นมาก |
| NFR-6 | Reliability | Session handling ใช้ opaque token อายุ 7 วันใน cookie `HttpOnly; SameSite=Lax`; D1 เก็บเฉพาะ SHA-256 digest ใน `auth_sessions` และ `/api/_middleware.js` โหลด profile เจ้าของ session ก่อนส่งต่อ request การ logout/password reset ลบ session ฝั่ง server |

---

## 5. System Architecture

### 5.1 Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Client (Browser)"]
        UI["React SPA<br/>Tailwind CSS"]
    end

    subgraph CF["Cloudflare"]
        FN["Pages Functions<br/>(functions/api/*)"]
        DB[("D1 — SQLite")]
        R2["R2 Storage<br/>(avatar / item images)"]
    end

    subgraph FB["Firebase"]
        FBAuth["Firebase Auth<br/>(Google Sign-In only)"]
    end

    UI -->|"fetch: POST /api/auth"| FN
    UI -->|"fetch: /api/rankings, /api/templates, /api/votes, /api/comments, ..."| FN
    FN -->|"db.prepare(sql).bind(...)"| DB
    UI -->|"signInWithPopup"| FBAuth
    FBAuth -.->|"google_sync payload"| FN
    UI -->|"POST /api/upload"| FN
    FN -->|"env.STORAGE.put()"| R2
```

ระบบมี custom backend server แยกจริง — เขียนเป็น Cloudflare Pages Functions (Workers runtime, ไม่ใช่ Node.js) แทนที่จะเป็น BaaS ตรงๆ ตามแผนตั้งต้น (ดู Section 9 ข้อ 1) React เรียก REST endpoint ของตัวเองผ่าน `fetch`, ไม่มี library SDK คั่นกลางแบบ `supabase-js` ความปลอดภัยของข้อมูลต้องอยู่ที่ชั้น API (`functions/api/*` เช็คสิทธิ์เอง) เพราะ D1 ไม่มี RLS ให้ใช้เหมือน Postgres ของ Supabase

### 5.2 Component Breakdown

| Module | หน้าที่ | Screens ที่เกี่ยวข้อง |
|---|---|---|
| `auth/` | สมัคร/ล็อกอิน (email+password ผ่าน `functions/api/auth.js`) / Google Sign-In ผ่าน Firebase | Login |
| `feed/` | ranking cards, infinite scroll, live counters และ Community Pulse | Home (Trending/For You/Following), Discover |
| `tier/`, `pages/Create.jsx`, `pages/RankTierList.jsx` | ฟอร์มสร้างและ Ranking Canvas | Create Tier List, Rank Template |
| `discover/`, `template/`, `topic/` | เลือก/ค้นหา template และ hashtag | Discover, catalogs, saved topics |
| `post/`, `template/` | รายละเอียด Ranking, Template และ Community Average | Post/Template/Community detail |
| `user/`, `pages/Profile.jsx` | identity header, badges, rankings, duels และ saved topics ของเจ้าของบัญชี | Profile, Edit Profile modal |
| `admin/` | Protected route จัดการเนื้อหา/ผู้ใช้ | (ไม่มี wireframe แนบ — ดู Section 9) |

### 5.3 Technology Stack

| Layer | เทคโนโลยี |
|---|---|
| Frontend | React 19 + Vite, React Router v7 |
| UI Framework | Tailwind CSS 4 |
| Backend | Cloudflare Pages Functions (`functions/api/`), Workers runtime |
| Database | Cloudflare D1 (SQLite) |
| Storage | Cloudflare R2 (อัปโหลดผ่าน `/api/upload`) |
| Auth | Custom email/password (D1) + Google Sign-In via Firebase Auth |
| Transactional Email | Brevo API สำหรับ forgot/reset password เมื่อ runtime binding ถูกตั้งค่า |
| UX/UI Design | Google Stitch |

---

## 6. Data Design

### 6.1 Entity-Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--o{ FOLLOWS : "follows (both directions)"
    PROFILES ||--o{ TEMPLATES : creates
    PROFILES ||--o{ RANKINGS : creates
    PROFILES ||--o{ VOTES : gives
    PROFILES ||--o{ COMMENTS : writes
    PROFILES ||--o{ TEMPLATE_VIEWS : views
    PROFILES ||--o{ TEMPLATE_REACTIONS : reacts
    PROFILES ||--o{ TEMPLATE_COMMENTS : writes
    PROFILES ||--o{ REPORTS : files
    TEMPLATES ||--o{ TEMPLATE_ITEMS : "defines pool (tier/position)"
    ITEMS ||--o{ TEMPLATE_ITEMS : "included in"
    ITEMS ||--o{ RANKING_ITEMS : "placed as"
    TEMPLATES ||--o{ RANKINGS : "used by"
    RANKINGS ||--o{ RANKING_ITEMS : contains
    RANKINGS ||--o{ VOTES : receives
    RANKINGS ||--o{ COMMENTS : receives
    RANKINGS ||--o{ RANKING_ITEM_SCORES : contributes
    TEMPLATES ||--o{ RANKING_ITEM_SCORES : aggregates
    TEMPLATES ||--o{ TEMPLATE_VIEWS : recorded
    TEMPLATES ||--o{ TEMPLATE_REACTIONS : liked
    TEMPLATES ||--o{ TEMPLATE_COMMENTS : discussed
    TEMPLATES ||--o{ REPORTS : "reported (report)"
    RANKINGS ||--o{ REPORTS : "reported (post)"

    PROFILES {
        text id PK
        string username
        string email UQ
        string password "hashed (custom auth)"
        string bio
        string avatar_url
        string university
        string faculty
        string major
        string year
        string role "user | admin"
        datetime created_at
    }
    FOLLOWS {
        text follower_id PK "FK profiles.id"
        text following_id PK "FK profiles.id"
        datetime created_at
    }
    TEMPLATES {
        text id PK
        text creator_id FK
        string title
        string description
        string hashtags
        text tiers "JSON: [{label,color}]"
        int use_count "legacy seed only"
        int view_count "mirror of template_views"
        datetime created_at
    }
    TEMPLATE_ITEMS {
        text id PK
        text template_id FK
        text item_id
        string tier
        int position
    }
    ITEMS {
        text id PK
        string name
        string image_url
    }
    RANKINGS {
        text id PK
        text user_id FK
        text template_id
        string title
        string description
        string hashtags
        int likes_count
        int dislikes_count
        int comments_count
        datetime created_at
    }
    RANKING_ITEMS {
        text id PK
        text ranking_id FK
        text item_id
        string tier
        int position "item order index"
    }
    VOTES {
        text id PK
        text ranking_id FK
        text user_id FK
        string vote_type "like|dislike (CHECK)"
        datetime created_at
    }
    COMMENTS {
        text id PK
        text ranking_id FK
        text user_id FK
        string content
        datetime created_at
    }
    TEMPLATE_VIEWS {
        text template_id PK "FK templates.id"
        text user_id PK "FK profiles.id"
        datetime created_at
    }
    RANKING_ITEM_SCORES {
        text id PK
        text ranking_id FK
        text template_id
        text item_id
        int tier_index "frozen at publish"
        int score "frozen at publish"
        datetime created_at
    }
    TEMPLATE_REACTIONS {
        text id PK
        text template_id FK
        text user_id FK
        string vote_type "like|dislike (CHECK)"
        datetime created_at
    }
    TEMPLATE_COMMENTS {
        text id PK
        text template_id FK
        text user_id FK
        string content
        datetime created_at
    }
    REPORTS {
        text id PK
        text template_id FK
        text ranking_id FK
        text reporter_id FK
        string reason
        string status "pending|resolved|dismissed"
        datetime created_at
    }
```

### 6.2 Table Descriptions
- **profiles** — ตารางผู้ใช้หลักของระบบเอง (ไม่ได้ต่อยอดจาก Supabase `auth.users` อีกต่อไป) รหัสผ่านใหม่เก็บเป็น salted PBKDF2-SHA-256 ผ่าน Workers Web Crypto; legacy SHA-256 hash จะ upgrade หลัง login สำเร็จ คอลัมน์ `role` (`user`/`admin`) ใช้แยกสิทธิ์ฝั่ง backend ตาม FR-11–13; ส่วน `university/faculty/major/year/bio` เป็นข้อมูลโปรไฟล์เสริม
- **auth_sessions / auth_attempts / auth_identities** — เก็บ digest ของ opaque session token พร้อม expiry, rate-limit counters ของ auth และการผูก Firebase Google identity ตามลำดับ; raw session token อยู่เฉพาะใน HttpOnly cookie
- **password_resets** — เก็บ digest ของรหัสยืนยัน 6 หลักที่ผูกกับ email อายุ 10 นาที; verify_reset_code แลกเป็น reset grant แบบ atomic โดยไม่ขยาย expiry เดิม รหัส/grant ใช้ได้ครั้งเดียว และการตั้งรหัสผ่านใหม่สำเร็จจะลบ reset records กับ sessions เดิมของ user
- **follows** — ตารางติดตาม แบบ composite PK `(follower_id, following_id)` กันซ้ำ; มี index ทั้งสองทิศทาง (`idx_follows_follower`, `idx_follows_following`) สำหรับหน้าโปรไฟล์/นับ follower
- **templates** — item pool ต้นแบบ; `tiers` เป็น JSON เก็บชุด `{label, color}` ของแต่ละ Template (กำหนดเองได้ รวมภาษาไทย — ไม่ใช่ค่าคงที่ S/A/B/C/D); `hashtags` เป็น CSV; `use_count`/`view_count` ถูก **ไม่ใช่เลขที่เชื่อถือได้** — ตอนอ่านโค้ดจะคำนวณ `live_uses`/`live_views` ใหม่ด้วย `COUNT(*)` จาก `rankings`/`template_views` (ดู `functions/api/templates.js`)
- **template_items** — bridge table ระหว่าง `templates` กับ `items` กลาง พร้อม `tier`/`position` กำกับว่า item นั้นอยู่แถวไหนใน pool เริ่มต้นของ template (ต่างจากดราฟต์แรกที่ให้ `template_items.label`/`image_url` ของตัวเอง) — item ตัวเดียวกันใช้ซ้ำข้าม template ได้โดยไม่ต้อง insert ซ้ำใน `items`
- **items** — item กลางของทั้งระบบ ทั้ง `template_items` และ `ranking_items` อ้างอิงมาที่นี่ (แก้/ลบไม่ได้ผ่าน template เพราะ item ถูกแชร์ — ดู §6.3 ข้อ Remix)
- **rankings** — การจัดอันดับหนึ่งครั้งของ user หนึ่งคนผูก `template_id` (กด Use Template มาจัด) หรือ `template_id NULL` (โพสต์อิสระ); `likes_count/dislikes_count/comments_count` เป็นตัวเลข denormalize ที่ vote/comment API อัปเดตให้ (ทำให้ feed ไม่ต้อง join นับทุกครั้ง); `rankings.template_id` ไม่มี FK constraint ใน schema (หย่อนกว่า `user_id` ที่มี FK ตอน delete cascade) — เป็นจุดที่เปิดไว้ใน §9 ข้อ 7
- **ranking_items** — mapping ว่า item ถูกจัดไว้ tier ไหน (`tier` = ชื่อ tier ตามที่ template กำหนด) และ `position` สำหรับลำดับการแสดงผลภายใน tier; มี FK กับ `rankings` เท่านั้น (`item_id` ไม่มี FK — item แชร์ข้ามกัน)
- **votes / comments** — engagement ของ **ranking** (โพสต์ในฟีด); `votes.vote_type` บังคับ `like`/`dislike` ผ่าน `CHECK` + `UNIQUE(ranking_id, user_id)` กันโหวตซ้ำ; `comments` ผูกกับ `rankings` เช่นกัน
- **template_views** — นับ view ของ template แบบ dedup ต่อ user ด้วย composite PK `(template_id, user_id)` (ดูครั้งแรกต่อ user ต่อ template เท่านั้น); จำนวนรวม = `COUNT(*)` 
- **ranking_item_scores** — freeze คะแนนราย item ณ เวลาสร้าง ranking (`tier_index` + `score`) เพื่อให้ Community Average คำนวณย้อนหลังตามช่วงเวลา popularity ถูกต้องแม้เทมเพลตจะเปลี่ยนจำนวน tier ทีหลัง; มี index `(template_id, created_at)` สำหรับ query ช่วงเวลา
- **template_reactions / template_comments** — like/dislike/คอมเมนต์ของ **Community Average (ผูก template_id ตรง ๆ ไม่ใช่ ranking เดียว)**; `template_reactions` บังคับ `vote_type` + `UNIQUE(template_id, user_id)`
- **reports** — รายงานผู้ใช้ต่อ template หรือโพสต์เข้าหลังบ้าน ตาม FR-12/13; `status` `pending`/`resolved`/`dismissed`; ถ้า `ranking_id` ถูกตั้ง ให้รายงานโพสต์ ถ้าเป็น `template_id` ให้รายงาน template (อย่างน้อยตัวใดตัวหนึ่ง)

### 6.3 Business Rule Constraints
- **Tier labels มาจาก data ไม่ใช่ค่าคงที่**: `ranking_items.tier` เก็บชื่อ tier ตามที่ผู้สร้าง template กำหนดเอง (รวมชื่อไทย) — ไม่มี `CHECK` constraint เพราะชุดค่าเปิดกว้าง; ความถูกต้องของคะแนนอยู่ที่ freeze ลง `ranking_item_scores` (จับ `tier_index` + `score`) ณ เวลา publish แล้ว (NFR-3)
- **Remix ห้ามแก้ item pool ที่มีอยู่**: item ใน `template_items` แก้/ลบ/ย้ายออกจาก template เดิมไม่ได้ เพิ่มได้เฉพาะ item ใหม่ (Section 9 ข้อ 2) — enforce ทั้ง frontend และ API: `functions/api/rankings.js` รวม template/ranking/items/scores/counter ที่เกี่ยวข้องกับการ publish หนึ่งครั้งไว้ใน transaction เดียวผ่าน `db.batch()`
- **อ่านเลข live แทนคอลัมน์ frozen**: `templates.use_count`/`view_count` เป็นค่า seed/legacy ที่ drift ตามเวลา — การเรียงฟีดและรายการ admin ใช้ `COUNT(*)` จาก `rankings` / `template_views` คำนวณใหม่ (`live_uses`/`live_views` ใน `functions/api/templates.js`); เขียน `view_count` เป็น mirror ที่ refresh จาก count จริงหลังบันทึก view
- **โหวตกันซ้ำ**: `votes` มี `UNIQUE(ranking_id, user_id)` + `CHECK(vote_type IN ('like', 'dislike'))` — โหวต type เดิมซ้ำ = API ทำ UPDATE (เปลี่ยนใจ/ยกเลิก) ไม่ใช่แทรกแถวซ้ำ
- **โหวตของ Community Average กันซ้ำ**: `template_reactions` บังคับ `UNIQUE(template_id, user_id)` + `CHECK` เหมือนกัน (คนละตารางกับ `votes` เพราะผูก template ไม่ใช่ ranking)
- **ลบ template ต้องเก็บกวาด descendant**: FK `ON DELETE CASCADE` จัดการ `template_items/template_views/template_reactions/template_comments` ให้อัตโนมัติ แต่ `rankings` (และลูกของมัน) อ้างอิงแค่ text id ไม่มี FK — admin delete ใน `functions/api/admin/templates.js` จึงใช้ `db.batch([DELETE FROM rankings ..., DELETE FROM templates ...])` ป้องกัน orphan

---

## 7. Interface Design

### 7.1 Screen Inventory
อ้างอิงจาก wireframe ใน `proposal.pdf` (หน้า 8–16):

| Screen | Purpose | Key Elements |
|---|---|---|
| Login | เข้าสู่ระบบ/สมัครสมาชิก | Email/Password field, "Continue with Google", link ไปหน้าสมัคร |
| Home Feed | ฟีดหลักแยก Trending / For You / Following | Card ต่อ ranking: avatar, username, hashtags, tier rows ที่ใช้ label/color จากข้อมูล, like/comment count, ปุ่มจัดอันดับจาก template |
| Create Tier List | สร้าง Template + Ranking แบบ Tier List | ฟอร์ม (Template Name, Category, Description), Quick Add Items (textarea + Generate Cards), Ranking Canvas แถวสีตาม Tier, Unranked Items Pool |
| Ranking Detail | ดู/แก้ไข ranking หนึ่งรายการ | ชื่อ ranking (แก้ได้), Save Ranking, Share, ปุ่ม Shuffle Items / Sort A-Z |
| Discover | เลือกหัวข้อผ่าน Popular / New / Active หรือค้นหา/รายการบันทึก | Community Pulse แบบย่อ, hashtag interests และการ์ด 1:1 สูงสุด 4 คอลัมน์ พร้อมผู้จัด จำนวนการจัดอันดับ ปุ่มจัดอันดับ บันทึก และแชร์ |
| Community Rankings (จาก Discover) | ดูภาพรวมผลโหวตของชุมชนต่อ Template | Sort dropdown (เช่น Most Liked), toggle "Community Average" |
| Profile | ดูผลงานและข้อมูลของเจ้าของโปรไฟล์ | identity header แนวนอน, followers/following/likes, University/Faculty/Major/Admission Year และวันเข้าร่วมเต็ม, Rankings/Pinned/Duels และ Saved เฉพาะเจ้าของ, grid 1/2/3/4 คอลัมน์และ pagination ครั้งละ 50 |
| Edit Profile (modal) | แก้ไขข้อมูลส่วนตัว | Username, Bio, Avatar, ข้อมูลคณะ/สาขา/ปีเข้า และ Save Changes |

### 7.2 Key UI Components
- **Ranking Canvas** — reusable component ใช้ทั้งตอนสร้างและตอน remix, รับ prop เป็น tier labels (ค่าเริ่มต้น S/A/B/C/D หรือที่ Template กำหนด) และ item list
- **Tier Color Convention** — สีของ tier มาจาก field `color` ของ tier นั้น ๆ เอง (ค่าเริ่มต้น S=แดง, A=ส้ม, B=เหลือง, C=เขียว, D=ฟ้า) เก็บเป็นสไตล์ `bg-[#hex]` แล้ว apply เป็น inline style — badge ทุกจุดเรนเดอร์ผ่าน component `<TierLabel>` เดียวกันทั้งหมด (ดู docs/plans/tier-list-ui-fix-plan.md)
- **Quick Add Items** — text parser ที่รับ comma-separated string แล้ว generate เป็น item card อัตโนมัติ (ตรงกับ FR-6)

---

## 8. Use Cases & Key Flows

### 8.1 Actor / Use Case Summary
ดู Use Case Diagram ต้นฉบับใน `proposal.pdf` หน้า 6–7 ประกอบ

| Actor | Use Cases |
|---|---|
| Guest | View Home Feed & Trends, Register |
| User | ทุกอย่างที่ Guest ทำได้ + Login, Manage Profile, Create Tier List, Remix, Like/Comment/Share, View Statistics |
| Admin | Login to Backend, Review Overview Data, Edit/Delete Inappropriate Ranking, Delete Rule-breaking Comments, Ban User |

### 8.2 Sequence Diagram: Create Tier List

```mermaid
sequenceDiagram
    actor U as User
    participant FE as React Frontend
    participant FN as Cloudflare Functions
    participant D1 as Cloudflare D1

    U->>FE: เปิดหน้า "Create Tier List"
    FE->>U: แสดงฟอร์ม (name, hashtags, description, mode)
    U->>FE: กรอก Quick Add Items (comma-separated)
    FE->>FE: parse text เป็น item cards
    U->>FE: ลาก item ลง tier S/A/B/C/D
    U->>FE: กด "Publish List"
    FE->>FN: POST /api/rankings { payload, template, items } + session cookie
    FN->>D1: db.batch: template + template_items + ranking + ranking_items + frozen scores
    D1-->>FN: commit ทุก statement หรือ rollback ทั้ง operation
    FN-->>FE: { success, data: { id, template_id, ... } }
    FE->>U: redirect ไป Home feed, แสดง post ใหม่
```

### 8.3 Sequence Diagram: Remix Template ("Use Template")

```mermaid
sequenceDiagram
    actor U as User
    participant FE as React Frontend
    participant FN as Cloudflare Functions
    participant D1 as Cloudflare D1

    U->>FE: กด "Use Template" จาก Home/Discover/Post
    FE->>FN: GET /api/templates?id=template_id
    FN->>D1: SELECT templates + template_items JOIN items
    D1-->>FN: template data + item pool
    FN-->>FE: template data + items
    FE->>U: แสดง Ranking Canvas (item pool fix, ห้ามลบของเดิม)
    U->>FE: จัด item ลง tier (เพิ่ม item ใหม่ได้)
    alt มี item ใหม่
        FE->>FN: item ใหม่ส่งไปพร้อม payload ตอน publish
    end
    U->>FE: กด "Save Ranking"
    FE->>FN: POST /api/rankings { payload: { template_id }, items } + session cookie
    FN->>D1: db.batch: ranking + item ใหม่ + template_items + ranking_items + frozen scores + use_count
    D1-->>FN: commit ทุก statement หรือ rollback ทั้ง operation
    FN-->>FE: { success, data: { id, template_id, ... } }
    FE->>U: แสดง ranking ที่เพิ่ง publish
```

---

## 9. Design Decisions & Open Assumptions

Proposal ไม่ได้ลงรายละเอียดระดับ implementation ไว้ทั้งหมด ส่วนนี้สรุปจุดที่เอกสารนี้ "ตัดสินใจแทน" และควรให้ทีมยืนยันก่อนเริ่ม implement จริง:

1. **[เดิม] BaaS ไม่มี custom backend** — decision นี้ล้าสมัยแล้ว ทีมเปลี่ยนมาเขียน custom backend เองเป็น Cloudflare Pages Functions (`functions/api/`) บน D1 แทน BaaS ตรงๆ ตาม Supabase; เหตุผลไม่ได้บันทึกไว้ในเอกสาร แต่ผลคือได้ควบคุม business logic เต็มที่และไม่ผูกกับ RLS policy ของผู้ให้บริการรายเดียว
2. **Remix เพิ่ม item เข้า shared pool** — item ใหม่ที่เพิ่มระหว่าง remix ถูก insert เข้า `items` (item กลาง) แล้วผูกเพิ่มใน `template_items` ของ template เดิม (ไม่ใช่แยกเฉพาะ ranking ของคนนั้น) เพื่อให้คน remix คนถัดไปเห็น item ครบและสถิติสะสมถูกต้อง — ของเดิมใน `items` ไม่ถูกแก้ ลบ หรือย้ายออกจาก template เดิม แก้ได้แค่ "เพิ่ม"
3. **Personalized feed แบบ query-time** — ใช้ hashtags และ topic follows แทน category; candidate pool/cache และดัชนีช่วยจำกัด reads โดยไม่ทำ query หมวดหมู่เดิม ดู `functions/lib/home-feed.js` และ `docs/performance/home-feed-quota-2026-09-28.md` สำหรับ implementation/ผลวัดตามเวอร์ชัน (NFR-5)
4. **Admin เป็น protected route ใน SPA เดียวกัน** — ✅ implement แล้ว ไม่ใช่แอปแยก ใช้ role-based guard ผ่าน `profiles.role` (มีจริงแล้วใน `schema.sql`) — ทุก `functions/api/admin/*` handler ตรวจ role จาก DB ผ่าน `_check.js` ทุก request (ผู้ใช้ปกติได้ 403)
5. **ตัดโหมด Top 10 ออกจาก Scope** — ทีมตัดสินใจตัดโหมด Top 10 ออก เพื่อโฟกัสที่การจัดอันดับ Tier List แบบยืดหยุ่น (Custom Tiers) และการวิเคราะห์ Community Average ได้อย่างสมบูรณ์และชัดเจนที่สุด
6. **Template / Community Average — ✅ implement แล้ว** (เดิม §9 ข้อนี้เขียนตอนยังเป็น mock data):
   - `schema.sql` มีตาราง `templates`, `template_items`, `template_views`, `ranking_item_scores`, `template_reactions`, `template_comments` ครบ (ดู §6)
   - `functions/api/templates.js` รองรับ `GET /api/templates?id=` (template + item pool + community average ตามช่วง popularity ผ่าน `days`/`from`/`to`) และ `POST` สำหรับนับ view แบบ dedup ต่อ authenticated user ผ่าน `template_views`; การสร้าง template แรกเกิดพร้อม ranking ผ่าน `POST /api/rankings`
   - ปุ่ม "Use Template" / "View Community Average" ใน sidebar เชื่อมกับหน้า `TemplateDetailPage.jsx` / `CommunityAveragePage.jsx` จริงแล้ว (ไม่ได้ค้างบน mock)
   - "Community Average" คำนวณจาก `ranking_item_scores` (คะแนน freeze ตอน publish) แสดง tier ที่ถูกเลือกบ่อยที่สุดต่อ item พร้อมตัวกรองช่วงเวลา
7. **FK บน `rankings.template_id`** — `rankings.template_id` อ้างอิง templates ด้วย text id แต่ไม่มี FK constraint (ลบ template จึงต้องไล่ลบ ranking เอง — ทำแล้วใน admin delete ผ่าน `db.batch` ป้องกัน orphan)

---

## Appendix A: Project Timeline

| Month | Week | Milestone |
|---|---|---|
| June | 1 | ปรึกษาอาจารย์ที่ปรึกษาเรื่องหัวข้อ |
| June | 2–3 | ศึกษาหาข้อมูล |
| June | 4 | คุยกับอาจารย์เรื่องฟีเจอร์ที่จะทำ |
| July | 1 | ออกแบบ UX/UI และฐานข้อมูล |
| July | 2–3 | เริ่มพัฒนา Frontend |
| July | 4 | ปรับปรุง UI และทดสอบเบื้องต้น |
| August | 1 | เริ่มพัฒนา Backend |
| August | 2 | พัฒนาระบบจัดการข้อมูล |
| August | 3 | Backend สมบูรณ์ |
| August | 4 | เริ่มทำรูปเล่มโครงการ |
| September | 1–2 | ปรับปรุงตามข้อเสนอแนะ |
| September | 3 | ทดสอบระบบโดยรวม |
| September | 4 | จัดทำรายงานฉบับสมบูรณ์ |

## Appendix B: References
- Project Proposal: `proposal.pdf`
- UI/UX Mockup (Google Stitch): `https://stitch.withgoogle.com/projects/2992567517623773020`
