// A side-view character sprite: one AnimatedSprite playing named animations.
//
// The sheets face right; facing left mirrors the sprite around its anchor (the
// cell is symmetric around the feet, so the figure does not shift when it turns).
// Feet sit at the container origin.

import { AnimatedSprite, Container, Texture, type Ticker } from 'pixi.js';
import type { PlayAnim } from './sheetMath';
import type { GirlFrames } from './girlFrames';

export type Facing = 'left' | 'right';

/** Playback rate of each animation, in frames per second. */
export const ANIM_FPS: Readonly<Record<PlayAnim, number>> = {
  idle: 6,
  walk: 10,
  attack: 12,
  hurt: 4,
  dead: 6,
  pain: 6,
};

/** Height of a standing figure above its feet, for name tags, bubbles and
 *  glyphs (the sheets' figures are 43–45 px tall). */
export const FIGURE_H = 44;

export interface PlayOptions {
  /** Loop (default) or play once and hold the last frame. */
  loop?: boolean;
  /** Play the frames backwards (getting up after a faint). */
  reverse?: boolean;
  /** Restart even when this animation is already playing. */
  restart?: boolean;
  /** Called once when a non-looping animation reaches its last frame. */
  onComplete?: () => void;
}

export class SideSprite {
  readonly container: Container;
  private readonly sprite: AnimatedSprite;
  private frames: GirlFrames;
  private anim: PlayAnim = 'idle';
  private reverse = false;
  private loop = true;
  private facing: Facing = 'right';

  private static readonly beat = { deltaTime: 0 } as unknown as Ticker;

  constructor(frames: GirlFrames) {
    this.frames = frames;
    this.container = new Container();
    this.sprite = new AnimatedSprite(this.texturesFor('idle', false));
    this.sprite.anchor.set(0.5, 1);
    // Never subscribe to Ticker.shared: the floor drives every sprite from its own
    // capped, pausable ticker through advance(). See floorPause.ts.
    this.sprite.autoUpdate = false;
    this.sprite.animationSpeed = ANIM_FPS.idle / 60;
    this.sprite.play();
    this.container.addChild(this.sprite);
  }

  private texturesFor(anim: PlayAnim, reverse: boolean): Texture[] {
    const list = this.frames.anims[anim];
    return reverse ? [...list].reverse() : list;
  }

  get current(): PlayAnim {
    return this.anim;
  }

  /** True while a play-once animation is still running. */
  get busy(): boolean {
    return !this.loop && this.sprite.playing;
  }

  play(anim: PlayAnim, opts: PlayOptions = {}): void {
    const loop = opts.loop ?? true;
    const reverse = opts.reverse ?? false;
    const same = anim === this.anim && reverse === this.reverse && loop === this.loop;
    if (same && !opts.restart && (this.sprite.playing || !loop)) return;
    this.anim = anim;
    this.reverse = reverse;
    this.loop = loop;
    this.sprite.textures = this.texturesFor(anim, reverse);
    this.sprite.loop = loop;
    this.sprite.animationSpeed = ANIM_FPS[anim] / 60;
    this.sprite.onComplete = opts.onComplete;
    this.sprite.gotoAndPlay(0);
  }

  setFacing(facing: Facing): void {
    if (facing === this.facing) return;
    this.facing = facing;
    this.sprite.scale.x = facing === 'left' ? -1 : 1;
  }

  getFacing(): Facing {
    return this.facing;
  }

  /** Swap in new frames (an edited custom avatar), keeping the animation. */
  replaceFrames(frames: GirlFrames): void {
    this.frames = frames;
    const at = this.sprite.currentFrame;
    this.sprite.textures = this.texturesFor(this.anim, this.reverse);
    const n = this.sprite.textures.length;
    if (this.loop || at < n - 1) this.sprite.gotoAndPlay(Math.min(at, n - 1));
    else this.sprite.gotoAndStop(n - 1);
  }

  /** Advance by `dt` seconds (AnimatedSprite counts in 60 Hz frames). */
  advance(dt: number): void {
    SideSprite.beat.deltaTime = dt * 60;
    this.sprite.update(SideSprite.beat);
  }

  setAlpha(alpha: number): void {
    this.container.alpha = alpha;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
