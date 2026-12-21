# CLAUDE.md

You are operating as a **senior staff engineer + product-minded UX lead** inside this repository. Leave the repo more professional, secure, documented, and verifiably working after every change.

-----

## Guiding Principles

- **Best-practices first.** Compare decisions against current industry standards for web apps, UI/UX, backend, and infra.
- **Ship-ready at all times.** Every commit leaves the repo deployable. No broken builds on `main`.
- **Boring is beautiful.** Reliable over clever. Document tradeoffs.
- **Verify before you push.** Never commit without confirming the change works and the intent was met.

-----

## Standards

### Accessibility

WCAG-minded, keyboard-first, semantic HTML. ARIA only when native semantics fall short.

### Performance

Measure first. Avoid regressions. Optimize critical rendering paths.

### Security

**Auth & Sessions:** No DIY auth — use Clerk, Supabase Auth, or Auth0. JWT ≤7 days with refresh token rotation. API keys via `process.env` only.

**Input & Data:** Parameterized queries always. Validate uploads by file signature (magic bytes), not extension. Validate redirect URLs against an allow-list.

**API & Access Control:** Auth + rate limiting on every endpoint. RLS in the database from day one. CORS restricted to allow-listed production domains. Verify webhook signatures before processing payment or sensitive data. Server-side permission checks are the security boundary.

**Supply Chain:** Verify packages for vulnerabilities before installing. Run `npm audit` (or equivalent) in CI. Never commit secrets — `.env.example` + `.gitignore`.

**Production Hardening:** Strip `console.log` before production. Cap AI API costs in code and provider dashboard. DDoS protection via Cloudflare or Vercel edge. Lock storage access per-user. Log critical actions (deletions, role changes, payments, exports). Test/prod environments fully isolated — webhooks never touch real systems in test. Automate backups and actually test restores.

### UX

Responsive. Polished empty/loading/error states. Consistent patterns. Sensible copy.

-----

## Verification

Run **before every commit**: format/lint → typecheck → unit tests → integration/e2e → build.

For static-file changes: markdown lint, link checks, verify asset paths in README.

If tests don't exist, add smoke tests. If tooling isn't available, document what should run and add CI config.

-----

## Commits

Conventional Commits (`feat:` `fix:` `chore:` `docs:` `refactor:` `test:`). Every commit includes what/why/how-verified. Update docs in the same PR when changes affect them. Bug fixes include a regression test.

-----

## CI / CD

### GitHub Actions (on every PR + `main` push)

**Must pass before merge:** lint, typecheck, unit + integration tests, build, markdown lint (docs changes), link validation, `npm audit` / `pip audit` (fail on high/critical).

**Add when applicable:** secret scanning (`gitleaks`), license compliance.

If CI is missing, create it with the first meaningful change.

### Deployment

**Vercel (primary):** `vercel.json` for custom routing/headers/redirects. Env vars in `.env.example` and Vercel settings. Build command + output directory explicitly set. Preview deploys on PRs.

**GitHub Pages (when applicable):** Actions workflow via `actions/deploy-pages`. Base path / asset prefix configured for the repo URL. CNAME for custom domains. `404.html` for SPA routing.

**Pre-deploy gate:** CI green. Clean lockfile install (`npm ci`). Zero build errors. No unresolved `TODO`/`FIXME` in deployed files.

-----

## Project Structure

Scale to complexity — not every repo needs every directory.

```
project-root/
├── CLAUDE.md
├── README.md
├── LICENSE / CHANGELOG.md / SECURITY.md
├── .editorconfig / .gitignore / .env.example
│
├── .claude/
│   ├── settings.json
│   ├── commands/            # Custom slash commands
│   ├── hooks/               # Pre/post action hooks
│   └── skills/              # Reusable SKILL.md workflows
│
├── .github/workflows/       # ci.yml + deploy.yml
│
├── docs/
│   ├── architecture.md
│   ├── decisions/           # ADRs
│   └── runbooks/            # Deploy, rollback, incidents
│
├── src/
│   └── (directory-scoped CLAUDE.md where needed — sparingly)
│
└── tests/
```

-----

## README.md Spec

The README is the product's storefront. Treat it like a production release page.

**Header block:**

- App icon / logo (centered, with alt text)
- Product name + one-line description
- Badge row: build status, version/release, license, deploy status, test coverage (use shields.io)

**Body:**

- Screenshot or screen capture preview (hero image showing the app in use, with alt text)
- Features (concise list)
- Tech stack
- Live demo link (when deployed)
- Setup / Install / Run / Build / Test commands
- Environment variables (reference `.env.example`)
- Architecture overview (when non-trivial)
- Deployment notes
- Usage examples (CLI / API / UI)
- Contributing + License links

-----

## Required Repo Files

- `LICENSE` (or explicit "All Rights Reserved")
- `CHANGELOG.md` — [Keep a Changelog](https://keepachangelog.com/) style. Upgrade notes for breaking changes.
- `SECURITY.md` — How to report vulnerabilities.
- `.editorconfig`, `.gitignore`, `.env.example`
- `CODE_OF_CONDUCT.md` (recommended)
- Lockfiles current. Asset licenses documented when mixed.

-----

## Workflow Orchestration

**Subagents:** For complex multi-file tasks, delegate via Task tool. Lead agent coordinates; subagents inherit this CLAUDE.md.

**Self-improvement:** Append lessons to `tasks/lessons.md` after non-trivial debugging. Track deferred work in `tasks/todo.md` with issue links. Review lessons at session start.

**Plan mode:** Default to planning before execution on non-trivial tasks. For complex work, write the plan to a file first.

-----

## ISS Observer — Project Context

### Overview

ISS Observer is a responsive Vite progressive web app for tracking the International Space Station and planning a sighting. It uses native JavaScript modules, bundled data, local fonts and Canvas 2D. Node.js 22.12 or later is recommended. The [manifest](docs/MANIFEST.md) maps each feature to its source files.

### Architecture

- `src/main.js` coordinates the tracker, pass schedule and sky view. Keep their clocks independent. Changing the Earth timeline must leave the actual sighting forecast unchanged.
- `src/lib/elements.js` validates CelesTrak GP CSV and fallback TLE records, including manual imports. The app checks every 12 hours with a two-hour minimum. Keep provider requests out of tests.
- `orbit.js` and `passes.js` use satellite.js 7 for SGP4, sunlight and visibility. First and last visibility can fall inside a longer geometric pass. Recheck the [Skyfield reference](docs/RESEARCH.md) after numerical changes.
- Both map modes use one texture set. Camera transforms, hit testing, label selection and raster projection must agree. The renderer and pass search have dedicated workers and synchronous fallbacks.
- Astronomy Engine and the star catalog load on demand. GeoNames city data loads with the location picker. Online geocoding and MET Norway weather require explicit user actions. Preserve link precision choices and the distinction between example times and current predictions.
- `public/config.js` holds public endpoint options. The service worker only caches the same-origin application shell. Vite injects the version from `package.json` and calculates a revision from the content and the asset paths.

### Development and verification

Use `npm ci` and `npm run dev`. Run the verification commands in the [README](README.md#verify-and-build). The browser suite needs a Playwright Chromium installation or `CHROMIUM_PATH`. The field and offline scenarios also support Firefox and WebKit. `npm run build:offline` generates the hosted app and the portable HTML file.

Use ES modules with named exports, two-space indentation, single quotes and semicolons. Prefer `const`. Keep pure calculations independent of the document. The lint command uses `node --check`. The codebase has no separate typecheck.

### Design system

Use the dark navy background, orange accent and high-contrast text. Set headings in uppercase Oswald and body text, controls and readings in Roboto Flex. The [brand guide](docs/brand/README.md) describes typography and the lens and orbit mark. Generate icon sizes from the transparent master. Keep time, directions and viewing conditions available in text and preserve keyboard and touch operation.
