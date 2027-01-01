// Remembers in this browser whether the signed-in user is an admin and how to draw their header badge, so the
// static header can show them without loading Firebase on every page. Only a convenience: the pages
// and firestore.rules check admin rights themselves.
export const ADMIN_FLAG = 'fm-admin';
export const FINANCE_FLAG = 'fm-finance';
export const ACCOUNT_KEY = 'fm-account';
/** The signed-in host's name (hosts/{email}.name): the games page shows «Редагувати» on their games. */
export const HOST_FLAG = 'fm-host';

// Base.astro defines it; repaints the header after sign-in or sign-out on this page.
const repaint = () => (window as { fmHeader?: () => void }).fmHeader?.();

export function rememberAdmin(admin: boolean) {
  try { if (admin) localStorage.setItem(ADMIN_FLAG, '1'); else localStorage.removeItem(ADMIN_FLAG); } catch { /* private mode */ }
  repaint();
}

export function rememberFinance(v: boolean) {
  try { if (v) localStorage.setItem(FINANCE_FLAG, '1'); else localStorage.removeItem(FINANCE_FLAG); } catch { /* private mode */ }
  repaint();
}

export function rememberAccount(v: { label: string; avatar?: string } | null) {
  try { if (v) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(v)); else localStorage.removeItem(ACCOUNT_KEY); } catch { /* private mode */ }
  repaint();
}

export function rememberHost(name: string | null) {
  try { if (name) localStorage.setItem(HOST_FLAG, name); else localStorage.removeItem(HOST_FLAG); } catch { /* private mode */ }
}
