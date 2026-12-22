import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { IconDeployments, IconMenu, IconStorefront } from "./icons";
import "./shell.css";

interface ShellProps {
  children: ReactNode;
}

export function Shell({ children }: ShellProps) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<"unknown" | "ok" | "error">("unknown");

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch("/healthz", { cache: "no-store" });
        if (!cancelled) setHealth(res.ok ? "ok" : "error");
      } catch {
        if (!cancelled) setHealth("error");
      }
    };
    void check();
    const id = window.setInterval(() => void check(), 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  const pageTitle = location.pathname.startsWith("/panel")
    ? "Deployments"
    : "Storefront";

  return (
    <div className="app-shell">
      <button
        type="button"
        className={`shell-backdrop${open ? " shell-backdrop--visible" : ""}`}
        aria-label="Close navigation"
        onClick={() => setOpen(false)}
      />

      <aside
        className={`sidebar${open ? " sidebar--open" : ""}`}
        aria-label="Primary"
      >
        <NavLink to="/" className="sidebar__brand" end>
          <span className="sidebar__logo">MFE</span>
          <span className="sidebar__brand-text">
            <span className="sidebar__brand-name">MFE Lab</span>
            <span className="sidebar__brand-sub">Developer portal</span>
          </span>
        </NavLink>

        <nav className="sidebar__nav">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `sidebar__link${isActive ? " sidebar__link--active" : ""}`
            }
          >
            <IconStorefront className="sidebar__icon" />
            Storefront
          </NavLink>
          <NavLink
            to="/panel"
            className={({ isActive }) =>
              `sidebar__link${isActive ? " sidebar__link--active" : ""}`
            }
          >
            <IconDeployments className="sidebar__icon" />
            Deployments
          </NavLink>
        </nav>

        <div className="sidebar__footer">
          <div className="sidebar__health">
            <span
              className={`sidebar__dot${
                health === "ok"
                  ? " sidebar__dot--ok"
                  : health === "error"
                    ? " sidebar__dot--err"
                    : ""
              }`}
            />
            <span>
              Registry{" "}
              {health === "ok"
                ? "healthy"
                : health === "error"
                  ? "unreachable"
                  : "checking…"}
            </span>
          </div>
          <div className="sidebar__env">
            env: {import.meta.env.MODE || "development"}
          </div>
        </div>
      </aside>

      <div className="shell-main">
        <div className="shell-topbar">
          <button
            type="button"
            className="shell-topbar__menu"
            aria-label="Open navigation"
            onClick={() => setOpen(true)}
          >
            <IconMenu />
          </button>
          <p className="shell-topbar__title">{pageTitle}</p>
        </div>
        <div className="shell-content">{children}</div>
      </div>
    </div>
  );
}
