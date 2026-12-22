#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = "1.0.0";
const services = ["coins-widget", "cart-summary", "promo-banner"];

for (const id of services) {
  const src = join(root, "services", id, "dist");
  const dest = join(root, "data", "_seed", id, VERSION);
  if (!existsSync(join(src, "index.js"))) {
    console.error(
      `[prepare-seed] Missing ${src}/index.js — run npm run build:services first`,
    );
    process.exit(1);
  }
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
  console.log(`[prepare-seed] ${id}@${VERSION}`);
}
