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

export interface MfeModule {
  mount: (el: Element, props?: Record<string, unknown>) => void;
  unmount: (el: Element) => void;
  meta?: { name: string; version: string };
}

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

export const SERVICE_ORDER = [
  "promo-banner",
  "coins-widget",
  "cart-summary",
] as const;

export const SERVICE_LABELS: Record<string, string> = {
  "promo-banner": "Promo Banner",
  "coins-widget": "Loyalty Coins",
  "cart-summary": "Mini Cart",
};
