// Agent state → what its figure does on the studio floor. ONE table, pure.
//
//   pose       animation                          when
//   walking    Walk, loop                         any route leg
//   idle       Idle, loop                         idle, success, sleeping, ghost (½ alpha), errands
//   working    Idle, loop, at the desk; screen    working, thinking, typing, compacting
//              lit, typing sparks, tool bubble
//   powerMove  Attack_1 once, then working        a tool call while busy (action / carrying
//                                                 changes), or busy → idle (task completed);
//                                                 at most once per POWER_MOVE_MIN_GAP_MS
//   blocked    Pain, loop, "!" glyph, at the desk blocked (god escalation), waiting (an
//                                                 approval prompt or an open question)
//   fainted    Dead once, hold the last frame,    exit.verdict 'crashed', or looping (the
//              stars round the head               circuit breaker tripped); getting up plays
//                                                 Dead backwards, then the new pose
//
// The CraftPix sheets are named Hurt and Dead, not Pain and Death: 'pain' is a
// composite of the Dead recoil and coral Hurt flashes (sprites/sheetMath.ts).

import type { PlayAnim } from './sprites/sheetMath';

export type Pose = 'walking' | 'idle' | 'working' | 'powerMove' | 'blocked' | 'fainted';
/** The poses a status can ask for (walking and powerMove are transient). */
export type StandingPose = 'idle' | 'working' | 'blocked' | 'fainted';

export interface PoseSpec {
  anim: PlayAnim;
  loop: boolean;
  /** Stand at the agent's own station for this pose. */
  atDesk: boolean;
  /** Light the station's screen. */
  screen: boolean;
  /** Typing sparks at the hands. */
  sparks: boolean;
  /** Stars circling the head. */
  stars: boolean;
  /** The "!" glyph over the head. */
  alert: boolean;
}

export const POSE_TABLE: Readonly<Record<Pose, PoseSpec>> = {
  walking:   { anim: 'walk',   loop: true,  atDesk: false, screen: false, sparks: false, stars: false, alert: false },
  idle:      { anim: 'idle',   loop: true,  atDesk: false, screen: false, sparks: false, stars: false, alert: false },
  working:   { anim: 'idle',   loop: true,  atDesk: true,  screen: true,  sparks: true,  stars: false, alert: false },
  powerMove: { anim: 'attack', loop: false, atDesk: true,  screen: true,  sparks: false, stars: false, alert: false },
  blocked:   { anim: 'pain',   loop: true,  atDesk: true,  screen: false, sparks: false, stars: false, alert: true },
  fainted:   { anim: 'dead',   loop: false, atDesk: false, screen: false, sparks: false, stars: true,  alert: false },
};

/** Every StatusKind (store.ts) and the pose it asks for. */
export const STATUS_POSE: Readonly<Record<string, StandingPose>> = {
  idle: 'idle',
  success: 'idle',
  sleeping: 'idle',
  ghost: 'idle',
  thinking: 'working',
  working: 'working',
  typing: 'working',
  compacting: 'working',
  waiting: 'blocked',
  blocked: 'blocked',
  looping: 'fainted',
};

export interface AgentLike {
  status: string;
  exit?: { verdict?: string } | null;
}

/** The pose an agent's state asks for. A crash or a tripped breaker wins over
 *  everything; an unknown status is idle. */
export function standingPose(a: AgentLike): StandingPose {
  if (a.exit?.verdict === 'crashed') return 'fainted';
  return STATUS_POSE[a.status] ?? 'idle';
}

/** Least time between two power moves of one agent. */
export const POWER_MOVE_MIN_GAP_MS = 4000;

export interface PoseMemo {
  pose: StandingPose;
  action?: string;
  carrying?: string;
}

/**
 * Should this change play a power move (Attack once)? Yes for a tool call while
 * working (a new tool in hand, or a new action), and for finishing work (working
 * → idle). Never more often than POWER_MOVE_MIN_GAP_MS.
 */
export function powerMoveDue(prev: PoseMemo | undefined, next: PoseMemo, lastAt: number, now: number): boolean {
  if (!prev) return false;
  if (now - lastAt < POWER_MOVE_MIN_GAP_MS) return false;
  if (prev.pose === 'working' && next.pose === 'working') {
    const newTool = !!next.carrying && next.carrying !== prev.carrying;
    const newAction = !!next.action && next.action !== prev.action;
    return newTool || newAction;
  }
  return prev.pose === 'working' && next.pose === 'idle';
}

/** Getting up from a faint plays Dead backwards before the next pose. */
export function recovering(prev: StandingPose | undefined, next: StandingPose): boolean {
  return prev === 'fainted' && next !== 'fainted';
}
