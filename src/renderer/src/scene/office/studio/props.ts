// Rasterises the studio's procedural art (propArt.ts) into Pixi textures, once.
//
// Each prop kind at each size is painted to a canvas the first time it is asked
// for and kept in a module-level cache. The textures are canvas-backed, so when a
// GL context loss rebuilds the scene they re-upload to the new renderer; nothing
// here is destroyed with the scene (the same pattern as the sprite frames).

import { Texture } from 'pixi.js';
import { paletteCss, type PaletteKey } from './palette';
import { paintBuilding, paintProp, paintSigns, type Draw } from './propArt';
import { STUDIO_H, STUDIO_W, type PropKind } from './layout';

const cache = new Map<string, Texture>();

function rasterise(key: string, w: number, h: number, paint: (d: Draw) => void): Texture {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const fills = new Map<PaletteKey, string>();
  paint({
    rect(x, y, rw, rh, k) {
      let css = fills.get(k);
      if (!css) { css = paletteCss(k); fills.set(k, css); }
      ctx.fillStyle = css;
      ctx.fillRect(x, y, rw, rh);
    },
  });
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  cache.set(key, tex);
  return tex;
}

/** The texture of one prop kind at w × h px. */
export function propTexture(kind: PropKind, w: number, h: number): Texture {
  return rasterise(`${kind}:${w}x${h}`, w, h, (d) => paintProp(d, kind, w, h));
}

/** The building shell with its floor signs: the whole 512 × 336 background. */
export function buildingTexture(): Texture {
  return rasterise('building', STUDIO_W, STUDIO_H, (d) => { paintBuilding(d); paintSigns(d); });
}
