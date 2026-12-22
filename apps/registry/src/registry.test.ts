import { describe, it, expect, afterEach } from "vitest";
import {
  startTestServer,
  uploadBundle,
  publishDeploy,
  type TestServer,
} from "./test-utils.js";
import { bucketFromId, resolveServiceManifest } from "./canary.js";
import type { ServiceState } from "./types.js";

let server: TestServer | null = null;

afterEach(async () => {
  if (server) {
    await server.close();
    server = null;
  }
});

describe("auth", () => {
  it("rejects upload without token", async () => {
    server = await startTestServer();
    const res = await uploadBundle(
      server,
      "coins-widget",
      "1.0.0",
      undefined,
      null,
    );
    expect(res.status).toBe(401);
  });

  it("rejects deployments with wrong token", async () => {
    server = await startTestServer();
    await uploadBundle(server, "coins-widget", "1.0.0");
    const res = await publishDeploy(
      server,
      {
        service: "coins-widget",
        version: "1.0.0",
        bundleUrl: "/bundles/coins-widget/1.0.0/index.js",
      },
      "wrong",
    );
    expect(res.status).toBe(401);
  });

  it("allows dev-deploy-token when not production", async () => {
    server = await startTestServer({
      deployToken: "custom",
      nodeEnv: "development",
    });
    const res = await uploadBundle(
      server,
      "coins-widget",
      "1.0.0",
      undefined,
      "dev-deploy-token",
    );
    expect(res.status).toBe(201);
  });
});

describe("upload & bundles", () => {
  it("uploads raw JS and serves immutable bundle", async () => {
    server = await startTestServer();
    const js =
      'export const meta = { name: "coins-widget", version: "1.0.0" };';
    const up = await uploadBundle(server, "coins-widget", "1.0.0", js);
    expect(up.status).toBe(201);
    const body = await up.json();
    expect(body.bundleUrl).toBe("/bundles/coins-widget/1.0.0/index.js");

    const get = await fetch(
      `${server!.baseUrl}/bundles/coins-widget/1.0.0/index.js`,
    );
    expect(get.status).toBe(200);
    expect(get.headers.get("content-type")).toMatch(/javascript/);
    expect(get.headers.get("cache-control")).toContain("immutable");
    expect(await get.text()).toBe(js);
  });
});

describe("topics/deployments", () => {
  it("validates reachable bundleUrl and records event", async () => {
    server = await startTestServer();
    await uploadBundle(server, "cart-summary", "1.0.0");

    const bad = await publishDeploy(server, {
      service: "cart-summary",
      version: "9.9.9",
      bundleUrl: "/bundles/cart-summary/9.9.9/index.js",
    });
    expect(bad.status).toBe(400);

    const ok = await publishDeploy(server, {
      service: "cart-summary",
      version: "1.0.0",
      bundleUrl: "/bundles/cart-summary/1.0.0/index.js",
      message: "initial",
      commitSha: "abc",
    });
    expect(ok.status).toBe(202);
    const payload = await ok.json();
    expect(payload.event.service).toBe("cart-summary");

    const state = await (await fetch(`${server.baseUrl}/api/state`)).json();
    expect(state.services["cart-summary"].activeVersion).toBe("1.0.0");
    expect(state.events[0].message).toBe("initial");
  });

  it("applies canary percent from deployment event", async () => {
    server = await startTestServer();
    await uploadBundle(server, "promo-banner", "1.0.0");
    await uploadBundle(server, "promo-banner", "1.1.0");
    await publishDeploy(server, {
      service: "promo-banner",
      version: "1.0.0",
      bundleUrl: "/bundles/promo-banner/1.0.0/index.js",
    });
    await publishDeploy(server, {
      service: "promo-banner",
      version: "1.1.0",
      bundleUrl: "/bundles/promo-banner/1.1.0/index.js",
      canaryPercent: 25,
    });

    const state = await (await fetch(`${server.baseUrl}/api/state`)).json();
    expect(state.services["promo-banner"].activeVersion).toBe("1.0.0");
    expect(state.services["promo-banner"].canaryVersion).toBe("1.1.0");
    expect(state.services["promo-banner"].canaryPercent).toBe(25);
  });
});

describe("manifest & canary bucketing", () => {
  it("resolves active versions with no-store cache", async () => {
    server = await startTestServer();
    await uploadBundle(server, "coins-widget", "1.0.0");
    await publishDeploy(server, {
      service: "coins-widget",
      version: "1.0.0",
      bundleUrl: "/bundles/coins-widget/1.0.0/index.js",
    });

    const res = await fetch(`${server.baseUrl}/manifest.json`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const manifest = await res.json();
    expect(manifest.services["coins-widget"].version).toBe("1.0.0");
    expect(manifest.services["coins-widget"].channel).toBe("stable");
  });

  it("buckets canary traffic via cookie", async () => {
    server = await startTestServer();
    await uploadBundle(server, "coins-widget", "1.0.0");
    await uploadBundle(server, "coins-widget", "2.0.0");
    await publishDeploy(server, {
      service: "coins-widget",
      version: "1.0.0",
      bundleUrl: "/bundles/coins-widget/1.0.0/index.js",
    });
    await publishDeploy(server, {
      service: "coins-widget",
      version: "2.0.0",
      bundleUrl: "/bundles/coins-widget/2.0.0/index.js",
      canaryPercent: 50,
    });

    const stable = await fetch(`${server.baseUrl}/manifest.json`, {
      headers: { Cookie: "mfe_bucket=80" },
    });
    const stableBody = await stable.json();
    expect(stableBody.services["coins-widget"].version).toBe("1.0.0");
    expect(stableBody.services["coins-widget"].channel).toBe("stable");

    const canary = await fetch(`${server.baseUrl}/manifest.json`, {
      headers: { Cookie: "mfe_bucket=10" },
    });
    const canaryBody = await canary.json();
    expect(canaryBody.services["coins-widget"].version).toBe("2.0.0");
    expect(canaryBody.services["coins-widget"].channel).toBe("canary");
  });

  it("deterministic bucketFromId and resolveServiceManifest", () => {
    expect(bucketFromId("visitor-a")).toBe(bucketFromId("visitor-a"));
    expect(bucketFromId("visitor-a")).toBeGreaterThanOrEqual(0);
    expect(bucketFromId("visitor-a")).toBeLessThan(100);

    const state: ServiceState = {
      versions: [
        {
          version: "1.0.0",
          bundleUrl: "/bundles/x/1.0.0/index.js",
          uploadedAt: new Date().toISOString(),
        },
        {
          version: "2.0.0",
          bundleUrl: "/bundles/x/2.0.0/index.js",
          uploadedAt: new Date().toISOString(),
        },
      ],
      activeVersion: "1.0.0",
      canaryVersion: "2.0.0",
      canaryPercent: 30,
    };

    expect(resolveServiceManifest("x", state, 10)?.channel).toBe("canary");
    expect(resolveServiceManifest("x", state, 50)?.channel).toBe("stable");
  });
});

describe("promote & rollback", () => {
  it("promotes canary and rolls back to previous", async () => {
    server = await startTestServer();
    await uploadBundle(server, "cart-summary", "1.0.0");
    await uploadBundle(server, "cart-summary", "1.0.1");
    await publishDeploy(server, {
      service: "cart-summary",
      version: "1.0.0",
      bundleUrl: "/bundles/cart-summary/1.0.0/index.js",
    });
    await publishDeploy(server, {
      service: "cart-summary",
      version: "1.0.1",
      bundleUrl: "/bundles/cart-summary/1.0.1/index.js",
      canaryPercent: 20,
    });

    const promote = await fetch(
      `${server.baseUrl}/api/services/cart-summary/promote`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      },
    );
    expect(promote.status).toBe(200);
    let state = await (await fetch(`${server.baseUrl}/api/state`)).json();
    expect(state.services["cart-summary"].activeVersion).toBe("1.0.1");
    expect(state.services["cart-summary"].canaryPercent).toBe(0);

    const rollback = await fetch(
      `${server.baseUrl}/api/services/cart-summary/rollback`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      },
    );
    expect(rollback.status).toBe(200);
    state = await (await fetch(`${server.baseUrl}/api/state`)).json();
    expect(state.services["cart-summary"].activeVersion).toBe("1.0.0");
  });

  it("sets canary via panel API", async () => {
    server = await startTestServer();
    await uploadBundle(server, "promo-banner", "1.0.0");
    await uploadBundle(server, "promo-banner", "1.2.0");
    await publishDeploy(server, {
      service: "promo-banner",
      version: "1.0.0",
      bundleUrl: "/bundles/promo-banner/1.0.0/index.js",
    });

    const res = await fetch(
      `${server.baseUrl}/api/services/promo-banner/canary`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: "1.2.0", percent: 40 }),
      },
    );
    expect(res.status).toBe(200);
    const state = await (await fetch(`${server.baseUrl}/api/state`)).json();
    expect(state.services["promo-banner"].canaryVersion).toBe("1.2.0");
    expect(state.services["promo-banner"].canaryPercent).toBe(40);
  });
});

describe("health & spa", () => {
  it("serves healthz and SPA routes", async () => {
    server = await startTestServer();
    const health = await fetch(`${server.baseUrl}/healthz`);
    expect(health.status).toBe(200);
    expect((await health.json()).ok).toBe(true);

    const home = await fetch(`${server.baseUrl}/`);
    expect(home.status).toBe(200);
    expect(await home.text()).toContain("host");

    const panel = await fetch(`${server.baseUrl}/panel`);
    expect(panel.status).toBe(200);
  });
});

describe("subscriptions", () => {
  it("registers webhook subscribers", async () => {
    server = await startTestServer();
    const res = await fetch(`${server.baseUrl}/api/subscriptions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "http://127.0.0.1:9/hook" }),
    });
    expect(res.status).toBe(201);
    const list = await (
      await fetch(`${server.baseUrl}/api/subscriptions`)
    ).json();
    expect(list.subscriptions).toHaveLength(1);
  });
});
