// Small pixel effects that ride on a character: typing sparks at the desk, stars
// round a fainted head, a coffee cup in hand (with steam), a watering can with
// droplets. Flat palette colours on whole pixels; positions are relative to the
// feet, and mirrored by hand for a figure facing left (the effects layer itself
// is never flipped, so nothing in it reads backwards).

import { Graphics } from 'pixi.js';
import { STUDIO_PALETTE as P } from './palette';
import type { Facing } from './layout';

export interface FxState {
  facing: Facing;
  sparks: boolean;
  stars: boolean;
  cup: boolean;
  watering: boolean;
  /** The figure is lying down (Dead held): stars sit low, near the head on the floor. */
  lying: boolean;
}

/** A coffee mug, bottom-left at (x, y). Shared with the desk cups. */
export function paintCup(g: Graphics, x: number, y: number): void {
  g.rect(x, y - 4, 4, 4).fill(P.cream50);
  g.rect(x, y - 2, 4, 1).fill(P.pink);
  g.rect(x + 4, y - 3, 1, 2).fill(P.cream300);
}

export class CharacterFx {
  readonly g = new Graphics();
  private t = 0;
  private drewLast = false;

  constructor() {
    this.g.eventMode = 'none';
  }

  update(dt: number, s: FxState): void {
    this.t += dt;
    const active = s.sparks || s.stars || s.cup || s.watering;
    if (!active) {
      if (this.drewLast) { this.g.clear(); this.drewLast = false; }
      return;
    }
    const g = this.g.clear();
    this.drewLast = true;
    const dir = s.facing === 'left' ? -1 : 1;
    const t = this.t;

    if (s.sparks) {
      // Keys clacking: two or three bright pixels hop at the hands, desk side.
      const beat = Math.floor(t / 0.12);
      for (let i = 0; i < 3; i++) {
        if ((beat + i) % 3 === 0) continue;
        const sx = dir * (11 + ((beat * 3 + i * 5) % 5));
        const sy = -24 - ((beat + i * 2) % 4);
        g.rect(sx, sy, 1, 1).fill(i % 2 ? P.lemon : P.cream50);
      }
    }

    if (s.stars) {
      // Three little stars orbiting the head.
      const cx = s.lying ? -dir * 14 : 0;
      const cy = s.lying ? -16 : -48;
      for (let i = 0; i < 3; i++) {
        const a = t * 3 + (i * Math.PI * 2) / 3;
        const x = Math.round(cx + Math.cos(a) * 9);
        const y = Math.round(cy + Math.sin(a) * 3);
        g.rect(x - 1, y, 3, 1).fill(P.lemon);
        g.rect(x, y - 1, 1, 3).fill(P.lemon);
      }
    }

    if (s.cup) {
      // A mug held out on the facing side, and a wisp of steam.
      const hx = dir > 0 ? 7 : -11;
      paintCup(g, hx, -18);
      const ph = (t * 0.9) % 1;
      if (ph < 0.75) g.rect(hx + 1 + (Math.floor(t * 2) % 2), -23 - Math.floor(ph * 5), 1, 1).fill(P.cream50);
    }

    if (s.watering) {
      // Can in hand, droplets falling ahead of it.
      const hx = dir * 9;
      g.rect(hx - 2, -22, 5, 3).fill(P.ink300);
      g.rect(hx + dir * 3, -23, 2, 1).fill(P.ink300);
      for (let i = 0; i < 3; i++) {
        const ph = (t * 1.4 + i / 3) % 1;
        const dx = hx + dir * (5 + Math.floor(ph * 6));
        g.rect(dx, -22 + Math.floor(ph * ph * 14), 1, 2).fill(P.sky);
      }
    }
  }

  destroy(): void {
    this.g.destroy();
  }
}
