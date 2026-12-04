# Vionsys CMS frontend: environment and setup

This app is **frontend only**. It has no database, no S3 access and no secrets of its own. Every read
and write goes through the Vionsys backend API (`cms-vionsys`, Express + MongoDB), which also handles
login, roles, media storage and validation.

```
Browser ─► CMS (Next.js) ─► /api/cms/* route handlers ─► backend API (BACKEND_API_URL)
                 └─ server-rendered pages ──────────────►
```

The browser never talks to the backend directly. After login, the backend's access and refresh tokens
are kept in httpOnly cookies on the CMS domain; `src/proxy.ts` renews the access token shortly before
it expires.

## Variables

| Variable | Required | Purpose |
|---|---|---|
| `BACKEND_API_URL` | yes | Backend API base including `/api/v1`. Local: `http://localhost:5000/api/v1`. Production: the backend's Vercel URL or `https://api.vionsys.com/api/v1` |
| `VIONSYS_FRONTEND_BASE_URL` | | The website, for "View on vionsys.com" links. Default `https://www.vionsys.com` |
| `CMS_BASE_URL` | | This CMS's own URL. Default `https://cms.vionsys.com` |

Variables from the old full-stack CMS (`DATABASE_URL`, `JWT_SECRET`, `REGION`, `BUCKET`,
`ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `FRONTEND_REVALIDATE_*`, `GEMINI_*`) are no longer read.
Remove them from `.env` and from the Vercel project. If any of those values were ever shared or committed,
rotate them.

## Running locally

1. Start the backend API (`cms-vionsys`, `npm run dev`, port 5000) with a database that has a user.
   Create the first admin there with `npm run seed:admin`.
2. In this folder: `npm install`, set `BACKEND_API_URL` in `.env`, then `npm run dev`.
3. Open `http://localhost:3001` and sign in with a backend account.

The backend must allow this origin only for its own browser calls; the CMS calls the backend from its
server, so the backend's `CORS_ORIGIN` does not need the CMS address.

## Vercel deployment

Deploy this frontend as its **own Vercel project**. Keep the old full-stack CMS deployment running until
the website reads blogs, case studies, redirects and the sitemap from the backend API instead of the
old CMS (`CMS_API_URL` on the website): this app no longer serves `/api/v1/public/*`.

| Setting | Value |
|---|---|
| Root Directory | empty (the folder with `package.json` and `src/app/`) |
| Build command | `npm run build` |
| Environment variables | `BACKEND_API_URL` (Production and Preview) |

The login session relies on cookies set by this app on its own domain, so it works on `*.vercel.app`
as well as on a custom domain.

## What is wired to the backend

| Area | Status |
|---|---|
| Login, logout, session renewal | Backend `/auth/*` |
| Dashboard | Built from `/blogs` and `/case-studies`; recent activity from `/activity-logs` |
| Blog posts: list, create, edit, delete, preview page | Backend `/blogs` |
| Case studies: list, create, edit (canvas: drag, resize, undo/redo), delete, preview page | Backend `/case-studies` (layout saved as `layout`, version 2) |
| Media library: list, upload, delete; images in the editor | Backend `/media` (permanent URLs once the backend has `AWS_S3_PUBLIC_BUCKET`) |
| Users (read-only list, admins) | Backend `/users` |
| Sitemap view | Built from `/blogs` and `/case-studies` |

## Not available yet (needs backend endpoints or fields)

Each of these pages or actions shows a notice, or answers `501 NOT_AVAILABLE`:

- **Case-study layout and template** until the backend branch `feat/case-study-canvas` (adds `layout`
  and `templateId` to case studies and the public API) is deployed. Before that, the canvas works but a
  saved case study reopens with the classic template. The canvas format is described in
  `src/features/case-studies/layout/canvas.ts`.
- **Categories and tags** management (`/categories`); blog posts use the fixed list in `config/taxonomy.ts`
- **Redirects** management (`/redirects`); slug changes already create redirects automatically
- **API keys** (`/api-keys`)
- **Previews on vionsys.com** for drafts (preview tokens)
- **Version history** for posts
- **AI assistant, document import, source files** (blogs and case studies)
- **Media folders, alt text and captions**
- Blog fields the API does not store yet: canonical URL, Open Graph title/description/image,
  AEO "people also ask", semantic summary, stats sources, author credibility, reviewed by, and custom
  JSON-LD. The editor still shows them, but they are not saved.
- Case-study fields the API does not store yet: Open Graph description and image, AEO "people also
  ask" and stats sources.

## Switching the website to the backend

The backend's public case-study endpoints (`/public/case-studies`) require the shared key in
`x-vionsys-cms-key`, the header the website already sends with its `CMS_API_KEY`. When the website's
`CMS_API_URL` moves to the backend, its `CMS_API_KEY` must equal the backend's `SITE_API_KEY`.
