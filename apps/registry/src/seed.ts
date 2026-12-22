import { existsSync, readdirSync, mkdirSync, cpSync } from "node:fs";
import { join } from "node:path";
import type { Store } from "./store.js";
import type { RegistryState } from "./types.js";
import { KNOWN_SERVICES } from "./types.js";
import { publicBundleUrl } from "./bundles.js";

const VERSION = "1.0.0";

function hasBundles(dataDir: string): boolean {
  const root = join(dataDir, "bundles");
  if (!existsSync(root)) return false;
  for (const id of KNOWN_SERVICES) {
    const dir = join(root, id);
    if (existsSync(dir) && readdirSync(dir).length > 0) return true;
  }
  return false;
}

/**
 * On first boot, copy prebuilt seed bundles from SEED_BUNDLES_DIR (Docker image)
 * or skip if already present.
 */
export function seedOnStartup(
  dataDir: string,
  publicBaseUrl: string,
  store: Store,
  seedBundlesDir?: string,
): void {
  if (hasBundles(dataDir)) {
    // Ensure state knows about any on-disk v1.0.0 that might be missing from state
    ensureStateForDisk(dataDir, publicBaseUrl, store);
    return;
  }

  const seedDir = seedBundlesDir || process.env.SEED_BUNDLES_DIR;
  if (!seedDir || !existsSync(seedDir)) {
    console.warn(
      "[registry] No seed bundles found; upload services before use",
    );
    return;
  }

  for (const id of KNOWN_SERVICES) {
    const src = join(seedDir, id, VERSION);
    if (!existsSync(join(src, "index.js"))) {
      console.warn(`[registry] Missing seed for ${id}@${VERSION}`);
      continue;
    }
    const dest = join(dataDir, "bundles", id, VERSION);
    mkdirSync(dest, { recursive: true });
    cpSync(src, dest, { recursive: true });
    console.log(`[registry] Seeded ${id}@${VERSION}`);
  }

  const seedState = buildSeedState(publicBaseUrl);
  store.mergeSeededServices(seedState);
}

function ensureStateForDisk(
  dataDir: string,
  publicBaseUrl: string,
  store: Store,
): void {
  const state = store.getState();
  let changed = false;
  for (const id of KNOWN_SERVICES) {
    const indexPath = join(dataDir, "bundles", id, VERSION, "index.js");
    const svc = state.services[id];
    if (existsSync(indexPath) && (!svc || svc.versions.length === 0)) {
      store.recordVersion(id, {
        version: VERSION,
        bundleUrl: publicBundleUrl(publicBaseUrl, id, VERSION),
        commitSha: "seed",
        message: "Initial seeded release",
        uploadedAt: new Date().toISOString(),
      });
      store.promote(id, VERSION);
      changed = true;
    }
  }
  if (changed)
    console.log("[registry] Synced state from existing seed bundles");
}

function buildSeedState(publicBaseUrl: string): RegistryState {
  const services: RegistryState["services"] = {};
  for (const id of KNOWN_SERVICES) {
    services[id] = {
      versions: [
        {
          version: VERSION,
          bundleUrl: publicBundleUrl(publicBaseUrl, id, VERSION),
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
  return { services, events: [], subscriptions: [] };
}
