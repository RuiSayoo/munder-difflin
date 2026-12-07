/**
 * The studio cast (scene/office/castRoster.ts): eight team members that match
 * the sprite variants, every pre-studio name read as a team member, portraits
 * sized to the sprite crop, and the Halloween costumes gone.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-ts.cjs');

const ROOT = path.join(__dirname, '..');
const R = load('src/renderer/src/scene/office/castRoster.ts');
const V = load('src/renderer/src/scene/office/sprites/variants.ts');
const M = load('src/renderer/src/scene/office/sprites/sheetMath.ts');
const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

/** The names in a string-literal union type, read from its source. */
function unionOf(file, type) {
  const m = src(file).match(new RegExp(`export type ${type}\\s*=([^;]+);`));
  assert.ok(m, `${type} found in ${file}`);
  return [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
}

test('the roster is the eight studio roles, in the order of the sprite variants', () => {
  const ids = R.OFFICE_CAST.map((c) => c.name);
  assert.deepStrictEqual(ids, [...V.TEAM_IDS]);
  assert.deepStrictEqual([...ids].sort(), unionOf('src/renderer/src/scene/office/castRoster.ts', 'BuiltinCharacterName').sort());
  for (const id of ids) assert.ok(V.ROLE_VARIANTS[id], `${id} has a palette variant`);
});

test('names, accents and blurbs', () => {
  const names = Object.fromEntries(R.OFFICE_CAST.map((c) => [c.name, c.displayName]));
  assert.deepStrictEqual(names, {
    manager: 'Mona', scout: 'Skye', writer: 'Wren', swapper: 'Sasha',
    editor: 'Edie', compliance: 'Cora', publisher: 'Pia', analyst: 'Ana',
  });
  const lower = R.OFFICE_CAST.map((c) => c.displayName.toLowerCase());
  assert.strictEqual(new Set(lower).size, lower.length, 'display names are unique (typing one picks it)');
  for (const c of R.OFFICE_CAST) {
    assert.match(c.shirt, /^#[0-9a-f]{6}$/, `${c.name} accent`);
    assert.ok(c.blurb.length > 0 && c.blurb.length <= 48, `${c.name} blurb fits a tile tooltip`);
  }
  assert.ok(R.isBuiltinCharacter(R.DEFAULT_CHARACTER));
  assert.strictEqual(R.DEFAULT_CHARACTER, 'scout');
});

test('every pre-studio name stands for a team member, and none is lost', () => {
  const legacy = unionOf('src/renderer/src/scene/office/castRoster.ts', 'LegacyCharacterName');
  assert.strictEqual(legacy.length, 15);
  assert.deepStrictEqual(Object.keys(R.LEGACY_ALIASES).sort(), [...legacy].sort());
  for (const name of legacy) {
    const member = R.LEGACY_ALIASES[name];
    assert.ok(R.isBuiltinCharacter(member), `${name} → ${member}`);
    assert.strictEqual(R.teamMemberOf(name), member);
    assert.strictEqual(R.castMemberFor(name).name, member, `${name} reads as ${member} in the roster`);
  }
  assert.strictEqual(R.LEGACY_ALIASES.michael, 'manager');
  assert.strictEqual(R.LEGACY_ALIASES.dwight, 'compliance');
  // every role is somebody's new self, so no old roster ends up all one girl
  assert.deepStrictEqual(new Set(Object.values(R.LEGACY_ALIASES)).size, V.TEAM_IDS.length);
});

test('teamMemberOf leaves custom avatars, presets and unknown names alone', () => {
  for (const id of V.TEAM_IDS) assert.strictEqual(R.teamMemberOf(id), id);
  assert.strictEqual(R.teamMemberOf('custom:abc'), null);
  assert.strictEqual(R.teamMemberOf('preset:3'), null);
  assert.strictEqual(R.teamMemberOf('nobody'), null);
  assert.strictEqual(R.teamMemberOf('constructor'), null, 'not fooled by Object.prototype');
  assert.strictEqual(R.castMemberFor('nobody'), undefined);
});

test('the portrait box is the sprite crop; the bust fits inside it', () => {
  assert.strictEqual(R.PORTRAIT_W, M.PORTRAIT_CROP_W);
  assert.strictEqual(R.PORTRAIT_H, M.PORTRAIT_CROP_H);
  assert.ok(R.BUST_W <= R.PORTRAIT_W && R.BUST_H === R.PORTRAIT_H);
  assert.strictEqual((R.PORTRAIT_W - R.BUST_W) % 2, 0, 'the bust centres on a whole pixel');
});

test('portraitCrop centres on the whole head and stays inside its frame', () => {
  const f = 128, count = 2, width = f * count;
  const data = new Uint8ClampedArray(width * f * 4);
  const put = (x, y) => { data[(y * width + x) * 4 + 3] = 255; };
  // frame 1: a crown at x 60..66, hair hanging wider (52..70) a few rows down, body below
  for (let y = 80; y < 84; y++) for (let x = 60; x <= 66; x++) put(f + x, y);
  for (let y = 84; y < 100; y++) for (let x = 52; x <= 70; x++) put(f + x, y);
  for (let y = 100; y < f; y++) for (let x = 56; x <= 68; x++) put(f + x, y);
  const r = M.portraitCrop({ width, height: f, data }, 1, f);
  assert.deepStrictEqual([r.w, r.h], [M.PORTRAIT_CROP_W, M.PORTRAIT_CROP_H]);
  assert.strictEqual(r.y, 79, 'one row of air above the hair');
  assert.strictEqual(r.x - f + r.w / 2, 61, 'centred on 52..70, not on the crown');
  assert.ok(r.x >= f && r.x + r.w <= 2 * f, 'inside frame 1');
  assert.strictEqual(M.portraitCrop({ width, height: f, data: new Uint8ClampedArray(width * f * 4) }, 0, f), null);
});

test('the Halloween costumes and the floor season are gone', () => {
  for (const f of ['costumes.ts', 'SeasonDecor.ts', 'seasonPlan.ts']) {
    assert.ok(!fs.existsSync(path.join(ROOT, 'src/renderer/src/scene/office', f)), `${f} deleted`);
  }
  const art = src('src/renderer/src/scene/office/portraitArt.ts');
  assert.doesNotMatch(art, /from '\.\/costumes'|costumeOf|setCostumeOverride/);
  assert.doesNotMatch(src('src/renderer/src/components/SpritePortrait.tsx'), /useSeason/);
});
