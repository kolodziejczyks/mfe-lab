export interface VersionRecord {
  version: string;
  bundleUrl: string;
  commitSha?: string;
  message?: string;
  uploadedAt: string;
}

export interface ServiceState {
  versions: VersionRecord[];
  activeVersion: string | null;
  canaryVersion: string | null;
  canaryPercent: number;
}

export interface DeploymentEvent {
  id: string;
  service: string;
  version: string;
  bundleUrl: string;
  commitSha?: string;
  message?: string;
  canaryPercent?: number;
  timestamp: string;
}

export interface Subscription {
  id: string;
  url: string;
  createdAt: string;
}

export interface RegistryState {
  services: Record<string, ServiceState>;
  events: DeploymentEvent[];
  subscriptions: Subscription[];
}

export interface DeploymentPayload {
  service: string;
  version: string;
  bundleUrl: string;
  commitSha?: string;
  message?: string;
  canaryPercent?: number;
}

export interface ManifestEntry {
  service: string;
  version: string;
  bundleUrl: string;
  channel: "stable" | "canary";
}

export interface Manifest {
  generatedAt: string;
  services: Record<string, ManifestEntry>;
}

export const KNOWN_SERVICES = [
  "coins-widget",
  "cart-summary",
  "promo-banner",
] as const;
export type KnownService = (typeof KNOWN_SERVICES)[number];
