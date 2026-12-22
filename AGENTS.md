# AGENTS.md

These instructions and the linked skills apply to any coding-agent harness working in this repository.
Keep all copy, titles, comments, and UI strictly neutral (engineering lab for independent micro-frontend deployments). Do not add interview or job-prep framing.

## Load the guidance for your task

Before starting a task, load the required skills below when relevant. If your harness cannot load skills, read their `SKILL.md` files directly and follow them.
Paths in this table are relative to the repository root.

| Task                                               | Required guidance                                                                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Scaffold or wire a new micro-frontend service      | [add-microfrontend](.agents/skills/add-microfrontend/SKILL.md)                                                                    |
| Change registry APIs, canary, or deployment events | Project Overview + Key Domain Concepts below; registry tests in `apps/registry`                                                   |
| Change Host storefront or control panel            | `apps/host` + Code Conventions                                                                                                    |
| Change Docker / VPS deploy wiring                  | Docker section in [README.md](README.md)                                                                                          |
| Change CI or per-service deploy workflows          | `.github/workflows/` + CI/CD section below + [add-microfrontend](.agents/skills/add-microfrontend/SKILL.md) when adding a service |

## Project Overview

**MFE Lab** is an independent micro-frontend deployment lab. A lightweight Node.js registry stores immutable ESM bundles, resolves a runtime manifest (with optional canary bucketing), accepts Hermes-compatible deployment events, and serves a Host SPA. Three React services and the host/registry deploy automatically via path-filtered, test-gated GitHub Actions workflows.

Key capabilities:

- Runtime composition via `/manifest.json` and dynamic `import()` of ESM remotes
- Immutable bundle upload/serving under `/bundles/:service/:version/*`
- Hermes-style `POST /topics/deployments` with webhook fan-out
- Ops panel for promote, rollback, and canary percentage control
- Docker image that seeds initial `v1.0.0` bundles on first boot

## Tech Stack

| Layer     | Technology                                                         |
| --------- | ------------------------------------------------------------------ |
| Host      | React 18, TypeScript, Vite, React Router                           |
| Remotes   | React 18, TypeScript, Vite library builds (CSS injected into JS)   |
| Registry  | Node.js 20+, TypeScript, native `node:http` (minimal dependencies) |
| Tests     | Vitest (registry)                                                  |
| Tooling   | ESLint 9 (flat), Prettier, Husky, lint-staged                      |
| Packaging | npm workspaces                                                     |
| Runtime   | Docker (Node 20 Alpine), docker compose on `127.0.0.1:3080:3000`   |
| CI/CD     | GitHub Actions (CI + test-gated service/host deploys)              |

## Project Structure

```
.
├── AGENTS.md                 # Agent instructions (this file)
├── .agents/skills/           # Project-local skills
├── apps/
│   ├── host/                 # Host SPA: storefront (/) + control panel (/panel)
│   └── registry/             # Bundle store, manifest, deploy API, static host
├── services/
│   ├── coins-widget/         # Loyalty coins remote
│   ├── cart-summary/         # Mini cart remote
│   └── promo-banner/         # Promo banner remote
├── scripts/                  # Seed / prepare-seed helpers
├── .github/workflows/        # CI + independent deploy workflows
├── Dockerfile                # Multi-stage build + seed bundles
├── docker-compose.yml        # VPS-oriented compose binding
└── package.json              # Workspace root scripts & tooling
```

## Architecture

**Request / deployment flow:**

```text
GitHub Actions (per service)
  → POST /api/upload/:service/:version   (Bearer DEPLOY_TOKEN)
  → POST /topics/deployments             (Hermes-compatible event)
       → persist state.json
       → fan-out to /api/subscriptions webhooks
Host SPA
  → GET /manifest.json                   (canary bucket via cookie / hash)
  → import(/* @vite-ignore */ bundleUrl)
  → remote.mount(container) / remote.unmount(container)
```

Registry also serves the built Host at `/` and `/panel` with SPA fallback. Bundles are immutable (`Cache-Control: public, max-age=31536000, immutable`).

## Build & Run Commands

```bash
npm install
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run build

npm run build:services
npm run build:host
npm run build:registry
npm run prepare-seed
npm run seed -- --force
npm start                      # registry on :3000 (serves host + APIs)

npm run dev:registry           # tsx watch registry
npm run dev:host               # Vite host with API proxy to :3000
```

Docker:

```bash
cp .env.example .env           # set DEPLOY_TOKEN
docker compose up -d --build
```

## Code Conventions

- **TypeScript**: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noUncheckedSideEffectImports` (see `tsconfig.base.json`)
- **Lint / format**: ESLint 9 flat config + Prettier; Husky pre-commit runs lint-staged
- **Remotes**: each service is an independent workspace that builds a single ESM `dist/index.js` with scoped/injected CSS and exports `mount`, `unmount`, and `meta`
- **Host isolation**: wrap every remote mount in an error boundary so one failure cannot take down siblings
- **Copy**: keep README, UI, comments, and workflows neutral — no interview or job-prep framing
- **Auth**: protect upload and `/topics/deployments` with `Authorization: Bearer <DEPLOY_TOKEN>` (dev fallback token only when `NODE_ENV !== 'production'`)

## Key Domain Concepts

- **Host**: Shell SPA that fetches the runtime manifest and dynamically mounts remotes.
- **Remote Service**: Independently built and deployed micro-frontend under `services/<name>`, loaded as ESM.
- **Manifest**: `GET /manifest.json` response mapping each service to an active (or canary) `bundleUrl` + version + channel.
- **Registry**: Node service that stores bundles, persists deployment state, resolves the manifest, and serves the Host.
- **Canary**: Optional secondary version served to a percentage of visitors (bucket cookie `mfe_bucket` 0–99, or deterministic hash).
- **Rollback**: Panel/API action that moves `activeVersion` to a previous recorded version and clears canary.
- **Deployment Event**: Hermes-compatible payload posted to `/topics/deployments` after a reachable bundle is available; updates service state and fans out to subscribers.

## Environment Variables

| Variable           | Purpose                                                                  |
| ------------------ | ------------------------------------------------------------------------ |
| `PORT`             | Registry listen port (default `3000`)                                    |
| `DATA_DIR`         | Persistent state + bundles (default `./data` locally, `/data` in Docker) |
| `HOST_DIR`         | Built Host SPA directory served by the registry                          |
| `SEED_BUNDLES_DIR` | Optional seed source for first-boot `v1.0.0` bundles                     |
| `DEPLOY_TOKEN`     | Bearer token for upload + deployment endpoints                           |
| `PUBLIC_BASE_URL`  | Optional absolute base for bundle URLs (e.g. `https://mfe.example.com`)  |
| `NODE_ENV`         | `production` disables the dev deploy-token fallback                      |

## CI/CD

Automatic pipeline (no manual promote steps after secrets are configured):

```text
PR → ci.yml (typecheck, lint, format:check, test, build)
merge to main
  → deploy-{coins,cart,promo}.yml when that service path changes
       verify (full checks + build service) → deploy (upload + deployment event)
  → deploy-host.yml when host/registry/Docker/root lockfile paths change
       verify (full checks) → Tailscale SSH → git pull + docker compose up -d --build
```

Concurrency groups `deploy-coins` / `deploy-cart` / `deploy-promo` / `deploy-host` use `cancel-in-progress: false`. Service workflows keep `workflow_dispatch` with optional `canary_percent`.

GitHub Actions secrets (never hardcode hosts, tailnets, or IPs in workflows/docs):

| Secret                                   | Purpose                                                                 |
| ---------------------------------------- | ----------------------------------------------------------------------- |
| `MFE_REGISTRY_URL`                       | Public registry base for uploads / optional smoke                       |
| `MFE_DEPLOY_TOKEN`                       | Bearer token matching container `DEPLOY_TOKEN`                          |
| `TS_OAUTH_CLIENT_ID` / `TS_OAUTH_SECRET` | Ephemeral Tailscale OAuth for host deploy (`tag:ci`)                    |
| `VPS_HOST`                               | Tailscale MagicDNS name or IP (e.g. `vps.tailnet.ts.net`)               |
| `VPS_USER` / `VPS_APP_DIR`               | Optional SSH user (default `root`) and app dir (default `/opt/mfe-lab`) |

Minimal Tailscale ACL: `tagOwners` for `tag:ci` plus an SSH rule allowing `tag:ci` → VPS tags/users. Full details in [README.md](README.md).
