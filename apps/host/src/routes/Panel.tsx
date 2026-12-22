import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { PageHeader } from "../layout/PageHeader";
import { SERVICE_LABELS, SERVICE_ORDER, type RegistryState } from "../types";
import "./panel.css";

const POLL_MS = 4000;

type PanelTab = "services" | "canary" | "events" | "manifest";

export function Panel() {
  const [tab, setTab] = useState<PanelTab>("services");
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

  const serviceIds = useMemo(
    () =>
      state
        ? Array.from(
            new Set([...SERVICE_ORDER, ...Object.keys(state.services)]),
          )
        : [...SERVICE_ORDER],
    [state],
  );

  const activeServices = useMemo(() => {
    if (!state) return 0;
    return Object.values(state.services).filter((s) => s.activeVersion).length;
  }, [state]);

  const canaryServices = useMemo(() => {
    if (!state) return 0;
    return Object.values(state.services).filter(
      (s) => s.canaryVersion && s.canaryPercent > 0,
    ).length;
  }, [state]);

  const manifestPreview = useMemo(() => {
    if (!state) return null;
    const services: Record<
      string,
      {
        service: string;
        version: string | null;
        canaryVersion: string | null;
        canaryPercent: number;
        versions: string[];
      }
    > = {};
    for (const id of serviceIds) {
      const svc = state.services[id];
      services[id] = {
        service: id,
        version: svc?.activeVersion ?? null,
        canaryVersion: svc?.canaryVersion ?? null,
        canaryPercent: svc?.canaryPercent ?? 0,
        versions: (svc?.versions || []).map((v) => v.version),
      };
    }
    return {
      generatedAt: new Date().toISOString(),
      services,
      eventCount: state.events.length,
      subscriptionCount: state.subscriptions.length,
    };
  }, [state, serviceIds]);

  return (
    <>
      <PageHeader
        title="Deployments"
        subtitle="Control plane for micro-frontend registry state, canary traffic, and deployment events."
        labels={[
          { label: "System", value: "mfe-registry" },
          { label: "Owner", value: "platform" },
          { label: "Lifecycle", value: "production" },
          {
            label: "Active Services",
            value: `${activeServices}${canaryServices ? ` · ${canaryServices} canary` : ""}`,
          },
        ]}
        tabs={
          <>
            {(
              [
                ["services", "Services"],
                ["canary", "Canary & Rollback"],
                ["events", "Deployment Events"],
                ["manifest", "Manifest JSON"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`page-tab${tab === id ? " page-tab--active" : ""}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </>
        }
      />

      <div className="page-body">
        {error && (
          <div className="bs-alert" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        )}

        {busy && <p className="bs-busy">Working: {busy}…</p>}

        <div className="panel-toolbar">
          <button
            type="button"
            className="bs-btn"
            onClick={() => void refresh()}
          >
            Refresh
          </button>
        </div>

        {tab === "services" && (
          <div className="bs-table-wrap">
            <table className="bs-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Status</th>
                  <th>Active</th>
                  <th>Canary</th>
                  <th>Versions</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {serviceIds.map((id) => {
                  const svc = state?.services[id];
                  if (!svc) {
                    return (
                      <tr key={id}>
                        <td>
                          <strong>{SERVICE_LABELS[id] || id}</strong>
                          <div className="mono bs-muted">{id}</div>
                        </td>
                        <td>
                          <span className="bs-chip bs-chip--neutral">
                            unknown
                          </span>
                        </td>
                        <td colSpan={4} className="bs-muted">
                          No state yet
                        </td>
                      </tr>
                    );
                  }
                  const latest = svc.versions[0];
                  const hasCanary =
                    Boolean(svc.canaryVersion) && svc.canaryPercent > 0;
                  return (
                    <tr key={id}>
                      <td>
                        <strong>{SERVICE_LABELS[id] || id}</strong>
                        <div className="mono bs-muted">{id}</div>
                      </td>
                      <td>
                        <span
                          className={`bs-chip ${
                            hasCanary
                              ? "bs-chip--canary"
                              : svc.activeVersion
                                ? "bs-chip--ok"
                                : "bs-chip--error"
                          }`}
                        >
                          {hasCanary
                            ? "canary"
                            : svc.activeVersion
                              ? "active"
                              : "inactive"}
                        </span>
                      </td>
                      <td className="mono">{svc.activeVersion || "—"}</td>
                      <td className="mono">
                        {hasCanary
                          ? `${svc.canaryVersion} @ ${svc.canaryPercent}%`
                          : "—"}
                      </td>
                      <td>{svc.versions.length}</td>
                      <td className="mono">
                        {latest
                          ? new Date(latest.uploadedAt).toLocaleString()
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === "canary" && (
          <div className="bs-table-wrap">
            <table className="bs-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Canary traffic</th>
                  <th>Actions</th>
                  <th>History</th>
                </tr>
              </thead>
              <tbody>
                {serviceIds.map((id) => {
                  const svc = state?.services[id];
                  if (!svc) {
                    return (
                      <tr key={id}>
                        <td>
                          <strong>{SERVICE_LABELS[id] || id}</strong>
                        </td>
                        <td colSpan={3} className="bs-muted">
                          No state yet
                        </td>
                      </tr>
                    );
                  }
                  const canaryTarget =
                    svc.canaryVersion ||
                    svc.versions.find((v) => v.version !== svc.activeVersion)
                      ?.version ||
                    svc.activeVersion ||
                    "";

                  return (
                    <tr key={id}>
                      <td>
                        <strong>{SERVICE_LABELS[id] || id}</strong>
                        <div className="mono bs-muted">{id}</div>
                        <div className="bs-muted" style={{ marginTop: 4 }}>
                          Active:{" "}
                          <span className="mono">
                            {svc.activeVersion || "—"}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="panel-canary-cell">
                          <label>
                            <span>Percent</span>
                            <span className="mono">{svc.canaryPercent}%</span>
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
                              aria-label={`Canary version for ${id}`}
                            >
                              {svc.versions.map((v) => (
                                <option key={v.version} value={v.version}>
                                  {v.version}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="bs-table__actions">
                          <button
                            type="button"
                            className="bs-btn bs-btn--primary"
                            disabled={busy !== null}
                            onClick={() => void promote(id)}
                          >
                            Promote
                          </button>
                          <button
                            type="button"
                            className="bs-btn"
                            disabled={busy !== null || svc.versions.length < 2}
                            onClick={() => void rollback(id)}
                          >
                            Rollback
                          </button>
                        </div>
                      </td>
                      <td>
                        <details className="panel-history">
                          <summary>Version history</summary>
                          <ul>
                            {svc.versions.map((v) => (
                              <li key={v.version}>
                                <strong className="mono">{v.version}</strong>
                                <span className="bs-muted">
                                  {v.message || v.bundleUrl}
                                </span>
                                <time dateTime={v.uploadedAt}>
                                  {new Date(v.uploadedAt).toLocaleString()}
                                </time>
                              </li>
                            ))}
                          </ul>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === "events" && (
          <div className="bs-grid-2">
            <div className="bs-card">
              <h2 className="bs-card__title">Simulate deployment event</h2>
              <p className="bs-card__desc">
                Publishes a Hermes-style event to{" "}
                <code>POST /topics/deployments</code>. The bundle must already
                be uploaded and reachable.
              </p>
              <form className="bs-form" onSubmit={simulate}>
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
                  className="bs-btn bs-btn--primary"
                  disabled={busy !== null}
                >
                  Publish event
                </button>
              </form>
            </div>

            <div className="bs-card">
              <h2 className="bs-card__title">Webhook subscribers</h2>
              <p className="bs-card__desc">
                Registered URLs receive <code>POST</code> fan-out on each
                deployment event.
              </p>
              <form className="bs-form" onSubmit={addSubscription}>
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
                  className="bs-btn"
                  disabled={busy !== null}
                >
                  Add subscription
                </button>
              </form>
              <ul className="panel-subs">
                {(state?.subscriptions || []).map((sub) => (
                  <li key={sub.id}>
                    <code className="mono">{sub.url}</code>
                    <button
                      type="button"
                      className="bs-btn bs-btn--danger"
                      onClick={() => void removeSubscription(sub.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
                {state && state.subscriptions.length === 0 && (
                  <li className="bs-muted">No subscribers yet.</li>
                )}
              </ul>
            </div>

            <div className="bs-card" style={{ gridColumn: "1 / -1" }}>
              <h2 className="bs-card__title">Event log</h2>
              <p className="bs-card__desc">
                Recent deployment events recorded by the registry.
              </p>
              <div className="bs-table-wrap">
                <table className="bs-table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Version</th>
                      <th>Channel</th>
                      <th>Message</th>
                      <th>Commit</th>
                      <th>Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(state?.events || []).length === 0 && (
                      <tr>
                        <td colSpan={6} className="bs-muted">
                          No events recorded yet.
                        </td>
                      </tr>
                    )}
                    {(state?.events || []).map((ev) => (
                      <tr key={ev.id}>
                        <td>
                          <strong>{ev.service}</strong>
                        </td>
                        <td className="mono">v{ev.version}</td>
                        <td>
                          {typeof ev.canaryPercent === "number" ? (
                            <span className="bs-chip bs-chip--canary">
                              canary {ev.canaryPercent}%
                            </span>
                          ) : (
                            <span className="bs-chip bs-chip--ok">stable</span>
                          )}
                        </td>
                        <td>{ev.message || ev.bundleUrl}</td>
                        <td className="mono">{ev.commitSha || "—"}</td>
                        <td className="mono">
                          <time dateTime={ev.timestamp}>
                            {new Date(ev.timestamp).toLocaleString()}
                          </time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === "manifest" && (
          <div className="bs-card">
            <h2 className="bs-card__title">Registry snapshot</h2>
            <p className="bs-card__desc">
              Derived view of active versions, canary configuration, and event
              counts from <code>/api/state</code>.
            </p>
            <pre className="panel-manifest">
              {manifestPreview
                ? JSON.stringify(manifestPreview, null, 2)
                : "Loading…"}
            </pre>
          </div>
        )}
      </div>
    </>
  );
}
