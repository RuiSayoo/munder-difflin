// The studio, as data: a three-storey dollhouse seen from the side.
//
// Pure (no Pixi, no DOM): the renderer, the floor director and the tests all
// read this one file, so moving a desk or adding a plant is an edit here and
// nowhere else.
//
//   rows 0–1    roof (parapet, sign)
//   rows 2–6    top floor     RESEARCH & SCRIPTS   walk line y 112 (slab row 7)
//   rows 8–12   middle floor  PRODUCTION           walk line y 208 (slab row 13)
//   rows 14–18  ground floor  SHIP & STATS         walk line y 304 (slab row 19)
//   row 20      street
//   cols 28–30  the elevator shaft; col 31 the outer wall
//
// Units: props sit on the 16 px tile grid (tx, ty, w, h in tiles); characters
// and anchors are in world pixels. A floor's walk line is the y its feet stand on.

import type { TeamId } from '../sprites/variants';

export const TILE = 16;
export const STUDIO_COLS = 32;
export const STUDIO_ROWS = 21;
export const STUDIO_W = STUDIO_COLS * TILE; // 512
export const STUDIO_H = STUDIO_ROWS * TILE; // 336

export type FloorId = 'research' | 'production' | 'ship';
export type Facing = 'left' | 'right';

export interface Floor {
  id: FloorId;
  /** 0 = ground. The elevator moves between levels. */
  level: number;
  /** First interior tile row (the ceiling). */
  row0: number;
  /** Interior top in px. */
  top: number;
  /** Where feet stand, in px: the top of the floor slab. */
  walkY: number;
}

const floor = (id: FloorId, level: number, row0: number): Floor =>
  ({ id, level, row0, top: row0 * TILE, walkY: (row0 + 5) * TILE });

/** Top to bottom. */
export const FLOORS: readonly Floor[] = [
  floor('research', 2, 2),
  floor('production', 1, 8),
  floor('ship', 0, 14),
];

export const FLOOR_BY_ID: Readonly<Record<FloorId, Floor>> =
  Object.fromEntries(FLOORS.map((f) => [f.id, f])) as Record<FloorId, Floor>;

/** Walkable x range on every floor, in px (inside the left wall, short of the shaft). */
export const WALK_X0 = 12;
export const WALK_X1 = 444;

export interface Room {
  id: string;
  floor: FloorId;
  x0: number;
  x1: number;
}

export const ROOMS: readonly Room[] = [
  { id: 'scouting', floor: 'research', x0: 16, x1: 160 },
  { id: 'writing', floor: 'research', x0: 160, x1: 256 },
  { id: 'hotDesks', floor: 'research', x0: 256, x1: 448 },
  { id: 'filming', floor: 'production', x0: 16, x1: 160 },
  { id: 'editing', floor: 'production', x0: 160, x1: 272 },
  { id: 'compliance', floor: 'production', x0: 272, x1: 448 },
  { id: 'lobby', floor: 'ship', x0: 0, x1: 64 },
  { id: 'manager', floor: 'ship', x0: 64, x1: 176 },
  { id: 'shipping', floor: 'ship', x0: 176, x1: 304 },
  { id: 'break', floor: 'ship', x0: 304, x1: 448 },
];

export type PropKind =
  | 'thumbWall' | 'trendChart' | 'standDesk' | 'corkboard' | 'window' | 'plant' | 'clock'
  | 'backdrop' | 'ringLight' | 'tripod' | 'productTable' | 'editDesk' | 'checklistPoster'
  | 'complianceDesk' | 'cooler'
  | 'door' | 'glassOffice' | 'managerDesk' | 'phoneDesk' | 'wallCharts' | 'analystDesk'
  | 'coffeeBar' | 'vending' | 'parcelShelf';

/** 'wall' props hang on the back wall and draw first; 'floor' props stand on the slab. */
export type PropLayer = 'wall' | 'floor';

export interface Prop {
  /** Optional handle, for stations that stand at this prop. */
  id?: string;
  kind: PropKind;
  floor: FloorId;
  layer: PropLayer;
  tx: number;
  ty: number;
  w: number;
  h: number;
}

/** A wall prop: hangs from the ceiling row of its floor (or lower by `drop`). */
const wall = (kind: PropKind, f: FloorId, tx: number, w: number, h: number, drop = 0, id?: string): Prop =>
  ({ id, kind, floor: f, layer: 'wall', tx, ty: FLOOR_BY_ID[f].row0 + drop, w, h });
/** A floor prop: stands on its floor's slab. */
const stand = (kind: PropKind, f: FloorId, tx: number, w: number, h: number, id?: string): Prop =>
  ({ id, kind, floor: f, layer: 'floor', tx, ty: FLOOR_BY_ID[f].row0 + 5 - h, w, h });

export const PROPS: readonly Prop[] = [
  // ── top floor: research & scripts ──
  wall('thumbWall', 'research', 3, 3, 2),
  wall('trendChart', 'research', 6, 2, 2),
  stand('standDesk', 'research', 5, 2, 3, 'desk-scout'),
  wall('corkboard', 'research', 11, 3, 2),
  stand('standDesk', 'research', 13, 2, 3, 'desk-writer'),
  stand('standDesk', 'research', 17, 2, 3, 'desk-hot1'),
  stand('standDesk', 'research', 21, 2, 3, 'desk-hot2'),
  wall('window', 'research', 24, 2, 2),
  stand('plant', 'research', 26, 1, 2),
  wall('clock', 'research', 27, 1, 1),
  // ── middle floor: production ──
  wall('backdrop', 'production', 1, 5, 5),
  stand('ringLight', 'production', 1, 1, 3),
  stand('tripod', 'production', 3, 1, 3, 'tripod'),
  stand('productTable', 'production', 6, 2, 2),
  stand('editDesk', 'production', 12, 3, 3, 'desk-editor'),
  wall('checklistPoster', 'production', 18, 2, 2),
  stand('complianceDesk', 'production', 19, 2, 3, 'desk-compliance'),
  stand('cooler', 'production', 23, 1, 3),
  wall('window', 'production', 24, 2, 2),
  stand('plant', 'production', 26, 1, 2),
  // ── ground floor: ship & stats ──
  wall('door', 'ship', 0, 1, 3, 2),
  wall('glassOffice', 'ship', 4, 7, 5),
  stand('managerDesk', 'ship', 7, 3, 3, 'desk-manager'),
  stand('phoneDesk', 'ship', 13, 2, 3, 'desk-publisher'),
  wall('wallCharts', 'ship', 15, 3, 2),
  stand('analystDesk', 'ship', 17, 2, 3, 'desk-analyst'),
  stand('coffeeBar', 'ship', 20, 2, 3),
  stand('vending', 'ship', 22, 1, 3),
  stand('parcelShelf', 'ship', 23, 2, 3),
  wall('window', 'ship', 25, 2, 2),
  stand('plant', 'ship', 27, 1, 2),
];

export interface Rect { x: number; y: number; w: number; h: number }

/** Screen rects inside each desk-like prop, in prop-local px. They light up while
 *  the station's owner works; propArt paints them dark (off). */
export const SCREENS: Readonly<Partial<Record<PropKind, readonly Rect[]>>> = {
  standDesk: [{ x: 9, y: 10, w: 14, h: 9 }],
  editDesk: [{ x: 4, y: 10, w: 17, h: 10 }, { x: 27, y: 10, w: 17, h: 10 }],
  complianceDesk: [{ x: 18, y: 15, w: 10, h: 6 }],
  tripod: [{ x: 4, y: 4, w: 8, h: 11 }],
  managerDesk: [{ x: 17, y: 10, w: 14, h: 9 }],
  phoneDesk: [{ x: 14, y: 10, w: 14, h: 9 }],
  analystDesk: [{ x: 9, y: 10, w: 14, h: 9 }],
};

export interface Station {
  id: string;
  /** The role that owns it, or null for a hot desk anyone may take. */
  role: TeamId | null;
  floor: FloorId;
  /** Where the owner stands (feet centre, px). */
  x: number;
  /** Which way the owner faces while working. */
  facing: Facing;
  /** The prop it works at (Prop.id). */
  desk: string;
}

export const STATIONS: readonly Station[] = [
  { id: 'scout', role: 'scout', floor: 'research', x: 68, facing: 'right', desk: 'desk-scout' },
  { id: 'writer', role: 'writer', floor: 'research', x: 196, facing: 'right', desk: 'desk-writer' },
  { id: 'hot1', role: null, floor: 'research', x: 260, facing: 'right', desk: 'desk-hot1' },
  { id: 'hot2', role: null, floor: 'research', x: 324, facing: 'right', desk: 'desk-hot2' },
  // The swapper is on camera: she faces the phone on the tripod, ring light behind it.
  { id: 'swapper', role: 'swapper', floor: 'production', x: 84, facing: 'left', desk: 'tripod' },
  { id: 'editor', role: 'editor', floor: 'production', x: 180, facing: 'right', desk: 'desk-editor' },
  { id: 'compliance', role: 'compliance', floor: 'production', x: 292, facing: 'right', desk: 'desk-compliance' },
  { id: 'manager', role: 'manager', floor: 'ship', x: 98, facing: 'right', desk: 'desk-manager' },
  { id: 'publisher', role: 'publisher', floor: 'ship', x: 192, facing: 'right', desk: 'desk-publisher' },
  { id: 'analyst', role: 'analyst', floor: 'ship', x: 260, facing: 'right', desk: 'desk-analyst' },
];

/** Where agents beyond the desks stand (no screen): the eleventh agent and on. */
export const OVERFLOW_SPOTS: ReadonlyArray<{ floor: FloorId; x: number; facing: Facing }> = [
  { floor: 'research', x: 144, facing: 'left' },
  { floor: 'production', x: 152, facing: 'right' },
  { floor: 'ship', x: 236, facing: 'left' },
  { floor: 'research', x: 372, facing: 'left' },
  { floor: 'production', x: 256, facing: 'left' },
  { floor: 'production', x: 352, facing: 'left' },
];

export type ErrandKind = 'coffee' | 'vending' | 'parcel' | 'window' | 'water' | 'cooler';

export interface ErrandSpot {
  kind: ErrandKind;
  floor: FloorId;
  x: number;
  facing: Facing;
  /** Seconds spent doing it. */
  duration: number;
}

export const ERRAND_SPOTS: readonly ErrandSpot[] = [
  { kind: 'coffee', floor: 'ship', x: 314, facing: 'right', duration: 4 },
  { kind: 'vending', floor: 'ship', x: 358, facing: 'right', duration: 3 },
  { kind: 'parcel', floor: 'ship', x: 386, facing: 'right', duration: 4 },
  { kind: 'window', floor: 'ship', x: 414, facing: 'right', duration: 5 },
  { kind: 'water', floor: 'ship', x: 426, facing: 'right', duration: 4.5 },
  { kind: 'window', floor: 'research', x: 398, facing: 'right', duration: 5 },
  { kind: 'water', floor: 'research', x: 410, facing: 'right', duration: 4.5 },
  { kind: 'cooler', floor: 'production', x: 372, facing: 'right', duration: 3.5 },
  { kind: 'window', floor: 'production', x: 398, facing: 'right', duration: 5 },
  { kind: 'water', floor: 'production', x: 410, facing: 'right', duration: 4.5 },
];

/** Two agents on a break stand here and chat, facing each other. */
export const CHAT_SPOTS: ReadonlyArray<{ floor: FloorId; x: number; facing: Facing }> = [
  { floor: 'ship', x: 300, facing: 'right' },
  { floor: 'ship', x: 334, facing: 'left' },
];

/** The elevator shaft, in px. The car is CAR_W wide, centred in the shaft. */
export const ELEVATOR = {
  x0: 448,
  w: 48,
  centerX: 472,
  carW: 32,
  carH: 52,
  /** Where a rider waits on a floor before boarding (just outside the doors). */
  waitX: 440,
} as const;

/** Agents come in, and leave, through the ground-floor door on the left. */
export const ENTRANCE = { floor: 'ship' as FloorId, x: 8 };

/** Clickable props drawn live by the floor, in px (their top-left). */
export const ANCHORS = {
  /** Tear-off calendar on the manager's glass-office wall → TRIGGERS. */
  calendar: { floor: 'ship' as FloorId, x: 70, y: 232 },
  /** BLOCKERS + TODO boards and the archive shelf → TASKS. 82 px wide. */
  boards: { floor: 'ship' as FloorId, x: 90, y: 244 },
  /** ASK ME board in the lobby → the human's questions. 30 px wide. */
  askMe: { floor: 'ship' as FloorId, x: 26, y: 246 },
  /** Wall clock by the elevator on the top floor → closing time. 16 × 16. */
  clock: { floor: 'research' as FloorId, x: 432, y: 32 },
} as const;

/** Floor signs: a pictogram plaque per storey (no text, so nothing to translate). 24 × 14 px. */
export type SignIcon = 'research' | 'production' | 'ship';
export const SIGNS: ReadonlyArray<{ floor: FloorId; icon: SignIcon; x: number; y: number }> = [
  { floor: 'research', icon: 'research', x: 136, y: 38 },
  { floor: 'production', icon: 'production', x: 252, y: 134 },
  { floor: 'ship', icon: 'ship', x: 196, y: 230 },
];
export const SIGN_W = 24;
export const SIGN_H = 14;

/** Where an actor stands to pin, take and archive notes at the boards. */
export const BOARD_STANDS = { pin: 104, take: 138, archive: 168 } as const;

// ─── helpers ────────────────────────────────────────────────────────────────

export function propRect(p: Prop): Rect {
  return { x: p.tx * TILE, y: p.ty * TILE, w: p.w * TILE, h: p.h * TILE };
}

export function propById(id: string): Prop | undefined {
  return PROPS.find((p) => p.id === id);
}

/** World-space screen rects of a station's desk. */
export function stationScreens(s: Station): Rect[] {
  const p = propById(s.desk);
  if (!p) return [];
  const r = propRect(p);
  return (SCREENS[p.kind] ?? []).map((sc) => ({ x: r.x + sc.x, y: r.y + sc.y, w: sc.w, h: sc.h }));
}

export function stationForRole(role: string): Station | undefined {
  return STATIONS.find((s) => s.role === role);
}

/** The floor a world y belongs to (by interior band), or undefined on roof/street. */
export function floorAtY(y: number): Floor | undefined {
  return FLOORS.find((f) => y >= f.top && y <= f.walkY);
}
