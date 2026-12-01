/** The signed-in client's branding, remembered in this browser so a refresh paints their colour straight away
 *  instead of the app's own colour while the server is being asked. Forgotten on sign-out. */

export type StoredBrand = { userId: string; name: string; logoUrl: string | null; color: string | null; variables: Record<string, string>; showSidebarName?: boolean };

const KEY = "tofaa-brand";
const NAMES = ["--brand", "--brand-dark", "--brand-soft"];

export function readBrand(userId: string): StoredBrand | null {
  try {
    const stored = JSON.parse(window.localStorage.getItem(KEY) || "null") as StoredBrand | null;
    return stored && stored.userId === userId ? stored : null;
  } catch { return null; }
}

/** Colour the page (none: back to the app's own colour). */
export function paintBrand(variables: Record<string, string> | null) {
  const style = document.documentElement.style;
  NAMES.forEach((name) => (variables?.[name] ? style.setProperty(name, variables[name]) : style.removeProperty(name)));
}

export function saveBrand(brand: StoredBrand) {
  try { window.localStorage.setItem(KEY, JSON.stringify(brand)); } catch { /* storage unavailable: only the flash returns */ }
}

export function forgetBrand() {
  try { window.localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
  paintBrand(null);
}

/** Runs in <head>, before anything is drawn. Only while signed in, and only ever sets the three colour variables. */
export const PAINT_BEFORE_FIRST_FRAME = `try{if(localStorage.getItem("tofaa-session")){var b=JSON.parse(localStorage.getItem("${KEY}")||"null");${JSON.stringify(NAMES)}.forEach(function(n){var v=b&&b.variables&&b.variables[n];if(/^\\d{1,3} \\d{1,3} \\d{1,3}$/.test(v))document.documentElement.style.setProperty(n,v)})}}catch(e){}`;
