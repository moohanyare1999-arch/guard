interface LogoProps {
  size?: number;
  className?: string;
}

/**
 * Security shield crest — gold shield with a hotel-keyhole motif and a
 * monogram bar. Rendered as inline SVG so it stays crisp and themeable.
 */
export function ShieldLogo({ size = 40, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Hotel Security Command shield"
    >
      <defs>
        <linearGradient id="hsc-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F6E6B4" />
          <stop offset="45%" stopColor="#C9A227" />
          <stop offset="100%" stopColor="#8A6B12" />
        </linearGradient>
        <linearGradient id="hsc-navy" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#16274A" />
          <stop offset="100%" stopColor="#05080F" />
        </linearGradient>
      </defs>
      <path
        d="M32 3 58 12v18.5C58 44.6 47.2 55.4 32 61 16.8 55.4 6 44.6 6 30.5V12L32 3Z"
        fill="url(#hsc-navy)"
        stroke="url(#hsc-gold)"
        strokeWidth="2.4"
      />
      <path
        d="M32 9.6 51.8 16v14.6C51.8 41.9 43.6 50.5 32 55.2 20.4 50.5 12.2 41.9 12.2 30.6V16L32 9.6Z"
        fill="none"
        stroke="url(#hsc-gold)"
        strokeWidth="1"
        opacity="0.6"
      />
      <g fill="url(#hsc-gold)">
        <path d="M32 18.5c-4.6 0-8.3 3.6-8.3 8.1 0 3.1 1.7 5.8 4.3 7.2v6.4l2.6 2.6 2.6-2.6v-2.1l-1.9-1.9 1.9-1.9v-2.6l-1.6-1.6c2-1.5 3.3-3.9 3.3-6.5 0-4.5-3.7-8.1-8.3-8.1Zm0 3.1a4.9 4.9 0 1 1 0 9.8 4.9 4.9 0 0 1 0-9.8Z" />
      </g>
      <path d="M23 46.6h18" stroke="url(#hsc-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
    </svg>
  );
}

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand">
      <ShieldLogo size={compact ? 34 : 40} />
      <div className="brand-text">
        <strong>HOTEL SECURITY</strong>
        <span>Command</span>
      </div>
    </div>
  );
}
