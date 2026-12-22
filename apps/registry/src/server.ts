import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import type { Config } from "./config.js";
import { Store } from "./store.js";
import { requireAuth } from "./auth.js";
import { resolveBucket, resolveServiceManifest } from "./canary.js";
import {
  contentTypeFor,
  handleUpload,
  isBundleReachable,
  publicBundleUrl,
} from "./bundles.js";
import { fanOutEvent } from "./webhooks.js";
import { readJson, sendJson, sendText } from "./http.js";
import { seedOnStartup } from "./seed.js";
import type { DeploymentPayload, Manifest } from "./types.js";
import { KNOWN_SERVICES } from "./types.js";

export interface AppContext {
  config: Config;
  store: Store;
  server: Server;
  getLocalOrigin: () => string;
}

function spaFallback(hostDir: string, res: ServerResponse): void {
  const index = join(hostDir, "index.html");
  if (!existsSync(index)) {
    sendText(res, 503, "Host SPA not built yet");
    return;
  }
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  createReadStream(index).pipe(res);
}

function serveStaticFile(
  filePath: string,
  res: ServerResponse,
  immutable = false,
): void {
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    sendText(res, 404, "Not found");
    return;
  }
  const headers: Record<string, string> = {
    "Content-Type": contentTypeFor(filePath),
  };
  if (immutable) {
    headers["Cache-Control"] = "public, max-age=31536000, immutable";
  } else if (extname(filePath) === ".html") {
    headers["Cache-Control"] = "no-store";
  } else {
    headers["Cache-Control"] = "public, max-age=3600";
  }
  res.writeHead(200, headers);
  createReadStream(filePath).pipe(res);
}

function safeJoin(root: string, ...parts: string[]): string | null {
  const resolved = normalize(join(root, ...parts));
  if (!resolved.startsWith(normalize(root))) return null;
  return resolved;
}

export function createApp(config: Config): AppContext {
  const store = new Store(config.dataDir);
  seedOnStartup(config.dataDir, config.publicBaseUrl, store);

  let localOrigin = `http://127.0.0.1:${config.port}`;

  const server = createServer(async (req, res) => {
    try {
      await handleRequest(req, res, config, store, () => localOrigin);
    } catch (err) {
      console.error("[registry] Unhandled error", err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: "Internal server error" });
      }
    }
  });

  server.on("listening", () => {
    const addr = server.address();
    if (addr && typeof addr === "object") {
      localOrigin = `http://127.0.0.1:${addr.port}`;
    }
  });

  return {
    config,
    store,
    server,
    getLocalOrigin: () => localOrigin,
  };
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  config: Config,
  store: Store,
  getOrigin: () => string,
): Promise<void> {
  const method = req.method || "GET";
  const url = new URL(req.url || "/", getOrigin());
  const { pathname } = url;

  // CORS for local host vite proxy / panel
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  if (method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (method === "GET" && pathname === "/healthz") {
    sendJson(res, 200, { ok: true, env: config.nodeEnv });
    return;
  }

  if (method === "GET" && pathname === "/manifest.json") {
    const { bucket, setCookie } = resolveBucket(req);
    const state = store.getState();
    const services: Manifest["services"] = {};
    for (const id of Object.keys(state.services)) {
      const entry = resolveServiceManifest(id, state.services[id]!, bucket);
      if (entry) services[id] = entry;
    }
    const body: Manifest = {
      generatedAt: new Date().toISOString(),
      services,
    };
    const headers: Record<string, string> = { "Cache-Control": "no-store" };
    if (setCookie) headers["Set-Cookie"] = setCookie;
    sendJson(res, 200, body, headers);
    return;
  }

  if (method === "GET" && pathname === "/api/state") {
    sendJson(res, 200, store.getState());
    return;
  }

  // Bundle serving
  const bundleMatch = /^\/bundles\/([^/]+)\/([^/]+)\/(.+)$/.exec(pathname);
  if ((method === "GET" || method === "HEAD") && bundleMatch) {
    const filePath = safeJoin(
      config.dataDir,
      "bundles",
      bundleMatch[1]!,
      bundleMatch[2]!,
      bundleMatch[3]!,
    );
    if (!filePath) {
      sendText(res, 400, "Invalid path");
      return;
    }
    if (method === "HEAD") {
      if (!existsSync(filePath) || !statSync(filePath).isFile()) {
        sendText(res, 404, "Not found");
        return;
      }
      res.writeHead(200, {
        "Content-Type": contentTypeFor(filePath),
        "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Length": String(statSync(filePath).size),
      });
      res.end();
      return;
    }
    serveStaticFile(filePath, res, true);
    return;
  }

  // Upload
  const uploadMatch = /^\/api\/upload\/([^/]+)\/([^/]+)$/.exec(pathname);
  if (method === "POST" && uploadMatch) {
    const auth = requireAuth(req, config);
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return;
    }
    const service = decodeURIComponent(uploadMatch[1]!);
    const version = decodeURIComponent(uploadMatch[2]!);
    try {
      const result = await handleUpload(
        req,
        config.dataDir,
        config.publicBaseUrl,
        service,
        version,
      );
      store.recordVersion(service, {
        version,
        bundleUrl: result.bundleUrl,
        message: "Uploaded via API",
        uploadedAt: new Date().toISOString(),
      });
      // First upload becomes active if none set
      const svc = store.getState().services[service];
      if (svc && !svc.activeVersion) {
        store.promote(service, version);
      }
      sendJson(res, 201, {
        ok: true,
        service,
        version,
        files: result.files,
        bundleUrl: result.bundleUrl,
      });
    } catch (err) {
      sendJson(res, 400, { error: (err as Error).message });
    }
    return;
  }

  // Hermes-compatible deployment topic
  if (method === "POST" && pathname === "/topics/deployments") {
    const auth = requireAuth(req, config);
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return;
    }
    let payload: DeploymentPayload;
    try {
      payload = await readJson<DeploymentPayload>(req);
    } catch (err) {
      sendJson(res, 400, { error: `Invalid JSON: ${(err as Error).message}` });
      return;
    }

    if (!payload.service || !payload.version || !payload.bundleUrl) {
      sendJson(res, 400, {
        error: "service, version, and bundleUrl are required",
      });
      return;
    }

    // Normalize relative bundle URLs
    let bundleUrl = payload.bundleUrl;
    if (bundleUrl.startsWith("/")) {
      // keep relative for storage if no public base; resolve for validation
    } else if (
      !bundleUrl.includes(`/${payload.service}/`) &&
      KNOWN_SERVICES.includes(
        payload.service as (typeof KNOWN_SERVICES)[number],
      )
    ) {
      // allow callers to pass absolute URLs as-is
    }

    const reachability = await isBundleReachable(
      bundleUrl,
      config.publicBaseUrl,
      getOrigin(),
      config.dataDir,
    );
    if (!reachability.ok) {
      sendJson(res, 400, {
        error: "bundleUrl is not reachable (HTTP 200 required)",
        detail: reachability.error,
        status: reachability.status,
      });
      return;
    }

    // Prefer canonical relative form when pointing at our own bundles
    if (bundleUrl.startsWith("http")) {
      try {
        const u = new URL(bundleUrl);
        if (u.pathname.startsWith(`/bundles/${payload.service}/`)) {
          bundleUrl = u.pathname;
        }
      } catch {
        /* keep */
      }
    }
    if (!bundleUrl.startsWith("/") && !bundleUrl.startsWith("http")) {
      bundleUrl = publicBundleUrl(
        config.publicBaseUrl,
        payload.service,
        payload.version,
      );
    }

    const event = store.applyDeployment({ ...payload, bundleUrl });
    // Async fan-out — do not block the response
    const subs = store.getState().subscriptions;
    void fanOutEvent(event, subs);

    sendJson(res, 202, { ok: true, event });
    return;
  }

  // Promote
  const promoteMatch = /^\/api\/services\/([^/]+)\/promote$/.exec(pathname);
  if (method === "POST" && promoteMatch) {
    try {
      const body = await readJson<{ version?: string }>(req).catch(() => ({}));
      const svc = store.promote(
        decodeURIComponent(promoteMatch[1]!),
        (body as { version?: string }).version,
      );
      sendJson(res, 200, { ok: true, service: svc });
    } catch (err) {
      sendJson(res, 400, { error: (err as Error).message });
    }
    return;
  }

  // Rollback
  const rollbackMatch = /^\/api\/services\/([^/]+)\/rollback$/.exec(pathname);
  if (method === "POST" && rollbackMatch) {
    try {
      // consume body if present
      await readJson(req).catch(() => null);
      const svc = store.rollback(decodeURIComponent(rollbackMatch[1]!));
      sendJson(res, 200, { ok: true, service: svc });
    } catch (err) {
      sendJson(res, 400, { error: (err as Error).message });
    }
    return;
  }

  // Canary
  const canaryMatch = /^\/api\/services\/([^/]+)\/canary$/.exec(pathname);
  if (method === "POST" && canaryMatch) {
    try {
      const body = await readJson<{ version: string; percent: number }>(req);
      if (!body.version || typeof body.percent !== "number") {
        sendJson(res, 400, { error: "version and percent are required" });
        return;
      }
      const svc = store.setCanary(
        decodeURIComponent(canaryMatch[1]!),
        body.version,
        body.percent,
      );
      sendJson(res, 200, { ok: true, service: svc });
    } catch (err) {
      sendJson(res, 400, { error: (err as Error).message });
    }
    return;
  }

  // Subscriptions
  if (method === "POST" && pathname === "/api/subscriptions") {
    try {
      const body = await readJson<{ url: string }>(req);
      if (!body.url) {
        sendJson(res, 400, { error: "url is required" });
        return;
      }
      const sub = store.addSubscription(body.url);
      sendJson(res, 201, { ok: true, subscription: sub });
    } catch (err) {
      sendJson(res, 400, { error: (err as Error).message });
    }
    return;
  }

  if (method === "GET" && pathname === "/api/subscriptions") {
    sendJson(res, 200, { subscriptions: store.getState().subscriptions });
    return;
  }

  const deleteSub = /^\/api\/subscriptions\/([^/]+)$/.exec(pathname);
  if (method === "DELETE" && deleteSub) {
    const ok = store.removeSubscription(decodeURIComponent(deleteSub[1]!));
    sendJson(res, ok ? 200 : 404, ok ? { ok: true } : { error: "Not found" });
    return;
  }

  // Host SPA static + fallback for / and /panel
  if (method === "GET") {
    if (
      pathname === "/" ||
      pathname === "/panel" ||
      pathname.startsWith("/panel/")
    ) {
      spaFallback(config.hostDir, res);
      return;
    }

    // Try static asset from host build
    const assetPath = safeJoin(config.hostDir, pathname.slice(1));
    if (assetPath && existsSync(assetPath) && statSync(assetPath).isFile()) {
      serveStaticFile(assetPath, res, false);
      return;
    }

    // SPA fallback for client-side routes under host
    if (
      !pathname.startsWith("/api") &&
      !pathname.startsWith("/topics") &&
      !pathname.startsWith("/bundles")
    ) {
      spaFallback(config.hostDir, res);
      return;
    }
  }

  sendJson(res, 404, { error: "Not found" });
}

export function listen(app: AppContext): Promise<AppContext> {
  return new Promise((resolve, reject) => {
    app.server.once("error", reject);
    app.server.listen(app.config.port, "0.0.0.0", () => {
      const addr = app.server.address();
      const port =
        addr && typeof addr === "object" ? addr.port : app.config.port;
      console.log(
        `[registry] listening on :${port} (data=${app.config.dataDir})`,
      );
      resolve(app);
    });
  });
}
