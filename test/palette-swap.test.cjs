/**
 * Palette swap (paletteSwap.ts) and the role variants (variants.ts).
 *
 * The swap is exact colour → colour, so the guarantees are simple and strong:
 * mapped colours change, nothing else does, locked colours (skin, outline, eyes)
 * can never be mapped, and every role's variant is a valid map for its base girl.
 *
 * The last test reads the real CraftPix sheets when they are installed and is
 * skipped otherwise: the pack may not be redistributed, so CI never has it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-ts.cjs');

const swap = load('src/renderer/src/scene/office/sprites/paletteSwap.ts');
const v = load('src/renderer/src/scene/office/sprites/variants.ts');
const math = load('src/renderer/src/scene/office/sprites/sheetMath.ts');

function px(...hexes) {
  const data = new Uint8ClampedArray(hexes.length * 4);
  hexes.forEach((h, i) => {
    if (h === null) return; // transparent
    const [r, g, b] = swap.hexToRgb(h);
    data.set([r, g, b, 255], i * 4);
  });
  return data;
}

test('extractColours counts opaque pixels only', () => {
  const m = swap.extractColours(px('#ff0000', '#ff0000', null, '#00ff00'));
  assert.deepStrictEqual([...m.entries()].sort(), [['#00ff00', 1], ['#ff0000', 2]]);
});

test('applyMap changes mapped colours and nothing else', () => {
  const src = px('#f8c53a', '#fad6b8', null, '#050403', '#f8c53a');
  const out = swap.applyMap(src, { '#f8c53a': '#f7b2c4' });
  assert.deepStrictEqual([...swap.extractColours(out).keys()].sort(), ['#050403', '#f7b2c4', '#fad6b8']);
  assert.strictEqual(out[2 * 4 + 3], 0, 'transparent stays transparent');
  assert.notStrictEqual(out, src, 'returns a copy');
  assert.deepStrictEqual([...swap.extractColours(src).keys()].sort(), ['#050403', '#f8c53a', '#fad6b8'], 'input untouched');
});

test('validateMap refuses locked colours and colours the sheet does not have', () => {
  const base = ['#f8c53a', '#fad6b8'];
  const errs = swap.validateMap({ '#fad6b8': '#000000', '#123456': '#000000' }, base, ['#fad6b8']);
  assert.ok(errs.some((e) => e.startsWith('#fad6b8') && /locked/.test(e)));
  assert.ok(errs.some((e) => e.startsWith('#123456') && /does not occur/.test(e)));
  assert.deepStrictEqual(swap.validateMap({ '#f8c53a': '#f7b2c4' }, base, ['#fad6b8']), []);
});

test('shadeRamp runs light → dark around the given colour', () => {
  const r = swap.shadeRamp('#4f9faf', 3);
  assert.strictEqual(r.length, 3);
  const lum = (h) => swap.hexToRgb(h).reduce((a, b) => a + b, 0);
  assert.ok(lum(r[0]) > lum(r[1]) && lum(r[1]) > lum(r[2]));
});

test('no slot of any base girl contains a locked colour', () => {
  for (const girl of Object.values(v.BASE_GIRLS)) {
    const locked = new Set(girl.locked);
    for (const [slot, colours] of Object.entries(girl.slots)) {
      for (const c of colours) assert.ok(!locked.has(c), `girl ${girl.id} slot ${slot} has locked ${c}`);
    }
  }
});

test('skin and outlines are locked on every girl', () => {
  for (const girl of Object.values(v.BASE_GIRLS)) {
    for (const c of ['#050403', '#fad6b8', '#eeb59c', '#ba756a']) assert.ok(girl.locked.includes(c), `girl ${girl.id} ${c}`);
  }
});

test('every team role has a variant, and every variant builds a valid map', () => {
  assert.deepStrictEqual(Object.keys(v.ROLE_VARIANTS).sort(), [...v.TEAM_IDS].sort());
  for (const id of v.TEAM_IDS) {
    const spec = v.ROLE_VARIANTS[id];
    const girl = v.BASE_GIRLS[spec.base];
    const map = v.variantMap(spec);
    const slotColours = Object.values(girl.slots).flat();
    assert.deepStrictEqual(swap.validateMap(map, slotColours, girl.locked), [], id);
  }
});

test('the variant map rejects unknown slots and wrong lengths', () => {
  assert.throws(() => v.variantMap({ base: 1, slots: { bow: ['#000000'] } }), /no slot "bow"/);
  assert.throws(() => v.variantMap({ base: 1, slots: { hair: ['#000000'] } }), /takes 3 colours/);
});

test('variants that share a base girl differ clearly in hair colour', () => {
  const byBase = new Map();
  for (const id of v.TEAM_IDS) {
    const spec = v.ROLE_VARIANTS[id];
    if (!byBase.has(spec.base)) byBase.set(spec.base, []);
    byBase.get(spec.base).push({ id, hair: v.hairColourOf(spec) });
  }
  for (const [base, list] of byBase) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const d = swap.colourDistance(list[i].hair, list[j].hair);
        assert.ok(d > 90, `girl ${base}: ${list[i].id} vs ${list[j].id} hair too close (${d.toFixed(0)})`);
      }
    }
  }
});

test('variant keys are stable and differ per variant', () => {
  const keys = v.TEAM_IDS.map((id) => v.variantKey(v.ROLE_VARIANTS[id]));
  assert.strictEqual(new Set(keys).size, keys.length);
  assert.strictEqual(v.variantKey(v.ROLE_VARIANTS.scout), v.variantKey({ ...v.ROLE_VARIANTS.scout }));
});

test('custom avatars map onto a base girl deterministically and validly', () => {
  const a = v.customVariant('custom:abc', '#3a2a1a', '#5ca97a');
  const b = v.customVariant('custom:abc', '#3a2a1a', '#5ca97a');
  assert.deepStrictEqual(a, b);
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const spec = v.customVariant(`preset:${i}`, '#a05030', '#4f9faf');
    seen.add(spec.base);
    const girl = v.BASE_GIRLS[spec.base];
    assert.deepStrictEqual(swap.validateMap(v.variantMap(spec), Object.values(girl.slots).flat(), girl.locked), []);
  }
  assert.strictEqual(seen.size, 3, 'all three base girls get used');
});

const PACK = path.join(__dirname, '..', 'src/renderer/src/assets/vendor/craftpix-schoolgirls');
const packInstalled = fs.existsSync(PACK);

test('against the real sheets: slots exist, locked colours stay put', { skip: !packInstalled && 'CraftPix pack not installed (it is never committed)' }, () => {
  const { decodePng } = require('../tools/png-rgba.cjs');
  const find = (folder, file) => {
    const stack = [PACK];
    while (stack.length) {
      const dir = stack.pop();
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === '__MACOSX') continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) stack.push(p);
        else if (path.basename(dir) === folder && e.name === file) return p;
      }
    }
    return null;
  };
  for (const girl of Object.values(v.BASE_GIRLS)) {
    const colours = new Set();
    for (const anim of math.ANIM_NAMES) {
      const file = find(girl.folder, `${math.SHEET_FILES[anim]}.png`);
      assert.ok(file, `${girl.folder}/${math.SHEET_FILES[anim]}.png`);
      const img = decodePng(fs.readFileSync(file));
      math.frameGrid(img.width, img.height); // square-frame strip
      for (const c of swap.extractColours(img.data).keys()) colours.add(c);
    }
    for (const [slot, list] of Object.entries(girl.slots)) {
      for (const c of list) assert.ok(colours.has(c), `girl ${girl.id} slot ${slot}: ${c} not in the sheets`);
    }
    // Every colour of the art is either in a slot or locked: nothing is unaccounted for.
    const known = new Set([...Object.values(girl.slots).flat(), ...girl.locked]);
    const stray = [...colours].filter((c) => !known.has(c));
    assert.deepStrictEqual(stray, [], `girl ${girl.id} has colours in neither a slot nor the locked list`);
  }
});
