// The studio demo's script (dev only, `npm run dev:demo`): pure data, no store,
// no DOM, so a test can check it really takes everyone through every state.
//
// Each of the eight demo members loops through DEMO_STEPS (about a minute),
// starting at a different step so the floor always shows a mix: someone
// walking to an errand, someone working with a tool bubble (a new tool is a
// power move), someone blocked at her desk, someone fainted and getting up.
// Cross-floor elevator rides come from walking in at the start and from the
// idle director's errands and chats; envelopes fly on the `handoff` steps.

import type { ToolKind } from './store';
import type { StatusKind } from '../components/PixelBadge';

export type DemoRole =
  | 'manager' | 'scout' | 'writer' | 'swapper'
  | 'editor' | 'compliance' | 'publisher' | 'analyst';

/** The pipeline order: each member hands work to the next. */
export const DEMO_PIPELINE: readonly DemoRole[] = [
  'scout', 'writer', 'swapper', 'editor', 'compliance', 'publisher', 'analyst', 'manager',
];

/** Card accents (design tokens), as in the roster. */
export const DEMO_ACCENTS: Readonly<Record<DemoRole, 'coral' | 'mint' | 'sky' | 'lemon' | 'lilac' | 'peach'>> = {
  manager: 'lemon', scout: 'sky', writer: 'peach', swapper: 'coral',
  editor: 'lilac', compliance: 'mint', publisher: 'mint', analyst: 'sky',
};

/** What a member's three tool steps say, by role. */
const WORK: Readonly<Record<DemoRole, readonly [string, string, string]>> = {
  manager:    ['reading the daily stats', 'assigning today\'s videos', 'planning the content calendar'],
  scout:      ['searching trending products', 'saving hook ideas', 'checking competitor videos'],
  writer:     ['reading the product brief', 'writing hook script #3', 'tightening the CTA'],
  swapper:    ['reading the shot list', 'filming the product swap', 'reshooting the close-up'],
  editor:     ['importing raw clips', 'cutting to the beat', 'rendering captions'],
  compliance: ['reading TikTok Shop policy', 'flagging a health claim', 'checking the disclosure tag'],
  publisher:  ['reading the posting queue', 'writing the caption', 'scheduling for 7 pm'],
  analyst:    ['pulling yesterday\'s views', 'updating the GMV sheet', 'charting watch time'],
};

export interface DemoStep {
  status: StatusKind;
  /** Seconds the step lasts. */
  secs: number;
  /** Which of the role's three work lines to show (working-ish steps). */
  work?: 0 | 1 | 2;
  carrying?: ToolKind;
  /** The process "crashes" (exit verdict crashed) for this step. */
  crash?: boolean;
  /** Send an envelope to the next member of the pipeline. */
  handoff?: boolean;
  /** Fixed action text for steps that are not work. */
  action?: string;
  /** Sidebar text, streamed as the member's latest message. */
  say?: string;
}

export const DEMO_STEPS: readonly DemoStep[] = [
  { status: 'idle', secs: 10, action: 'awaiting' },
  { status: 'thinking', secs: 4, action: 'thinking' },
  { status: 'working', secs: 5, work: 0, carrying: 'Read' },
  { status: 'working', secs: 4, work: 1, carrying: 'Edit' },
  { status: 'typing', secs: 3, work: 1, carrying: 'Edit' },
  { status: 'working', secs: 4, work: 2, carrying: 'Bash', handoff: true, say: 'Sent it over, have a look.' },
  { status: 'compacting', secs: 3, action: 'compacting' },
  { status: 'success', secs: 4, action: 'done', say: 'Done with that one. What next?' },
  { status: 'idle', secs: 6, action: 'awaiting' },
  { status: 'waiting', secs: 4, action: 'waiting for approval', say: 'Can I post this one?' },
  { status: 'blocked', secs: 4, action: 'needs your call' },
  { status: 'looping', secs: 4, action: 'stuck in a loop' },
  { status: 'idle', secs: 3, action: 'awaiting' },
  { status: 'sleeping', secs: 3, action: 'sleeping' },
  { status: 'ghost', secs: 2, action: 'offline' },
  { status: 'idle', secs: 4, action: 'crashed', crash: true },
  { status: 'idle', secs: 4, action: 'awaiting' },
];

/** The whole loop, in seconds. */
export const DEMO_CYCLE_SECS = DEMO_STEPS.reduce((n, s) => n + s.secs, 0);

/** The step a member starts on: spread out so the floor is never in lockstep. */
export function demoStartStep(index: number): number {
  return (index * 5) % DEMO_STEPS.length;
}

/** The store fields a step sets for a role (everything else stays). `exit` is
 *  set on a crash step and cleared otherwise; `now` stamps it. */
export function demoPatch(role: DemoRole, step: DemoStep, now: number): {
  status: StatusKind;
  action: string;
  carrying?: ToolKind;
  exit?: { verdict: 'crashed'; exitCode: number; at: number };
  recentAssistantText?: string;
  recentTextTs?: number;
} {
  return {
    status: step.status,
    action: step.work !== undefined ? WORK[role][step.work] : step.action ?? '',
    carrying: step.carrying,
    exit: step.crash ? { verdict: 'crashed', exitCode: 1, at: now } : undefined,
    ...(step.say ? { recentAssistantText: step.say, recentTextTs: now } : {}),
  };
}

/** Who a member's envelope goes to. */
export function demoNext(role: DemoRole): DemoRole {
  return DEMO_PIPELINE[(DEMO_PIPELINE.indexOf(role) + 1) % DEMO_PIPELINE.length];
}
