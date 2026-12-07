/**
 * Studio demo mode (store/studioDemo.ts, `npm run dev:demo`): the script takes
 * every member through every state, and the demo can never leak out of a
 * development window (persistence, the mock loop, packaged builds).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-ts.cjs');

const ROOT = path.join(__dirname, '..');
const D = load('src/renderer/src/store/studioDemoScript.ts');
const S = load('src/renderer/src/scene/office/stateAnim.ts');
const V = load('src/renderer/src/scene/office/sprites/variants.ts');
const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

function statusKinds() {
  const s = src('src/renderer/src/components/PixelBadge.tsx').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const m = s.match(/export type StatusKind\s*=([^;]+);/);
  return [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
}

test('the eight demo members are the team', () => {
  assert.deepStrictEqual([...D.DEMO_PIPELINE].sort(), [...V.TEAM_IDS].sort());
  assert.deepStrictEqual(Object.keys(D.DEMO_ACCENTS).sort(), [...V.TEAM_IDS].sort());
  for (const r of D.DEMO_PIPELINE) assert.notStrictEqual(D.demoNext(r), r);
});

test('one loop visits every status and every pose, in about a minute', () => {
  const seen = new Set(D.DEMO_STEPS.map((s) => s.status));
  for (const k of statusKinds()) assert.ok(seen.has(k), `the demo shows ${k}`);
  const poses = new Set();
  for (const step of D.DEMO_STEPS) {
    const p = D.demoPatch('scout', step, 0);
    poses.add(S.standingPose({ status: p.status, exit: p.exit }));
  }
  for (const pose of ['idle', 'working', 'blocked', 'fainted']) assert.ok(poses.has(pose), `pose ${pose}`);
  assert.ok(D.DEMO_CYCLE_SECS >= 45 && D.DEMO_CYCLE_SECS <= 90, `${D.DEMO_CYCLE_SECS}s`);
});

test('the script triggers power moves, a crash with recovery, and envelopes', () => {
  const steps = D.DEMO_STEPS;
  let powerMoves = 0;
  let prev;
  for (let i = 0; i < steps.length * 2; i++) {
    const p = D.demoPatch('editor', steps[i % steps.length], 0);
    const memo = { pose: S.standingPose({ status: p.status, exit: p.exit }), action: p.action, carrying: p.carrying };
    if (S.powerMoveDue(prev, memo, -Infinity, 0)) powerMoves++;
    prev = memo;
  }
  assert.ok(powerMoves >= 4, `${powerMoves} power moves in two loops`);
  const crash = steps.findIndex((s) => s.crash);
  assert.ok(crash >= 0, 'a crash step');
  const after = D.demoPatch('editor', steps[(crash + 1) % steps.length], 0);
  assert.strictEqual(after.exit, undefined, 'the next step clears the exit');
  assert.ok(S.recovering('fainted', S.standingPose({ status: after.status, exit: after.exit })), 'and she gets up');
  assert.ok(steps.some((s) => s.handoff), 'an envelope step');
});

test('members start spread over the loop', () => {
  const starts = D.DEMO_PIPELINE.map((_, i) => D.demoStartStep(i));
  assert.strictEqual(new Set(starts).size, starts.length);
});

test('demo members never leave the window: not persisted, not mock-stepped, dev only', () => {
  const store = src('src/renderer/src/store/store.ts');
  assert.match(store, /function slimAgents\(agents: Agent\[\]\): PersistedAgent\[\] \{[\s\S]{0,200}filter\(\(a\) => !a\.demo\)/, 'slimAgents drops demo members');
  assert.match(store, /restorable\.filter\(\(a\) => !a\.demo\)/, 'and so does the restorable list');
  const mock = src('src/renderer/src/store/mockEvents.ts');
  assert.match(mock, /!a\.ptyId && !a\.demo\) stepAgent/);
  const demo = src('src/renderer/src/store/studioDemo.ts');
  assert.match(demo, /import\.meta\.env\.DEV && import\.meta\.env\.VITE_CTH_STUDIO_DEMO === '1'/);
  const code = demo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /ptyId|window\.cth\./, 'never touches a PTY or main');
  const launcher = src('tools/dev-studio-demo.cjs');
  assert.match(launcher, /MD_NO_GOD: '1'/);
  assert.match(src('package.json'), /"dev:demo": "node tools\/dev-studio-demo\.cjs"/);
});
