/**
 * The CraftPix sprite pack may be USED but not REDISTRIBUTED. It lives in a
 * gitignored folder that each developer fills by hand (README, "Sprite pack").
 * These tests make sure it stays out of git, and that the loader is the only
 * code that knows where it is.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const VENDOR = 'src/renderer/src/assets/vendor/craftpix-schoolgirls';

test('.gitignore ignores the sprite pack folder', () => {
  const lines = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/).map((l) => l.trim());
  assert.ok(lines.includes(`${VENDOR}/`), `.gitignore must list ${VENDOR}/`);
});

function git(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null; // not a git checkout (a source tarball): nothing to check
  }
}

test('no file of the pack is tracked by git', (t) => {
  const tracked = git(['ls-files', '--', 'src/renderer/src/assets/vendor']);
  if (tracked === null) return t.skip('not a git checkout');
  assert.strictEqual(tracked.trim(), '', `tracked vendor files:\n${tracked}`);
});

test('no CraftPix sheet is tracked anywhere else in the repo', (t) => {
  const tracked = git(['ls-files', '--', '*Schoolgirl_*', '*Spritelist*']);
  if (tracked === null) return t.skip('not a git checkout');
  assert.strictEqual(tracked.trim(), '', `tracked files that look like the pack:\n${tracked}`);
});

test('only the asset loader references the pack folder from source', () => {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'vendor' && e.name !== 'node_modules') walk(p); continue; }
      if (!/\.(ts|tsx|js|cjs|mjs)$/.test(e.name)) continue;
      if (fs.readFileSync(p, 'utf8').includes('craftpix-schoolgirls')) hits.push(path.relative(ROOT, p).replace(/\\/g, '/'));
    }
  };
  walk(path.join(ROOT, 'src'));
  assert.deepStrictEqual(hits, ['src/renderer/src/scene/office/sprites/craftpixAssets.ts']);
});
