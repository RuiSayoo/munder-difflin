// The elevator's brain, without pictures. Pure: Elevator.ts draws it, and the
// tests drive it with plain numbers.
//
// Levels are numbers (0 = ground). Riders call the car from a landing with where
// they want to go. Service is first come, first served: the car heads for the
// destination of whoever boarded first, or else for the landing of whoever
// called first. Every stop is batched: everyone getting off there gets off, and
// everyone waiting there gets on, up to the car's capacity.
//
// update(dt) returns what riders must do now:
//   board  – the doors are open at your landing: walk in, then call boarded(id)
//   arrive – the doors are open at your floor: walk out (you are off the car)
//   missed – you did not walk in in time; the car left (call again if you still want it)

export interface ElevatorEvent {
  type: 'board' | 'arrive' | 'missed';
  id: string;
  level: number;
}

export type ElevatorPhase = 'idle' | 'moving' | 'opening' | 'loading' | 'closing';

export interface ElevatorOptions {
  /** Levels per second. */
  speed?: number;
  /** Seconds for the doors to open or close. */
  doorTime?: number;
  capacity?: number;
  /** Seconds the doors stay open at least, so getting off reads. */
  dwell?: number;
  /** Seconds a called rider has to walk in before the car leaves. */
  boardTimeout?: number;
}

interface Waiting { id: string; from: number; to: number }
interface Riding { id: string; to: number }

export class ElevatorCore {
  /** Car position in levels (fractional while moving). */
  level: number;
  /** 0 = closed, 1 = open. */
  doors = 0;
  phase: ElevatorPhase = 'idle';

  private readonly speed: number;
  private readonly doorTime: number;
  private readonly capacity: number;
  private readonly dwell: number;
  private readonly boardTimeout: number;
  private waiting: Waiting[] = [];
  private riding: Riding[] = [];
  /** Called to board at this stop, still walking in. */
  private boarding = new Map<string, number>();
  private target: number | null = null;
  private loadTime = 0;

  constructor(startLevel = 0, opts: ElevatorOptions = {}) {
    this.level = startLevel;
    this.speed = opts.speed ?? 1.2;
    this.doorTime = opts.doorTime ?? 0.35;
    this.capacity = opts.capacity ?? 3;
    this.dwell = opts.dwell ?? 0.5;
    this.boardTimeout = opts.boardTimeout ?? 3;
  }

  /** A rider at landing `from` wants to go to `to`. Calling again replaces the call. */
  call(id: string, from: number, to: number): void {
    this.cancel(id);
    if (from === to) return;
    this.waiting.push({ id, from, to });
  }

  /** Forget a rider wherever it is (it left the floor, or gave up). */
  cancel(id: string): void {
    this.waiting = this.waiting.filter((w) => w.id !== id);
    this.riding = this.riding.filter((r) => r.id !== id);
    this.boarding.delete(id);
  }

  /** The rider called by a 'board' event is inside the car. */
  boarded(id: string): void {
    const to = this.boarding.get(id);
    if (to === undefined) return;
    this.boarding.delete(id);
    this.riding.push({ id, to });
  }

  /** Ids inside the car (riding, or walking in at the current stop). */
  ridersIn(): string[] {
    return [...this.riding.map((r) => r.id), ...this.boarding.keys()];
  }

  isRiding(id: string): boolean {
    return this.riding.some((r) => r.id === id);
  }

  /** Waiting at a landing for the car. */
  isWaiting(id: string): boolean {
    return this.waiting.some((w) => w.id === id);
  }

  /** Landings with someone waiting (for the call lamps). */
  calledLevels(): Set<number> {
    return new Set(this.waiting.map((w) => w.from));
  }

  private nextTarget(): number | null {
    if (this.riding.length) return this.riding[0].to;
    if (this.waiting.length) return this.waiting[0].from;
    return null;
  }

  private hasBusinessHere(): boolean {
    const here = this.level;
    return this.riding.some((r) => r.to === here)
      || (this.riding.length < this.capacity && this.waiting.some((w) => w.from === here));
  }

  update(dt: number): ElevatorEvent[] {
    const events: ElevatorEvent[] = [];
    switch (this.phase) {
      case 'idle': {
        if (this.hasBusinessHere()) { this.phase = 'opening'; break; }
        this.target = this.nextTarget();
        if (this.target !== null && this.target !== this.level) this.phase = 'moving';
        break;
      }
      case 'moving': {
        const target = this.target ?? this.level;
        const step = this.speed * dt;
        const d = target - this.level;
        if (Math.abs(d) <= step) {
          this.level = target;
          this.phase = 'opening';
        } else {
          this.level += Math.sign(d) * step;
        }
        break;
      }
      case 'opening': {
        this.doors = Math.min(1, this.doors + dt / this.doorTime);
        if (this.doors < 1) break;
        this.phase = 'loading';
        this.loadTime = 0;
        const here = this.level;
        // Everyone for this floor gets off…
        for (const r of this.riding.filter((x) => x.to === here)) events.push({ type: 'arrive', id: r.id, level: here });
        this.riding = this.riding.filter((x) => x.to !== here);
        // …then whoever waits here gets on, first come first served, while there is room.
        const room = this.capacity - this.riding.length - this.boarding.size;
        const boarding = this.waiting.filter((w) => w.from === here).slice(0, Math.max(0, room));
        for (const w of boarding) {
          this.boarding.set(w.id, w.to);
          events.push({ type: 'board', id: w.id, level: here });
        }
        this.waiting = this.waiting.filter((w) => !boarding.includes(w));
        break;
      }
      case 'loading': {
        this.loadTime += dt;
        if (this.boarding.size && this.loadTime >= this.boardTimeout) {
          for (const id of this.boarding.keys()) events.push({ type: 'missed', id, level: this.level });
          this.boarding.clear();
        }
        if (!this.boarding.size && this.loadTime >= this.dwell) this.phase = 'closing';
        break;
      }
      case 'closing': {
        this.doors = Math.max(0, this.doors - dt / this.doorTime);
        if (this.doors > 0) break;
        this.phase = 'idle';
        break;
      }
    }
    return events;
  }
}
