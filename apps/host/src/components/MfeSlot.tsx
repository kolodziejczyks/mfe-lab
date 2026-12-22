import { useEffect, useRef, useState } from "react";
import type { ManifestEntry, MfeModule } from "../types";
import { ErrorBoundary } from "./ErrorBoundary";

interface Props {
  entry: ManifestEntry;
  label: string;
}

function absoluteBundleUrl(url: string): string {
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return new URL(url, window.location.origin).href;
}

function SlotInner({ entry, label }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let mod: MfeModule | null = null;

    setStatus("loading");
    setError(null);

    const url = absoluteBundleUrl(entry.bundleUrl);

    (async () => {
      try {
        mod = (await import(/* @vite-ignore */ url)) as MfeModule;
        if (cancelled || !containerRef.current) return;
        if (typeof mod.mount !== "function") {
          throw new Error("Bundle does not export mount()");
        }
        mod.mount(containerRef.current, {});
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setError((err as Error).message || "Failed to load bundle");
      }
    })();

    return () => {
      cancelled = true;
      if (mod && el && typeof mod.unmount === "function") {
        try {
          mod.unmount(el);
        } catch {
          /* ignore unmount errors */
        }
      }
      el.replaceChildren();
    };
  }, [entry.bundleUrl, entry.version, entry.channel]);

  return (
    <section className="mfe-slot">
      {status === "loading" && <p className="mfe-slot__status">Loading…</p>}
      {status === "error" && (
        <div className="mfe-fallback" role="alert">
          <strong>Could not mount {label}</strong>
          <p>{error}</p>
        </div>
      )}
      <div ref={containerRef} className="mfe-slot__mount" />
      <footer className="mfe-slot__footer">
        <span className="mfe-slot__owner">{label} · owner: platform</span>
        <span className="mfe-slot__meta">
          <span
            className={`bs-chip ${
              entry.channel === "canary" ? "bs-chip--canary" : "bs-chip--ok"
            }`}
          >
            {entry.channel}
          </span>
          <span className="mfe-slot__version">v{entry.version}</span>
        </span>
      </footer>
    </section>
  );
}

export function MfeSlot(props: Props) {
  return (
    <ErrorBoundary name={props.label}>
      <SlotInner {...props} />
    </ErrorBoundary>
  );
}
