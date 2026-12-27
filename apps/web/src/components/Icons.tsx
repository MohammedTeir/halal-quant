import React from "react";

interface IconProps {
  size?: number;
}

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export function BrandMark({ size = 38 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 38 38"
      fill="none"
      className="brand-mark"
      aria-hidden="true"
    >
      <rect width="38" height="38" rx="6" fill="#0F5C45" />
      <rect x="0.75" y="0.75" width="36.5" height="36.5" rx="5.25" stroke="#7AD4B3" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M9 12v14M17 12v14M9 19h8" stroke="#F2F4F3" strokeWidth="2.2" strokeLinecap="square" />
      <path d="M23.5 23.5a4.5 4.5 0 1 1 3.1-7.8 4.5 4.5 0 0 1-3.1 7.8Z" stroke="#7AD4B3" strokeWidth="2.2" />
      <path d="M26.5 23.2L29.5 26" stroke="#7AD4B3" strokeWidth="2.2" strokeLinecap="square" />
    </svg>
  );
}

export function IconOverview({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="3" y="3" width="6" height="6" rx="1" />
      <rect x="11" y="3" width="6" height="6" rx="1" />
      <rect x="3" y="11" width="6" height="6" rx="1" />
      <rect x="11" y="11" width="6" height="6" rx="1" />
    </svg>
  );
}

export function IconSignals({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M3 10h3l2-5 4 10 2-5h3" />
    </svg>
  );
}

export function IconPortfolio({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M3 7h14v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Z" />
      <path d="M7 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

export function IconPaper({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M4 4h12v12H4z" />
      <path d="M7 8h6M7 11.5h4" />
    </svg>
  );
}

export function IconResearch({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M8 3v4.5L4.5 14a2 2 0 0 0 1.7 3h7.6a2 2 0 0 0 1.7-3L12 7.5V3" />
      <path d="M6.5 3h7" />
    </svg>
  );
}

export function IconBell({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M10 3a4.5 4.5 0 0 0-4.5 4.5V11L4 13.5h12L14.5 11V7.5A4.5 4.5 0 0 0 10 3Z" />
      <path d="M8.2 15.5a2 2 0 0 0 3.6 0" />
    </svg>
  );
}

export function IconAudit({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M4 5.5h12M4 10h12M4 14.5h8" />
    </svg>
  );
}

export function IconAccount({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <circle cx="10" cy="7" r="3" />
      <path d="M4.5 16.5a5.5 5.5 0 0 1 11 0" />
    </svg>
  );
}

export function IconAdmin({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M10 3l5.5 2.2v4.3c0 3.5-2.3 6.2-5.5 7.5-3.2-1.3-5.5-4-5.5-7.5V5.2L10 3Z" />
    </svg>
  );
}

export function IconAlert({ size = 16 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M10 3.2L17 16H3L10 3.2Z" />
      <path d="M10 8v3.5M10 13.8h.01" />
    </svg>
  );
}

export function IconMenu({ size = 20 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
    </svg>
  );
}

export function IconClose({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M5 5l10 10M15 5L5 15" />
    </svg>
  );
}

export function IconCopy({ size = 15 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="6.5" y="6.5" width="9" height="9" rx="1" />
      <path d="M4.5 12.5v-8h8" />
    </svg>
  );
}

export function IconRefresh({ size = 16 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M16 10a6 6 0 1 1-1.7-4.2L16 7.5" />
      <path d="M16 3.5v4h-4" />
    </svg>
  );
}

export function IconReviews({ size = 18 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M5 3.5h10a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Z" />
      <path d="M7.2 10.2 9.1 12l3.7-3.8" />
    </svg>
  );
}

