import { Container, Graphics } from 'pixi.js';
import { STUDIO_PALETTE as P } from './studio/palette';
import type { PropKind, Rect } from './studio/layout';

// A station's screen(s). propArt paints every screen dark; while the station's
// owner works, DeskScreen covers them with a lit picture that fits the job and
// animates a little, so a working desk reads at a glance:
//   code     scrolling lines and a blinking cursor (most desks)
//   timeline the editor's clip track with a moving playhead
//   camera   the swapper's phone: viewfinder on a pink set, blinking REC dot
//   upload   the publisher's progress bar filling up
//   chart    the analyst's bars rising
// Flat palette colours only, on whole pixels.

export type ScreenStyle = 'code' | 'timeline' | 'camera' | 'upload' | 'chart';

/** Which picture a desk kind shows when lit. */
export function screenStyleFor(kind: PropKind): ScreenStyle {
  switch (kind) {
    case 'editDesk': return 'timeline';
    case 'tripod': return 'camera';
    case 'phoneDesk': return 'upload';
    case 'analystDesk': return 'chart';
    default: return 'code';
  }
}

export class DeskScreen {
  readonly container = new Container();
  private readonly g = new Graphics();
  private on = false;
  private t = 0;

  constructor(private readonly rects: readonly Rect[], private readonly style: ScreenStyle) {
    this.g.eventMode = 'none';
    this.container.addChild(this.g);
    this.container.eventMode = 'none';
    this.container.visible = false;
    // Under the cast: a girl standing at her desk covers its edge, not the reverse.
    this.container.zIndex = 10;
  }

  /** Light the screen (its owner is at work) or cut it. */
  setOn(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.container.visible = on;
    if (!on) { this.g.clear(); this.t = 0; }
  }

  isOn(): boolean {
    return this.on;
  }

  update(dt: number): void {
    if (!this.on) return;
    this.t += dt;
    const g = this.g;
    g.clear();
    for (const r of this.rects) this.paint(g, r);
  }

  private paint(g: Graphics, r: Rect): void {
    const t = this.t;
    switch (this.style) {
      case 'camera': {
        g.rect(r.x, r.y, r.w, r.h).fill(P.pink);
        g.rect(r.x + 2, r.y + 4, r.w - 4, r.h - 5).fill(P.pinkDark);
        g.rect(r.x + 3, r.y + 3, 2, 3).fill(P.cream50); // a tiny figure on set
        if (Math.floor(t / 0.5) % 2 === 0) g.rect(r.x + r.w - 2, r.y + 1, 1, 1).fill(P.coral);
        break;
      }
      case 'timeline': {
        g.rect(r.x, r.y, r.w, r.h).fill(P.ink700);
        g.rect(r.x + 1, r.y + 1, r.w - 2, 3).fill(P.skyLight); // preview strip
        const clips: Array<[number, number]> = [[0, 5], [6, 4], [11, 5]];
        for (const [cx, cw] of clips) {
          if (cx + cw > r.w - 2) continue;
          g.rect(r.x + 1 + cx, r.y + 5, cw, 2).fill(P.pink);
          g.rect(r.x + 1 + ((cx + 3) % (r.w - 4)), r.y + 8, 3, 1).fill(P.lemon);
        }
        const head = r.x + 1 + Math.floor((t * 6) % (r.w - 2));
        g.rect(head, r.y + 4, 1, r.h - 4).fill(P.coral);
        break;
      }
      case 'upload': {
        g.rect(r.x, r.y, r.w, r.h).fill(P.skyLight);
        g.rect(r.x + 2, r.y + 2, 3, 3).fill(P.teal); // upload arrow
        g.rect(r.x + 3, r.y + 1, 1, 1).fill(P.teal);
        const fill = Math.floor(((t * 0.35) % 1) * (r.w - 4));
        g.rect(r.x + 2, r.y + r.h - 3, r.w - 4, 2).fill(P.cream50);
        if (fill > 0) g.rect(r.x + 2, r.y + r.h - 3, fill, 2).fill(P.mint);
        break;
      }
      case 'chart': {
        g.rect(r.x, r.y, r.w, r.h).fill(P.skyLight);
        const n = Math.floor((r.w - 2) / 3);
        for (let i = 0; i < n; i++) {
          const h = 1 + Math.floor(((Math.sin(t * 1.3 + i * 1.7) + 1) / 2) * (r.h - 3));
          g.rect(r.x + 1 + i * 3, r.y + r.h - 1 - h, 2, h).fill(i % 2 ? P.sky : P.mint);
        }
        break;
      }
      default: {
        g.rect(r.x, r.y, r.w, r.h).fill(P.skyLight);
        // Two lines scrolling up, wrapping: the eternal build log; and a cursor.
        for (let i = 0; i < 2; i++) {
          const phase = Math.floor((t * 3.2 + i * (r.h / 2)) % r.h);
          const w = Math.min(r.w - 3, 3 + ((i * 7 + Math.floor(t / 1.7)) % 8));
          g.rect(r.x + 1, r.y + r.h - 1 - phase, w, 1).fill(P.teal);
        }
        if (Math.floor(t / 0.53) % 2 === 0) g.rect(r.x + 1, r.y + r.h - 2, 2, 2).fill(P.ink700);
      }
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
