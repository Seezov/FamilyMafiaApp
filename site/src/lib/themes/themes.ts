// Seasonal themes: the active one sets <html data-season="id"> before paint (Base.astro head script),
// so its CSS (styles/themes/<id>.css), decor (components/SeasonDecor.astro) and effect switch on together.
// Preview any theme with ?season=<id> (?season=off to clear); it sticks for the browser tab.
export interface Season {
  id: string;
  title: string;
  from: string; // MM-DD, inclusive; from > to wraps over the new year
  to: string;
  fx?: 'snow'; // falling particles, see fx.ts
  favicon?: string; // file in public/
}

export const SEASONS: Season[] = [
  { id: 'newyear', title: 'Новий рік', from: '12-15', to: '01-14', fx: 'snow', favicon: 'favicon-newyear.svg' },
];

// Self-contained: Base.astro inlines its source into the head script.
export function seasonOn<T extends { from: string; to: string }>(seasons: T[], d: Date): T | undefined {
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return seasons.find((s) => (s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to));
}
