import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { SERVICE_LABELS, SERVICE_ORDER, type RegistryState } from "../types";
import "./panel.css";

const POLL_MS = 4000;

export function Panel() {
  const [state, setState] = useState<RegistryState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [simService, setSimService] = useState("coins-widget");
  const [simVersion, setSimVersion] = useState("1.0.0");
  const [simCanary, setSimCanary] = useState(0);
  const [simMessage, setSimMessage] = useState("Manual simulate from panel");
  const [subUrl, setSubUrl] = useState("https://httpbin.org/post");
  const [token, setToken] = useState(
    () => localStorage.getItem("mfe_deploy_token") || "dev-deploy-token",
  );

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as RegistryState;
      setState(data);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    localStorage.setItem("mfe_deploy_token", token);
  }, [token]);

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const promote = (service: string) =>
    act(`promote:${service}`, async () => {
      const res = await fetch(`/api/services/${service}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Promote failed");
    });

  const rollback = (service: string) =>
    act(`rollback:${service}`, async () => {
      const res = await fetch(`/api/services/${service}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Rollback failed");
    });

  const setCanary = (service: string, version: string, percent: number) =>
    act(`canary:${service}`, async () => {
      const res = await fetch(`/api/services/${service}/canary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version, percent }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Canary update failed");
    });

  const simulate = (e: FormEvent) => {
    e.preventDefault();
    void act("simulate", async () => {
      const bundleUrl = `/bundles/${simService}/${simVersion}/index.js`;
      const res = await fetch("/topics/deployments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          service: simService,
          version: simVersion,
          bundleUrl,
          message: simMessage,
          canaryPercent: simCanary > 0 ? simCanary : undefined,
          commitSha: "panel-simulate",
        }),
      });
      const body = await res.json();
      if (!res.ok)
        throw new Error(body.error || body.detail || "Simulate failed");
    });
  };

  const addSubscription = (e: FormEvent) => {
    e.preventDefault();
    void act("subscribe", async () => {
      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: subUrl }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Subscribe failed");
    });
  };

  const removeSubscription = (id: string) =>
    act(`unsub:${id}`, async () => {
      const res = await fetch(`/api/subscriptions/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error || "Remove failed");
      }
    });

  const serviceIds = state
    ? Array.from(new Set([...SERVICE_ORDER, ...Object.keys(state.services)]))
    : [...SERVICE_ORDER];

  return (
    <div className="panel">
      <header className="panel__header">
        <div>
          <p className="panel__brand">MFE Lab</p>
          <h1 className="panel__title">Deployment Control Panel</h1>
        </div>
        <div className="panel__header-actions">
          <Link to="/" className="panel__ghost">
            ← Storefront
          </Link>
          <button
            type="button"
            className="panel__ghost"
            onClick={() => void refresh()}
          >
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <div className="panel__banner panel__banner--error" role="alert">
          {error}
          <button type="button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {busy && <p className="panel__busy">Working: {busy}…</p>}

      <section className="panel__section">
        <h2>Services</h2>
        <div className="panel__services">
          {serviceIds.map((id) => {
            const svc = state?.services[id];
            if (!svc) {
              return (
                <article key={id} className="panel__card">
                  <h3>{SERVICE_LABELS[id] || id}</h3>
                  <p className="panel__muted">No state yet</p>
                </article>
              );
            }
            const canaryTarget =
              svc.canaryVersion ||
              svc.versions.find((v) => v.version !== svc.activeVersion)
                ?.version ||
              svc.activeVersion ||
              "";

            return (
              <article key={id} className="panel__card">
                <div className="panel__card-head">
                  <h3>{SERVICE_LABELS[id] || id}</h3>
                  <code className="panel__id">{id}</code>
                </div>
                <dl className="panel__facts">
                  <div>
                    <dt>Active</dt>
                    <dd>{svc.activeVersion || "—"}</dd>
                  </div>
                  <div>
                    <dt>Canary</dt>
                    <dd>
                      {svc.canaryVersion
                        ? `${svc.canaryVersion} @ ${svc.canaryPercent}%`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>Versions</dt>
                    <dd>{svc.versions.length}</dd>
                  </div>
                </dl>

                <div className="panel__canary">
                  <label>
                    Canary %
                    <input
                      type="range"
                      min={0}
                      max={99}
                      value={svc.canaryPercent}
                      disabled={!canaryTarget || busy !== null}
                      onChange={(e) => {
                        const percent = Number(e.target.value);
                        if (!canaryTarget) return;
                        void setCanary(id, canaryTarget, percent);
                      }}
                    />
                    <span>{svc.canaryPercent}%</span>
                  </label>
                  {canaryTarget && (
                    <select
                      value={canaryTarget}
                      onChange={(e) => {
                        void setCanary(
                          id,
                          e.target.value,
                          svc.canaryPercent || 10,
                        );
                      }}
                      disabled={busy !== null}
                    >
                      {svc.versions.map((v) => (
                        <option key={v.version} value={v.version}>
                          {v.version}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="panel__actions">
                  <button
                    type="button"
                    className="panel__btn panel__btn--primary"
                    disabled={busy !== null}
                    onClick={() => void promote(id)}
                  >
                    Promote
                  </button>
                  <button
                    type="button"
                    className="panel__btn"
                    disabled={busy !== null || svc.versions.length < 2}
                    onClick={() => void rollback(id)}
                  >
                    Rollback
                  </button>
                </div>

                <details className="panel__history">
                  <summary>Version history</summary>
                  <ul>
                    {svc.versions.map((v) => (
                      <li key={v.version}>
                        <strong>{v.version}</strong>
                        <span>{v.message || v.bundleUrl}</span>
                        <time dateTime={v.uploadedAt}>
                          {new Date(v.uploadedAt).toLocaleString()}
                        </time>
                      </li>
                    ))}
                  </ul>
                </details>
              </article>
            );
          })}
        </div>
      </section>

      <section className="panel__section panel__section--split">
        <div>
          <h2>Simulate deployment event</h2>
          <p className="panel__muted">
            Publishes a Hermes-style event to{" "}
            <code>POST /topics/deployments</code>. The bundle must already be
            uploaded and reachable.
          </p>
          <form className="panel__form" onSubmit={simulate}>
            <label>
              Deploy token
              <input
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="off"
              />
            </label>
            <label>
              Service
              <select
                value={simService}
                onChange={(e) => setSimService(e.target.value)}
              >
                {serviceIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Version
              <input
                value={simVersion}
                onChange={(e) => setSimVersion(e.target.value)}
                required
              />
            </label>
            <label>
              Canary % (0 = full promote)
              <input
                type="number"
                min={0}
                max={99}
                value={simCanary}
                onChange={(e) => setSimCanary(Number(e.target.value))}
              />
            </label>
            <label>
              Message
              <input
                value={simMessage}
                onChange={(e) => setSimMessage(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="panel__btn panel__btn--primary"
              disabled={busy !== null}
            >
              Publish event
            </button>
          </form>
        </div>

        <div>
          <h2>Webhook subscribers</h2>
          <p className="panel__muted">
            Registered URLs receive <code>POST</code> fan-out on each deployment
            event.
          </p>
          <form className="panel__form" onSubmit={addSubscription}>
            <label>
              Subscriber URL
              <input
                value={subUrl}
                onChange={(e) => setSubUrl(e.target.value)}
                placeholder="https://example.com/hooks/mfe"
                required
              />
            </label>
            <button
              type="submit"
              className="panel__btn"
              disabled={busy !== null}
            >
              Add subscription
            </button>
          </form>
          <ul className="panel__subs">
            {(state?.subscriptions || []).map((sub) => (
              <li key={sub.id}>
                <code>{sub.url}</code>
                <button
                  type="button"
                  className="panel__btn panel__btn--danger"
                  onClick={() => void removeSubscription(sub.id)}
                >
                  Remove
                </button>
              </li>
            ))}
            {state && state.subscriptions.length === 0 && (
              <li className="panel__muted">No subscribers yet.</li>
            )}
          </ul>
        </div>
      </section>

      <section className="panel__section">
        <h2>Deployment event log</h2>
        <div className="panel__log">
          {(state?.events || []).length === 0 && (
            <p className="panel__muted">No events recorded yet.</p>
          )}
          {(state?.events || []).map((ev) => (
            <article key={ev.id} className="panel__log-item">
              <header>
                <strong>{ev.service}</strong>
                <span>v{ev.version}</span>
                {typeof ev.canaryPercent === "number" && (
                  <span className="panel__tag">canary {ev.canaryPercent}%</span>
                )}
                <time dateTime={ev.timestamp}>
                  {new Date(ev.timestamp).toLocaleString()}
                </time>
              </header>
              <p>{ev.message || ev.bundleUrl}</p>
              {ev.commitSha && <code>{ev.commitSha}</code>}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
