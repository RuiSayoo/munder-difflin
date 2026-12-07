// Studio demo mode (dev builds only): eight mock team members, no real agents.
//
// Turned on by `npm run dev:demo` (tools/dev-studio-demo.cjs), which sets
// VITE_CTH_STUDIO_DEMO=1 for the renderer and MD_NO_GOD=1 for main, so no agent
// CLI is launched. Gated on import.meta.env.DEV as well: a packaged build cannot
// turn it on.
//
// The members are ordinary store agents flagged `demo: true` with no ptyId:
//   - they are never written to localStorage or roster.json (slimAgents drops them);
//   - the old mock loop (mockEvents.ts) leaves them alone;
//   - they never reach the hive registry (only a spawned PTY registers there),
//     and the PTY reconcile keeps agents without a PTY.
// The script they follow is studioDemoScript.ts.

import { useStore, type Agent } from './store';
import { CAST_BY_NAME } from '@/scene/office/castRoster';
import {
  DEMO_ACCENTS, DEMO_PIPELINE, DEMO_STEPS, demoNext, demoPatch, demoStartStep, type DemoRole,
} from './studioDemoScript';

export const STUDIO_DEMO: boolean =
  import.meta.env.DEV && import.meta.env.VITE_CTH_STUDIO_DEMO === '1';

const demoId = (role: DemoRole): string => `demo-${role}`;

let timers: number[] = [];
let running = false;

function demoAgent(role: DemoRole): Agent {
  const member = CAST_BY_NAME[role];
  return {
    id: demoId(role),
    name: member.displayName,
    character: role,
    accent: DEMO_ACCENTS[role],
    description: member.blurb,
    project: 'studio demo',
    tmuxTarget: '',
    cwd: '',
    status: 'idle',
    action: 'awaiting',
    progress: 0,
    demo: true,
  };
}

function runStep(role: DemoRole, stepIndex: number): void {
  if (!running) return;
  const step = DEMO_STEPS[stepIndex];
  const id = demoId(role);
  const { agents, updateAgent } = useStore.getState();
  if (!agents.some((a) => a.id === id)) return; // removed by hand: stop driving it
  updateAgent(id, demoPatch(role, step, Date.now()));
  if (step.handoff) {
    window.dispatchEvent(new CustomEvent('cth:demo-handoff', {
      detail: { from: id, to: demoId(demoNext(role)), act: 'request' },
    }));
  }
  const t = window.setTimeout(() => runStep(role, (stepIndex + 1) % DEMO_STEPS.length), step.secs * 1000);
  timers.push(t);
}

/** Put the eight members on the floor and start their loops (staggered, so
 *  they come in through the door a few at a time). Idempotent. */
export function startStudioDemo(): void {
  if (!STUDIO_DEMO || running) return;
  running = true;
  const { addAgent } = useStore.getState();
  // The manager first, so she is at her desk before the others arrive.
  const order: DemoRole[] = ['manager', ...DEMO_PIPELINE.filter((r) => r !== 'manager')];
  order.forEach((role, i) => {
    const t = window.setTimeout(() => {
      if (!running) return;
      if (!useStore.getState().agents.some((a) => a.id === demoId(role))) {
        addAgent(demoAgent(role), { keepSelection: true });
      }
      runStep(role, demoStartStep(i));
    }, i * 1500);
    timers.push(t);
  });
}

/** Stop the loops and take the members off the floor. */
export function stopStudioDemo(): void {
  running = false;
  for (const t of timers) window.clearTimeout(t);
  timers = [];
  const { agents, removeAgent } = useStore.getState();
  for (const a of agents) if (a.demo) removeAgent(a.id);
}
