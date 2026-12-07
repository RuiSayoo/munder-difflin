// Pure sprite-sheet geometry for the CraftPix "Tiny Schoolgirl" sheets.
//
// No DOM and no Pixi: everything works on plain RGBA buffers, so node:test can
// load it through test/load-ts.cjs and the contact-sheet tool can reuse it.
//
// What the files look like (measured, see the plan): every animation is ONE
// horizontal strip of square frames. The frame size is the sheet height (128)
// and the frame count is width / height. The figure stands on the bottom row
// of every frame (feet at y = 127), about 30–37 px wide and 44 px tall, so most
// of each frame is empty. We never hard-code those numbers: they are derived
// from the image every time a sheet is loaded.

/** The five animations the studio uses. File names differ from the role names:
 *  "Hurt" is the pain pose and "Dead" the faint. */
export type AnimName = 'idle' | 'walk' | 'attack' | 'hurt' | 'dead';

export const ANIM_NAMES: readonly AnimName[] = ['idle', 'walk', 'attack', 'hurt', 'dead'];

/** Sheet file (without .png) for each animation, as CraftPix ships them. */
export const SHEET_FILES: Readonly<Record<AnimName, string>> = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Attack_1',
  hurt: 'Hurt',
  dead: 'Dead',
};

/**
 * What the sheets actually contain (measured, not assumed from the names):
 * - Hurt is a HIT FLASH: both frames are a single-colour white silhouette of the
 *   standing pose with spark pixels. Looped on its own it reads as a blinking
 *   ghost, so it is only ever used as a flash inside `pain` below.
 * - Dead frame 0 is a full-colour recoil (eyes shut, arm out, knee up); frame 1
 *   is lying on the floor.
 */

/** Animations built from frames of the sheets above. */
export type CompositeName = 'pain';

/** Everything a sprite can play: a sheet, or a composite of sheet frames. */
export type PlayAnim = AnimName | CompositeName;

export interface FrameRef {
  anim: AnimName;
  frame: number;
}

/**
 * Composite animations, as a frame list (played at ANIM_FPS like any other).
 * `pain`: hold the Dead-0 recoil, then two quick Hurt flashes. At 6 fps that is
 * a ~1.3 s loop: a staggered pose that "takes a hit" now and then.
 */
export const COMPOSITE_ANIMS: Readonly<Record<CompositeName, readonly FrameRef[]>> = {
  pain: [
    { anim: 'dead', frame: 0 }, { anim: 'dead', frame: 0 }, { anim: 'dead', frame: 0 },
    { anim: 'dead', frame: 0 }, { anim: 'dead', frame: 0 },
    { anim: 'hurt', frame: 0 },
    { anim: 'dead', frame: 0 },
    { anim: 'hurt', frame: 1 },
  ],
};

/** The Hurt flash is pure white, which vanishes against cream walls; it is
 *  recoloured to this (a studio palette coral) when the frames are built. */
export const HURT_FLASH_FROM = '#ffffff';
export const HURT_FLASH_TO = '#d96a62';

/** A decoded image: width × height RGBA bytes, row-major. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

export interface FrameGrid {
  frameW: number;
  frameH: number;
  count: number;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Frame grid of a horizontal strip of square frames. Throws on a sheet that is
 * not a whole number of square frames, so a re-exported or different pack fails
 * loudly at load instead of slicing garbage.
 */
export function frameGrid(width: number, height: number): FrameGrid {
  if (!(width > 0 && height > 0)) throw new Error(`empty sheet ${width}x${height}`);
  if (width % height !== 0) {
    throw new Error(`sheet ${width}x${height} is not a strip of square frames`);
  }
  return { frameW: height, frameH: height, count: width / height };
}

function alphaAt(img: Rgba, x: number, y: number): number {
  return img.data[(y * img.width + x) * 4 + 3];
}

/** Opaque bounding box of one frame, in frame-local pixels, or null if empty. */
export function opaqueBox(img: Rgba, frame: number, frameW: number): Box | null {
  const ox = frame * frameW;
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < frameW; x++) {
      if (alphaAt(img, ox + x, y) === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** Rows used to find the head: the top of the figure is the most stable part
 *  of every pose (arms swing, legs spread, the ponytail sways less). */
export const HEAD_ROWS = 10;

/**
 * Horizontal anchor of a frame: the centre of the head (the opaque columns in
 * the top HEAD_ROWS rows of the figure), rounded down to a whole pixel.
 *
 * Why the head and not the bounding box: an extended arm (Attack), a recoil
 * (Hurt) or the ponytail drags the box sideways, and Walk is drawn ~5 px to
 * the right of Idle on girl 1. Anchoring every sheet by its head keeps the
 * figure from jumping when the animation changes. Returns null on an empty frame.
 */
export function headAnchorX(img: Rgba, frame: number, frameW: number): number | null {
  const box = opaqueBox(img, frame, frameW);
  if (!box) return null;
  const ox = frame * frameW;
  let a = Infinity, b = -1;
  const last = Math.min(box.y1, box.y0 + HEAD_ROWS - 1);
  for (let y = box.y0; y <= last; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      if (alphaAt(img, ox + x, y) === 0) continue;
      if (x < a) a = x;
      if (x > b) b = x;
    }
  }
  return Math.floor((a + b) / 2);
}

/** Portrait size (source px): head and shoulders out of idle frame 0. */
export const PORTRAIT_CROP_W = 24;
export const PORTRAIT_CROP_H = 28;
/** Rows of the portrait that count as "the head" when centring it. */
const PORTRAIT_HEAD_ROWS = 20;

/**
 * The portrait crop of a frame, in sheet px: PORTRAIT_CROP_W × PORTRAIT_CROP_H
 * from one row above the top of the hair, centred on the widest part of the head
 * (hair included, which hangs wider than the crown) and kept inside the frame.
 * Null for an empty frame.
 */
export function portraitCrop(img: Rgba, frame: number, frameW: number): Rect | null {
  const box = opaqueBox(img, frame, frameW);
  if (!box) return null;
  const ox = frame * frameW;
  let a = Infinity, b = -1;
  const last = Math.min(box.y1, box.y0 + PORTRAIT_HEAD_ROWS - 1);
  for (let y = box.y0; y <= last; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      if (alphaAt(img, ox + x, y) === 0) continue;
      if (x < a) a = x;
      if (x > b) b = x;
    }
  }
  const cx = Math.floor((a + b + 1) / 2);
  const x = Math.max(0, Math.min(frameW - PORTRAIT_CROP_W, cx - PORTRAIT_CROP_W / 2));
  const y = Math.max(0, Math.min(img.height - PORTRAIT_CROP_H, box.y0 - 1));
  return { x: ox + x, y, w: PORTRAIT_CROP_W, h: PORTRAIT_CROP_H };
}

/** Size of the cell every frame is cropped to. It covers the union of every
 *  frame of every sheet in the pack (the widest is Hurt at ~60 px and the
 *  lying Dead frame, the tallest Hurt at 55 px), and it is symmetric around
 *  the anchor so mirroring for "facing left" is exact. */
export const CELL_W = 80;
export const CELL_H = 56;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Crop rectangle of frame `frame`, in sheet pixels. The anchor column sits
 * exactly at CELL_W / 2 and the bottom row of the frame (the feet) is the
 * bottom row of the cell, so a sprite anchored at (0.5, 1) stands on its feet.
 * Clamped to the frame so an unusual anchor can never read a neighbour frame.
 */
export function cellRect(frame: number, grid: FrameGrid, anchorX: number): Rect {
  const w = Math.min(CELL_W, grid.frameW);
  const h = Math.min(CELL_H, grid.frameH);
  const local = Math.max(0, Math.min(grid.frameW - w, anchorX - w / 2));
  return { x: frame * grid.frameW + local, y: grid.frameH - h, w, h };
}

/** Per-sheet horizontal nudges (px, + is right) applied on top of the measured
 *  anchor, keyed `girl:anim`. Empty means the measurement is trusted; add an
 *  entry only after checking the contact sheet (tools/sprite-contact-sheet.cjs). */
export const ANCHOR_NUDGE: Readonly<Record<string, number>> = {};

/**
 * Animations whose frame 0 is already mid-motion, so their own head position is
 * not where the figure stands. Dead starts with a recoil; borrowing the Idle
 * anchor keeps the feet planted when an agent faints.
 */
export const ANCHOR_FROM_IDLE: ReadonlySet<AnimName> = new Set<AnimName>(['dead']);

/** Anchor for one sheet, given the measured anchors of every sheet of the same
 *  girl. Falls back to the centre of the frame when nothing could be measured. */
export function resolveAnchor(
  girl: number,
  anim: AnimName,
  measured: Partial<Record<AnimName, number | null>>,
  frameW: number,
): number {
  const own = ANCHOR_FROM_IDLE.has(anim) ? measured.idle ?? measured[anim] : measured[anim];
  const base = own ?? Math.floor(frameW / 2);
  return base + (ANCHOR_NUDGE[`${girl}:${anim}`] ?? 0);
}
