// Falling particles over the page for the active season. Add a kind here (e.g. hearts) and name it in SEASONS.
// Colour comes from the season CSS: --fx-color.
interface P { x: number; y: number; r: number; v: number; a: number }
const DRAW: Record<'snow', (c: CanvasRenderingContext2D, p: P) => void> = {
  snow: (c, p) => { c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); },
};

// n caps the particle count, speed multiplies the fall (the hat's blizzard uses both).
export function startFx(kind: keyof typeof DRAW, { n: max = 60, speed = 1 } = {}): () => void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const cv = document.createElement('canvas');
  cv.className = 'season-fx';
  cv.setAttribute('aria-hidden', 'true');
  document.body.append(cv);
  const c = cv.getContext('2d')!;
  let w = 0, h = 0, color = '#fff', raf = 0;
  const ps: P[] = [];
  const spawn = (anywhere: boolean): P => {
    const r = 1 + Math.random() * 2.2;
    return { x: Math.random() * w, y: anywhere ? Math.random() * h : -5, r, v: (0.25 + r * 0.25) * speed, a: Math.random() * 6.3 };
  };
  const size = () => {
    const d = devicePixelRatio || 1;
    w = innerWidth; h = innerHeight;
    cv.width = w * d; cv.height = h * d;
    c.setTransform(d, 0, 0, d, 0, 0);
    const n = Math.min(max, Math.round(w / 25 * max / 60));
    while (ps.length < n) ps.push(spawn(true));
    ps.length = n;
  };
  const tint = () => { color = getComputedStyle(document.documentElement).getPropertyValue('--fx-color').trim() || '#fff'; };
  const frame = () => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = color;
    for (const p of ps) {
      p.y += p.v; p.a += 0.01; p.x += Math.sin(p.a) * 0.4 * speed;
      if (p.y > h + 5) Object.assign(p, spawn(false));
      DRAW[kind](c, p);
    }
    raf = requestAnimationFrame(frame);
  };
  size(); tint(); frame();
  const iv = setInterval(tint, 1000); // follows the light/dark toggle
  addEventListener('resize', size);
  return () => { cancelAnimationFrame(raf); clearInterval(iv); removeEventListener('resize', size); cv.remove(); };
}
