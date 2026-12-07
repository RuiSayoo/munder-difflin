'use strict';
/**
 * Shared by the local review tools (sprite-contact-sheet.cjs, studio-preview.cjs):
 * finds the CraftPix sheets in the gitignored vendor folder, applies a role's
 * palette swap and cuts every frame into its CELL_W × CELL_H cell, exactly as the
 * app does (sprites/girlFrames.ts). Without the pack it returns placeholders.
 * Anything drawn from this holds CraftPix art: keep it in out/, never commit it.
 */
const fs = require('node:fs');
const path = require('node:path');
const { decodePng } = require('./png-rgba.cjs');

const ROOT = path.resolve(__dirname, '..');
const load = require(path.join(ROOT, 'test/load-ts.cjs'));
const math = load('src/renderer/src/scene/office/sprites/sheetMath.ts');
const swap = load('src/renderer/src/scene/office/sprites/paletteSwap.ts');
const variants = load('src/renderer/src/scene/office/sprites/variants.ts');
const { placeholderSheet } = load('src/renderer/src/scene/office/sprites/placeholder.ts');

const PACK = path.join(ROOT, 'src/renderer/src/assets/vendor/craftpix-schoolgirls');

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


module.exports = { variantCells, math, swap, variants };
