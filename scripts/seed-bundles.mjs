#!/usr/bin/env node
/**
 * Seed initial v1.0.0 bundles into DATA_DIR when empty.
 * Copies from each service's dist/ after a local build.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const dataDir = process.env.DATA_DIR || join(root, "data");
const bundlesDir = join(dataDir, "bundles");
const statePath = join(dataDir, "state.json");

const SERVICES = [
  { id: "coins-widget", path: "services/coins-widget" },
  { id: "cart-summary", path: "services/cart-summary" },
  { id: "promo-banner", path: "services/promo-banner" },
];

const VERSION = "1.0.0";

function hasAnyBundles() {
  if (!existsSync(bundlesDir)) return false;
  for (const svc of SERVICES) {
    const dir = join(bundlesDir, svc.id);
    if (existsSync(dir) && readdirSync(dir).length > 0) return true;
  }
  return false;
}

function seedService(svc) {
  const dist = join(root, svc.path, "dist");
  const target = join(bundlesDir, svc.id, VERSION);
  if (!existsSync(join(dist, "index.js"))) {
    console.warn(
      `[seed] Skipping ${svc.id}: no dist/index.js (run build first)`,
    );
    return false;
  }
  mkdirSync(target, { recursive: true });
  cpSync(dist, target, { recursive: true });
  console.log(`[seed] ${svc.id}@${VERSION} -> ${target}`);
  return true;
}

function defaultState(publicBase) {
  const services = {};
  for (const svc of SERVICES) {
    const bundleUrl = `${publicBase}/bundles/${svc.id}/${VERSION}/index.js`;
    services[svc.id] = {
      versions: [
        {
          version: VERSION,
          bundleUrl,
          commitSha: "seed",
          message: "Initial seeded release",
          uploadedAt: new Date().toISOString(),
        },
      ],
      activeVersion: VERSION,
      canaryVersion: null,
      canaryPercent: 0,
    };
  }
  return {
    services,
    events: [
      {
        id: "seed-init",
        service: "*",
        version: VERSION,
        bundleUrl: "",
        message: "Seeded initial v1.0.0 bundles",
        timestamp: new Date().toISOString(),
      },
    ],
    subscriptions: [],
  };
}

const force = process.argv.includes("--force");
if (hasAnyBundles() && !force) {
  console.log(
    "[seed] Bundles already present; skipping (use --force to overwrite)",
  );
  process.exit(0);
}

mkdirSync(bundlesDir, { recursive: true });
let seeded = 0;
for (const svc of SERVICES) {
  if (seedService(svc)) seeded++;
}

if (seeded === 0) {
  console.error(
    "[seed] No services seeded. Build services first: npm run build:services",
  );
  process.exit(1);
}

const publicBase = process.env.PUBLIC_BASE_URL || "";
if (!existsSync(statePath) || force) {
  const state = defaultState(publicBase);
  // Keep existing subscriptions if force-reseeding state carefully
  if (existsSync(statePath) && !force) {
    // unreachable
  }
  writeFileSync(statePath, JSON.stringify(state, null, 2));
  console.log(`[seed] Wrote ${statePath}`);
} else {
  // Ensure services exist in state for seeded versions
  const state = JSON.parse(readFileSync(statePath, "utf8"));
  let changed = false;
  for (const svc of SERVICES) {
    if (!state.services?.[svc.id]) {
      const bundleUrl = `${publicBase}/bundles/${svc.id}/${VERSION}/index.js`;
      state.services = state.services || {};
      state.services[svc.id] = {
        versions: [
          {
            version: VERSION,
            bundleUrl,
            commitSha: "seed",
            message: "Initial seeded release",
            uploadedAt: new Date().toISOString(),
          },
        ],
        activeVersion: VERSION,
        canaryVersion: null,
        canaryPercent: 0,
      };
      changed = true;
    }
  }
  if (changed) {
    writeFileSync(statePath, JSON.stringify(state, null, 2));
    console.log("[seed] Updated state.json with missing services");
  }
}

console.log(`[seed] Done (${seeded} services).`);
