import type { ReactNode } from "react";

export interface HeaderLabelItem {
  label: string;
  value: ReactNode;
  mono?: boolean;
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  labels?: HeaderLabelItem[];
  tabs?: ReactNode;
}

export function PageHeader({ title, subtitle, labels, tabs }: PageHeaderProps) {
  return (
    <header className="page-header">
      <h1 className="page-header__title">{title}</h1>
      {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
      {labels && labels.length > 0 && (
        <div className="page-header__meta">
          {labels.map((item) => (
            <div key={item.label} className="header-label">
              <span className="header-label__key">{item.label}</span>
              <span
                className={
                  item.mono
                    ? "header-label__value header-label__value--mono"
                    : "header-label__value"
                }
              >
                {item.value}
              </span>
            </div>
          ))}
        </div>
      )}
      {tabs && <div className="page-header__tabs">{tabs}</div>}
    </header>
  );
}
