import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MfeSlot } from "../components/MfeSlot";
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

  // Include any extra registered services
  if (manifest) {
    for (const [id, entry] of Object.entries(manifest.services)) {
      if (!SERVICE_ORDER.includes(id as (typeof SERVICE_ORDER)[number])) {
        slots.push(entry);
      }
    }
  }

  return (
    <div className="storefront">
      <header className="storefront__hero">
        <p className="storefront__brand">MFE Lab</p>
        <h1 className="storefront__headline">Storefront Demo</h1>
        <p className="storefront__lede">
          Runtime-composed micro-frontends loaded from the live deployment
          manifest.
        </p>
        <div className="storefront__cta">
          <Link className="storefront__link" to="/panel">
            Open control panel
          </Link>
          {manifest && (
            <span className="storefront__stamp">
              Manifest {new Date(manifest.generatedAt).toLocaleTimeString()}
            </span>
          )}
        </div>
      </header>

      {error && (
        <div className="storefront__error" role="alert">
          Failed to load manifest: {error}
        </div>
      )}

      {!error && !manifest && (
        <p className="storefront__loading">Loading manifest…</p>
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
        <p className="storefront__empty">
          No services are active yet. Seed or deploy a bundle, then refresh.
        </p>
      )}
    </div>
  );
}
