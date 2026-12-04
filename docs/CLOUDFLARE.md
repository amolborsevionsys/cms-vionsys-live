# Deploying the CMS to Cloudflare

The CMS runs as one Cloudflare Worker (`vionsys-cms`), built from this Next.js app with
[OpenNext](https://opennext.js.org/cloudflare). It has no database or storage of its own: every page
is rendered per request from the backend API, so the Worker needs no R2, D1, KV or Durable Objects.

| File | Purpose |
|---|---|
| `wrangler.jsonc` | Worker name, plain settings (`vars`) |
| `open-next.config.ts` | OpenNext settings (prerendered pages served from static assets) |
| `cloudflare-env.d.ts` | Types for the Worker's env, generated with `npm run cf-typegen` after changing `wrangler.jsonc` |
| `.dev.vars` | Local only (`NEXTJS_ENV=development`), not committed |

## Settings

- **Plain settings** are in `wrangler.jsonc` → `vars`: `BACKEND_API_URL`, `VIONSYS_FRONTEND_BASE_URL`,
  `FRONTEND_REVALIDATE_URL` (comma-separated list of website webhooks). Add `CMS_BASE_URL` once the CMS
  has its own domain.
- **Secret**: `FRONTEND_REVALIDATE_SECRET` (same value as the website's). Set it with
  `npx wrangler secret put FRONTEND_REVALIDATE_SECRET`.

**Important: `.env` files end up in the Worker.** At build time OpenNext copies every value from
`.env`, `.env.production` and `.env.local` into the Worker bundle. Before deploying from your machine,
make sure those files hold only what the CMS reads (`BACKEND_API_URL`, `VIONSYS_FRONTEND_BASE_URL`,
`CMS_BASE_URL`, `FRONTEND_REVALIDATE_URL`, `FRONTEND_REVALIDATE_SECRET`): no database URLs, AWS keys,
JWT or Gemini keys. Builds from Git (option B) do not see your local `.env`.

## Option A: deploy from your machine

```bash
npx wrangler login                                   # once
npx wrangler secret put FRONTEND_REVALIDATE_SECRET   # once; creates the Worker if it does not exist
npm run deploy                                       # build + deploy
```

`npm run preview` builds and runs the Worker locally (http://localhost:8787) against the real backend.

## Option B: connect the Git repository in the Cloudflare dashboard

Workers & Pages → Create → Import a repository → pick this repository and branch, then:

| Field | Value |
|---|---|
| Project name | `vionsys-cms` (must match `name` in `wrangler.jsonc`) |
| Build command | `npx opennextjs-cloudflare build` |
| Deploy command | `npx opennextjs-cloudflare deploy` |
| Root directory | `/` |

After the first build, add `FRONTEND_REVALIDATE_SECRET` under the Worker's Settings → Variables and
Secrets (type: Secret).

## After the first deploy

- The CMS is at `https://vionsys-cms.<your-subdomain>.workers.dev`. To use `cms.vionsys.com`, add it
  under the Worker's Settings → Domains & Routes, then set `CMS_BASE_URL` in `vars`.
- Sign-in cookies are set by the CMS on its own domain, so login works on `workers.dev` and on a custom
  domain alike.
