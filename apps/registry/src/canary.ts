import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { ManifestEntry, ServiceState } from "./types.js";

const BUCKET_COOKIE = "mfe_bucket";

export function parseCookies(
  header: string | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

/** Deterministic bucket 0–99 from a stable visitor id. */
export function bucketFromId(id: string): number {
  const hash = createHash("sha256").update(id).digest();
  return hash[0]! % 100;
}

export function resolveBucket(req: IncomingMessage): {
  bucket: number;
  setCookie?: string;
} {
  const cookies = parseCookies(req.headers.cookie);
  const existing = cookies[BUCKET_COOKIE];
  if (existing !== undefined) {
    const n = Number(existing);
    if (Number.isInteger(n) && n >= 0 && n <= 99) {
      return { bucket: n };
    }
  }

  const forwarded = req.headers["x-forwarded-for"];
  const ip =
    (typeof forwarded === "string"
      ? forwarded.split(",")[0]?.trim()
      : undefined) ||
    req.socket.remoteAddress ||
    "anonymous";
  const ua = req.headers["user-agent"] || "";
  const seed = `${ip}|${ua}|${Date.now()}|${Math.random()}`;
  const bucket = bucketFromId(seed);
  return {
    bucket,
    setCookie: `${BUCKET_COOKIE}=${bucket}; Path=/; Max-Age=31536000; SameSite=Lax`,
  };
}

export function resolveServiceManifest(
  service: string,
  state: ServiceState,
  bucket: number,
): ManifestEntry | null {
  if (!state.activeVersion && !state.canaryVersion) return null;

  const useCanary =
    state.canaryVersion &&
    state.canaryPercent > 0 &&
    state.canaryPercent < 100 &&
    bucket < state.canaryPercent;

  const version = useCanary
    ? state.canaryVersion!
    : state.activeVersion || state.canaryVersion!;

  const record = state.versions.find((v) => v.version === version);
  if (!record) return null;

  return {
    service,
    version: record.version,
    bundleUrl: record.bundleUrl,
    channel: useCanary ? "canary" : "stable",
  };
}
