---
name: add-microfrontend
description: >-
  Scaffold, wire, test, and add a path-filtered GitHub Actions deploy workflow for a new
  micro-frontend service in this monorepo. Use when adding a remote under services/,
  registering it with the host/registry, or creating a new deploy-*.yml workflow.
---

# Add a micro-frontend service

Follow these steps end-to-end when introducing a new remote. Keep all copy neutral.

## 1. Scaffold the service workspace

1. Create `services/<service-id>/` modeled on an existing remote (for example `services/coins-widget/`):
   - `package.json` with name `@mfe-lab/<service-id>`, `type: "module"`, and scripts `dev`, `build`, `typecheck`
   - `tsconfig.json` extending `../../tsconfig.base.json` with `"jsx": "react-jsx"`
   - `vite.config.ts` library build emitting ESM `dist/index.js` with CSS injected by JS
   - `src/index.tsx` exporting `mount(el, props?)`, `unmount(el)`, and `meta: { name, version }`
   - `src/App.tsx` + scoped `src/styles.css` (prefix class names with a unique `mfe-<short>-` namespace)
2. Add the workspace to root scripts if you introduce a dedicated helper (workspaces already include `services/*`).
3. Run `npm install` from the repo root so the new package is linked.

## 2. Register the service in the registry

1. Add `<service-id>` to `KNOWN_SERVICES` in `apps/registry/src/types.ts`.
2. Ensure seed helpers know about it:
   - `scripts/prepare-seed.mjs`
   - `scripts/seed-bundles.mjs`
   - `apps/registry/src/seed.ts` (uses `KNOWN_SERVICES`)
3. Update `Dockerfile` seed copy steps to include `services/<service-id>/dist` → `/opt/seed-bundles/<service-id>/1.0.0`.

## 3. Wire the Host UI

1. Add the id to `SERVICE_ORDER` and a human label in `SERVICE_LABELS` in `apps/host/src/types.ts`.
2. Confirm the storefront loads it from `/manifest.json` via `MfeSlot` (no extra route work unless the panel needs custom copy).
3. Keep the remote behind `ErrorBoundary` / `MfeSlot` isolation — do not mount remotes without a boundary.

## 4. Add a path-filtered deploy workflow

1. Copy `.github/workflows/deploy-coins.yml` to `.github/workflows/deploy-<short>.yml`.
2. Update:
   - workflow `name`
   - `paths` filter to `services/<service-id>/**` and the workflow file itself
   - `verify` job build workspace (`npm run build -w @mfe-lab/<service-id>`)
   - `deploy` job concurrency group (`deploy-<short>`, `cancel-in-progress: false`)
   - upload URL `/api/upload/<service-id>/${VERSION}`
   - deployment event `service` + `bundleUrl` `/bundles/<service-id>/${VERSION}/index.js`
3. Keep the two-job shape: `verify` (typecheck, lint, format:check, test, build) then `deploy` with `needs: verify`.
4. Keep secrets as `MFE_REGISTRY_URL` and `MFE_DEPLOY_TOKEN`.
5. Preserve `workflow_dispatch` with optional `canary_percent`.

## 5. Verify

```bash
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run build:services
npm run build:host
npm run build:registry
npm run prepare-seed
npm run seed -- --force
npm start
```

Smoke checks:

- `GET /healthz` → `200`
- `GET /manifest.json` includes `<service-id>` at `1.0.0`
- Storefront `/` mounts the new slot without crashing siblings
- Upload a test version and `POST /topics/deployments`, then confirm the manifest advances
- Panel promote / rollback still work for the new service

## Contract checklist

- [ ] Single ESM entry `dist/index.js` (CSS inlined/injected)
- [ ] Exports `mount`, `unmount`, `meta.name`, `meta.version`
- [ ] Styles scoped to avoid Host/CSS leaks
- [ ] Listed in `KNOWN_SERVICES`, Host labels, seed scripts, Dockerfile
- [ ] Path-filtered GitHub Actions deploy workflow added
- [ ] Lint, format, typecheck, tests, and build pass
