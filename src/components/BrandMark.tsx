import { useId } from 'react';

export function BrandMark({ size = 42 }: { size?: number }) {
  const gradientId = `brand-gradient-${useId().replace(/:/g, '')}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="0"
          y1="0"
          x2="40"
          y2="40"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#2A7057" />
          <stop offset="1" stopColor="#184333" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill={`url(#${gradientId})`} />
      <circle cx="20" cy="22.5" r="6.3" fill="#F6C665" />
      <path
        d="M9.5 29.4h21"
        fill="none"
        stroke="#FFF9ED"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M20 10.6v2.1M12.8 14l1.5 1.5M27.2 14l-1.5 1.5"
        fill="none"
        stroke="#FFF9ED"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}
