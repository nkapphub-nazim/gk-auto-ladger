import React from 'react';

interface IconProps {
  className?: string;
}

/** 2×2 solid rounded royal-blue grid icon matching the mobile menu reference design. */
export const NavDashboardIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect x="3" y="3" width="9.5" height="9.5" rx="2.6" fill="#1D4ED8" />
    <rect x="15.5" y="3" width="9.5" height="9.5" rx="2.6" fill="#2563EB" />
    <rect x="3" y="15.5" width="9.5" height="9.5" rx="2.6" fill="#2563EB" />
    <rect x="15.5" y="15.5" width="9.5" height="9.5" rx="2.6" fill="#1D4ED8" />
  </svg>
);

/** Glossy sky-blue magnifying glass icon. */
export const NavSearchIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M17.8 17.8L23.5 23.5"
      stroke="#1E3A8A"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
    <circle cx="12" cy="12" r="7.5" fill="url(#gkSearchLens)" stroke="#1D4ED8" strokeWidth="2.2" />
    <path
      d="M8.4 10.6C8.8 8.9 10.2 7.7 11.9 7.6"
      stroke="#FFFFFF"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <defs>
      <radialGradient id="gkSearchLens" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(10 9.5) rotate(45) scale(11)">
        <stop offset="0%" stopColor="#E0F2FE" />
        <stop offset="55%" stopColor="#7DD3FC" />
        <stop offset="100%" stopColor="#38BDF8" />
      </radialGradient>
    </defs>
  </svg>
);

/** Colorful cobalt spiral notebook with tilted yellow/orange pencil icon. */
export const NavEntryIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    {/* Notebook base */}
    <rect x="6" y="3.5" width="13.5" height="20.5" rx="2.5" fill="#1D4ED8" />
    <rect x="6" y="3.5" width="3" height="20.5" rx="1.4" fill="#1E3A8A" />
    {/* Notebook lines & header */}
    <rect x="10.8" y="6.2" width="6.5" height="2.2" rx="0.8" fill="#DBEAFE" />
    <rect x="10.8" y="10.5" width="5.5" height="1.4" rx="0.7" fill="#93C5FD" />
    <rect x="10.8" y="13.5" width="5" height="1.4" rx="0.7" fill="#93C5FD" />
    {/* Spiral rings */}
    <rect x="4" y="6.5" width="3.8" height="1.8" rx="0.9" fill="#64748B" />
    <rect x="4" y="10.6" width="3.8" height="1.8" rx="0.9" fill="#64748B" />
    <rect x="4" y="14.7" width="3.8" height="1.8" rx="0.9" fill="#64748B" />
    <rect x="4" y="18.8" width="3.8" height="1.8" rx="0.9" fill="#64748B" />
    {/* Tilted pencil */}
    <g transform="translate(19.5 14) rotate(32)">
      <rect x="-2" y="-7.5" width="4" height="11.5" rx="0.8" fill="#F59E0B" />
      <rect x="-2" y="-7.5" width="4" height="2.4" rx="0.8" fill="#FB7185" />
      <rect x="-2" y="-5.2" width="4" height="1.3" fill="#CBD5E1" />
      <rect x="-0.5" y="-3.8" width="1.1" height="7.8" fill="#FDE68A" />
      <path d="M-2 4L0 8.2L2 4H-2Z" fill="#FED7AA" />
      <path d="M-0.7 6.8L0 8.2L0.7 6.8H-0.7Z" fill="#1E293B" />
    </g>
  </svg>
);

/** Vibrant colorful bar chart with upward navy trend arrow. */
export const NavReportsIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    {/* Trend arrow */}
    <path
      d="M5.5 14.5L11.2 10L15.4 12.2L22.2 5.2"
      stroke="#1E3A5F"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="dark:stroke-slate-200"
    />
    <path
      d="M18.2 5.2H22.2V9.2"
      stroke="#1E3A5F"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="dark:stroke-slate-200"
    />
    {/* Colorful ascending bars */}
    <rect x="4.8" y="16.5" width="3.6" height="6" rx="1" fill="#3B82F6" />
    <rect x="9.9" y="13.5" width="3.6" height="9" rx="1" fill="#A855F7" />
    <rect x="15" y="15.2" width="3.6" height="7.3" rx="1" fill="#F59E0B" />
    <rect x="20.1" y="10.8" width="3.6" height="11.7" rx="1" fill="#06B6D4" />
    {/* Baseline */}
    <rect x="3" y="22.5" width="22" height="1.8" rx="0.9" fill="#334155" className="dark:fill-slate-300" />
  </svg>
);

/** Clean 3-bar menu icon with royal-blue notification dot at top right. */
export const NavMenuIcon: React.FC<IconProps & { showDot?: boolean }> = ({
  className = 'w-6 h-6',
  showDot = true,
}) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="8.5" width="16.5" height="2.6" rx="1.3" fill="#334155" className="dark:fill-slate-200" />
    <rect x="4" y="14" width="19.5" height="2.6" rx="1.3" fill="#334155" className="dark:fill-slate-200" />
    <rect x="4" y="19.5" width="19.5" height="2.6" rx="1.3" fill="#334155" className="dark:fill-slate-200" />
    {showDot && <circle cx="22.5" cy="7.5" r="3" fill="#2563EB" />}
  </svg>
);
