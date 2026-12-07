/**
 * The studio layout (studio/layout.ts) and its procedural art (studio/propArt.ts).
 *
 * The layout is data, so these tests are its type system for geometry: every
 * role has a desk, everything sits on the 16 px grid inside its own storey, the
 * elevator shaft stays clear, and every painter stays inside its box and inside
 * the 23-colour palette.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-ts.cjs');

const ROOT = path.join(__dirname, '..');
const STUDIO = 'src/renderer/src/scene/office/studio';
const L = load(`${STUDIO}/layout.ts`);
const art = load(`${STUDIO}/propArt.ts`);
const { STUDIO_PALETTE, PALETTE_KEYS, NOTE_KEYS } = load(`${STUDIO}/palette.ts`);
const { TEAM_IDS } = load('src/renderer/src/scene/office/sprites/variants.ts');
const framing = load('src/renderer/src/scene/office/framing.ts');

const floorOf = (id) => L.FLOOR_BY_ID[id];

test('three storeys of 5 tiles plus a slab, on a 32 × 21 tile studio', () => {
  assert.strictEqual(L.STUDIO_W, 512);
  assert.strictEqual(L.STUDIO_H, 336);
  assert.deepStrictEqual(L.FLOORS.map((f) => f.walkY), [112, 208, 304]);
  assert.deepStrictEqual(L.FLOORS.map((f) => f.level).sort(), [0, 1, 2]);
  for (const f of L.FLOORS) assert.strictEqual(f.walkY - f.top, 80, `${f.id} is 5 tiles tall`);
  assert.deepStrictEqual(
    { w: framing.OFFICE_FLOOR.w, h: framing.OFFICE_FLOOR.h },
    { w: L.STUDIO_W, h: L.STUDIO_H },
    'the pane frames exactly the studio',
  );
});

test('the palette is the 23 studio colours, and the board notes use it', () => {
  assert.strictEqual(PALETTE_KEYS.length, 23);
  assert.strictEqual(new Set(Object.values(STUDIO_PALETTE)).size, 23, 'no colour twice');
  for (const k of Object.values(NOTE_KEYS)) assert.ok(PALETTE_KEYS.includes(k), k);
});

test('every team role has exactly one station, and the manager works on the ground floor', () => {
  for (const role of TEAM_IDS) {
    assert.strictEqual(L.STATIONS.filter((s) => s.role === role).length, 1, role);
  }
  assert.strictEqual(L.stationForRole('manager').floor, 'ship');
  assert.ok(L.STATIONS.filter((s) => s.role === null).length >= 2, 'two hot desks for overflow');
  assert.strictEqual(new Set(L.STATIONS.map((s) => s.id)).size, L.STATIONS.length, 'unique ids');
});

test('stations stand inside a room of their floor, at a desk of that floor, with screens inside the desk', () => {
  for (const s of L.STATIONS) {
    assert.ok(s.x >= L.WALK_X0 && s.x <= L.WALK_X1, `${s.id} on the walkable stretch`);
    assert.ok(L.ROOMS.some((r) => r.floor === s.floor && s.x >= r.x0 && s.x < r.x1), `${s.id} in a room`);
    const desk = L.propById(s.desk);
    assert.ok(desk, `${s.id} desk ${s.desk} exists`);
    assert.strictEqual(desk.floor, s.floor, `${s.id} desk on its floor`);
    const r = L.propRect(desk);
    // standing beside the desk, within reach (a figure is ~30 px wide)
    assert.ok(Math.min(Math.abs(s.x - r.x), Math.abs(s.x - (r.x + r.w))) <= 24, `${s.id} next to its desk`);
    const screens = L.stationScreens(s);
    assert.ok(screens.length >= 1, `${s.id} has a screen`);
    for (const sc of screens) {
      assert.ok(sc.x >= r.x && sc.y >= r.y && sc.x + sc.w <= r.x + r.w && sc.y + sc.h <= r.y + r.h, `${s.id} screen inside its desk`);
    }
  }
  // two figures at neighbouring stations must not stand on top of each other
  for (const f of L.FLOORS) {
    const xs = L.STATIONS.filter((s) => s.floor === f.id).map((s) => s.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 40, `${f.id}: stations ${xs[i - 1]} and ${xs[i]} too close`);
  }
});

test('props sit on the tile grid, inside their storey, clear of the elevator shaft', () => {
  for (const p of L.PROPS) {
    const what = `${p.kind}@${p.tx},${p.ty}`;
    for (const v of [p.tx, p.ty, p.w, p.h]) assert.ok(Number.isInteger(v) && v >= 0, `${what} on the grid`);
    assert.ok(p.w > 0 && p.h > 0, what);
    const r = L.propRect(p);
    const f = floorOf(p.floor);
    assert.ok(r.x + r.w <= L.ELEVATOR.x0, `${what} clear of the shaft`);
    assert.ok(r.y >= f.top && r.y + r.h <= f.walkY, `${what} inside ${p.floor}`);
    if (p.layer === 'floor') assert.strictEqual(r.y + r.h, f.walkY, `${what} stands on the slab`);
  }
});

test('floor props never overlap each other, nor do wall props (bar the backings)', () => {
  const BACKINGS = new Set(['glassOffice', 'backdrop']);
  const overlap = (a, b) => {
    const ra = L.propRect(a), rb = L.propRect(b);
    return ra.x < rb.x + rb.w && rb.x < ra.x + ra.w && ra.y < rb.y + rb.h && rb.y < ra.y + ra.h;
  };
  for (const layer of ['floor', 'wall']) {
    const list = L.PROPS.filter((p) => p.layer === layer && !BACKINGS.has(p.kind));
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      assert.ok(!overlap(list[i], list[j]), `${list[i].kind}@${list[i].tx} overlaps ${list[j].kind}@${list[j].tx}`);
    }
  }
});

test('spots, anchors and the entrance are on their floors and off the shaft', () => {
  const onWalk = (s, what) => {
    assert.ok(L.FLOOR_BY_ID[s.floor], `${what} floor`);
    assert.ok(s.x >= L.WALK_X0 - 4 && s.x <= L.WALK_X1, `${what} x ${s.x}`);
  };
  L.ERRAND_SPOTS.forEach((s, i) => onWalk(s, `errand ${i} (${s.kind})`));
  L.CHAT_SPOTS.forEach((s, i) => onWalk(s, `chat ${i}`));
  L.OVERFLOW_SPOTS.forEach((s, i) => onWalk(s, `overflow ${i}`));
  onWalk(L.ENTRANCE, 'entrance');
  assert.strictEqual(L.ENTRANCE.floor, 'ship');
  for (const [name, a] of Object.entries(L.ANCHORS)) {
    const f = floorOf(a.floor);
    assert.ok(a.y >= f.top && a.y < f.walkY, `${name} hangs inside ${a.floor}`);
    assert.ok(a.x >= 0 && a.x < L.ELEVATOR.x0, `${name} off the shaft`);
  }
  // the boards ensemble (82 px) fits on the manager's glass wall
  const glass = L.propRect(L.PROPS.find((p) => p.kind === 'glassOffice'));
  assert.ok(L.ANCHORS.boards.x >= glass.x && L.ANCHORS.boards.x + 82 <= glass.x + glass.w, 'boards on the glass office');
  assert.ok(L.ANCHORS.calendar.x >= glass.x && L.ANCHORS.calendar.x + 16 <= L.ANCHORS.boards.x, 'calendar beside them');
  assert.ok(L.ELEVATOR.x0 + L.ELEVATOR.w <= L.STUDIO_W && L.ELEVATOR.carW < L.ELEVATOR.w);
});

/** A Draw that records rects and checks each against a box. */
function recorder(w, h, what) {
  const rects = [];
  return {
    rects,
    rect(x, y, rw, rh, key) {
      assert.ok([x, y, rw, rh].every(Number.isInteger), `${what}: non-integer rect ${[x, y, rw, rh]}`);
      assert.ok(rw > 0 && rh > 0, `${what}: empty rect ${[x, y, rw, rh]}`);
      assert.ok(x >= 0 && y >= 0 && x + rw <= w && y + rh <= h, `${what}: rect ${[x, y, rw, rh]} outside ${w}×${h}`);
      assert.ok(Object.prototype.hasOwnProperty.call(STUDIO_PALETTE, key), `${what}: ${key} is not a palette key`);
      rects.push({ x, y, w: rw, h: rh, key });
    },
  };
}

test('every prop painter stays inside its box and inside the palette', () => {
  assert.deepStrictEqual([...art.PROP_KINDS].sort(), [...new Set(L.PROPS.map((p) => p.kind))].sort(), 'a painter per kind, and every kind is placed');
  for (const p of L.PROPS) {
    const r = L.propRect(p);
    const d = recorder(r.w, r.h, `${p.kind} ${r.w}×${r.h}`);
    art.paintProp(d, p.kind, r.w, r.h);
    assert.ok(d.rects.length > 3, `${p.kind} paints something`);
  }
});

test('the building shell and the signs stay inside the studio and the palette', () => {
  const d = recorder(L.STUDIO_W, L.STUDIO_H, 'building');
  art.paintBuilding(d);
  art.paintSigns(d);
  for (const icon of ['research', 'production', 'ship']) art.paintSign(recorder(L.SIGN_W, L.SIGN_H, `sign ${icon}`), icon);
  // the whole studio is covered: no pixel left to the clear colour
  const covered = new Uint8Array(L.STUDIO_W * L.STUDIO_H);
  for (const r of d.rects) for (let y = r.y; y < r.y + r.h; y++) covered.fill(1, y * L.STUDIO_W + r.x, y * L.STUDIO_W + r.x + r.w);
  assert.strictEqual(covered.indexOf(0), -1, 'every pixel of the studio is painted');
});

test('studio art names colours by palette key only (no hex literals outside palette.ts)', () => {
  const files = [
    ...fs.readdirSync(path.join(ROOT, STUDIO)).filter((f) => f.endsWith('.ts') && f !== 'palette.ts').map((f) => `${STUDIO}/${f}`),
    'src/renderer/src/scene/office/DeskScreen.ts',
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const hits = src.match(/0x[0-9a-fA-F]{6}\b|['"`]#[0-9a-fA-F]{3,8}['"`]/g);
    assert.strictEqual(hits, null, `${f} has colour literals: ${hits}`);
  }
});
