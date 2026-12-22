# MFE Lab

Independent micro-frontend deployment lab: three React services, a host SPA, and a lightweight registry that stores bundles, resolves a runtime manifest (with canary bucketing), and accepts Hermes-compatible deployment events.

Designed to run in Docker on an Ubuntu VPS behind `https://mfe.kolodziejczyks.pl`, with independent GitHub Actions deploys per service.

## Architecture

```text
┌──────────────────┐     POST /api/upload/:service/:version
│  GitHub Actions  │────► POST /topics/deployments
│  (per service)   │              │
└──────────────────┘              ▼
                       ┌─────────────────────┐
                       │  apps/registry      │
                       │  • /manifest.json   │
                       │  • /bundles/...     │
                       │  • /api/state       │
                       │  • Host SPA / /panel│
                       │  DATA_DIR=/data     │
                       └─────────┬───────────┘
                                 │ import(bundleUrl)
                    ┌────────────┼────────────┐
                    ▼            ▼            ▼
             coins-widget  cart-summary  promo-banner
```

| Path            | Role                                                           |
| --------------- | -------------------------------------------------------------- |
| `apps/registry` | Node.js + TypeScript registry & static host                    |
| `apps/host`     | Vite + React 18 host (`/` storefront, `/panel` ops UI)         |
| `services/*`    | Independent ESM micro-frontends (`mount` / `unmount` / `meta`) |

## Quick start (local)

```bash
npm install
npm run build:services
npm run build:host
npm run build:registry
npm run prepare-seed          # data/_seed/*/1.0.0 for first-boot seeding
npm run seed -- --force       # also populate ./data/bundles + state.json
npm start                     # http://127.0.0.1:3000
```

Open:

- Storefront: http://127.0.0.1:3000/
- Control panel: http://127.0.0.1:3000/panel
- Health: http://127.0.0.1:3000/healthz
- Manifest: http://127.0.0.1:3000/manifest.json

Dev mode (hot host + registry):

```bash
# terminal 1
DATA_DIR=./data DEPLOY_TOKEN=dev-deploy-token npm run dev:registry

# terminal 2 (proxies API to :3000)
npm run dev:host
```

## Scripts

| Script              | Description                              |
| ------------------- | ---------------------------------------- |
| `npm run typecheck` | Typecheck all workspaces                 |
| `npm test`          | Vitest (registry)                        |
| `npm run build`     | Build all packages                       |
| `npm run seed`      | Seed `v1.0.0` bundles into `DATA_DIR`    |
| `npm run ci`        | typecheck + lint + format + test + build |

## Registry API

| Method | Path                              | Auth   | Notes                                               |
| ------ | --------------------------------- | ------ | --------------------------------------------------- |
| `GET`  | `/healthz`                        | —      | Liveness                                            |
| `GET`  | `/manifest.json`                  | —      | Active/canary resolution; `Cache-Control: no-store` |
| `GET`  | `/api/state`                      | —      | Full ops snapshot                                   |
| `POST` | `/api/upload/:service/:version`   | Bearer | Raw JS / JSON / multipart → `/bundles/...`          |
| `POST` | `/topics/deployments`             | Bearer | Hermes-style deploy event                           |
| `POST` | `/api/services/:service/promote`  | —      | Promote canary → active                             |
| `POST` | `/api/services/:service/rollback` | —      | Previous version                                    |
| `POST` | `/api/services/:service/canary`   | —      | `{ version, percent }`                              |
| `POST` | `/api/subscriptions`              | —      | Register webhook URL                                |
| `GET`  | `/bundles/:service/:version/*`    | —      | Immutable ESM assets                                |

Auth: `Authorization: Bearer <DEPLOY_TOKEN>`. Outside production, `dev-deploy-token` is also accepted.

Example upload + deploy:

```bash
curl -X POST \
  -H "Authorization: Bearer $DEPLOY_TOKEN" \
  -H "Content-Type: application/javascript" \
  --data-binary @services/coins-widget/dist/index.js \
  http://127.0.0.1:3000/api/upload/coins-widget/1.0.1

curl -X POST \
  -H "Authorization: Bearer $DEPLOY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"service":"coins-widget","version":"1.0.1","bundleUrl":"/bundles/coins-widget/1.0.1/index.js","message":"demo"}' \
  http://127.0.0.1:3000/topics/deployments
```

## Docker (VPS)

```bash
cp .env.example .env   # set DEPLOY_TOKEN (and optional PUBLIC_BASE_URL)
docker compose up -d --build
```

Compose binds `127.0.0.1:3080:3000` and persists `/data` in the `mfe-data` volume. Initial `v1.0.0` bundles are seeded automatically when `/data/bundles` is empty.

### Reverse proxy (Caddy example)

```caddyfile
mfe.kolodziejczyks.pl {
  reverse_proxy 127.0.0.1:3080
}
```

### nginx snippet

```nginx
server {
  listen 443 ssl http2;
  server_name mfe.kolodziejczyks.pl;

  # ssl_certificate ...;
  # ssl_certificate_key ...;

  location / {
    proxy_pass http://127.0.0.1:3080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

## CI/CD pipeline

Every change is test-gated before anything is uploaded or rebuilt on the VPS:

```text
PR opened / updated
  → ci.yml (typecheck, lint, format:check, test, build)

Merge to main
  → path-filtered service deploy workflows (verify → deploy)
       verify: typecheck, lint, format:check, test, build target service
       deploy: upload bundle + POST /topics/deployments  (needs: verify)
  → deploy-host.yml when host/registry/Docker paths change (verify → deploy)
       verify: full ci suite
       deploy: Tailscale SSH → git pull + docker compose up -d --build
```

Service and host deploys use per-target concurrency groups (`deploy-coins`, `deploy-cart`, `deploy-promo`, `deploy-host`) with `cancel-in-progress: false` so sequential merges queue instead of racing. Manual `workflow_dispatch` remains available (optional `canary_percent` on service workflows).

Workflows:

- `ci.yml` — typecheck, lint, format check, test, build on PRs and `main`
- `deploy-coins.yml` / `deploy-cart.yml` / `deploy-promo.yml` — path-filtered, verify-gated independent remotes
- `deploy-host.yml` — path-filtered host/registry Docker redeploy over Tailscale SSH

Version format: `0.1.<run_number>-<short_sha>`.

## GitHub Actions secrets

| Secret               | Required for                       | Purpose                                                              |
| -------------------- | ---------------------------------- | -------------------------------------------------------------------- |
| `MFE_REGISTRY_URL`   | Service deploys (+ optional smoke) | Public registry base URL, e.g. `https://mfe.example.com`             |
| `MFE_DEPLOY_TOKEN`   | Service deploys                    | Same value as container `DEPLOY_TOKEN`                               |
| `TS_OAUTH_CLIENT_ID` | Host/registry auto-deploy          | Tailscale OAuth client id (ephemeral `tag:ci` node)                  |
| `TS_OAUTH_SECRET`    | Host/registry auto-deploy          | Tailscale OAuth client secret                                        |
| `VPS_HOST`           | Host/registry auto-deploy          | MagicDNS name or Tailscale IP of the VPS (e.g. `vps.tailnet.ts.net`) |
| `VPS_USER`           | Optional                           | SSH user (default `root`)                                            |
| `VPS_APP_DIR`        | Optional                           | App checkout on the VPS (default `/opt/mfe-lab`)                     |

If `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET`, or `VPS_HOST` is missing, `deploy-host.yml` logs a notice and skips the remote deploy instead of failing. Never put real hostnames, Tailscale tailnet names, or IPs in workflow YAML or docs — keep them in secrets only.

### One-time Tailscale setup

1. Create a Tailscale OAuth client that can create ephemeral nodes tagged `tag:ci`.
2. Store the client id/secret and `VPS_HOST` as repository secrets (table above).
3. Add ACL entries so CI can SSH to the VPS (generic example):

```json
{
  "tagOwners": {
    "tag:ci": ["autogroup:admin"]
  },
  "ssh": [
    {
      "action": "accept",
      "src": ["tag:ci"],
      "dst": ["tag:server"],
      "users": ["root", "autogroup:nonroot"]
    }
  ]
}
```

Adjust `dst` / `users` to match your tags and SSH accounts. The VPS must already have a git checkout of this repo at `VPS_APP_DIR` (default `/opt/mfe-lab`) and Docker Compose configured; host deploy runs `docker compose up -d --build` without `-v` so the `mfe-data` volume (uploaded bundles + deployment state) is preserved.

## Micro-frontend contract

Each service builds a single ESM file `dist/index.js` (CSS injected) and exports:

```ts
export function mount(el: Element, props?: object): void;
export function unmount(el: Element): void;
export const meta: { name: string; version: string };
```

The host fetches `/manifest.json`, dynamically imports each `bundleUrl`, and mounts inside an error boundary so one failing service cannot take down the shell.
