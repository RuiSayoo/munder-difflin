// How a character gets from one spot to another in the studio. Pure.
//
// Same floor: walk along it. Another floor: walk to the elevator landing, ride,
// step out onto the landing of the other floor, walk on. The legs are plain
// data; Character plays them, and the Elevator carries the 'ride' leg.

import { ELEVATOR, FLOOR_BY_ID, WALK_X0, WALK_X1, type FloorId } from './layout';

export interface Spot { floor: FloorId; x: number }

export type Leg =
  | { kind: 'walk'; floor: FloorId; x: number }
  | { kind: 'ride'; from: FloorId; to: FloorId };

/** Keep an x on the walkable stretch of a floor. */
export function clampX(x: number): number {
  return Math.min(WALK_X1, Math.max(WALK_X0, x));
}

/** The legs from `from` to `to`. Empty when already there. */
export function planRoute(from: Spot, to: Spot): Leg[] {
  const tx = clampX(to.x);
  if (from.floor === to.floor) {
    return Math.abs(from.x - tx) < 0.5 ? [] : [{ kind: 'walk', floor: to.floor, x: tx }];
  }
  const legs: Leg[] = [];
  if (Math.abs(from.x - ELEVATOR.waitX) >= 0.5) legs.push({ kind: 'walk', floor: from.floor, x: ELEVATOR.waitX });
  legs.push({ kind: 'ride', from: from.floor, to: to.floor });
  if (Math.abs(ELEVATOR.waitX - tx) >= 0.5) legs.push({ kind: 'walk', floor: to.floor, x: tx });
  return legs;
}

/** Storeys between two floors (how long a ride is). */
export function floorsApart(a: FloorId, b: FloorId): number {
  return Math.abs(FLOOR_BY_ID[a].level - FLOOR_BY_ID[b].level);
}
