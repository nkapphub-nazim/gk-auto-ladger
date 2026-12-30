import React from 'react';

/** Open-lid dustbin icon specifically for Recycle Bin navigation */
export const OpenTrashIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Tilted open lid with handle */}
    <g transform="rotate(-24 5 8)">
      <path d="M3 8h15" />
      <path d="M8.5 8V6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2" />
    </g>
    {/* Dustbin body */}
    <path d="M6 10l1.1 10.2A2 2 0 0 0 9.1 22h5.8a2 2 0 0 0 2-1.8L18 10" />
    <path d="M10.2 13.5v5" />
    <path d="M13.8 13.5v5" />
  </svg>
);
