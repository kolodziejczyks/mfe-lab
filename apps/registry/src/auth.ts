import type { IncomingMessage } from "node:http";
import type { Config } from "./config.js";

export function extractBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function isAuthorized(req: IncomingMessage, config: Config): boolean {
  const token = extractBearerToken(req);
  if (!token) return false;
  if (config.deployToken && token === config.deployToken) return true;
  // Dev fallback only outside production
  if (!config.isProduction && token === "dev-deploy-token") return true;
  return false;
}

export function requireAuth(
  req: IncomingMessage,
  config: Config,
): { ok: true } | { ok: false; status: number; error: string } {
  if (!config.deployToken && config.isProduction) {
    return { ok: false, status: 500, error: "DEPLOY_TOKEN is not configured" };
  }
  if (!isAuthorized(req, config)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}
