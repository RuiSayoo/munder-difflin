// Turns the CraftPix sheets (or placeholders) into Pixi textures for one variant.
//
// Pipeline per variant:
//   base sheet PNG ──decode──▶ RGBA ──applyMap (palette swap)──▶ canvas ──▶ Texture
//   then one sub-texture per frame, cropped to the CELL_W × CELL_H cell around
//   the measured anchor (feet bottom-centre).
//
// Caches are module-level and keyed by content (variantKey), the same pattern
// cast.ts used for the procedural cast: the textures are canvas-backed, so after
// a GL context loss rebuilds the scene they simply re-upload to the new renderer.
// Nothing here is destroyed with the scene.

import { Rectangle, Texture } from 'pixi.js';
import { ANIM_NAMES, CELL_H, CELL_W, COMPOSITE_ANIMS, HURT_FLASH_FROM, HURT_FLASH_TO, cellRect, frameGrid, headAnchorX, opaqueBox, resolveAnchor, type AnimName, type CompositeName, type PlayAnim, type Rect, type Rgba } from './sheetMath';
import { applyMap, extractColours, validateMap } from './paletteSwap';
import { BASE_GIRLS, hairColourOf, variantKey, variantMap, type GirlId, type VariantSpec } from './variants';
import { girlInstalled, sheetUrl, warnIfPackMissing } from './craftpixAssets';
import { placeholderSheet } from './placeholder';

export interface GirlFrames {
  /** Frames of each animation, every one CELL_W × CELL_H, feet at bottom-centre. */
  anims: Readonly<Record<PlayAnim, Texture[]>>;
  /** True when these are placeholder silhouettes, not the CraftPix art. */
  placeholder: boolean;
  /** Recoloured idle sheet + the head-and-shoulders rect of its first frame,
   *  for card and picker portraits. */
  portrait: { canvas: HTMLCanvasElement; rect: Rect };
}

interface BaseSheets {
  sheets: Record<AnimName, Rgba>;
  anchors: Record<AnimName, number>;
  colours: Set<string>;
  placeholder: boolean;
}

/** Portrait crop: head and shoulders, PORTRAIT_CROP_W × PORTRAIT_CROP_H. */
export const PORTRAIT_CROP_W = 32;
export const PORTRAIT_CROP_H = 28;

const baseCache = new Map<string, Promise<BaseSheets>>();
const variantCache = new Map<string, Promise<GirlFrames>>();

async function decodeUrl(url: string): Promise<Rgba> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return { width: canvas.width, height: canvas.height, data };
}

function measureAnchors(girl: number, sheets: Record<AnimName, Rgba>): Record<AnimName, number> {
  const measured: Partial<Record<AnimName, number | null>> = {};
  for (const a of ANIM_NAMES) {
    const s = sheets[a];
    measured[a] = headAnchorX(s, 0, frameGrid(s.width, s.height).frameW);
  }
  const out = {} as Record<AnimName, number>;
  for (const a of ANIM_NAMES) {
    out[a] = resolveAnchor(girl, a, measured, frameGrid(sheets[a].width, sheets[a].height).frameW);
  }
  return out;
}

/** Base sheets of a girl: the real art when installed, else placeholders whose
 *  body colour is `placeholderHex` (so placeholder variants still differ). */
function loadBase(girl: GirlId, placeholderHex: string): Promise<BaseSheets> {
  const real = girlInstalled(girl);
  const key = real ? `real:${girl}` : `ph:${girl}:${placeholderHex}`;
  let p = baseCache.get(key);
  if (p) return p;
  p = (async (): Promise<BaseSheets> => {
    const sheets = {} as Record<AnimName, Rgba>;
    if (real) {
      await Promise.all(ANIM_NAMES.map(async (a) => { sheets[a] = await decodeUrl(sheetUrl(girl, a)!); }));
    } else {
      warnIfPackMissing();
      for (const a of ANIM_NAMES) sheets[a] = placeholderSheet(a, placeholderHex);
    }
    const colours = new Set<string>();
    for (const a of ANIM_NAMES) for (const c of extractColours(sheets[a].data).keys()) colours.add(c);
    return { sheets, anchors: measureAnchors(girl, sheets), colours, placeholder: !real };
  })();
  // A failed decode must not poison the cache forever.
  p.catch(() => baseCache.delete(key));
  baseCache.set(key, p);
  return p;
}

function toCanvas(img: Rgba): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  const id = ctx.createImageData(img.width, img.height);
  id.data.set(img.data);
  ctx.putImageData(id, 0, 0);
  return canvas;
}

const reported = new Set<string>();

/** Frames for one variant (cached). Never rejects: a broken sheet falls back to
 *  placeholders so the floor always has someone to draw. */
export function framesForVariant(spec: VariantSpec): Promise<GirlFrames> {
  const key = variantKey(spec);
  let p = variantCache.get(key);
  if (p) return p;
  p = build(spec).catch((err) => {
    console.warn('[studio] could not build sprite frames, using placeholders', err);
    return build(spec, true);
  });
  variantCache.set(key, p);
  return p;
}

async function build(spec: VariantSpec, forcePlaceholder = false): Promise<GirlFrames> {
  const girl = BASE_GIRLS[spec.base];
  const base = forcePlaceholder
    ? { sheets: Object.fromEntries(ANIM_NAMES.map((a) => [a, placeholderSheet(a, hairColourOf(spec))])) as Record<AnimName, Rgba>, anchors: null, colours: new Set<string>(), placeholder: true }
    : await loadBase(spec.base, hairColourOf(spec));
  const anchors = base.anchors ?? measureAnchors(spec.base, base.sheets);

  let map = base.placeholder ? {} : variantMap(spec);
  if (!base.placeholder) {
    const errors = validateMap(map, base.colours, girl.locked);
    if (errors.length) {
      const k = variantKey(spec);
      if (!reported.has(k)) {
        reported.add(k);
        console.warn(`[studio] palette variant for girl ${spec.base} has problems; skipping those colours:\n  ${errors.join('\n  ')}`);
      }
      const bad = new Set(errors.map((e) => e.slice(0, 7)));
      map = Object.fromEntries(Object.entries(map).filter(([from]) => !bad.has(from)));
    }
  }

  const anims = {} as Record<PlayAnim, Texture[]>;
  let portraitCanvas: HTMLCanvasElement | null = null;
  let portraitRect: Rect = { x: 0, y: 0, w: PORTRAIT_CROP_W, h: PORTRAIT_CROP_H };
  for (const a of ANIM_NAMES) {
    const sheet = base.sheets[a];
    // The Hurt hit-flash is pure white: give it a colour that shows on cream walls.
    const sheetMap = a === 'hurt' && !base.placeholder ? { ...map, [HURT_FLASH_FROM]: HURT_FLASH_TO } : map;
    const recoloured: Rgba = { width: sheet.width, height: sheet.height, data: applyMap(sheet.data, sheetMap) };
    const canvas = toCanvas(recoloured);
    const tex = Texture.from(canvas);
    tex.source.scaleMode = 'nearest';
    const grid = frameGrid(sheet.width, sheet.height);
    anims[a] = [];
    for (let i = 0; i < grid.count; i++) {
      const r = cellRect(i, grid, anchors[a]);
      anims[a].push(new Texture({ source: tex.source, frame: new Rectangle(r.x, r.y, r.w, r.h) }));
    }
    if (a === 'idle') {
      portraitCanvas = canvas;
      const box = opaqueBox(recoloured, 0, grid.frameW);
      const top = box ? box.y0 : grid.frameH - CELL_H;
      const x = Math.max(0, Math.min(grid.frameW - PORTRAIT_CROP_W, anchors.idle - PORTRAIT_CROP_W / 2));
      portraitRect = { x, y: Math.max(0, top - 1), w: PORTRAIT_CROP_W, h: PORTRAIT_CROP_H };
    }
  }
  for (const [name, refs] of Object.entries(COMPOSITE_ANIMS) as [CompositeName, typeof COMPOSITE_ANIMS[CompositeName]][]) {
    anims[name] = refs.map((r) => { const list = anims[r.anim]; return list[Math.min(r.frame, list.length - 1)]; });
  }
  return { anims, placeholder: base.placeholder, portrait: { canvas: portraitCanvas!, rect: portraitRect } };
}

export { CELL_W, CELL_H };
