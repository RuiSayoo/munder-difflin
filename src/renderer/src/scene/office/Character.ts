import { Container, Graphics, Text } from 'pixi.js';
import { SideSprite, FIGURE_H, type Facing, type PlayOptions } from './sprites/SideSprite';
import type { GirlFrames } from './sprites/girlFrames';
import type { PlayAnim } from './sprites/sheetMath';
import { FLOOR_BY_ID, type FloorId } from './studio/layout';
import { STUDIO_PALETTE as P } from './studio/palette';
import { CharacterFx, type FxState } from './studio/effects';
import { ThoughtBubble } from './ThoughtBubble';
import { colors } from '@/design/tokens';

// One agent on the studio floor, seen from the side.
//
// Position is (floor, x): feet stand on the floor's walk line, so there is no y
// to get wrong (except in the elevator, where the car says where the feet are). The sprite is a SideSprite (named animations, mirrored for
// facing left). The scene decides WHAT the character does (OfficeFloor.tsx and
// stateAnim.ts); this class knows how to walk along a floor, play an animation,
// and carry the name tag, the thought cloud and the status glyph.

export type StatusGlyph = 'none' | 'blocked' | 'success' | 'compacting' | 'looping';

/** A place on the floor: which storey, and where along it (feet centre, px). */
export interface Spot { floor: FloorId; x: number }

/** Walking speed in world px per second. */
export const WALK_SPEED = 42;

// Nameplate. Small and thinly outlined: a dozen on screen should read as labels
// under the figures, not compete with the bubbles above their heads. It sits on
// the floor slab, under the feet, where nothing else is drawn.
const NAME_TAG_FONT_SIZE = 6;
const NAME_TAG_STROKE_WIDTH = 1;
const NAME_TAG_OFFSET_Y = 5;
const NAME_TAG_PAD_X = 2;
const NAME_TAG_PAD_Y = 1;
const NAME_TAG_RADIUS = 2;
const NAME_TAG_PLATE_ALPHA = 0.82;
/** Name tags sort above every figure and below the thought clouds (100000). */
const NAME_TAG_Z = 50000;
/** Figures sort above the desk screens (10) and live props. */
export const FIGURE_Z = 1000;
/** ThoughtBubble places its cloud 38 px over the anchor it is given, which was a
 *  32 px figure's feet; these figures are 44 px tall, so the anchor is lifted. */
const BUBBLE_LIFT = FIGURE_H - 32;

export interface CharacterOptions {
  agentId: string;
  /** Roster display name shown on the name tag. */
  displayName: string;
  frames: GirlFrames;
  /** Where the character first appears. */
  spawn: Spot;
  facing?: Facing;
  onClick?: (agentId: string) => void;
  /** The part of the world that is shown; the thought cloud stays inside it. */
  bubbleArea: Readonly<{ x: number; y: number; w: number; h: number }>;
}

export class Character {
  readonly agentId: string;
  readonly sprite: SideSprite;

  private floor: FloorId;
  private px: number;
  private target: Spot | null = null;
  private onArrive: (() => void) | null = null;
  /** While riding, the car floor's y (feet); null on a floor. */
  private ridingY: (() => number) | null = null;
  private readonly fx = new CharacterFx();
  private readonly fxState: FxState = { facing: 'right', sparks: false, stars: false, cup: false, watering: false, lying: false };

  public isVisible = false;
  private fadeDirection: 'in' | 'out' | null = null;
  private fadeDuration = 0;
  private fadeElapsed = 0;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private targetAlpha = 1;

  private thoughtBubble: ThoughtBubble;
  private nameTag: Container;
  private nameTagText: Text;
  private nameTagPlate: Graphics;
  private overlay: Graphics;
  private statusGlyph: StatusGlyph = 'none';
  private glyphElapsed = 0;
  private onClick?: (agentId: string) => void;

  constructor(options: CharacterOptions) {
    this.agentId = options.agentId;
    this.onClick = options.onClick;
    this.floor = options.spawn.floor;
    this.px = options.spawn.x;
    this.sprite = new SideSprite(options.frames);
    this.sprite.setFacing(options.facing ?? 'right');

    this.thoughtBubble = new ThoughtBubble();
    const area = options.bubbleArea;
    this.thoughtBubble.setBounds(area.w, area.h, area.x, area.y);

    // `fontFamily: 'monospace'` on purpose: the thought cloud and tool bubble
    // use it too, and a nameplate in a different face reads as a bug.
    this.nameTag = new Container();
    this.nameTag.zIndex = NAME_TAG_Z;
    this.nameTag.eventMode = 'none';
    this.nameTagPlate = new Graphics();
    this.nameTagText = new Text({
      text: options.displayName,
      style: {
        fontSize: NAME_TAG_FONT_SIZE,
        fontWeight: 'bold',
        fill: colors.cream[50],
        stroke: { color: colors.ink[900], width: NAME_TAG_STROKE_WIDTH, join: 'round' },
        fontFamily: 'monospace',
        align: 'center'
      }
    });
    this.nameTagText.anchor.set(0.5, 0);
    this.nameTag.addChild(this.nameTagPlate, this.nameTagText);
    this.drawNameTagPlate();

    this.overlay = new Graphics();
    this.overlay.eventMode = 'none';
    this.sprite.container.addChild(this.fx.g);
    this.place();
  }

  // ─── position ──────────────────────────────────────────────────────────────

  getFloor(): FloorId { return this.floor; }

  /** Feet position in world px. */
  getPixelPosition(): { x: number; y: number } {
    return { x: this.px, y: this.feetY() };
  }

  private feetY(): number {
    return this.ridingY ? this.ridingY() : FLOOR_BY_ID[this.floor].walkY;
  }

  /** Ride the elevator: the feet follow `carY` until `stopRiding`. */
  startRiding(carY: () => number): void {
    this.target = null;
    this.onArrive = null;
    this.ridingY = carY;
  }

  /** Off the car onto `floor`, where it stands now. */
  stopRiding(floor: FloorId): void {
    this.ridingY = null;
    this.floor = floor;
    this.place();
  }

  isRiding(): boolean { return this.ridingY !== null; }

  getFacing(): Facing { return this.sprite.getFacing(); }

  face(facing: Facing): void { this.sprite.setFacing(facing); }

  /** Put the character somewhere at once (no walk). */
  teleport(spot: Spot): void {
    this.floor = spot.floor;
    this.px = spot.x;
    this.target = null;
    this.onArrive = null;
    this.place();
  }

  isWalking(): boolean { return this.target !== null; }

  isAt(spot: Spot, tolerance = 1): boolean {
    return this.floor === spot.floor && Math.abs(this.px - spot.x) <= tolerance && !this.target;
  }

  /** Walk along the current floor to `x`, then call `onArrive`. Replaces any walk
   *  in progress (its callback is dropped). Already there: calls back at once. */
  walkAlong(x: number, onArrive?: () => void): void {
    this.onArrive = null;
    if (Math.abs(this.px - x) < 0.5) {
      this.px = x;
      this.target = null;
      this.place();
      onArrive?.();
      return;
    }
    this.target = { floor: this.floor, x };
    this.onArrive = onArrive ?? null;
    this.sprite.setFacing(x > this.px ? 'right' : 'left');
    this.sprite.play('walk');
  }

  /** Stop where it stands (drops the arrival callback). */
  stop(): void {
    this.target = null;
    this.onArrive = null;
  }

  // ─── animation ─────────────────────────────────────────────────────────────

  play(anim: PlayAnim, opts?: PlayOptions): void {
    this.sprite.play(anim, opts);
  }

  /** Play once (restarting it), then call `done`. */
  playOnce(anim: PlayAnim, done?: () => void, reverse = false): void {
    this.sprite.play(anim, { loop: false, restart: true, reverse, onComplete: done });
  }

  currentAnim(): PlayAnim { return this.sprite.current; }

  /** Turn effects on or off (sparks at the desk, stars, cup in hand, watering can). */
  setFx(fx: Partial<Pick<FxState, 'sparks' | 'stars' | 'cup' | 'watering'>>): void {
    Object.assign(this.fxState, fx);
  }

  hasCup(): boolean { return this.fxState.cup; }

  /** Repaint from new frames without moving (an edited custom avatar). */
  setFrames(frames: GirlFrames): void {
    this.sprite.replaceFrames(frames);
  }

  setBaseAlpha(alpha: number): void {
    this.targetAlpha = alpha;
  }

  // ─── labels ────────────────────────────────────────────────────────────────

  /** What the agent is doing right now, in the cloud over its head. Empty text
   *  renders an animated "…"; `tool` adds a small glyph. */
  showThought(text: string, tool?: string): void {
    this.thoughtBubble.show(text, tool);
  }

  /** Fade the cloud out after a short linger. */
  hideThought(): void {
    this.thoughtBubble.startLinger();
  }

  getThoughtLayout(): { x: number; y: number; w: number; h: number } | null {
    return this.thoughtBubble.getLayout(this.px, this.getPixelPosition().y - BUBBLE_LIFT);
  }

  setThoughtLift(px: number): void {
    this.thoughtBubble.setLift(px);
  }

  setBubbleZoom(z: number): void {
    this.thoughtBubble.setZoom(z);
  }

  setName(displayName: string): void {
    if (this.nameTagText.text === displayName) return;
    this.nameTagText.text = displayName;
    this.drawNameTagPlate();
  }

  private drawNameTagPlate(): void {
    const w = this.nameTagText.width + NAME_TAG_PAD_X * 2;
    const h = this.nameTagText.height + NAME_TAG_PAD_Y * 2;
    this.nameTagPlate
      .clear()
      .roundRect(-w / 2, -NAME_TAG_PAD_Y, w, h, NAME_TAG_RADIUS)
      .fill({ color: colors.ink[900], alpha: NAME_TAG_PLATE_ALPHA });
  }

  setStatusGlyph(glyph: StatusGlyph): void {
    if (glyph === this.statusGlyph) return;
    this.statusGlyph = glyph;
    this.glyphElapsed = 0;
    if (glyph === 'none') this.overlay.clear();
  }

  // ─── lifecycle ─────────────────────────────────────────────────────────────

  show(parent: Container): void {
    if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
    this.isVisible = true;
    this.sprite.setAlpha(0);
    parent.addChild(this.sprite.container);
    this.sprite.container.addChild(this.overlay);
    parent.addChild(this.nameTag);
    parent.addChild(this.thoughtBubble.container);
    this.sprite.container.eventMode = 'static';
    this.sprite.container.cursor = 'pointer';
    this.sprite.container.on('pointertap', (e) => {
      e.stopPropagation();
      this.onClick?.(this.agentId);
    });
    this.fadeDirection = 'in';
    this.fadeDuration = 0.5;
    this.fadeElapsed = 0;
  }

  hide(delay = 0): void {
    if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
    const begin = () => {
      this.hideTimer = null;
      this.fadeDirection = 'out';
      this.fadeDuration = 0.6;
      this.fadeElapsed = 0;
    };
    if (delay > 0) this.hideTimer = setTimeout(begin, delay);
    else begin();
  }

  update(dt: number): void {
    if (this.fadeDirection) {
      this.fadeElapsed += dt;
      const t = Math.min(this.fadeElapsed / this.fadeDuration, 1);
      this.sprite.setAlpha((this.fadeDirection === 'in' ? t : 1 - t) * this.targetAlpha);
      if (t >= 1) {
        const gone = this.fadeDirection === 'out';
        this.fadeDirection = null;
        if (gone) {
          this.isVisible = false;
          this.sprite.container.parent?.removeChild(this.sprite.container);
          this.thoughtBubble.hide();
          this.thoughtBubble.container.parent?.removeChild(this.thoughtBubble.container);
          this.nameTag.parent?.removeChild(this.nameTag);
        }
      }
    } else if (this.isVisible && this.sprite.container.alpha !== this.targetAlpha) {
      // ease toward the target alpha (ghost dimming)
      const a = this.sprite.container.alpha;
      const next = a + (this.targetAlpha - a) * Math.min(1, dt / 0.2);
      this.sprite.setAlpha(Math.abs(next - this.targetAlpha) < 0.01 ? this.targetAlpha : next);
    }

    this.thoughtBubble.update(dt);
    if (!this.isVisible) return;

    // The floor's clock drives the animation (never Ticker.shared): it stops with
    // the floor and never runs faster than the scene is drawn.
    this.sprite.advance(dt);
    if (this.target) this.updateWalk(dt);
    this.place();
    this.updateStatusGlyph(dt);
    this.fxState.facing = this.sprite.getFacing();
    this.fxState.lying = this.sprite.current === 'dead' && !this.sprite.busy;
    this.fx.update(dt, this.fxState);
  }

  private updateWalk(dt: number): void {
    const t = this.target!;
    const step = WALK_SPEED * dt;
    const d = t.x - this.px;
    if (Math.abs(d) <= step) {
      this.px = t.x;
      this.target = null;
      const cb = this.onArrive;
      this.onArrive = null;
      if (this.sprite.current === 'walk') this.sprite.play('idle');
      cb?.();
      return;
    }
    this.px += Math.sign(d) * step;
    this.sprite.setFacing(d > 0 ? 'right' : 'left');
    if (this.sprite.current !== 'walk') this.sprite.play('walk');
  }

  /** Move the sprite, tag and cloud to the current position, on whole pixels. */
  private place(): void {
    const y = this.feetY();
    const x = Math.round(this.px);
    this.sprite.container.position.set(x, y);
    this.sprite.container.zIndex = FIGURE_Z + y;
    this.nameTag.position.set(x, y + NAME_TAG_OFFSET_Y);
    this.nameTag.zIndex = NAME_TAG_Z + y;
    this.nameTag.alpha = this.sprite.container.alpha;
    this.thoughtBubble.setPosition(x, y - BUBBLE_LIFT);
  }

  private updateStatusGlyph(dt: number): void {
    if (this.statusGlyph === 'none') return;
    this.glyphElapsed += dt;
    const g = this.overlay;
    g.clear();
    const yTop = -FIGURE_H - 10;
    if (this.statusGlyph === 'blocked') {
      // a blinking "!" in a little coral tag
      if (Math.floor(this.glyphElapsed / 0.4) % 2 === 0) {
        g.rect(-3, yTop - 1, 6, 11).fill(P.ink900);
        g.rect(-2, yTop, 4, 9).fill(P.coral);
        g.rect(-1, yTop + 1, 2, 4).fill(P.cream50);
        g.rect(-1, yTop + 6, 2, 2).fill(P.cream50);
      }
    } else if (this.statusGlyph === 'success') {
      // a brief 4-point sparkle, clears itself after 0.9 s
      const s = 2 + (Math.floor(this.glyphElapsed * 9) % 2) * 2;
      g.rect(0, yTop + 4 - s, 1, s * 2 + 1).fill(P.lemon);
      g.rect(-s, yTop + 4, s * 2 + 1, 1).fill(P.lemon);
      if (this.glyphElapsed > 0.9) this.setStatusGlyph('none');
    } else if (this.statusGlyph === 'compacting') {
      // a box packing down: context being boxed up
      const s = 2 + (Math.floor(this.glyphElapsed * 3) % 3);
      g.rect(-s, yTop + 8 - s * 2, s * 2, s * 2).fill(P.ink500);
      g.rect(-s + 1, yTop + 9 - s * 2, s * 2 - 2, 1).fill(P.lemonLight);
    } else if (this.statusGlyph === 'looping') {
      // four dots with one lit, spinning: the breaker is armed
      const idx = Math.floor(this.glyphElapsed * 8) % 4;
      const pts: [number, number][] = [[-3, yTop + 1], [3, yTop + 1], [3, yTop + 7], [-3, yTop + 7]];
      pts.forEach(([x, y], i) => g.rect(x - 1, y - 1, 2, 2).fill(i === idx ? P.coral : P.ink500));
    }
  }

  destroy(): void {
    if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
    this.thoughtBubble.destroy();
    this.sprite.destroy();
    this.nameTag.parent?.removeChild(this.nameTag);
    this.nameTag.destroy({ children: true });
  }
}
