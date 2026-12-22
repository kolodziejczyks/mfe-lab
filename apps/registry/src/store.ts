import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type {
  DeploymentEvent,
  DeploymentPayload,
  RegistryState,
  ServiceState,
  Subscription,
  VersionRecord,
} from "./types.js";
import { KNOWN_SERVICES } from "./types.js";

const MAX_EVENTS = 200;

export function emptyState(): RegistryState {
  const services: Record<string, ServiceState> = {};
  for (const id of KNOWN_SERVICES) {
    services[id] = {
      versions: [],
      activeVersion: null,
      canaryVersion: null,
      canaryPercent: 0,
    };
  }
  return { services, events: [], subscriptions: [] };
}

export class Store {
  readonly statePath: string;
  private state: RegistryState;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.statePath = join(dataDir, "state.json");
    this.state = this.load();
  }

  private load(): RegistryState {
    if (!existsSync(this.statePath)) {
      const initial = emptyState();
      this.persist(initial);
      return initial;
    }
    try {
      const raw = JSON.parse(
        readFileSync(this.statePath, "utf8"),
      ) as RegistryState;
      return this.normalize(raw);
    } catch {
      const initial = emptyState();
      this.persist(initial);
      return initial;
    }
  }

  private normalize(raw: RegistryState): RegistryState {
    const services = { ...emptyState().services, ...(raw.services || {}) };
    for (const id of KNOWN_SERVICES) {
      if (!services[id]) {
        services[id] = {
          versions: [],
          activeVersion: null,
          canaryVersion: null,
          canaryPercent: 0,
        };
      }
    }
    return {
      services,
      events: Array.isArray(raw.events) ? raw.events : [],
      subscriptions: Array.isArray(raw.subscriptions) ? raw.subscriptions : [],
    };
  }

  private persist(state: RegistryState = this.state): void {
    const tmp = `${this.statePath}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(state, null, 2));
    renameSync(tmp, this.statePath);
  }

  getState(): RegistryState {
    return structuredClone(this.state);
  }

  ensureService(service: string): ServiceState {
    if (!this.state.services[service]) {
      this.state.services[service] = {
        versions: [],
        activeVersion: null,
        canaryVersion: null,
        canaryPercent: 0,
      };
    }
    return this.state.services[service];
  }

  recordVersion(service: string, record: VersionRecord): void {
    const svc = this.ensureService(service);
    const idx = svc.versions.findIndex((v) => v.version === record.version);
    if (idx >= 0) {
      svc.versions[idx] = record;
    } else {
      svc.versions.unshift(record);
    }
    this.persist();
  }

  applyDeployment(payload: DeploymentPayload): DeploymentEvent {
    const svc = this.ensureService(payload.service);
    const existing = svc.versions.find((v) => v.version === payload.version);
    const record: VersionRecord = {
      version: payload.version,
      bundleUrl: payload.bundleUrl,
      commitSha: payload.commitSha,
      message: payload.message,
      uploadedAt: existing?.uploadedAt || new Date().toISOString(),
    };

    const idx = svc.versions.findIndex((v) => v.version === payload.version);
    if (idx >= 0) {
      svc.versions[idx] = { ...svc.versions[idx], ...record };
    } else {
      svc.versions.unshift(record);
    }

    const canaryPercent =
      typeof payload.canaryPercent === "number"
        ? payload.canaryPercent
        : undefined;

    if (
      canaryPercent !== undefined &&
      canaryPercent > 0 &&
      canaryPercent < 100
    ) {
      svc.canaryVersion = payload.version;
      svc.canaryPercent = canaryPercent;
      if (!svc.activeVersion) {
        svc.activeVersion = payload.version;
      }
    } else {
      svc.activeVersion = payload.version;
      svc.canaryVersion = null;
      svc.canaryPercent = 0;
    }

    const event: DeploymentEvent = {
      id: randomUUID(),
      service: payload.service,
      version: payload.version,
      bundleUrl: payload.bundleUrl,
      commitSha: payload.commitSha,
      message: payload.message,
      canaryPercent,
      timestamp: new Date().toISOString(),
    };

    this.state.events.unshift(event);
    if (this.state.events.length > MAX_EVENTS) {
      this.state.events = this.state.events.slice(0, MAX_EVENTS);
    }

    this.persist();
    return event;
  }

  promote(service: string, version?: string): ServiceState {
    const svc = this.ensureService(service);
    const target = version || svc.canaryVersion || svc.activeVersion;
    if (!target) {
      throw new Error(`No version available to promote for ${service}`);
    }
    if (!svc.versions.some((v) => v.version === target)) {
      throw new Error(`Version ${target} not found for ${service}`);
    }
    svc.activeVersion = target;
    svc.canaryVersion = null;
    svc.canaryPercent = 0;
    this.persist();
    return structuredClone(svc);
  }

  rollback(service: string): ServiceState {
    const svc = this.ensureService(service);
    if (svc.versions.length < 2) {
      throw new Error(`Need at least two versions to rollback ${service}`);
    }
    const current = svc.activeVersion;
    const previous =
      svc.versions.find((v) => v.version !== current)?.version ||
      svc.versions[1]?.version;
    if (!previous) {
      throw new Error(`No previous version for ${service}`);
    }
    svc.activeVersion = previous;
    svc.canaryVersion = null;
    svc.canaryPercent = 0;
    this.persist();
    return structuredClone(svc);
  }

  setCanary(service: string, version: string, percent: number): ServiceState {
    const svc = this.ensureService(service);
    if (!svc.versions.some((v) => v.version === version)) {
      throw new Error(`Version ${version} not found for ${service}`);
    }
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      throw new Error("canaryPercent must be between 0 and 100");
    }
    if (percent === 0) {
      svc.canaryVersion = null;
      svc.canaryPercent = 0;
    } else if (percent === 100) {
      svc.activeVersion = version;
      svc.canaryVersion = null;
      svc.canaryPercent = 0;
    } else {
      svc.canaryVersion = version;
      svc.canaryPercent = percent;
      if (!svc.activeVersion) {
        svc.activeVersion = version;
      }
    }
    this.persist();
    return structuredClone(svc);
  }

  addSubscription(url: string): Subscription {
    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("Subscription URL must be http or https");
      }
    } catch (err) {
      throw new Error(`Invalid subscription URL: ${(err as Error).message}`);
    }

    const existing = this.state.subscriptions.find((s) => s.url === url);
    if (existing) return structuredClone(existing);

    const sub: Subscription = {
      id: randomUUID(),
      url,
      createdAt: new Date().toISOString(),
    };
    this.state.subscriptions.push(sub);
    this.persist();
    return structuredClone(sub);
  }

  removeSubscription(id: string): boolean {
    const before = this.state.subscriptions.length;
    this.state.subscriptions = this.state.subscriptions.filter(
      (s) => s.id !== id,
    );
    if (this.state.subscriptions.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  /** Replace services from seed without wiping subscriptions/events unnecessarily. */
  mergeSeededServices(seed: RegistryState): void {
    for (const [id, svc] of Object.entries(seed.services)) {
      const current = this.ensureService(id);
      if (current.versions.length === 0 && svc.versions.length > 0) {
        this.state.services[id] = structuredClone(svc);
      }
    }
    this.persist();
  }
}
