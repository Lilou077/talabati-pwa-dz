export function TalabatiPinIcon({
  size = 88,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="tpPinBase" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="45%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
        <linearGradient id="tpTray" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <linearGradient id="tpGreen" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0DA85D" />
          <stop offset="55%" stopColor="#006E3A" />
          <stop offset="100%" stopColor="#004422" />
        </linearGradient>
        <linearGradient id="tpWhite" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
        <linearGradient id="tpRed" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#EF4444" />
          <stop offset="55%" stopColor="#C81E2B" />
          <stop offset="100%" stopColor="#7F1D1D" />
        </linearGradient>
        <linearGradient id="tpGloss" x1="18%" y1="0%" x2="72%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.78" />
          <stop offset="40%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <clipPath id="tpDomeClip">
          <path d="M 56 142 A 72 68 0 0 1 200 142 Z" />
        </clipPath>
        <filter id="tpDrop" x="-18%" y="-18%" width="136%" height="136%">
          <feDropShadow
            dx="0"
            dy="8"
            stdDeviation="8"
            floodColor="#0F172A"
            floodOpacity="0.2"
          />
        </filter>
      </defs>
      <g filter="url(#tpDrop)">
        {/* Map pin metallic teardrop base */}
        <path
          d="M 68 154 C 82 195, 112 225, 128 240 C 144 225, 174 195, 188 154 Z"
          fill="url(#tpPinBase)"
        />
        {/* Cloche handle */}
        <circle cx="128" cy="64" r="13" fill="url(#tpTray)" />
        <circle cx="124" cy="60" r="4" fill="#FFFFFF" opacity="0.9" />
        {/* Algerian tricolor glossy dome (no text) */}
        <g clipPath="url(#tpDomeClip)">
          <rect x="56" y="68" width="50" height="76" fill="url(#tpGreen)" />
          <rect x="106" y="68" width="44" height="76" fill="url(#tpWhite)" />
          <rect x="150" y="68" width="50" height="76" fill="url(#tpRed)" />
          {/* Crimson crescent and star emblem */}
          <g transform="translate(128, 110)">
            <path
              d="M 8 -12 A 15 15 0 1 0 8 12 A 12 12 0 1 1 8 -12 Z"
              fill="#C81E2B"
            />
            <polygon
              points="5,-6 7,-2 11,-2 8,1 9,5 5,3 1,5 2,1 -1,-2 3,-2"
              fill="#C81E2B"
            />
          </g>
          {/* Specular gloss arc */}
          <ellipse
            cx="106"
            cy="95"
            rx="48"
            ry="22"
            fill="url(#tpGloss)"
            transform="rotate(-14 106 95)"
          />
        </g>
        <path
          d="M 56 142 A 72 68 0 0 1 200 142"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        {/* Glossy silver serving tray */}
        <rect x="40" y="139" width="176" height="16" rx="8" fill="url(#tpTray)" />
        <rect
          x="48"
          y="141.5"
          width="160"
          height="3.5"
          rx="1.75"
          fill="#FFFFFF"
          opacity="0.82"
        />
      </g>
    </svg>
  );
}
