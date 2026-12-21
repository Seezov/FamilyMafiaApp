// Falling particles over the page for the active season. Add a kind here (e.g. hearts) and name it in SEASONS.
// Colour comes from the season CSS: --fx-color.
interface P { x: number; y: number; r: number; v: number; a: number }
// Six-armed crystal: each arm a line with a pair of short barbs, turning slowly as it falls.
const snow = (c: CanvasRenderingContext2D, p: P) => {
  const len = p.r * 2.24, barb = len * 0.38;
  c.save();
  c.translate(p.x, p.y);
  c.rotate(p.a * 0.5);
  c.lineWidth = Math.max(0.7, p.r * 0.32);
  c.lineCap = 'round';
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    c.moveTo(0, 0); c.lineTo(0, -len);
    c.moveTo(0, -len * 0.55); c.lineTo(-barb, -len * 0.55 - barb);
    c.moveTo(0, -len * 0.55); c.lineTo(barb, -len * 0.55 - barb);
    c.rotate(Math.PI / 3);
  }
  c.stroke();
  c.restore();
};
const DRAW: Record<'snow', (c: CanvasRenderingContext2D, p: P) => void> = { snow };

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
    const r = 1.4 + Math.random() * 2;
    return { x: Math.random() * w, y: anywhere ? Math.random() * h : -12, r, v: (0.25 + r * 0.25) * speed, a: Math.random() * 6.3 };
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
    c.fillStyle = c.strokeStyle = color;
    for (const p of ps) {
      p.y += p.v; p.a += 0.01; p.x += Math.sin(p.a) * 0.4 * speed;
      if (p.y > h + 12) Object.assign(p, spawn(false));
      DRAW[kind](c, p);
    }
    raf = requestAnimationFrame(frame);
  };
  size(); tint(); frame();
  const iv = setInterval(tint, 1000); // follows the light/dark toggle
  addEventListener('resize', size);
  return () => { cancelAnimationFrame(raf); clearInterval(iv); removeEventListener('resize', size); cv.remove(); };
}
