import { useEffect, useRef, useState } from 'react';
import { cn } from '@/utils/cn';

/** Construction of the UFC coat of arms, in milliseconds. */
export const UFC_BUILD_MS = 2800;

const W = 768;
const H = 1335;
const RIBBON = '/logos/Fita%20Branca.png';
const UFC_IMAGES = ['/logos/Estacas.png', '/logos/Escudo.png', RIBBON, '/logos/UFC%20NOME.png'];

type RibbonReady = {
  blankPixels: ImageData;
  inkPixels: ImageData;
  halo: Uint8Array;
  cloth: { p: number; along: number }[];
};

let ribbonReady: Promise<RibbonReady> | null = null;
let ufcReady: Promise<void> | null = null;

function nextFrame() {
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    requestAnimationFrame(done);
    window.setTimeout(done, 48);
  });
}

function loadImage(src: string) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

/** Centerline of the ribbon band, left tip to right tip, in the 768×1335 artwork. */
const RIBBON_PATH: [number, number][] = [
  [14, 690],
  [48, 676],
  [96, 700],
  [140, 760],
  [190, 808],
  [250, 832],
  [320, 844],
  [384, 846],
  [450, 840],
  [520, 824],
  [580, 792],
  [630, 744],
  [680, 700],
  [720, 678],
  [752, 684],
];

function pathLength(path: [number, number][]) {
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  }
  return len;
}

/** How far along the ribbon a pixel sits, from the left tip (0) to the right tip (1). */
function alongRibbon(x: number, y: number, path: [number, number][], total: number) {
  let best = Infinity;
  let walked = 0;
  let at = 0;
  for (let i = 1; i < path.length; i++) {
    const [x1, y1] = path[i - 1];
    const [x2, y2] = path[i];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const seg = Math.hypot(dx, dy) || 1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (seg * seg)));
    const d = Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t));
    if (d < best) {
      best = d;
      at = walked + seg * t;
    }
    walked += seg;
  }
  return at / total;
}

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

function nearClear(data: Uint8ClampedArray, x: number, y: number, radius: number) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) return true;
      if (data[(ny * W + nx) * 4 + 3] < 16) return true;
    }
  }
  return false;
}

/** Prepare the ribbon pixels once, yielding so the waiting black hole keeps moving. */
function prepareRibbon() {
  if (!ribbonReady) {
    ribbonReady = (async () => {
      const img = await loadImage(RIBBON);
      const src = document.createElement('canvas');
      src.width = W;
      src.height = H;
      const sctx = src.getContext('2d')!;
      sctx.drawImage(img, 0, 0, W, H);
      const pixels = sctx.getImageData(0, 0, W, H);
      const total = pathLength(RIBBON_PATH);
      const motto = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          if (pixels.data[i + 3] < 16) continue;
          const lum = (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3;
          if (lum < 70 && !nearClear(pixels.data, x, y, 8)) motto[y * W + x] = 1;
        }
        if (y % 28 === 0) await nextFrame();
      }
      const halo = motto.slice();
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (!motto[y * W + x]) continue;
          for (let dy = -3; dy <= 3; dy++) {
            for (let dx = -3; dx <= 3; dx++) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
              const i = (ny * W + nx) * 4;
              if (pixels.data[i + 3] < 16) continue;
              const lum = (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3;
              if (lum < 230) halo[ny * W + nx] = 1;
            }
          }
        }
        if (y % 48 === 0) await nextFrame();
      }

      const blankPixels = sctx.createImageData(W, H);
      const inkPixels = sctx.createImageData(W, H);
      for (let p = 0; p < W * H; p++) {
        const i = p * 4;
        blankPixels.data[i + 3] = pixels.data[i + 3];
        if (halo[p]) {
          blankPixels.data[i] = 255;
          blankPixels.data[i + 1] = 255;
          blankPixels.data[i + 2] = 255;
          inkPixels.data[i] = pixels.data[i];
          inkPixels.data[i + 1] = pixels.data[i + 1];
          inkPixels.data[i + 2] = pixels.data[i + 2];
          inkPixels.data[i + 3] = pixels.data[i + 3];
        } else {
          blankPixels.data[i] = pixels.data[i];
          blankPixels.data[i + 1] = pixels.data[i + 1];
          blankPixels.data[i + 2] = pixels.data[i + 2];
        }
      }
      const cloth: { p: number; along: number }[] = [];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const p = y * W + x;
          if (pixels.data[p * 4 + 3] < 16) continue;
          cloth.push({ p, along: alongRibbon(x, y, RIBBON_PATH, total) });
        }
        if (y % 36 === 0) await nextFrame();
      }
      return { blankPixels, inkPixels, halo, cloth };
    })();
  }
  return ribbonReady;
}

/** Decode the UFC pieces and prepare the ribbon before the intro animation starts. */
export function prepareUfcMark() {
  if (!ufcReady) {
    ufcReady = Promise.all([prepareRibbon(), ...UFC_IMAGES.map((src) => loadImage(src))]).then(() => undefined);
  }
  return ufcReady;
}

/**
 * The white ribbon is pulled along its curve, as if drawn from the left tip.
 * The band stays blank until it has settled; only then the motto is written.
 */
function RibbonPull() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let cancelled = false;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    prepareRibbon().then(({ blankPixels, inkPixels, halo, cloth }) => {
      if (cancelled) return;
      const started = performance.now();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const frame = ctx.createImageData(W, H);
      const scratch = document.createElement('canvas');
      scratch.width = W;
      scratch.height = H;
      const scratchCtx = scratch.getContext('2d')!;
      const pullStart = 1180;
      const pullMs = 820;
      const textStart = pullStart + pullMs + 30;
      const textMs = 260;

      const paint = (pull: number, text: number) => {
        frame.data.fill(0);
        const front = 0.1;
        for (const px of cloth) {
          const edge = pull >= 1 ? 1 : (pull - px.along) / front;
          if (edge <= 0) continue;
          const alpha = Math.min(1, edge);
          const i = px.p * 4;
          const fresh = pull < 1 ? Math.max(0, 1 - (pull - px.along) / 0.07) : 0;
          if (halo[px.p] && text > 0) {
            frame.data[i] = Math.round(blankPixels.data[i] + (inkPixels.data[i] - blankPixels.data[i]) * text);
            frame.data[i + 1] = Math.round(blankPixels.data[i + 1] + (inkPixels.data[i + 1] - blankPixels.data[i + 1]) * text);
            frame.data[i + 2] = Math.round(blankPixels.data[i + 2] + (inkPixels.data[i + 2] - blankPixels.data[i + 2]) * text);
          } else {
            const lift = fresh * 16;
            frame.data[i] = Math.min(255, blankPixels.data[i] + lift);
            frame.data[i + 1] = Math.min(255, blankPixels.data[i + 1] + lift);
            frame.data[i + 2] = Math.min(255, blankPixels.data[i + 2] + lift);
          }
          frame.data[i + 3] = Math.round(blankPixels.data[i + 3] * alpha);
        }
        scratchCtx.putImageData(frame, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(scratch, 0, 0);
      };

      if (reduce) {
        paint(1, 1);
        return;
      }

      const tick = (now: number) => {
        if (cancelled) return;
        const t = now - started;
        paint(ease((t - pullStart) / pullMs), ease((t - textStart) / textMs));
        if (t < UFC_BUILD_MS) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }).catch(() => undefined);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={ref} className="ufc-ribbon-canvas" aria-hidden />;
}

/**
 * Builds the UFC mark from the separated artwork:
 * shield, stakes falling left to right, torches together,
 * ribbon pulled along its curve, motto, then the UFC name.
 */
export function UfcMark({
  animate = true,
  className,
  onDone,
  title = 'Universidade Federal do Ceará',
}: {
  animate?: boolean;
  className?: string;
  onDone?: () => void;
  title?: string;
}) {
  const [settled, setSettled] = useState(!animate);

  useEffect(() => {
    if (!animate) {
      setSettled(true);
      return;
    }
    setSettled(false);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const build = setTimeout(() => setSettled(true), reduce ? 0 : UFC_BUILD_MS);
    const done = onDone ? setTimeout(onDone, reduce ? 200 : UFC_BUILD_MS) : undefined;
    return () => {
      clearTimeout(build);
      if (done) clearTimeout(done);
    };
  }, [animate, onDone]);

  const showBuild = animate && !settled;

  return (
    <div className={cn('ufc-mark', showBuild && 'is-building', settled && 'is-settled', className)} role="img" aria-label={title}>
      {!showBuild && (
        <>
          <img src="/logos/Estacas.png" alt="" className="ufc-piece ufc-stakes" draggable={false} />
          <div className="ufc-shield-slot">
            <img src="/logos/Escudo.png" alt="" className="ufc-piece" draggable={false} />
          </div>
          <img src="/logos/Fita Branca.png" alt="" className="ufc-piece ufc-ribbon" draggable={false} />
          <img src="/logos/UFC NOME.png" alt="" className="ufc-piece ufc-name" draggable={false} />
        </>
      )}
      {showBuild && (
        <div className="ufc-mark-build" aria-hidden>
          <img src="/logos/Estacas.png" alt="" className="ufc-piece ufc-stake ufc-stake-l" draggable={false} />
          <img src="/logos/Estacas.png" alt="" className="ufc-piece ufc-stake ufc-stake-c" draggable={false} />
          <img src="/logos/Estacas.png" alt="" className="ufc-piece ufc-stake ufc-stake-r" draggable={false} />
          <img src="/logos/Estacas.png" alt="" className="ufc-piece ufc-flame ufc-flame-l" draggable={false} />
          <img src="/logos/Estacas.png" alt="" className="ufc-piece ufc-flame ufc-flame-c" draggable={false} />
          <img src="/logos/Estacas.png" alt="" className="ufc-piece ufc-flame ufc-flame-r" draggable={false} />
          <div className="ufc-shield-slot">
            <img src="/logos/Escudo.png" alt="" className="ufc-piece ufc-shield" draggable={false} />
          </div>
          <RibbonPull />
          <img src="/logos/UFC NOME.png" alt="" className="ufc-piece ufc-name ufc-word" draggable={false} />
        </div>
      )}
    </div>
  );
}
