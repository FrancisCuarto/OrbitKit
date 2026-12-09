/**
 * Runs `frame` on requestAnimationFrame, but only while it is worth it:
 * - starts after the browser is idle, so it never competes with first paint / hydration
 * - pauses while the tab is hidden or `target` is scrolled out of view
 * - draws a single static frame when the user prefers reduced motion
 * Returns a cleanup function.
 */
export function startAnimationLoop(frame: () => void, target?: Element | null): () => void {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let rafId = 0;
  let inView = true;
  let started = false;
  let disposed = false;

  const tick = () => {
    frame();
    rafId = requestAnimationFrame(tick);
  };

  const sync = () => {
    const shouldRun = started && !disposed && !reducedMotion && inView && !document.hidden;
    if (shouldRun && !rafId) {
      rafId = requestAnimationFrame(tick);
    } else if (!shouldRun && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const observer =
    target && 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => {
          inView = entry.isIntersecting;
          sync();
        })
      : null;
  if (observer && target) observer.observe(target);
  document.addEventListener('visibilitychange', sync);

  const begin = () => {
    if (disposed) return;
    started = true;
    frame(); // always paint at least one frame (also the static frame for reduced motion)
    sync();
  };
  const hasIdle = typeof window.requestIdleCallback === 'function';
  const idleId = hasIdle ? window.requestIdleCallback(begin, { timeout: 600 }) : setTimeout(begin, 120);

  return () => {
    disposed = true;
    if (hasIdle) window.cancelIdleCallback(idleId as number);
    else clearTimeout(idleId);
    if (rafId) cancelAnimationFrame(rafId);
    observer?.disconnect();
    document.removeEventListener('visibilitychange', sync);
  };
}
