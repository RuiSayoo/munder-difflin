import { useEffect, useRef, useSyncExternalStore } from 'react';
/* Sizes and the roster only. The PAINTERS are loaded dynamically below (the
   sprite frames pull in pixi; portraitArt is hundreds of lines of procedural
   drawing), so they are fetched only when a portrait is drawn. See castRoster.ts
   for why these constants live there. */
import {
  BUST_W, PORTRAIT_W, PORTRAIT_H, teamMemberOf, type OfficeCharacterName
} from '@/scene/office/castRoster';
import { avatarsVersion, subscribeAvatars } from '@/scene/office/avatarRegistry';

const FRAME_W = PORTRAIT_W;
const FRAME_H = PORTRAIT_H;

/** Pixels per source pixel for a box `boxPx` tall: the NEAREST WHOLE multiple
 *  of the native frame height, never below 1. A fractional blit with smoothing
 *  off drops sprite rows unevenly, so the face comes out mangled AND small. */
function snapPortraitScale(boxPx: number): number {
  return Math.max(1, Math.round(boxPx / FRAME_H));
}

/** Backing scale for a box SMALLER than one native frame, where no whole
 *  multiple can fit the box: paint at 2x and let the browser downsample
 *  smoothly, which keeps every feature instead of dropping rows. */
const SUB_NATIVE_SCALE = 2;

export interface SpritePortraitProps {
  character: OfficeCharacterName;
  /** Pixels per source pixel. Whole numbers are exact; half-steps (1.5, 2.5)
   *  double every other row, which pixel art survives. The blit runs with
   *  smoothing off, so nothing here is ever interpolated. */
  scale?: number;
  /** Fit the sprite to a box `size` px tall. At or above the native frame
   *  height the scale snaps to a whole multiple and the canvas IS that snapped
   *  box, pixelated. Below it the sprite is painted at SUB_NATIVE_SCALE and
   *  downsampled smoothly into the box, because no whole multiple fits.
   *  Omitted, `scale` decides. */
  size?: number;
  background?: string;
}

/** An agent's identity tile. A team member (or a pre-studio name, as the
 *  member it stands for) shows a head-and-shoulders crop of her idle sprite
 *  frame, in the same palette variant she wears on the floor; a custom avatar or
 *  a preset shows its procedural bust (portraitArt), centred in the same box. */
export function SpritePortrait({
  character,
  scale = 2,
  size,
  background = 'transparent'
}: SpritePortraitProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const subNative = size !== undefined && size < FRAME_H;
  const paintScale = size === undefined ? scale : subNative ? SUB_NATIVE_SCALE : snapPortraitScale(size);
  // A `custom:<id>` character repaints when that avatar is edited or removed.
  // Built-ins never change, so for them this is one extra dependency that
  // never fires.
  const avatarsAt = useSyncExternalStore(subscribeAvatars, avatarsVersion);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let cancelled = false;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (background !== 'transparent') {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const member = teamMemberOf(character);
    if (member) {
      void import('@/scene/office/cast')
        .then(({ getCastFrames }) => getCastFrames(member))
        .then(({ portrait: { canvas: src, rect } }) => {
          if (cancelled) return;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(src, rect.x, rect.y, rect.w, rect.h, 0, 0,
            Math.round(rect.w * paintScale), Math.round(rect.h * paintScale));
        })
        .catch(() => { /* chunk load race */ });
    } else {
      void import('@/scene/office/portraitArt')
        .then(({ paintPortrait }) => {
          if (cancelled) return;
          // the bust is narrower than the box: centre it on a whole source pixel
          ctx.save();
          ctx.translate(Math.round(((PORTRAIT_W - BUST_W) / 2) * paintScale), 0);
          paintPortrait(ctx, character, paintScale);
          ctx.restore();
        })
        .catch(() => { /* chunk load race */ });
    }
    return () => { cancelled = true; };
  }, [character, paintScale, background, avatarsAt]);

  // A fractional scale can land on a fractional pixel count; the canvas
  // attributes are integers either way, so round once and use the same number
  // for the backing store and the CSS box (a mismatch is what makes pixel art
  // blurry).
  const w = Math.round(FRAME_W * paintScale);
  const h = Math.round(FRAME_H * paintScale);
  // The CSS box equals the backing store, except below one native frame: the
  // whole-multiple backing store shrinks smoothly into the box the caller
  // asked for, which reads clearer at that size than dropped pixel rows.
  const cssW = subNative ? Math.round(size * (FRAME_W / FRAME_H)) : w;
  const cssH = subNative ? size : h;

  return (
    <canvas
      ref={canvasRef}
      width={w}
      height={h}
      style={{
        width: cssW,
        height: cssH,
        imageRendering: subNative ? 'auto' : 'pixelated',
        flexShrink: size !== undefined ? 0 : undefined
      }}
    />
  );
}
