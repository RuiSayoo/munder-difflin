'use strict';
/**
 * Renders the studio background and every prop from the layout, without the
 * app, to review the procedural art:
 *
 *   node tools/studio-preview.cjs [--scale 3] [--grid] [--cast]
 *
 * Writes out/studio-preview.png (out/ is gitignored). By default only procedural
 * art is drawn (no character sprites), so the image holds nothing licensed. --grid
 * overlays the 16 px tile grid; station feet are marked with a small tick.
 * --cast stands each role's idle frame at its station: that image DOES contain
 * CraftPix art (local review only, never commit or share it).
 */
const fs = require('node:fs');
const path = require('node:path');
const { encodePng } = require('./png-rgba.cjs');

const ROOT = path.resolve(__dirname, '..');
const load = require(path.join(ROOT, 'test/load-ts.cjs'));
const { STUDIO_PALETTE } = load('src/renderer/src/scene/office/studio/palette.ts');
const L = load('src/renderer/src/scene/office/studio/layout.ts');
const art = load('src/renderer/src/scene/office/studio/propArt.ts');

const arg = (name) => process.argv.indexOf(name);
const S = arg('--scale') > 0 ? Math.max(1, parseInt(process.argv[arg('--scale') + 1], 10) || 3) : 3;
const GRID = arg('--grid') > 0;
const CAST = arg('--cast') > 0;

const W = L.STUDIO_W, H = L.STUDIO_H;
const px = new Uint8Array(W * H * 4);
const put = (x, y, rgb) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  px[i] = (rgb >> 16) & 255; px[i + 1] = (rgb >> 8) & 255; px[i + 2] = rgb & 255; px[i + 3] = 255;
};
const drawAt = (ox, oy) => ({
  rect(x, y, w, h, k) {
    const c = STUDIO_PALETTE[k];
    if (c === undefined) throw new Error(`unknown palette key ${k}`);
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) put(ox + xx, oy + yy, c);
  },
});

art.paintBuilding(drawAt(0, 0));
art.paintSigns(drawAt(0, 0));
for (const layer of ['wall', 'floor']) {
  for (const p of L.PROPS.filter((q) => q.layer === layer)) {
    const r = L.propRect(p);
    art.paintProp(drawAt(r.x, r.y), p.kind, r.w, r.h);
  }
}
for (const s of L.STATIONS) {
  const y = L.FLOOR_BY_ID[s.floor].walkY;
  for (let i = 1; i <= 4; i++) put(s.x, y - i, 0xd96a62);
  put(s.x + (s.facing === 'right' ? 1 : -1), y - 4, 0xd96a62);
}
if (CAST) {
  const { variantCells, math, variants } = require('./sprite-cells.cjs');
  for (const s of L.STATIONS) {
    if (!s.role) continue;
    const cell = variantCells(variants.ROLE_VARIANTS[s.role], false).cells.idle[0];
    const y0 = L.FLOOR_BY_ID[s.floor].walkY - math.CELL_H;
    for (let yy = 0; yy < math.CELL_H; yy++) for (let xx = 0; xx < math.CELL_W; xx++) {
      const sx = s.facing === 'left' ? math.CELL_W - 1 - xx : xx;
      const si = (yy * math.CELL_W + sx) * 4;
      if (cell[si + 3] === 0) continue;
      put(s.x - math.CELL_W / 2 + xx, y0 + yy, (cell[si] << 16) | (cell[si + 1] << 8) | cell[si + 2]);
    }
  }
}
if (GRID) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x % 16 === 0 || y % 16 === 0) {
      const i = (y * W + x) * 4;
      px[i] = (px[i] * 3) >> 2; px[i + 1] = (px[i + 1] * 3) >> 2; px[i + 2] = (px[i + 2] * 3) >> 2;
    }
  }
}

const out = new Uint8Array(W * S * H * S * 4);
for (let y = 0; y < H * S; y++) for (let x = 0; x < W * S; x++) {
  const si = (((y / S) | 0) * W + ((x / S) | 0)) * 4;
  out.set(px.subarray(si, si + 4), (y * W * S + x) * 4);
}
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
const file = path.join(ROOT, 'out', 'studio-preview.png');
fs.writeFileSync(file, encodePng(W * S, H * S, out));
console.log(`studio → ${path.relative(ROOT, file)} (${W * S}×${H * S})`);
