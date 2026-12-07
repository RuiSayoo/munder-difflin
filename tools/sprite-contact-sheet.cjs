'use strict';
/**
 * Contact sheet of every studio role variant, to review the palette swaps.
 *
 *   node tools/sprite-contact-sheet.cjs [--scale 3]
 *
 * Writes out/sprite-contact-sheet.png (out/ is gitignored). That image contains
 * CraftPix art, which may not be redistributed: look at it locally, never commit
 * it or attach it anywhere public.
 *
 * Layout, top to bottom:
 *   1. one row per role at 1×: every frame of idle | walk | attack | hurt | dead |
 *      pain (the composite loop),
 *      each in its 80×56 cell, with a 16 px floor strip and a tick under the
 *      anchor (where the feet should be centred);
 *   2. the same roles at --scale (default 3) showing idle frame 0 side by side,
 *      next to a 16 px "desk" block for size;
 *   3. one placeholder row (what a checkout without the pack shows).
 * Rows are in TEAM_IDS order: manager, scout, writer, swapper, editor,
 * compliance, publisher, analyst.
 */
const fs = require('node:fs');
const path = require('node:path');
const { decodePng, encodePng } = require('./png-rgba.cjs');

const ROOT = path.resolve(__dirname, '..');
const load = require(path.join(ROOT, 'test/load-ts.cjs'));
const math = load('src/renderer/src/scene/office/sprites/sheetMath.ts');
const swap = load('src/renderer/src/scene/office/sprites/paletteSwap.ts');
const variants = load('src/renderer/src/scene/office/sprites/variants.ts');
const { placeholderSheet } = load('src/renderer/src/scene/office/sprites/placeholder.ts');

const PACK = path.join(ROOT, 'src/renderer/src/assets/vendor/craftpix-schoolgirls');
const scaleArg = process.argv.indexOf('--scale');
const BIG = scaleArg > 0 ? Math.max(2, parseInt(process.argv[scaleArg + 1], 10) || 3) : 3;

function findSheet(girlFolder, file) {
  // Accept both unzip layouts (with or without the zip's top folder).
  const stack = [PACK];
  while (stack.length) {
    const dir = stack.pop();
    if (!fs.existsSync(dir)) continue;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '__MACOSX') continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (path.basename(dir) === girlFolder && e.name === `${file}.png`) return p;
    }
  }
  return null;
}

const baseCache = new Map();
function baseSheets(girl, placeholderHex) {
  const key = `${girl}`;
  if (baseCache.has(key)) return baseCache.get(key);
  const folder = variants.BASE_GIRLS[girl].folder;
  const sheets = {};
  let real = true;
  for (const a of math.ANIM_NAMES) {
    const f = findSheet(folder, math.SHEET_FILES[a]);
    if (!f) { real = false; break; }
    sheets[a] = decodePng(fs.readFileSync(f));
  }
  if (!real) for (const a of math.ANIM_NAMES) sheets[a] = placeholderSheet(a, placeholderHex);
  const measured = {};
  for (const a of math.ANIM_NAMES) measured[a] = math.headAnchorX(sheets[a], 0, math.frameGrid(sheets[a].width, sheets[a].height).frameW);
  const anchors = {};
  for (const a of math.ANIM_NAMES) anchors[a] = math.resolveAnchor(girl, a, measured, sheets[a].height);
  const out = { sheets, anchors, real };
  if (real) baseCache.set(key, out);
  return out;
}

/** Cells (RGBA 80×56 buffers) of every frame of every animation for a variant. */
function variantCells(spec, forcePlaceholder) {
  const ph = variants.hairColourOf(spec);
  const base = forcePlaceholder
    ? (() => {
        const sheets = {}; const measured = {}; const anchors = {};
        for (const a of math.ANIM_NAMES) { sheets[a] = placeholderSheet(a, ph); measured[a] = math.headAnchorX(sheets[a], 0, sheets[a].height); }
        for (const a of math.ANIM_NAMES) anchors[a] = math.resolveAnchor(spec.base, a, measured, sheets[a].height);
        return { sheets, anchors, real: false };
      })()
    : baseSheets(spec.base, ph);
  const map = base.real ? variants.variantMap(spec) : {};
  const cells = {};
  for (const a of math.ANIM_NAMES) {
    const s = base.sheets[a];
    const sheetMap = a === 'hurt' && base.real ? { ...map, [math.HURT_FLASH_FROM]: math.HURT_FLASH_TO } : map;
    const data = swap.applyMap(s.data, sheetMap);
    const grid = math.frameGrid(s.width, s.height);
    cells[a] = [];
    for (let i = 0; i < grid.count; i++) {
      const r = math.cellRect(i, grid, base.anchors[a]);
      const cell = new Uint8Array(math.CELL_W * math.CELL_H * 4);
      for (let y = 0; y < r.h; y++) {
        for (let x = 0; x < r.w; x++) {
          const si = ((r.y + y) * s.width + r.x + x) * 4;
          const di = ((math.CELL_H - r.h + y) * math.CELL_W + (math.CELL_W - r.w) / 2 + x) * 4;
          cell.set(data.subarray(si, si + 4), di);
        }
      }
      cells[a].push(cell);
    }
  }
  for (const [name, refs] of Object.entries(math.COMPOSITE_ANIMS)) {
    cells[name] = refs.map((r) => cells[r.anim][Math.min(r.frame, cells[r.anim].length - 1)]);
  }
  return { cells, real: base.real };
}

// ─── canvas ──────────────────────────────────────────────────────────────────
const BG = swap.hexToRgb('#fff8e7');
const FLOOR = swap.hexToRgb('#c9a66b');
const TICK = swap.hexToRgb('#d96a62');
const DESK = swap.hexToRgb('#8b6f47');

function makeCanvas(w, h) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...BG, 255], i * 4);
  return { w, h, data };
}
function fill(c, x, y, w, h, rgb) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    if (xx < 0 || yy < 0 || xx >= c.w || yy >= c.h) continue;
    c.data.set([...rgb, 255], (yy * c.w + xx) * 4);
  }
}
function blit(c, cell, x, y, scale) {
  for (let yy = 0; yy < math.CELL_H; yy++) for (let xx = 0; xx < math.CELL_W; xx++) {
    const si = (yy * math.CELL_W + xx) * 4;
    if (cell[si + 3] === 0) continue;
    fill(c, x + xx * scale, y + yy * scale, scale, scale, [cell[si], cell[si + 1], cell[si + 2]]);
  }
}

const roles = variants.TEAM_IDS.map((id) => ({ id, spec: variants.ROLE_VARIANTS[id] }));
const rows = roles.map((r) => ({ ...r, ...variantCells(r.spec, false) }));
const placeholderRow = { id: 'placeholder', ...variantCells(variants.ROLE_VARIANTS.scout, true) };
const real = rows.every((r) => r.real);

const GAP = 6, ROW_GAP = 10, PAD = 8, FLOOR_H = 16;
const SHOWN = [...math.ANIM_NAMES, ...Object.keys(math.COMPOSITE_ANIMS)];
const frameCount = (r) => SHOWN.reduce((n, a) => n + r.cells[a].length, 0);
const rowW = (r) => frameCount(r) * math.CELL_W + (SHOWN.length - 1) * GAP * 2;
const smallRows = [...rows, placeholderRow];
const W1 = Math.max(...smallRows.map(rowW)) + PAD * 2;
const H1 = smallRows.length * (math.CELL_H + FLOOR_H + ROW_GAP);
const W2 = roles.length * (math.CELL_W * BIG + GAP) + 24 * BIG + PAD * 2;
const H2 = math.CELL_H * BIG + FLOOR_H * BIG + ROW_GAP;
const canvas = makeCanvas(Math.max(W1, W2), PAD + H1 + PAD + H2 + PAD);

let y = PAD;
for (const r of smallRows) {
  let x = PAD;
  for (const a of SHOWN) {
    for (const cell of r.cells[a]) {
      blit(canvas, cell, x, y, 1);
      fill(canvas, x, y + math.CELL_H, math.CELL_W, FLOOR_H, FLOOR);
      fill(canvas, x + math.CELL_W / 2, y + math.CELL_H, 1, 3, TICK);
      x += math.CELL_W;
    }
    x += GAP * 2;
  }
  y += math.CELL_H + FLOOR_H + ROW_GAP;
}

y += PAD;
let x = PAD;
// A 16 px-grid standing desk (1 tile wide, ~26 px tall) for scale.
fill(canvas, x, y + (math.CELL_H - 26) * BIG, 16 * BIG, 26 * BIG, DESK);
x += 24 * BIG;
for (const r of rows) {
  blit(canvas, r.cells.idle[0], x, y, BIG);
  x += math.CELL_W * BIG + GAP;
}
fill(canvas, PAD, y + math.CELL_H * BIG, canvas.w - PAD * 2, FLOOR_H * BIG, FLOOR);

const outDir = path.join(ROOT, 'out');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'sprite-contact-sheet.png');
fs.writeFileSync(outFile, encodePng(canvas.w, canvas.h, canvas.data));
console.log(`${real ? 'CraftPix art' : 'PLACEHOLDERS (pack not installed)'} → ${path.relative(ROOT, outFile)} (${canvas.w}×${canvas.h})`);
console.log(`rows: ${smallRows.map((r) => r.id).join(', ')}`);
