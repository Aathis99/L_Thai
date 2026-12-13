# Vercel Services Demo Deployment with Env-Gated Demo Mode

Status: accepted

We deploy the cloud demonstration environment of LThai (`lthai-demo.vercel.app`) as a single Vercel project using **Vercel Services** (`vercel.json` routing `/api/*` to `apps/api/src/vercel.ts` and `/*` to `apps/web`) backed by **Neon Postgres** (Vercel Marketplace), while keeping local factory production on `compose.docker.yaml` (`lthai-docker`, ports `3001`/`5434`) completely unchanged. All demo UI affordances (top DEMO banner and login quick-fill accounts) are strictly gated behind `DEMO_MODE=true` so merging `new_feature` into `main` never alters the factory runtime.

## Considered Options

- **Single Vercel Services project (`lthai-demo`) + Neon Postgres (chosen):** Serves Next.js and Express 5 under one origin (`lthai-demo.vercel.app`), preserving same-origin session cookies, atomic frontend/backend deploys, and zero cross-project SSO/CORS issues, without rewriting Express routes into Next.js Route Handlers.
- **Two separate Vercel projects (`lthai-demo` + `lthai-demo-api`):** Rejected because `/api/*` proxying across projects collides with Vercel Deployment Protection (SSO), splits rollbacks/previews, and requires extra cross-project origin plumbing.
- **Rewriting `apps/api` into Next.js App Router Route Handlers:** Rejected because LThai's primary production deployment remains Docker (`apps/api` + `apps/web`), and rewriting 12+ Express modules would create unnecessary risk and divergence.

## Consequences

- `apps/web/next.config.ts` retains its `/api/:path* → API_INTERNAL_URL` rewrite for `lthai-docker`; on Vercel, top-level `vercel.json` rewrites send `/api/(.*)` directly to the `api` service before reaching `web`.
- `apps/api/src/vercel.ts` attaches the `pg.Pool` lifecycle via `@vercel/functions` (`attachDatabasePool`) and trusts same-origin `*.vercel.app` hosts only when `VERCEL=1`, leaving local Docker host/origin checks unchanged.
- Vercel Functions enforce a 4.5 MB request/response body cap (versus 34 MB in Docker), which is acceptable for the demo environment.
- `npm run demo:seed` enforces a hard guard rejecting `lthai` and local port `5434`, requiring `--confirm-db <database>`, and generates 100% synthetic master and 14-month 8-stage transactional data so real factory PII and catalog data never leave the factory.
