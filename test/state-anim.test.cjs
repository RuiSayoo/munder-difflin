/**
 * The state → animation table (scene/office/stateAnim.ts): every agent status
 * lands on a pose, crashes and tripped breakers win, power moves are throttled.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-ts.cjs');

const S = load('src/renderer/src/scene/office/stateAnim.ts');
const { ANIM_NAMES, COMPOSITE_ANIMS } = load('src/renderer/src/scene/office/sprites/sheetMath.ts');

/** The StatusKind union, read from its source (comments stripped). */
function statusKinds() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/src/components/PixelBadge.tsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const m = src.match(/export type StatusKind\s*=([^;]+);/);
  assert.ok(m, 'StatusKind found in PixelBadge.tsx');
  return [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
}

test('every StatusKind maps to a pose, and the table has no stale statuses', () => {
  const kinds = statusKinds();
  assert.ok(kinds.length >= 10);
  assert.deepStrictEqual(Object.keys(S.STATUS_POSE).sort(), [...kinds].sort());
});

test('the pose table matches the brief', () => {
  const T = S.POSE_TABLE;
  assert.deepStrictEqual([T.walking.anim, T.walking.loop], ['walk', true]);
  assert.deepStrictEqual([T.idle.anim, T.idle.loop], ['idle', true]);
  assert.deepStrictEqual([T.working.anim, T.working.screen, T.working.sparks, T.working.atDesk], ['idle', true, true, true]);
  assert.deepStrictEqual([T.powerMove.anim, T.powerMove.loop], ['attack', false]);
  assert.deepStrictEqual([T.blocked.anim, T.blocked.loop, T.blocked.alert], ['pain', true, true]);
  assert.deepStrictEqual([T.fainted.anim, T.fainted.loop, T.fainted.stars], ['dead', false, true]);
  const playable = new Set([...ANIM_NAMES, ...Object.keys(COMPOSITE_ANIMS)]);
  for (const [pose, spec] of Object.entries(T)) assert.ok(playable.has(spec.anim), `${pose} plays ${spec.anim}`);
});

test('statuses land where the brief says', () => {
  const pose = (status, verdict) => S.standingPose({ status, exit: verdict ? { verdict } : undefined });
  assert.strictEqual(pose('working'), 'working');
  assert.strictEqual(pose('thinking'), 'working');
  assert.strictEqual(pose('compacting'), 'working');
  assert.strictEqual(pose('blocked'), 'blocked');
  assert.strictEqual(pose('waiting'), 'blocked');
  assert.strictEqual(pose('looping'), 'fainted');
  assert.strictEqual(pose('idle'), 'idle');
  assert.strictEqual(pose('ghost'), 'idle');
  assert.strictEqual(pose('something-new'), 'idle', 'an unknown status is idle');
});

test('a crash wins over everything, a clean stop does not faint', () => {
  for (const status of ['working', 'blocked', 'waiting', 'idle']) {
    assert.strictEqual(S.standingPose({ status, exit: { verdict: 'crashed' } }), 'fainted', status);
  }
  assert.strictEqual(S.standingPose({ status: 'idle', exit: { verdict: 'stopped' } }), 'idle');
  assert.strictEqual(S.standingPose({ status: 'idle', exit: { verdict: 'finished' } }), 'idle');
});

test('power moves: a tool call while working, or finishing; throttled', () => {
  const gap = S.POWER_MOVE_MIN_GAP_MS;
  const w = (action, carrying) => ({ pose: 'working', action, carrying });
  assert.strictEqual(S.powerMoveDue(w('read a', 'Read'), w('edit b', 'Edit'), 0, gap), true, 'new tool');
  assert.strictEqual(S.powerMoveDue(w('edit b', 'Edit'), w('edit c', 'Edit'), 0, gap), true, 'new action');
  assert.strictEqual(S.powerMoveDue(w('edit b', 'Edit'), w('edit b', 'Edit'), 0, gap), false, 'nothing new');
  assert.strictEqual(S.powerMoveDue(w('x', 'Bash'), { pose: 'idle' }, 0, gap), true, 'task completed');
  assert.strictEqual(S.powerMoveDue(w('a', 'Read'), w('b', 'Edit'), 1000, 1000 + gap - 1), false, 'too soon');
  assert.strictEqual(S.powerMoveDue(undefined, w('b', 'Edit'), 0, gap), false, 'no history: no move');
  assert.strictEqual(S.powerMoveDue({ pose: 'blocked' }, w('b', 'Edit'), 0, gap), false, 'getting back to work is not a tool call');
});

test('getting up from a faint', () => {
  assert.strictEqual(S.recovering('fainted', 'idle'), true);
  assert.strictEqual(S.recovering('fainted', 'fainted'), false);
  assert.strictEqual(S.recovering('blocked', 'idle'), false);
});
