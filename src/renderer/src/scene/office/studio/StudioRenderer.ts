// The studio scene graph: background, wall props, floor props, then the layer
// characters and live props share (sorted by zIndex), then a foreground layer
// for what must cover the cast (the elevator doors).
//
// Everything static comes from the layout (layout.ts) as cached textures
// (props.ts); the renderer only places them. It replaces TiledMapRenderer.

import { Container, Sprite } from 'pixi.js';
import { PROPS, STUDIO_H, STUDIO_W, propRect, type PropLayer } from './layout';
import { buildingTexture, propTexture } from './props';

export class StudioRenderer {
  readonly root = new Container();
  private readonly wallLayer = new Container();
  private readonly floorLayer = new Container();
  /** Characters, envelopes, boards, bubbles: anything that moves or is clicked. */
  readonly charLayer = new Container();
  /** Drawn over the cast (elevator doors and car front). */
  readonly fgLayer = new Container();

  readonly width = STUDIO_W;
  readonly height = STUDIO_H;

  constructor() {
    const bg = new Sprite(buildingTexture());
    bg.eventMode = 'none';
    this.root.addChild(bg);
    this.wallLayer.eventMode = 'none';
    this.floorLayer.eventMode = 'none';
    this.root.addChild(this.wallLayer, this.floorLayer);
    for (const p of PROPS) this.place(p.layer, p.kind, propRect(p));
    this.charLayer.sortableChildren = true;
    this.root.addChild(this.charLayer);
    this.fgLayer.sortableChildren = true;
    this.root.addChild(this.fgLayer);
  }

  private place(layer: PropLayer, kind: Parameters<typeof propTexture>[0], r: { x: number; y: number; w: number; h: number }): void {
    const s = new Sprite(propTexture(kind, r.w, r.h));
    s.position.set(r.x, r.y);
    s.eventMode = 'none';
    (layer === 'wall' ? this.wallLayer : this.floorLayer).addChild(s);
  }

  /** Destroys the scene graph; the cached textures stay for the next build. */
  destroy(): void {
    this.root.destroy({ children: true, texture: false, textureSource: false });
  }
}
