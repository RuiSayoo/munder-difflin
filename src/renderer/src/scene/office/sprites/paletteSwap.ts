// Palette swap for pixel-art sheets: exact colour → colour replacement.
//
// Pure (no DOM, no Pixi) so it runs in node:test and in the contact-sheet tool.
// The CraftPix sheets use no partial alpha and no anti-aliasing, so a figure is a
// handful of exact colours. Recolouring hair or uniform is therefore a lookup per
// opaque pixel, and a swap can never smear into a neighbouring colour.
//
// Every colour here is a lowercase "#rrggbb" string.

export type ColourMap = Readonly<Record<string, string>>;

export function normHex(hex: string): string {
  const h = hex.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(h)) throw new Error(`not a #rrggbb colour: ${hex}`);
  return h;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(normHex(hex).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

/** Distinct opaque colours of an RGBA buffer, with pixel counts. */
export function extractColours(data: Uint8ClampedArray | Uint8Array): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const key = rgbToHex(data[i], data[i + 1], data[i + 2]);
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}

/**
 * Problems with a colour map, or [] when it is safe to apply:
 * - a source colour that is locked (skin, outline, eyes…) must never move;
 * - a source colour the base sheet does not contain is a typo or a stale map;
 * - a target that is not a valid colour.
 */
export function validateMap(
  map: ColourMap,
  baseColours: Iterable<string>,
  locked: Iterable<string>,
): string[] {
  const base = new Set([...baseColours].map(normHex));
  const lock = new Set([...locked].map(normHex));
  const errors: string[] = [];
  for (const [from, to] of Object.entries(map)) {
    let f: string;
    try { f = normHex(from); } catch { errors.push(`bad source colour ${from}`); continue; }
    try { normHex(to); } catch { errors.push(`bad target colour ${to} for ${f}`); }
    if (lock.has(f)) errors.push(`${f} is locked (skin/outline/eyes) and cannot be recoloured`);
    if (!base.has(f)) errors.push(`${f} does not occur in the base sheet`);
  }
  return errors;
}

/** A recoloured copy of `data`. Unmapped and transparent pixels are untouched. */
export function applyMap(data: Uint8ClampedArray | Uint8Array, map: ColourMap): Uint8ClampedArray {
  const lut = new Map<number, [number, number, number]>();
  for (const [from, to] of Object.entries(map)) {
    const [r, g, b] = hexToRgb(from);
    lut.set((r << 16) | (g << 8) | b, hexToRgb(to));
  }
  const out = new Uint8ClampedArray(data);
  if (lut.size === 0) return out;
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    const hit = lut.get((out[i] << 16) | (out[i + 1] << 8) | out[i + 2]);
    if (!hit) continue;
    out[i] = hit[0]; out[i + 1] = hit[1]; out[i + 2] = hit[2];
  }
  return out;
}

// ─── ramps for custom avatars ────────────────────────────────────────────────

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p: number, q: number, t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}

/**
 * `count` shades of one colour, lightest first, for a slot whose base colours
 * run light → dark (a hair slot is highlight, mid, shadow). The middle of the
 * ramp is the given colour; lighter and darker steps move lightness by `step`.
 */
export function shadeRamp(hex: string, count: number, step = 0.14): string[] {
  const [h, s, l] = rgbToHsl(...hexToRgb(hex));
  const mid = (count - 1) / 2;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const li = Math.max(0.06, Math.min(0.92, l + (mid - i) * step));
    out.push(rgbToHex(...hslToRgb(h, s, li)));
  }
  return out;
}

/** Euclidean RGB distance, used by tests to prove variants are distinguishable. */
export function colourDistance(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}
