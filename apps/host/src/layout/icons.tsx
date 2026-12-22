import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

export function IconStorefront(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3 9.5 5 4h14l2 5.5" />
      <path d="M3 9.5h18v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10Z" />
      <path d="M9 20v-6h6v6" />
    </svg>
  );
}

export function IconDeployments(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 19h16" />
      <path d="M7 16V9" />
      <path d="M12 16V5" />
      <path d="M17 16v-4" />
    </svg>
  );
}

export function IconMenu(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}
