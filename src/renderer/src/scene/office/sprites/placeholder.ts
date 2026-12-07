// Placeholder figures, used when the CraftPix pack is not installed.
//
// The pack may not be redistributed, so a fresh clone (and CI) has no character
// art at all. Rather than special-casing "no sprites" all over the floor, this
// draws plain silhouettes in exactly the format the real sheets have — one
// horizontal strip of square frames per animation, feet on the bottom row — so
// the loader, cropping, mirroring and state machine run unchanged.
//
// Pure: returns RGBA buffers, no DOM.

import { hexToRgb } from './paletteSwap';
import type { AnimName, Rgba } from './sheetMath';

/** Frame size of a placeholder strip. */
export const PLACEHOLDER_FRAME = 80;

const OUTLINE = '#1a1320';
const HEAD = '#d9cfe0';

interface Part { x: number; y: number; w: number; h: number; c: 'body' | 'head' }

/** One pose: rectangles relative to the feet (x = 0 is the anchor, y = 0 the
 *  ground, negative y is up). */
type Pose = Part[];

const BODY = (dx = 0, dy = 0): Part => ({ x: -6 + dx, y: -30 + dy, w: 12, h: 16, c: 'body' });
const HEAD_AT = (dx = 0, dy = 0): Part => ({ x: -5 + dx, y: -40 + dy, w: 10, h: 10, c: 'head' });
const LEG = (dx: number, h = 14): Part => ({ x: dx, y: -h, w: 3, h, c: 'body' });

const POSES: Readonly<Record<AnimName, Pose[]>> = {
  idle: [
    [HEAD_AT(), BODY(), LEG(-5), LEG(2)],
    [HEAD_AT(0, 1), BODY(0, 1), LEG(-5, 13), LEG(2, 13)],
  ],
  walk: [
    [HEAD_AT(), BODY(), LEG(-6), LEG(3)],
    [HEAD_AT(0, -1), BODY(0, -1), LEG(-3), LEG(0)],
    [HEAD_AT(), BODY(), LEG(-1), LEG(-2)],
    [HEAD_AT(0, -1), BODY(0, -1), LEG(-3), LEG(0)],
  ],
  attack: [
    [HEAD_AT(), BODY(), LEG(-5), LEG(2)],
    [HEAD_AT(1), BODY(1), { x: 7, y: -26, w: 6, h: 3, c: 'body' }, LEG(-5), LEG(3)],
    [HEAD_AT(2), BODY(2), { x: 8, y: -27, w: 12, h: 3, c: 'body' }, LEG(-5), LEG(4)],
  ],
  hurt: [
    [HEAD_AT(-2), BODY(-1), LEG(-5), LEG(2)],
    [HEAD_AT(-3, 1), BODY(-2, 1), LEG(-5, 13), LEG(2, 13)],
  ],
  dead: [
    [HEAD_AT(-2, 2), BODY(-1, 2), LEG(-5, 12), LEG(2, 12)],
    // Lying down: body along the floor, head to the left.
    [{ x: -24, y: -8, w: 10, h: 8, c: 'head' }, { x: -14, y: -7, w: 16, h: 7, c: 'body' }, { x: 2, y: -4, w: 14, h: 3, c: 'body' }],
  ],
};

function paintPose(data: Uint8ClampedArray, sheetW: number, frame: number, pose: Pose, body: [number, number, number]): void {
  const F = PLACEHOLDER_FRAME;
  const ox = frame * F + F / 2;
  const groundY = F; // feet on the last row (row F - 1)
  const head = hexToRgb(HEAD);
  const filled = new Uint8Array(F * F);
  for (const p of pose) {
    const rgb = p.c === 'head' ? head : body;
    for (let y = p.y; y < p.y + p.h; y++) {
      for (let x = p.x; x < p.x + p.w; x++) {
        const fx = x + F / 2, fy = groundY + y;
        if (fx < 1 || fx >= F - 1 || fy < 1 || fy >= F) continue;
        filled[fy * F + fx] = 1;
        const i = (fy * sheetW + ox - F / 2 + fx) * 4;
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
      }
    }
  }
  // 1 px outline around the figure (never on the ground row, feet stay flat).
  const ink = hexToRgb(OUTLINE);
  for (let fy = 0; fy < F - 1; fy++) {
    for (let fx = 0; fx < F; fx++) {
      if (filled[fy * F + fx]) continue;
      const near = (fx > 0 && filled[fy * F + fx - 1]) || (fx < F - 1 && filled[fy * F + fx + 1])
        || (fy > 0 && filled[(fy - 1) * F + fx]) || filled[(fy + 1) * F + fx];
      if (!near) continue;
      const i = (fy * sheetW + ox - F / 2 + fx) * 4;
      data[i] = ink[0]; data[i + 1] = ink[1]; data[i + 2] = ink[2]; data[i + 3] = 255;
    }
  }
}

/** A placeholder strip for one animation, body painted in `bodyHex`. */
export function placeholderSheet(anim: AnimName, bodyHex: string): Rgba {
  const poses = POSES[anim];
  const F = PLACEHOLDER_FRAME;
  const width = F * poses.length;
  const data = new Uint8ClampedArray(width * F * 4);
  const body = hexToRgb(bodyHex);
  poses.forEach((pose, i) => paintPose(data, width, i, pose, body));
  return { width, height: F, data };
}
