/**
 * Sprite-sheet geometry for the CraftPix schoolgirl sheets (sheetMath.ts) and
 * the placeholder figures that stand in when the pack is not installed.
 *
 * Uses synthetic sheets, so it runs on a checkout without the (never committed)
 * pack. The real sheets were measured once by hand (see the studio plan) and the
 * numbers below mirror their shape: 128 px square frames, feet on the last row.
 */
const test = require('node:test');
const assert = require('node:assert');
const load = require('./load-ts.cjs');

const m = load('src/renderer/src/scene/office/sprites/sheetMath.ts');
const { placeholderSheet, PLACEHOLDER_FRAME } = load('src/renderer/src/scene/office/sprites/placeholder.ts');

/** A strip of `count` square frames of size `f`, each with a figure: a head
 *  block centred at `headX` and a body block shifted by `bodyDx`. */
function sheet(count, f, { headX = 60, bodyDx = 0, top = 84 } = {}) {
  const width = count * f, height = f;
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (x, y) => { const i = (y * width + x) * 4; data[i] = 10; data[i + 1] = 20; data[i + 2] = 30; data[i + 3] = 255; };
  for (let k = 0; k < count; k++) {
    for (let y = top; y < top + 12; y++) for (let x = headX - 6; x <= headX + 6; x++) put(k * f + x, y);
    for (let y = top + 12; y < f; y++) for (let x = headX - 10 + bodyDx; x <= headX + 14 + bodyDx; x++) put(k * f + x, y);
  }
  return { width, height, data };
}

test('frame size is the sheet height and the count is width / height', () => {
  assert.deepStrictEqual(m.frameGrid(768, 128), { frameW: 128, frameH: 128, count: 6 });
  assert.deepStrictEqual(m.frameGrid(512, 128), { frameW: 128, frameH: 128, count: 4 });
  assert.deepStrictEqual(m.frameGrid(640, 128), { frameW: 128, frameH: 128, count: 5 });
});

test('a sheet that is not a strip of square frames fails loudly', () => {
  assert.throws(() => m.frameGrid(700, 128), /square frames/);
  assert.throws(() => m.frameGrid(0, 128), /empty/);
});

test('opaque box is frame-local and ends on the feet row', () => {
  const s = sheet(3, 128);
  for (let k = 0; k < 3; k++) {
    assert.deepStrictEqual(m.opaqueBox(s, k, 128), { x0: 50, y0: 84, x1: 74, y1: 127 });
  }
  const empty = { width: 128, height: 128, data: new Uint8ClampedArray(128 * 128 * 4) };
  assert.strictEqual(m.opaqueBox(empty, 0, 128), null);
});

test('the anchor follows the head, not an arm or a shifted body', () => {
  // The body is pushed 8 px right (an extended arm, a stride): the box centre
  // moves, the head does not, and neither does the anchor.
  const still = sheet(1, 128, { headX: 60 });
  const lunge = sheet(1, 128, { headX: 60, bodyDx: 8 });
  assert.strictEqual(m.headAnchorX(still, 0, 128), 60);
  assert.strictEqual(m.headAnchorX(lunge, 0, 128), 60);
});

test('Dead borrows the Idle anchor (its first frame is already mid-recoil)', () => {
  const measured = { idle: 57, walk: 62, attack: 57, hurt: 56, dead: 52 };
  assert.strictEqual(m.resolveAnchor(1, 'dead', measured, 128), 57);
  assert.strictEqual(m.resolveAnchor(1, 'walk', measured, 128), 62);
  assert.strictEqual(m.resolveAnchor(1, 'idle', { idle: null }, 128), 64, 'unmeasurable falls back to the frame centre');
});

test('the crop cell puts the anchor at its centre and the feet on its last row', () => {
  const grid = m.frameGrid(768, 128);
  const r = m.cellRect(2, grid, 57);
  assert.deepStrictEqual(r, { x: 2 * 128 + 57 - m.CELL_W / 2, y: 128 - m.CELL_H, w: m.CELL_W, h: m.CELL_H });
  assert.strictEqual(r.x + r.w / 2 - 2 * 128, 57, 'anchor column is the cell centre, so mirroring is exact');
  assert.strictEqual(r.y + r.h, 128, 'bottom of the cell is the feet row');
});

test('the crop cell never reads into a neighbouring frame', () => {
  const grid = m.frameGrid(512, 128);
  for (const anchor of [0, 5, 120, 127]) {
    const r = m.cellRect(1, grid, anchor);
    assert.ok(r.x >= 128 && r.x + r.w <= 256, `anchor ${anchor} → ${JSON.stringify(r)}`);
  }
});

test('the cell covers the widest measured poses around their anchors', () => {
  // Union boxes of the real sheets (frame-local x) and the anchor each uses.
  const cases = [
    { what: 'girl 1 attack (throws the phone)', x0: 40, x1: 87, anchor: 57 },
    { what: 'girl 1 dead (lying, borrows idle anchor)', x0: 24, x1: 77, anchor: 57 },
    { what: 'girl 1 hurt flash', x0: 27, x1: 86, anchor: 56 },
    { what: 'girl 3 attack', x0: 45, x1: 90, anchor: 60 },
  ];
  for (const c of cases) {
    assert.ok(c.anchor - m.CELL_W / 2 <= c.x0 && c.anchor + m.CELL_W / 2 > c.x1, c.what);
  }
  assert.ok(128 - m.CELL_H <= 73, 'tallest measured frame (hurt, top row 73) fits');
});

test('pain is the Dead recoil with Hurt flashes, and every frame exists', () => {
  const pain = m.COMPOSITE_ANIMS.pain;
  assert.ok(pain.length >= 4);
  assert.ok(pain.some((r) => r.anim === 'hurt'), 'flashes');
  assert.ok(pain.filter((r) => r.anim === 'dead' && r.frame === 0).length > pain.length / 2, 'mostly the held recoil');
  for (const r of pain) assert.ok(r.frame <= 1, 'Dead and Hurt have two frames');
});

test('placeholders use the same strip format, with feet on the last row', () => {
  for (const anim of m.ANIM_NAMES) {
    const s = placeholderSheet(anim, '#4f9faf');
    const grid = m.frameGrid(s.width, s.height);
    assert.strictEqual(grid.frameW, PLACEHOLDER_FRAME);
    assert.ok(grid.count >= 2, `${anim} has frames`);
    for (let k = 0; k < grid.count; k++) {
      const box = m.opaqueBox(s, k, grid.frameW);
      assert.ok(box, `${anim} frame ${k} is not empty`);
      assert.strictEqual(box.y1, grid.frameH - 1, `${anim} frame ${k} stands on the last row`);
    }
  }
});
