/** Client brand colours: the default, a readable version of any pick, and the main colours of a logo. */

/** Preselected on Add client when there is no logo: Gifting OS's own primary colour (--brand in globals.css). */
export const DEFAULT_COLOR = "#0B6B57";

type Rgb = [number, number, number];
export type Hsl = { h: number; s: number; l: number };

export const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (rgb: Rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

export function toHsl(hex: string): Hsl {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

export function fromHsl({ h, s, l }: Hsl): string {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return toHex([f(0), f(8), f(4)]);
}

const mix = (a: Rgb, b: Rgb, amount: number) => a.map((v, i) => Math.round(v + (b[i] - v) * amount)) as Rgb;

/** Hue 0-360, saturation and brightness 0-1: what the picker's square and slider move. */
export type Hsv = { h: number; s: number; v: number };

export function toHsv(hex: string): Hsv {
  const [r, g, b] = toRgb(hex).map((x) => x / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? d / max : 0, v: max };
}

export function fromHsv({ h, s, v }: Hsv): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return toHex([f(5), f(3), f(1)]);
}

const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

/** A logo colour brought into a standard range: never very dark, washed out or neon. */
export function standard(hex: string): string {
  const { h, s, l } = toHsl(hex);
  return fromHsl({ h, s: clamp(s, 0.45, 0.85), l: clamp(l, 0.42, 0.55) });
}

/** Contrast of white text on this colour (WCAG). */
function whiteContrast(rgb: Rgb) {
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** The picked colour, darkened only as far as needed for white button text to stay visible (3:1, so colours stay bright). */
export function readable(hex: string): string {
  let rgb = toRgb(hex);
  while (whiteContrast(rgb) < 3) rgb = mix(rgb, [0, 0, 0], 0.04);
  return toHex(rgb);
}

/** The CSS variables ("r g b") behind the `brand` colours, for one picked colour. */
export function brandVariables(hex: string): Record<string, string> {
  const base = toRgb(readable(hex));
  return {
    "--brand": base.join(" "),
    "--brand-dark": mix(base, [0, 0, 0], 0.18).join(" "),
    "--brand-soft": mix(base, [255, 255, 255], 0.9).join(" "),
  };
}

/** Up to eight colours of a logo, most used first, in standard shades. White, black, grey and see-through pixels
 *  are ignored, except that a logo with no colour at all offers its black (as it is, not brought into the range). */
export async function logoColors(file: Blob): Promise<string[]> {
  const bitmap = await createImageBitmap(file);
  const size = 96; // large enough for a logo's small accents to be counted
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  context.drawImage(bitmap, 0, 0, size, size);
  bitmap.close();
  const data = context.getImageData(0, 0, size, size).data;
  const buckets = new Map<string, { n: number; sum: Rgb }>();
  const dark = { n: 0, sum: [0, 0, 0] as Rgb };
  for (let i = 0; i < data.length; i += 4) {
    const rgb: Rgb = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(...rgb), min = Math.min(...rgb);
    if (data[i + 3] >= 200 && max < 80) { dark.n += 1; dark.sum = dark.sum.map((v, c) => v + rgb[c]) as Rgb; }
    if (data[i + 3] < 200 || max < 25 || min > 225 || max - min < 30) continue;
    const key = rgb.map((v) => v >> 5).join("-");
    const b = buckets.get(key) ?? { n: 0, sum: [0, 0, 0] as Rgb };
    b.n += 1;
    b.sum = b.sum.map((v, c) => v + rgb[c]) as Rgb;
    buckets.set(key, b);
  }
  const found: Rgb[] = [];
  for (const b of Array.from(buckets.values()).sort((x, y) => y.n - x.n)) {
    if (b.n < 6) break; // the soft pixels along edges
    const rgb = b.sum.map((v) => v / b.n) as Rgb;
    if (found.every((o) => Math.hypot(...o.map((v, i) => v - rgb[i])) > 48)) found.push(rgb);
  }
  // Two shades can end up looking the same once standardised: keep the first of them.
  const shown: string[] = [];
  for (const hex of found.map((rgb) => standard(toHex(rgb)))) {
    if (shown.length < 8 && shown.every((o) => Math.hypot(...toRgb(o).map((v, i) => v - toRgb(hex)[i])) > 30)) shown.push(hex);
  }
  if (!shown.length && dark.n >= 6) return [toHex(dark.sum.map((v) => v / dark.n) as Rgb)];
  return shown;
}
