#!/usr/bin/env node
'use strict';
/**
 * `npm run dev:demo`: the app in development mode with the studio demo on.
 *
 *   VITE_CTH_STUDIO_DEMO=1  the renderer puts eight scripted team members on the
 *                           floor (src/renderer/src/store/studioDemo.ts)
 *   MD_NO_GOD=1             main does not boot the orchestrator, so no agent CLI
 *                           is launched at all
 *
 * Both are honoured by development builds only. Extra arguments go to
 * `electron-vite dev`.
 */
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const env = { ...process.env, VITE_CTH_STUDIO_DEMO: '1', MD_NO_GOD: '1' };
const bin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'electron-vite.cmd' : 'electron-vite');

// .cmd shims need a shell on Windows, and a shell splits an unquoted path at
// its spaces (a checkout in "ai station" is one): there, run one quoted command
// line rather than passing args alongside shell: true (Node warns, DEP0190).
const args = ['dev', ...process.argv.slice(2)];
const child = process.platform === 'win32'
  ? spawn([bin, ...args].map((a) => `"${a.replace(/"/g, '\\"')}"`).join(' '), { cwd: root, env, stdio: 'inherit', shell: true })
  : spawn(bin, args, { cwd: root, env, stdio: 'inherit' });
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
child.on('error', (err) => {
  console.error('[dev:demo] could not start electron-vite:', err.message);
  process.exit(1);
});
