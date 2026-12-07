// The elevator, drawn: a car sliding in the open shaft on the right of the
// studio, with a folding scissor gate across its front (riders stay visible
// through the bars; the gate sorts over the figures, under their name tags) and
// a call lamp on every landing someone is waiting at.
// The logic is ElevatorCore (pure); this only draws it and maps levels ↔ floors.

import { Container, Graphics } from 'pixi.js';
import { ElevatorCore, type ElevatorEvent } from './elevatorCore';
import { ELEVATOR, FLOORS, FLOOR_BY_ID, type FloorId } from './layout';
import { STUDIO_PALETTE as P } from './palette';

const GROUND_Y = FLOOR_BY_ID.ship.walkY;
const STOREY = FLOOR_BY_ID.ship.walkY - FLOOR_BY_ID.production.walkY; // 96 px

export function levelOf(floor: FloorId): number {
  return FLOOR_BY_ID[floor].level;
}

export function floorOfLevel(level: number): FloorId {
  return (FLOORS.find((f) => f.level === level) ?? FLOOR_BY_ID.ship).id;
}

export class Elevator {
  readonly core: ElevatorCore;
  /** Car body, behind its riders. */
  private readonly car = new Graphics();
  /** Gate across the car front, over its riders (above every figure's zIndex). */
  private readonly gate = new Graphics();
  /** Landing call lamps. */
  private readonly lamps = new Graphics();
  private lastDrawn = '';

  /** `layer` is the character layer (sorted by zIndex): the car goes under the
   *  figures, the gate over them (`gateZ`, above the highest figure). */
  constructor(layer: Container, gateZ: number) {
    this.core = new ElevatorCore(0);
    for (const g of [this.car, this.gate, this.lamps]) g.eventMode = 'none';
    this.car.zIndex = 5;
    this.lamps.zIndex = 5;
    this.gate.zIndex = gateZ;
    layer.addChild(this.car, this.lamps, this.gate);
    this.draw();
  }

  /** Where riders' feet are right now (the car floor), in world px, whole pixels. */
  carFloorY(): number {
    return Math.round(GROUND_Y - this.core.level * STOREY);
  }

  update(dt: number): ElevatorEvent[] {
    const events = this.core.update(dt);
    this.draw();
    return events;
  }

  private draw(): void {
    const y = this.carFloorY();
    const closed = 1 - this.core.doors;
    const called = [...this.core.calledLevels()].sort().join(',');
    const key = `${y}|${closed.toFixed(2)}|${called}`;
    if (key === this.lastDrawn) return;
    this.lastDrawn = key;

    const x0 = ELEVATOR.centerX - ELEVATOR.carW / 2;
    const w = ELEVATOR.carW;
    const h = ELEVATOR.carH;
    const top = y - h;
    const c = this.car.clear();
    // cable up to the roof
    c.rect(ELEVATOR.centerX, 32, 1, Math.max(0, top - 32)).fill(P.ink500);
    // body: back wall, frame, ceiling lamp, floor
    c.rect(x0, top, w, h).fill(P.cream200);
    c.rect(x0, top, w, 3).fill(P.ink300);
    c.rect(x0, top, 2, h).fill(P.ink300);
    c.rect(x0 + w - 2, top, 2, h).fill(P.ink300);
    c.rect(ELEVATOR.centerX - 3, top + 3, 6, 1).fill(P.lemon);
    c.rect(x0 + 4, top + 10, w - 8, 1).fill(P.cream300); // handrail
    c.rect(x0, y, w, 3).fill(P.woodDark);
    c.rect(x0, y + 3, w, 1).fill(P.ink700);

    // Scissor gate: bars bunched at the right when open, spread when closed.
    const g = this.gate.clear();
    const span = 4 + Math.round((w - 8) * closed);
    const right = x0 + w - 2;
    const bars = 7;
    for (let i = 0; i < bars; i++) {
      const bx = right - 1 - Math.round((i * (span - 1)) / (bars - 1));
      g.rect(bx, top + 3, 1, h - 3).fill(P.ink700);
    }
    g.rect(right - span, top + 3, span, 1).fill(P.ink700);
    g.rect(right - span, y - 1, span, 1).fill(P.ink700);
    if (closed > 0.3) {
      // the lattice's cross pieces, once there is room for them
      for (let i = 0; i < bars - 1; i++) {
        const bx = right - 1 - Math.round(((i + 0.5) * (span - 1)) / (bars - 1));
        g.rect(bx, top + Math.round(h / 2), 1, 1).fill(P.ink500);
      }
    }

    // call lamps: lit on every landing with someone waiting
    const lamp = this.lamps.clear();
    const calledSet = this.core.calledLevels();
    for (const f of FLOORS) {
      if (!calledSet.has(f.level)) continue;
      lamp.rect(ELEVATOR.x0 - 6, f.walkY - 42, 2, 2).fill(P.coral);
    }
  }

  destroy(): void {
    for (const g of [this.car, this.gate, this.lamps]) { g.parent?.removeChild(g); g.destroy(); }
  }
}
