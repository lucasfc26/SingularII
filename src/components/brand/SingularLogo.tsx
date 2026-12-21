/* ------------------------------------------------------------------
   SingularII brand (public/LogoNovo.png redrawn as SVG): a thin, wide
   geometric wordmark in brushed silver where the G is a black hole —
   black shadow, glowing photon ring and a tilted orange accretion disk.
   Vector, so it is sharp at any size and follows the light/dark theme
   (--logo-hi / --logo-mid / --logo-lo in index.css).
------------------------------------------------------------------- */
import { useId, type CSSProperties } from 'react';
import { cn } from '@/utils/cn';

/** Cap height = 100 units; strokes are drawn on their centre line and clipped to the cap band. */
const STROKE = 11;
const GLYPHS: Record<string, { w: number; d: string }> = {
  S: { w: 140, d: 'M140 5.5H27.5A22 22 0 0 0 5.5 27.5V28A22 22 0 0 0 27.5 50H112.5A22 22 0 0 1 134.5 72V72.5A22 22 0 0 1 112.5 94.5H0' },
  I: { w: 11, d: 'M5.5 0V100' },
  N: { w: 125, d: 'M5.5 100V5.5L119.5 94.5V0' },
  U: { w: 135, d: 'M5.5 0V67A27.5 27.5 0 0 0 33 94.5H102A27.5 27.5 0 0 0 129.5 67V0' },
  L: { w: 112, d: 'M5.5 0V94.5H112' },
  A: { w: 140, d: 'M0 100L70 8.5L140 100' },
  R: { w: 134, d: 'M5.5 100V5.5H101A26 26 0 0 1 101 57.5H5.5M72 57.5L134 100' },
};
const WORD = ['S', 'I', 'N', 'G', 'U', 'L', 'A', 'R', 'I', 'I'] as const;

type Spacing = 'wide' | 'tight';
const SPACING: Record<Spacing, { gap: number; slot: number; reach: number; pad: number }> = {
  // as in the artwork: airy letters and a wide disk
  wide: { gap: 78, slot: 430, reach: 205, pad: 70 },
  // navigation bars: same letters, closer together
  tight: { gap: 44, slot: 214, reach: 128, pad: 34 },
};

function layout(spacing: Spacing) {
  const { gap, slot } = SPACING[spacing];
  let x = 0;
  const items = WORD.map((ch) => {
    const w = ch === 'G' ? slot : GLYPHS[ch]!.w;
    const item = { ch, x, w };
    x += w + gap;
    return item;
  });
  return { items, width: x - gap };
}

/** Stable, selector-safe ids for gradients and clips (several logos share a page). */
const useIds = () => {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (name: string) => `sg-${raw}-${name}`;
};

/* ------------------------------------------------------------------ black hole */

const TILT = -13;
/** Shadow radius (cap height = 100): the hole is larger than the letters, as in the artwork. */
const HOLE = 66;
/** Accretion disk as streaky rings, hottest (white-gold) inside, deep orange outside. */
function rings(reach: number) {
  const n = 8;
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const rx = HOLE + 16 + t * (reach - HOLE - 16);
    const on = rx * (0.9 + (i % 3) * 0.35);
    const off = rx * (0.06 + (i % 2) * 0.05);
    return {
      rx,
      ry: rx * 0.165,
      width: 5.2 - t * 3.4,
      opacity: 0.95 - t * 0.62,
      color: t < 0.25 ? '#fff1d6' : t < 0.5 ? '#ffc477' : t < 0.75 ? '#ff9442' : '#ff6a22',
      dash: `${on.toFixed(1)} ${off.toFixed(1)}`,
      /** one full dash pattern: the flow loops without a jump */
      period: Number(on.toFixed(1)) + Number(off.toFixed(1)),
      speed: 3 + i * 1.4,
    };
  });
}

/** Hot gas specks scattered along the disk (deterministic: same drawing on every render). */
function specks(reach: number) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 34 }, () => {
    const a = rnd() * Math.PI * 2;
    const rx = HOLE + 20 + rnd() * (reach - HOLE);
    return { x: Math.cos(a) * rx, y: Math.sin(a) * rx * 0.2 + (rnd() - 0.5) * 8, r: 0.8 + rnd() * 1.6, o: 0.35 + rnd() * 0.6, front: Math.sin(a) > 0 };
  });
}

function BlackHoleArt({ id, reach, animated }: { id: (n: string) => string; reach: number; animated?: boolean }) {
  const rs = rings(reach);
  const dots = specks(reach);
  const mid = (HOLE + 16 + reach) / 2;
  const ring = (front: boolean) => (
    <g transform={`rotate(${TILT})`}>
      <g clipPath={front ? `url(#${id('front')})` : undefined}>
        {/* incandescent body of the disk behind the streaks */}
        <ellipse rx={mid} ry={mid * 0.165} fill="none" stroke="#ff8a3a" strokeWidth={(reach - HOLE) * 0.2} strokeOpacity="0.32" filter={`url(#${id('glow')})`} />
        {dots.filter((d) => d.front === front).map((d, i) => <circle key={`d${i}`} cx={d.x} cy={d.y} r={d.r} fill="#ffd9a8" opacity={d.o} />)}
        {rs.map((r, i) => (
          <ellipse
            key={i}
            rx={r.rx}
            ry={r.ry}
            fill="none"
            stroke={r.color}
            strokeWidth={r.width}
            strokeOpacity={r.opacity}
            strokeDasharray={r.dash}
            strokeLinecap="round"
            className={animated ? 'sg-flow' : undefined}
            style={animated ? ({ animationDuration: `${r.speed * 3}s`, '--sg-dash': -r.period * 3 } as CSSProperties) : undefined}
          />
        ))}
      </g>
    </g>
  );
  return (
    <g>
      <defs>
        <radialGradient id={id('halo')}>
          <stop offset="0.3" stopColor="#ff9a45" stopOpacity="0.55" />
          <stop offset="0.6" stopColor="#ff7a2a" stopOpacity="0.16" />
          <stop offset="1" stopColor="#ff7a2a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('photon')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff6e4" />
          <stop offset="0.45" stopColor="#ffb25c" />
          <stop offset="1" stopColor="#ff6a22" />
        </linearGradient>
        <clipPath id={id('front')}>
          <rect x={-reach - 20} y={0} width={(reach + 20) * 2} height={reach} />
        </clipPath>
        <filter id={id('glow')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <ellipse rx={reach * 0.95} ry={reach * 0.5} fill={`url(#${id('halo')})`} transform={`rotate(${TILT})`} />
      {/* back of the disk, then the shadow covers what lies behind the hole */}
      {ring(false)}
      <circle r={HOLE + 9} fill="none" stroke="#ff9442" strokeWidth="16" strokeOpacity="0.6" filter={`url(#${id('glow')})`} />
      <circle r={HOLE} fill="#010103" />
      {/* photon ring: the lensed far side of the disk, brighter where the gas moves towards us */}
      <circle r={HOLE + 4} fill="none" stroke={`url(#${id('photon')})`} strokeWidth="6" />
      <circle r={HOLE + 4} fill="none" stroke="#fff3dc" strokeWidth="1.4" strokeOpacity="0.85" />
      {/* near side of the disk, in front of the shadow */}
      {ring(true)}
    </g>
  );
}

/* ------------------------------------------------------------------ public components */

export interface WordmarkProps {
  className?: string;
  spacing?: Spacing;
  /** horizontal light streak through the letters (as in the artwork) */
  flare?: boolean;
  /** disk flowing (loading screen) */
  animated?: boolean;
  /** letters appear from the black hole outwards (loading screen) */
  reveal?: boolean;
  style?: CSSProperties;
  title?: string;
}

/** Full logo: SIN◉ULARII. Height controls the size (cap height ≈ 100/(100 + 2·pad) of it). */
export function Wordmark({ className, spacing = 'tight', flare, animated, reveal, style, title = 'SingularII' }: WordmarkProps) {
  const id = useIds();
  const { items, width } = layout(spacing);
  const { pad, reach } = SPACING[spacing];
  const g = items.find((x) => x.ch === 'G')!;
  const cx = g.x + g.w / 2;
  const extra = Math.max(0, reach - g.w / 2 - g.x); // disk wider than the left part (never, kept for safety)
  const flareX = flare ? 140 : 0;
  const vbX = -Math.max(flareX, extra);
  const vbW = width - vbX + (flare ? 40 : 0);
  return (
    <svg
      viewBox={`${vbX} ${-pad} ${vbW} ${100 + pad * 2}`}
      className={cn('block overflow-visible', className)}
      style={style}
      role="img"
      aria-label={title}
    >
      <defs>
        <linearGradient id={id('metal')} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
          <stop offset="0" style={{ stopColor: 'var(--logo-hi, #ffffff)' }} />
          <stop offset="0.55" style={{ stopColor: 'var(--logo-mid, #e7ebf4)' }} />
          <stop offset="1" style={{ stopColor: 'var(--logo-lo, #97a1b5)' }} />
        </linearGradient>
        <clipPath id={id('cap')}>
          <rect x={vbX} y="0" width={vbW} height="100" />
        </clipPath>
        {flare && (
          <linearGradient id={id('flare')} gradientUnits="userSpaceOnUse" x1={vbX} y1="0" x2={width} y2="0">
            <stop offset="0" stopColor="#cfe0ff" stopOpacity="0" />
            <stop offset={String((cx - vbX) / (width - vbX) * 0.55)} stopColor="#dfe9ff" stopOpacity="0.75" />
            <stop offset={String((cx - vbX) / (width - vbX))} stopColor="#fff4e0" stopOpacity="0.9" />
            <stop offset="0.82" stopColor="#dfe9ff" stopOpacity="0.25" />
            <stop offset="1" stopColor="#cfe0ff" stopOpacity="0" />
          </linearGradient>
        )}
      </defs>

      {flare && (
        <g className={reveal ? 'sg-flare' : undefined} style={{ transformOrigin: `${cx}px 50px` }}>
          <rect x={vbX} y="47" width={vbW} height="6" fill={`url(#${id('flare')})`} opacity="0.35" />
          <rect x={vbX} y="49.4" width={vbW} height="1.2" fill={`url(#${id('flare')})`} />
        </g>
      )}

      <g clipPath={`url(#${id('cap')})`} fill="none" stroke={`url(#${id('metal')})`} strokeWidth={STROKE} strokeLinejoin="miter" strokeMiterlimit={10}>
        {items.filter((x) => x.ch !== 'G').map(({ ch, x }, i) => (
          <path
            key={i}
            d={GLYPHS[ch]!.d}
            transform={`translate(${x} 0)`}
            className={reveal ? 'sg-letter' : undefined}
            style={reveal ? { animationDelay: `${0.65 + Math.abs(x - cx) / width * 1.68}s` } : undefined}
          />
        ))}
      </g>

      <g transform={`translate(${cx} 50)`}>
        <g className={reveal ? 'sg-core' : undefined}>
          <BlackHoleArt id={id} reach={reach} animated={animated} />
        </g>
      </g>
    </svg>
  );
}

/** The black hole alone (favicon-like mark): compact spaces, avatars of the brand, loaders. */
export function Emblem({ className, animated, style, title }: { className?: string; animated?: boolean; style?: CSSProperties; title?: string }) {
  const id = useIds();
  const reach = 132;
  return (
    <svg viewBox="-140 -140 280 280" className={cn('block', className)} style={style} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <BlackHoleArt id={id} reach={reach} animated={animated} />
    </svg>
  );
}
