import { useEffect, useRef } from 'react';
import { cn } from '@/utils/cn';

/** Construction of the Física UFC mark, in milliseconds. */
export const FISICA_BUILD_MS = 2600;

const W = 1184;
const H = 844;
const ARCO = '/logos/Fisica%20UFC%20Arco.png';
const SETAS = '/logos/Fisica%20UFC%20Setas.png';
const FULL = '/logos/Fisica%20UFC%20MELHORADO.png';

type Parts = {
  ring: ImageData;
  text: ImageData;
  bars: [ImageData, ImageData, ImageData];
  ringOrder: number[];
};

type Ready = { parts: Parts; full: HTMLImageElement; lightText: ImageData };

let ready: Promise<Ready> | null = null;

function loadImage(src: string) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

function lightTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light';
}

/** White lettering disappears on the light page, so the name is redrawn in graphite. */
function darkenText(text: ImageData) {
  const out = new ImageData(W, H);
  for (let i = 0; i < text.data.length; i += 4) {
    if (text.data[i + 3] < 4) continue;
    out.data[i] = 28;
    out.data[i + 1] = 35;
    out.data[i + 2] = 56;
    out.data[i + 3] = text.data[i + 3];
  }
  return out;
}

/** Decode and split the Física artwork before the intro animation starts. */
export function prepareFisicaMark() {
  if (!ready) {
    ready = Promise.all([loadImage(ARCO), loadImage(FULL), loadImage(SETAS)]).then(async ([arco, full, setas]) => {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        requestAnimationFrame(done);
        window.setTimeout(done, 48);
      });
      const parts = splitLogo(arco, full, setas);
      return { parts, full, lightText: darkenText(parts.text) };
    });
  }
  return ready;
}

function readPixels(img: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, W, H);
  return ctx.getImageData(0, 0, W, H);
}

function blank() {
  return new ImageData(W, H);
}

function copyPixel(target: ImageData, source: ImageData, i: number) {
  target.data[i] = source.data[i];
  target.data[i + 1] = source.data[i + 1];
  target.data[i + 2] = source.data[i + 2];
  target.data[i + 3] = source.data[i + 3];
}

/**
 * Split the improved logo itself into the arc, the name and the three gold streaks.
 * The separate arc and streak files only decide which pixels belong to each part,
 * so the finished layers add back up to the same image.
 */
function splitLogo(arco: HTMLImageElement, full: HTMLImageElement, setas: HTMLImageElement): Parts {
  const arcPx = readPixels(arco);
  const fullPx = readPixels(full);
  const barPx = readPixels(setas);
  const ring = blank();
  const text = blank();
  const bars: [ImageData, ImageData, ImageData] = [blank(), blank(), blank()];

  for (let i = 0; i < fullPx.data.length; i += 4) {
    if (fullPx.data[i + 3] < 4) continue;
    const r = fullPx.data[i];
    const g = fullPx.data[i + 1];
    const b = fullPx.data[i + 2];
    const blue = b > r + 15 && b > g;
    const gold = r > 140 && g > 80 && b < 130;
    const inArc = arcPx.data[i + 3] >= 8;
    const inGold = barPx.data[i + 3] >= 8 && barPx.data[i] > 120 && barPx.data[i + 1] > 70;
    if (inArc || blue) copyPixel(ring, fullPx, i);
    else if (gold || inGold) {
      const y = Math.floor(i / 4 / W);
      copyPixel(bars[y < 572 ? 0 : y < 674 ? 1 : 2], fullPx, i);
    } else copyPixel(text, fullPx, i);
  }

  return { ring, text, bars, ringOrder: orderRing(ring) };
}

/**
 * Walk the blue arc from the lower tip to the upper tip.
 * The largest angular gap is the opening, and the lower tip starts the stroke.
 */
function orderRing(ring: ImageData) {
  const pts: { i: number; y: number; a: number }[] = [];
  let minX = W;
  let minY = H;
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i < ring.data.length; i += 4) {
    if (ring.data[i + 3] < 4) continue;
    const x = (i / 4) % W;
    const y = Math.floor(i / 4 / W);
    pts.push({ i, y, a: 0 });
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  for (const p of pts) {
    const x = (p.i / 4) % W;
    p.a = Math.atan2(p.y - cy, x - cx);
  }
  pts.sort((a, b) => a.a - b.a);

  let gapAt = 0;
  let gap = -1;
  for (let i = 0; i < pts.length; i++) {
    const next = pts[(i + 1) % pts.length];
    let d = next.a - pts[i].a;
    if (i === pts.length - 1) d += Math.PI * 2;
    if (d > gap) {
      gap = d;
      gapAt = i;
    }
  }

  const beforeGap = pts[gapAt];
  const afterGap = pts[(gapAt + 1) % pts.length];
  const order: number[] = [];
  if (beforeGap.y >= afterGap.y) {
    for (let k = 0; k < pts.length; k++) order.push(pts[(gapAt - k + pts.length) % pts.length].i);
  } else {
    for (let k = 0; k < pts.length; k++) order.push(pts[(gapAt + 1 + k) % pts.length].i);
  }
  return order;
}

function ringAt(ring: ImageData, order: number[], progress: number, out: ImageData) {
  out.data.fill(0);
  const done = progress >= 1;
  const count = done ? order.length : Math.ceil(order.length * Math.min(1, Math.max(0, progress)));
  const fade = Math.max(24, Math.round(order.length * 0.035));
  for (let n = 0; n < count; n++) {
    const i = order[n];
    const edge = !done && n > count - fade ? (count - n) / fade : 1;
    out.data[i] = ring.data[i];
    out.data[i + 1] = ring.data[i + 1];
    out.data[i + 2] = ring.data[i + 2];
    out.data[i + 3] = done ? ring.data[i + 3] : Math.round(ring.data[i + 3] * Math.min(1, edge + 0.15));
  }
  return out;
}

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

/**
 * Builds the Física UFC mark from the separated artwork:
 * the arc draws from the lower tip to the upper tip, the name appears,
 * then the gold streaks shoot out. The last frame is the improved logo.
 */
export function FisicaUfcMark({
  animate = true,
  className,
  onDone,
  title = 'Física UFC',
}: {
  animate?: boolean;
  className?: string;
  onDone?: () => void;
  title?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let cancelled = false;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 280;
    const cssH = cssW * (H / W);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const scratch = document.createElement('canvas');
    scratch.width = W;
    scratch.height = H;
    const sctx = scratch.getContext('2d')!;
    const ringFrame = blank();

    const paint = (parts: Parts | null, lightText: ImageData | null, t: number) => {
      ctx.clearRect(0, 0, W, H);
      if (!parts || !lightText) return;

      const time = Math.min(t, FISICA_BUILD_MS);
      const ringT = ease(time / 1000);
      const textT = ease((time - 1000) / 480);
      const text = lightTheme() ? lightText : parts.text;
      if (ringT > 0) {
        sctx.putImageData(ringAt(parts.ring, parts.ringOrder, ringT, ringFrame), 0, 0);
        ctx.drawImage(scratch, 0, 0);
      }
      if (textT > 0) {
        sctx.putImageData(text, 0, 0);
        ctx.save();
        ctx.globalAlpha = textT;
        ctx.drawImage(scratch, 0, 0);
        ctx.restore();
      }
      parts.bars.forEach((bar, i) => {
        const barT = ease((time - (1560 + i * 140)) / 420);
        if (barT <= 0) return;
        sctx.putImageData(bar, 0, 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(420, 0, 760 * barT, H);
        ctx.clip();
        ctx.drawImage(scratch, 0, 0);
        ctx.restore();
      });
    };

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    prepareFisicaMark()
      .then(({ parts, lightText }) => {
        if (cancelled) return;
        if (!animate || reduce) {
          paint(parts, lightText, FISICA_BUILD_MS);
          doneRef.current?.();
          return;
        }
        const start = performance.now();
        const tick = (now: number) => {
          if (cancelled) return;
          const t = now - start;
          paint(parts, lightText, t);
          if (t < FISICA_BUILD_MS) raf = requestAnimationFrame(tick);
          else doneRef.current?.();
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [animate]);

  return (
    <canvas
      ref={canvasRef}
      width={W}
      height={H}
      className={cn('fisica-mark block h-auto', className)}
      role="img"
      aria-label={title}
    />
  );
}
