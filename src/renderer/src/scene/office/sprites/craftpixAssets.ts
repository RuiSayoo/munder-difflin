// Where the CraftPix "Free Tiny Schoolgirl" sheets come from.
//
// LICENCE: the pack is free for commercial use but may NOT be redistributed, so
// it is never committed. Each developer downloads it from https://craftpix.net
// and unzips it to src/renderer/src/assets/vendor/craftpix-schoolgirls/ (that
// folder is in .gitignore; see README, "Sprite pack"). Do not copy these files
// anywhere else in the repo, and do not redraw or trace them.
//
// import.meta.glob resolves at build time. When the folder is missing (a fresh
// clone, CI) the glob is simply empty, the build still succeeds, and the floor
// falls back to placeholder silhouettes with one console warning.
//
// `**` tolerates both unzip layouts (Schoolgirl_1/… directly in the folder, or
// inside the zip's own top folder). The macOS resource forks that ship in the
// zip (__MACOSX/._Idle.png) are excluded.

import type { AnimName } from './sheetMath';
import { SHEET_FILES, ANIM_NAMES } from './sheetMath';
import type { GirlId } from './variants';

const files = import.meta.glob<string>(
  ['../../../assets/vendor/craftpix-schoolgirls/**/Schoolgirl_*/*.png', '!**/__MACOSX/**'],
  { eager: true, query: '?url', import: 'default' },
);

const FILE_RE = /Schoolgirl_(\d)\/([^/]+)\.png$/;

const byKey = new Map<string, string>();
for (const [path, url] of Object.entries(files)) {
  const m = FILE_RE.exec(path);
  if (m) byKey.set(`${m[1]}/${m[2]}`, url);
}

/** URL of one sheet, or undefined when that file is not installed. */
export function sheetUrl(girl: GirlId, anim: AnimName): string | undefined {
  return byKey.get(`${girl}/${SHEET_FILES[anim]}`);
}

/** True when every sheet of `girl` is present. */
export function girlInstalled(girl: GirlId): boolean {
  return ANIM_NAMES.every((a) => sheetUrl(girl, a) !== undefined);
}

let warned = false;

/** Log ONE clear warning per session when any sheet is missing. */
export function warnIfPackMissing(): void {
  if (warned) return;
  const missing: string[] = [];
  for (const g of [1, 2, 3] as GirlId[]) {
    for (const a of ANIM_NAMES) if (!sheetUrl(g, a)) missing.push(`Schoolgirl_${g}/${SHEET_FILES[a]}.png`);
  }
  if (missing.length === 0) return;
  warned = true;
  console.warn(
    `[studio] CraftPix schoolgirl sprites not found (${missing.length} sheet(s) missing, e.g. ${missing[0]}). ` +
    'Showing placeholder figures. Download the free "Tiny Schoolgirl" pack from https://craftpix.net ' +
    'and unzip it to src/renderer/src/assets/vendor/craftpix-schoolgirls/ (see README, "Sprite pack").',
  );
}
