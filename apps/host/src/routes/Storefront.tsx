import { useEffect, useState } from "react";
import { MfeSlot } from "../components/MfeSlot";
import { PageHeader } from "../layout/PageHeader";
import {
  SERVICE_LABELS,
  SERVICE_ORDER,
  type Manifest,
  type ManifestEntry,
} from "../types";
import "./storefront.css";

export function Storefront() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/manifest.json", { cache: "no-store" });
        if (!res.ok) throw new Error(`manifest.json HTTP ${res.status}`);
        const data = (await res.json()) as Manifest;
        if (!cancelled) {
          setManifest(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const slots: ManifestEntry[] = SERVICE_ORDER.map(
    (id) => manifest?.services[id],
  ).filter(Boolean) as ManifestEntry[];

  if (manifest) {
    for (const [id, entry] of Object.entries(manifest.services)) {
      if (!SERVICE_ORDER.includes(id as (typeof SERVICE_ORDER)[number])) {
        slots.push(entry);
      }
    }
  }

  const activeCount = slots.length;
  const canaryCount = slots.filter((s) => s.channel === "canary").length;

  return (
    <>
      <PageHeader
        title="Storefront"
        subtitle="Runtime-composed micro-frontends resolved from the live deployment manifest."
        labels={[
          { label: "System", value: "mfe-lab" },
          { label: "Owner", value: "platform" },
          { label: "Lifecycle", value: "production" },
          {
            label: "Active Services",
            value: `${activeCount}${canaryCount ? ` (${canaryCount} canary)` : ""}`,
          },
        ]}
      />

      <div className="page-body">
        {error && (
          <div
            className="storefront__state storefront__state--error"
            role="alert"
          >
            Failed to load manifest: {error}
          </div>
        )}

        {!error && !manifest && (
          <p className="storefront__state">Loading manifest…</p>
        )}

        <div className="storefront__grid">
          {slots.map((entry) => (
            <MfeSlot
              key={`${entry.service}-${entry.version}-${entry.channel}`}
              entry={entry}
              label={SERVICE_LABELS[entry.service] || entry.service}
            />
          ))}
        </div>

        {manifest && slots.length === 0 && (
          <p className="storefront__state">
            No services are active yet. Seed or deploy a bundle, then refresh.
          </p>
        )}
      </div>
    </>
  );
}
