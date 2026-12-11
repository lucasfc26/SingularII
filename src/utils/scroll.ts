/** Smooth scroll with easing that stops as soon as the person scrolls on their own. */
export function smoothScrollTo(top: number, duration = 1200): () => void {
  const start = window.scrollY;
  const dist = top - start;
  if (Math.abs(dist) < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.scrollTo({ top });
    return () => undefined;
  }
  let frame = 0;
  let stopped = false;
  const t0 = performance.now();
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    for (const e of ['wheel', 'touchstart', 'keydown', 'mousedown'] as const) window.removeEventListener(e, stop);
  };
  for (const e of ['wheel', 'touchstart', 'keydown', 'mousedown'] as const) window.addEventListener(e, stop, { passive: true });
  const step = (now: number) => {
    if (stopped) return;
    const t = Math.min(1, (now - t0) / duration);
    window.scrollTo(0, start + dist * ease(t));
    if (t < 1) frame = requestAnimationFrame(step);
    else stop();
  };
  frame = requestAnimationFrame(step);
  return stop;
}
