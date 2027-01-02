import React, { useId } from 'react';

interface Props {
  size?: number;
  active?: boolean;
  className?: string;
}

/**
 * Lightweight, GPU-friendly iridescent 3D ribbed glass orb (pure SVG + CSS).
 * Zero WebGL overhead — stays silky 60fps on iPhone Safari & PWA.
 */
export default function NiroOrb({ size = 140, active = false, className = '' }: Props) {
  const uid = useId().replace(/:/g, '');

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none pointer-events-none ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Ambient aura bloom */}
      <div
        className={`absolute inset-[-14%] rounded-full blur-2xl opacity-75 ${active ? 'niro-orb-pulse' : ''}`}
        style={{
          background:
            'radial-gradient(circle at 35% 30%, rgba(114,232,255,0.65), rgba(167,139,250,0.48) 45%, rgba(244,114,182,0.34) 72%, transparent 82%)',
        }}
      />

      {/* Iridescent ribbed sphere SVG */}
      <svg
        viewBox="0 0 200 200"
        width={size}
        height={size}
        className={`relative drop-shadow-[0_18px_35px_rgba(109,90,224,0.34)] ${active ? 'niro-orb-active' : 'niro-orb-float'}`}
      >
        <defs>
          <radialGradient id={`base-${uid}`} cx="32%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#e8fdff" />
            <stop offset="28%" stopColor="#a7d8ff" />
            <stop offset="56%" stopColor="#b89aff" />
            <stop offset="82%" stopColor="#f29bd6" />
            <stop offset="100%" stopColor="#7a75f5" />
          </radialGradient>

          <linearGradient id={`ribA-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#8ff3ff" />
            <stop offset="48%" stopColor="#c4a1ff" />
            <stop offset="100%" stopColor="#ff9bd9" />
          </linearGradient>

          <linearGradient id={`ribB-${uid}`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
            <stop offset="40%" stopColor="#94e2ff" stopOpacity="0.88" />
            <stop offset="75%" stopColor="#a78bfa" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#f472b6" stopOpacity="0.85" />
          </linearGradient>

          <radialGradient id={`shade-${uid}`} cx="68%" cy="74%" r="60%">
            <stop offset="0%" stopColor="#3f36a8" stopOpacity="0.45" />
            <stop offset="55%" stopColor="#7c5ce6" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>

          <clipPath id={`clip-${uid}`}>
            <circle cx="100" cy="100" r="82" />
          </clipPath>
        </defs>

        {/* Outer pearly halo rim */}
        <circle cx="100" cy="100" r="84" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" />

        {/* Base sphere */}
        <circle cx="100" cy="100" r="82" fill={`url(#base-${uid})`} />

        {/* Swirling sculpted ribs */}
        <g clipPath={`url(#clip-${uid})`}>
          <g transform="rotate(-28 100 100)">
            {[16, 40, 64, 88, 112, 136, 160, 184].map((y, idx) => (
              <g key={y}>
                <ellipse
                  cx="100"
                  cy={y}
                  rx="115"
                  ry="20"
                  fill={idx % 2 === 0 ? `url(#ribA-${uid})` : `url(#ribB-${uid})`}
                  opacity={idx % 2 === 0 ? 0.92 : 0.78}
                />
                <ellipse
                  cx="100"
                  cy={y - 3}
                  rx="112"
                  ry="16"
                  fill="none"
                  stroke="rgba(255,255,255,0.72)"
                  strokeWidth="2.4"
                  opacity="0.85"
                />
                <ellipse
                  cx="100"
                  cy={y + 8}
                  rx="112"
                  ry="14"
                  fill="none"
                  stroke="rgba(86,62,196,0.28)"
                  strokeWidth="3.5"
                />
              </g>
            ))}
          </g>

          {/* Deep volumetric shading */}
          <circle cx="100" cy="100" r="82" fill={`url(#shade-${uid})`} />

          {/* Crisp specular gloss highlight */}
          <ellipse
            cx="72"
            cy="56"
            rx="34"
            ry="20"
            transform="rotate(-28 72 56)"
            fill="rgba(255,255,255,0.52)"
          />
          <ellipse
            cx="62"
            cy="46"
            rx="14"
            ry="7"
            transform="rotate(-28 62 46)"
            fill="rgba(255,255,255,0.82)"
          />
        </g>

        {/* Bottom cyan bounce light */}
        <path
          d="M 48 152 A 76 76 0 0 0 156 146"
          fill="none"
          stroke="rgba(130, 240, 255, 0.72)"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
