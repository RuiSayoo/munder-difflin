// Procedural pixel art for the studio: every prop, the building shell and the
// floor signs, as plain rectangles in palette colours.
//
// Pure: a painter gets a `Draw` that only knows `rect(x, y, w, h, key)`, so the
// same code rasterises to a canvas in the app (props.ts) and records into a list
// in the tests (no gradients, no alpha, no anti-aliasing is possible by design).
// Coordinates are prop-local px, integers, inside the prop's w × h.

import type { PaletteKey } from './palette';
import {
  ELEVATOR, FLOORS, SIGNS, SIGN_H, SIGN_W, STUDIO_H, STUDIO_W,
  type PropKind, type SignIcon,
} from './layout';

export interface Draw {
  rect(x: number, y: number, w: number, h: number, key: PaletteKey): void;
}

type Painter = (d: Draw, w: number, h: number) => void;

// ─── helpers ────────────────────────────────────────────────────────────────

/** A 1 px outline round a box. */
function frame(d: Draw, x: number, y: number, w: number, h: number, key: PaletteKey): void {
  d.rect(x, y, w, 1, key);
  d.rect(x, y + h - 1, w, 1, key);
  d.rect(x, y, 1, h, key);
  d.rect(x + w - 1, y, 1, h, key);
}

/** A filled box with a 1 px outline. */
function box(d: Draw, x: number, y: number, w: number, h: number, fill: PaletteKey, line: PaletteKey = 'ink900'): void {
  d.rect(x, y, w, h, fill);
  frame(d, x, y, w, h, line);
}

/** Half-widths of a pixel disc of radius r, row by row (dy = -r..r). */
function discRows(r: number): number[] {
  const rows: number[] = [];
  for (let dy = -r; dy <= r; dy++) rows.push(Math.floor(Math.sqrt(r * r - dy * dy + r * 0.8)));
  return rows;
}

/** A pixel ring: the part of the disc of rOut that is outside the disc of rIn. */
export function ring(d: Draw, cx: number, cy: number, rOut: number, rIn: number, key: PaletteKey): void {
  const outer = discRows(rOut);
  const inner = discRows(rIn);
  for (let i = 0; i < outer.length; i++) {
    const dy = i - rOut;
    const ho = outer[i];
    const ii = dy + rIn;
    const hi = ii >= 0 && ii < inner.length ? inner[ii] : -1;
    if (hi < 0) { d.rect(cx - ho, cy + dy, ho * 2 + 1, 1, key); continue; }
    d.rect(cx - ho, cy + dy, ho - hi, 1, key);
    d.rect(cx + hi + 1, cy + dy, ho - hi, 1, key);
  }
}

/** A filled pixel disc. */
function disc(d: Draw, cx: number, cy: number, r: number, key: PaletteKey): void {
  const rows = discRows(r);
  rows.forEach((h, i) => d.rect(cx - h, cy - r + i, h * 2 + 1, 1, key));
}

/** The standing-desk body shared by every desk: top at y 22 (26 px above the
 *  floor, waist height on a 44 px figure), two legs and a foot bar. */
function deskBody(d: Draw, w: number, h: number): void {
  d.rect(0, 22, w, 3, 'woodLight');
  d.rect(0, 25, w, 1, 'woodDark');
  frame(d, 0, 22, w, 4, 'woodDeep');
  d.rect(3, 26, 2, h - 26, 'woodDeep');
  d.rect(w - 5, 26, 2, h - 26, 'woodDeep');
  d.rect(3, h - 8, w - 6, 1, 'wood');
}

/** A monitor whose dark screen is exactly `screen` (the lit overlay covers it). */
function monitor(d: Draw, sx: number, sy: number, sw: number, sh: number): void {
  box(d, sx - 2, sy - 2, sw + 4, sh + 4, 'ink700');
  d.rect(sx, sy, sw, sh, 'ink900');
  const mid = sx + Math.floor(sw / 2);
  const neck = 22 - (sy + sh + 2);
  if (neck > 0) d.rect(mid - 1, sy + sh + 2, 2, neck, 'ink500');
  d.rect(mid - 4, 21, 8, 1, 'ink500');
}

/** Tiny 3×5 caps for the roof sign. */
const GLYPHS: Record<string, string[]> = {
  S: ['111', '100', '111', '001', '111'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  D: ['110', '101', '101', '101', '110'],
  I: ['111', '010', '010', '010', '111'],
  O: ['111', '101', '101', '101', '111'],
};

function word(d: Draw, text: string, x: number, y: number, scale: number, key: PaletteKey): void {
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g) g.forEach((row, ry) => [...row].forEach((bit, rx) => {
      if (bit === '1') d.rect(cx + rx * scale, y + ry * scale, scale, scale, key);
    }));
    cx += 4 * scale;
  }
}

// ─── props ──────────────────────────────────────────────────────────────────

const PAINTERS: Record<PropKind, Painter> = {
  thumbWall(d, w) {
    // Six product thumbnails pinned in two rows: what the scout is tracking.
    const goods: Array<[PaletteKey, PaletteKey]> = [
      ['pink', 'pinkDark'], ['sky', 'teal'], ['lemon', 'woodDark'],
      ['mint', 'leaf'], ['coral', 'pinkDark'], ['glass', 'sky'],
    ];
    for (let i = 0; i < 6; i++) {
      const x = 2 + (i % 3) * Math.floor((w - 2) / 3);
      const y = 3 + Math.floor(i / 3) * 14;
      box(d, x, y, 13, 12, 'cream50', 'ink300');
      const [a, b] = goods[i];
      d.rect(x + 4, y + 3, 5, 7, a);
      d.rect(x + 4, y + 8, 5, 2, b);
      d.rect(x + 5, y + 1, 3, 2, b);
      d.rect(x + 6, y, 1, 1, 'coral'); // pin
    }
  },
  trendChart(d) {
    box(d, 1, 2, 30, 26, 'cream50', 'ink700');
    d.rect(4, 6, 1, 18, 'ink500');
    d.rect(4, 23, 24, 1, 'ink500');
    const pts = [20, 19, 17, 18, 14, 12, 13, 9, 7];
    pts.forEach((py, i) => d.rect(6 + i * 2, py, 2, 2, 'coral'));
    d.rect(24, 5, 3, 1, 'coral');
    d.rect(26, 5, 1, 3, 'coral');
  },
  standDesk(d, w, h) {
    deskBody(d, w, h);
    monitor(d, 9, 10, 14, 9);
  },
  corkboard(d, w) {
    box(d, 0, 1, w, 30, 'woodDark', 'woodDeep');
    // Hook cards: the writer's openers, pinned and strung together.
    const cards: Array<[number, number, PaletteKey]> = [
      [3, 4, 'cream50'], [15, 6, 'pink'], [27, 3, 'lemonLight'], [37, 7, 'cream50'],
      [6, 17, 'lemonLight'], [19, 18, 'cream50'], [31, 17, 'pink'],
    ];
    for (const [x, y, k] of cards) {
      d.rect(x, y, 9, 8, k);
      d.rect(x + 1, y + 3, 6, 1, 'ink300');
      d.rect(x + 1, y + 5, 4, 1, 'ink300');
      d.rect(x + 4, y, 1, 1, 'coral');
    }
    d.rect(8, 12, 12, 1, 'coral');
    d.rect(20, 11, 12, 1, 'coral');
  },
  window(d, w, h) {
    box(d, 0, 0, w, h, 'glass', 'woodDeep');
    d.rect(2, 2, w - 4, 10, 'skyLight');
    d.rect(5, 5, 7, 2, 'cream50'); // a cloud
    d.rect(7, 4, 3, 1, 'cream50');
    d.rect(18, 8, 5, 1, 'cream50');
    d.rect(Math.floor(w / 2) - 1, 1, 2, h - 2, 'cream50');
    d.rect(1, Math.floor(h / 2) - 1, w - 2, 2, 'cream50');
    d.rect(0, h - 3, w, 3, 'cream300'); // sill
  },
  plant(d) {
    // Leaves then a terracotta-ish pot.
    d.rect(7, 4, 2, 18, 'leaf');
    for (const [x, y, k] of [[3, 6, 'mint'], [9, 4, 'mint'], [2, 12, 'leaf'], [10, 10, 'mint'], [4, 16, 'mint'], [9, 15, 'leaf']] as const) {
      d.rect(x, y, 4, 3, k);
    }
    d.rect(3, 22, 10, 2, 'woodDeep');
    d.rect(4, 24, 8, 8, 'woodDark');
    d.rect(4, 24, 1, 8, 'wood');
  },
  clock(d) {
    disc(d, 8, 8, 7, 'ink700');
    disc(d, 8, 8, 5, 'cream50');
    d.rect(8, 4, 1, 5, 'ink900');
    d.rect(8, 8, 3, 1, 'ink900');
    d.rect(8, 8, 1, 1, 'coral');
  },
  backdrop(d, w, h) {
    // Seamless paper on a roll, sweeping onto the floor.
    d.rect(0, 0, w, 3, 'ink500');
    d.rect(2, 3, w - 4, h - 3, 'pink');
    d.rect(2, 3, 2, h - 3, 'pinkDark');
    d.rect(w - 4, 3, 2, h - 3, 'pinkDark');
    d.rect(2, h - 4, w - 4, 4, 'pinkDark');
  },
  ringLight(d, w, h) {
    ring(d, 8, 8, 7, 4, 'lemon');
    ring(d, 8, 8, 4, 3, 'lemonLight');
    d.rect(7, 15, 2, h - 19, 'ink500');
    d.rect(3, h - 4, 10, 1, 'ink700');
    d.rect(2, h - 3, 2, 3, 'ink700');
    d.rect(12, h - 3, 2, 3, 'ink700');
    void w;
  },
  tripod(d, _w, h) {
    // The swapper's phone, landscape on a clamp; its screen is SCREENS.tripod.
    box(d, 2, 2, 12, 15, 'ink900', 'ink900');
    d.rect(4, 4, 8, 11, 'ink700');
    d.rect(6, 17, 4, 2, 'ink500');
    d.rect(7, 19, 2, h - 30, 'ink500');
    for (let i = 0; i < 10; i++) {
      d.rect(7 - Math.floor(i / 2), h - 11 + i, 1, 1, 'ink700');
      d.rect(8 + Math.floor(i / 2), h - 11 + i, 1, 1, 'ink700');
      d.rect(7, h - 11 + i, 2, 1, 'ink500');
    }
  },
  productTable(d, w, h) {
    d.rect(0, 14, w, 3, 'woodLight');
    frame(d, 0, 14, w, 3, 'woodDeep');
    d.rect(2, 17, 2, h - 17, 'woodDeep');
    d.rect(w - 4, 17, 2, h - 17, 'woodDeep');
    // a serum bottle, a boxed gadget, a lipstick: today's swaps
    d.rect(4, 6, 5, 8, 'sky');
    d.rect(5, 3, 3, 3, 'teal');
    box(d, 11, 7, 9, 7, 'lemon', 'woodDeep');
    d.rect(13, 9, 5, 1, 'cream50');
    d.rect(23, 8, 3, 6, 'pink');
    d.rect(23, 5, 3, 3, 'coral');
  },
  editDesk(d, w, h) {
    deskBody(d, w, h);
    monitor(d, 4, 10, 17, 10);
    monitor(d, 27, 10, 17, 10);
    d.rect(18, 20, 12, 2, 'ink300'); // keyboard
  },
  checklistPoster(d) {
    box(d, 3, 1, 26, 30, 'cream50', 'ink500');
    d.rect(4, 2, 24, 4, 'coral');
    for (let i = 0; i < 4; i++) {
      const y = 9 + i * 5;
      frame(d, 6, y, 4, 4, 'ink500');
      if (i < 3) d.rect(7, y + 1, 2, 2, 'mint');
      d.rect(12, y + 1, 12 - (i % 2) * 4, 1, 'ink300');
    }
  },
  complianceDesk(d, w, h) {
    deskBody(d, w, h);
    // laptop: lid with the screen (SCREENS.complianceDesk), base on the desk
    box(d, 16, 13, 14, 10, 'ink700');
    d.rect(18, 15, 10, 6, 'ink900');
    d.rect(14, 21, 17, 1, 'ink500');
    // clipboard and the stamp
    d.rect(2, 15, 9, 7, 'wood');
    d.rect(3, 16, 7, 6, 'cream50');
    d.rect(5, 14, 3, 2, 'ink500');
    d.rect(4, 18, 5, 1, 'ink300');
    d.rect(4, 20, 4, 1, 'ink300');
    d.rect(12, 16, 2, 3, 'woodDeep');
    d.rect(11, 19, 4, 3, 'coral');
  },
  cooler(d, _w, h) {
    d.rect(4, 3, 8, 2, 'teal');
    d.rect(3, 5, 10, 12, 'glass');
    d.rect(4, 7, 2, 8, 'skyLight');
    box(d, 2, 17, 12, h - 17, 'cream50', 'ink300');
    d.rect(5, 22, 2, 2, 'coral');
    d.rect(9, 22, 2, 2, 'sky');
    d.rect(4, 26, 8, 1, 'ink300');
  },
  door(d, w, h) {
    box(d, 0, 0, w, h, 'woodDark', 'woodDeep');
    d.rect(3, 4, w - 6, 12, 'glass');
    d.rect(3, 20, w - 6, 1, 'wood');
    d.rect(w - 5, 26, 2, 2, 'lemon');
  },
  glassOffice(d, w, h) {
    // The manager's glass box: tinted back wall, steel mullions, a rug.
    d.rect(0, 0, w, h, 'glass');
    for (let x = 0; x < w; x += 28) d.rect(x, 0, 2, h, 'ink300');
    d.rect(w - 2, 0, 2, h, 'ink300');
    d.rect(0, 0, w, 3, 'ink500');
    d.rect(10, 40, 1, 6, 'cream50');
    d.rect(11, 38, 1, 2, 'cream50');
    d.rect(64, 44, 1, 6, 'cream50');
    d.rect(65, 42, 1, 2, 'cream50');
    d.rect(6, h - 2, w - 12, 2, 'pinkDark');
  },
  managerDesk(d, w, h) {
    deskBody(d, w, h);
    // executive pedestal with drawers
    box(d, w - 18, 25, 15, h - 25, 'wood', 'woodDeep');
    d.rect(w - 16, 33, 11, 1, 'woodDeep');
    d.rect(w - 11, 29, 2, 1, 'lemon');
    d.rect(w - 11, 37, 2, 1, 'lemon');
    monitor(d, 17, 10, 14, 9);
    d.rect(3, 19, 7, 3, 'lemon'); // nameplate
    d.rect(4, 20, 5, 1, 'woodDeep');
    d.rect(37, 17, 4, 5, 'pink'); // mug
    d.rect(41, 18, 1, 2, 'pink');
  },
  phoneDesk(d, w, h) {
    deskBody(d, w, h);
    monitor(d, 14, 10, 14, 9);
    // a phone on its stand, ready to post
    d.rect(3, 9, 7, 12, 'ink900');
    d.rect(4, 10, 5, 9, 'teal');
    d.rect(5, 12, 3, 1, 'pink');
    d.rect(5, 14, 3, 3, 'cream50');
    d.rect(5, 21, 3, 1, 'ink500');
  },
  wallCharts(d) {
    box(d, 1, 2, 22, 26, 'cream50', 'ink700');
    const bars: Array<[number, PaletteKey]> = [[8, 'sky'], [13, 'mint'], [10, 'lemon'], [18, 'coral']];
    bars.forEach(([bh, k], i) => d.rect(4 + i * 4, 25 - bh, 3, bh, k));
    d.rect(3, 25, 18, 1, 'ink500');
    box(d, 26, 6, 21, 20, 'cream50', 'ink700');
    disc(d, 36, 16, 7, 'sky');
    for (let y = 9; y <= 16; y++) d.rect(36, y, Math.min(7, 17 - y), 1, 'coral');
    d.rect(36, 16, 7, 1, 'coral');
  },
  analystDesk(d, w, h) {
    deskBody(d, w, h);
    monitor(d, 9, 10, 14, 9);
    // printouts stacked beside the screen
    d.rect(1, 18, 6, 4, 'cream50');
    d.rect(1, 19, 6, 1, 'ink300');
    d.rect(26, 19, 5, 3, 'cream200');
    d.rect(27, 20, 3, 1, 'mint');
  },
  coffeeBar(d, w, h) {
    box(d, 0, 22, w, h - 22, 'woodDark', 'woodDeep');
    d.rect(0, 20, w, 2, 'cream300');
    d.rect(3, 30, w - 6, 1, 'woodDeep');
    d.rect(3, 38, w - 6, 1, 'woodDeep');
    // espresso machine with its ready lamp, cups beside it
    box(d, 3, 6, 13, 14, 'ink500', 'ink900');
    d.rect(5, 8, 9, 3, 'ink700');
    d.rect(8, 11, 3, 3, 'ink900');
    d.rect(13, 16, 2, 2, 'lemon');
    d.rect(19, 15, 4, 5, 'cream50');
    d.rect(24, 15, 4, 5, 'pink');
    d.rect(28, 16, 1, 2, 'pink');
  },
  vending(d, w, h) {
    box(d, 0, 0, w, h, 'teal', 'ink900');
    d.rect(2, 3, 8, 30, 'skyLight');
    const goods: PaletteKey[] = ['pink', 'lemon', 'mint', 'coral', 'cream50'];
    for (let r = 0; r < 5; r++) {
      d.rect(2, 8 + r * 6, 8, 1, 'ink300');
      d.rect(3, 5 + r * 6, 2, 3, goods[r]);
      d.rect(6, 5 + r * 6, 2, 3, goods[(r + 2) % 5]);
    }
    d.rect(11, 5, 3, 10, 'cream50');
    d.rect(12, 7, 1, 1, 'coral');
    d.rect(3, h - 12, 7, 4, 'ink900');
    void w;
  },
  parcelShelf(d, w, h) {
    d.rect(0, 0, 2, h, 'woodDeep');
    d.rect(w - 2, 0, 2, h, 'woodDeep');
    for (const y of [15, 31, h - 2]) d.rect(0, y, w, 2, 'woodDark');
    // parcels: brown boxes with tape, a pink mailer
    const parcels: Array<[number, number, number, number, PaletteKey]> = [
      [3, 7, 10, 8, 'woodDark'], [14, 9, 8, 6, 'woodLight'], [23, 5, 6, 10, 'pink'],
      [3, 22, 12, 9, 'woodLight'], [16, 24, 12, 7, 'woodDark'],
      [3, 38, 9, 8, 'woodDark'], [13, 36, 15, 10, 'woodLight'],
    ];
    for (const [x, y, pw, ph, k] of parcels) {
      box(d, x, y, pw, ph, k, 'woodDeep');
      d.rect(x + Math.floor(pw / 2), y + 1, 1, ph - 2, k === 'pink' ? 'pinkDark' : 'cream300');
    }
  },
};

export const PROP_KINDS = Object.keys(PAINTERS) as PropKind[];

/** Paint one prop of size w × h (px). */
export function paintProp(d: Draw, kind: PropKind, w: number, h: number): void {
  PAINTERS[kind](d, w, h);
}

// ─── floor signs ────────────────────────────────────────────────────────────

export function paintSign(d: Draw, icon: SignIcon): void {
  box(d, 0, 0, SIGN_W, SIGN_H, 'cream50', 'ink700');
  d.rect(1, 1, SIGN_W - 2, 2, icon === 'research' ? 'sky' : icon === 'production' ? 'pink' : 'lemon');
  if (icon === 'research') {
    // magnifier + pencil
    ring(d, 7, 8, 3, 1, 'ink700');
    d.rect(10, 11, 2, 2, 'ink700');
    d.rect(15, 5, 2, 6, 'lemon');
    d.rect(15, 11, 2, 1, 'pinkDark');
    d.rect(15, 4, 2, 1, 'coral');
  } else if (icon === 'production') {
    // clapperboard + REC dot
    d.rect(4, 7, 10, 5, 'ink700');
    d.rect(4, 5, 10, 2, 'cream300');
    d.rect(6, 5, 2, 2, 'ink700');
    d.rect(10, 5, 2, 2, 'ink700');
    disc(d, 18, 9, 2, 'coral');
  } else {
    // parcel + rising bars
    box(d, 3, 6, 8, 6, 'woodDark', 'woodDeep');
    d.rect(7, 7, 1, 4, 'cream300');
    d.rect(14, 9, 2, 3, 'mint');
    d.rect(17, 7, 2, 5, 'sky');
    d.rect(20, 5, 2, 7, 'coral');
  }
}

// ─── the building shell (one background texture) ───────────────────────────

/** Walls, slabs, roof, street, outer walls and the open elevator shaft. */
export function paintBuilding(d: Draw): void {
  const W = STUDIO_W, H = STUDIO_H;
  // sky behind the roof
  d.rect(0, 0, W, 32, 'skyLight');
  d.rect(40, 6, 12, 3, 'cream50');
  d.rect(44, 4, 6, 2, 'cream50');
  d.rect(380, 10, 16, 3, 'cream50');
  // roof: parapet, a vent, the sign
  d.rect(0, 24, W, 8, 'ink700');
  d.rect(0, 22, W, 2, 'cream300');
  box(d, 60, 12, 18, 10, 'ink300', 'ink700');
  d.rect(63, 15, 12, 1, 'ink500');
  d.rect(63, 18, 12, 1, 'ink500');
  d.rect(446, 8, 2, 14, 'ink500');
  d.rect(442, 8, 10, 1, 'ink500');
  d.rect(447, 6, 1, 2, 'coral');
  box(d, 224, 3, 64, 19, 'pink', 'ink900');
  d.rect(225, 4, 62, 1, 'cream50');
  word(d, 'STUDIO', 233, 7, 2, 'cream50');
  d.rect(240, 22, 2, 2, 'ink500');
  d.rect(270, 22, 2, 2, 'ink500');

  for (const f of FLOORS) {
    // back wall, ceiling trim, wainscot and rail
    d.rect(0, f.top, ELEVATOR.x0, f.walkY - f.top, 'cream100');
    d.rect(0, f.top, ELEVATOR.x0, 2, 'cream300');
    d.rect(0, f.walkY - 12, ELEVATOR.x0, 12, 'cream200');
    d.rect(0, f.walkY - 13, ELEVATOR.x0, 1, 'cream300');
    // slab: floorboards on top, structure below
    d.rect(0, f.walkY, W, 3, 'woodDark');
    d.rect(0, f.walkY + 3, W, 1, 'woodDeep');
    d.rect(0, f.walkY + 4, W, 12, 'ink500');
    d.rect(0, f.walkY + 15, W, 1, 'ink700');
    for (let x = 6; x < W; x += 24) d.rect(x, f.walkY, 1, 3, 'wood');
  }
  // street
  d.rect(0, 320, W, 10, 'cream300');
  d.rect(0, 330, W, 6, 'ink500');
  for (let x = 10; x < W; x += 32) d.rect(x, 320, 1, 10, 'ink300');

  // outer walls, left and right of the interior
  d.rect(0, 32, 4, 288, 'ink700');
  d.rect(ELEVATOR.x0 + ELEVATOR.w, 32, W - ELEVATOR.x0 - ELEVATOR.w, 288, 'ink700');
  for (let y = 40; y < 320; y += 16) d.rect(500, y, 8, 1, 'ink500');

  // the open shaft: dark well, two rails, a cable, a landing sill per floor
  d.rect(ELEVATOR.x0, 32, ELEVATOR.w, 288, 'ink900');
  d.rect(ELEVATOR.x0 + 2, 32, 2, 288, 'ink500');
  d.rect(ELEVATOR.x0 + ELEVATOR.w - 4, 32, 2, 288, 'ink500');
  for (const f of FLOORS) {
    d.rect(ELEVATOR.x0, f.walkY, ELEVATOR.w, 4, 'ink300');
    d.rect(ELEVATOR.x0 - 2, f.top, 2, f.walkY - f.top, 'ink300');
    // call-button panel beside the shaft
    d.rect(ELEVATOR.x0 - 7, f.walkY - 44, 4, 8, 'ink500');
    d.rect(ELEVATOR.x0 - 6, f.walkY - 42, 2, 2, 'lemon');
  }
}

/** Every sign of the layout, painted at its place (for the building texture). */
export function paintSigns(d: Draw): void {
  for (const s of SIGNS) {
    paintSign({ rect: (x, y, w, h, k) => d.rect(s.x + x, s.y + y, w, h, k) }, s.icon);
  }
}
