import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { floorPowerPreference, recordFloorRenderer } from '../graphicsProbe';
import { Application, Container, Graphics, Ticker } from 'pixi.js';
// PixiJS uses new Function() internally, blocked by Electron CSP — this patches it.
import 'pixi.js/unsafe-eval';
import { useStore, type Agent } from '@/store/store';
import { StudioRenderer } from './studio/StudioRenderer';
import { STUDIO_PALETTE as P } from './studio/palette';
import {
  ANCHORS, ENTRANCE, FLOOR_BY_ID, OVERFLOW_SPOTS, STATIONS, propById, stationScreens,
  type Facing, type FloorId, type Station,
} from './studio/layout';
import { Camera } from './Camera';
import { Character, type Spot } from './Character';
import { DeskScreen, screenStyleFor } from './DeskScreen';
import { MessageEnvelope, type MessageAct } from './MessageEnvelope';
import { subscribeAvatars } from './avatarRegistry';
import { isCustomAvatarId } from '@shared/avatars';
import { waitsOnHuman } from '@shared/humanAsk';
import { colors } from '@/design/tokens';
import { FloorEdge } from './FloorEdge';
import { fitRect, OFFICE_FLOOR } from './framing';
import { OFFICE_THEME } from './themeRegistry';
import {
  installContextLossRecovery, planInitFailure, DEFAULT_MAX_INIT_RETRIES
} from './glRecovery';
import { warnIfPackMissing } from './sprites/craftpixAssets';
import { floorActionWord } from '@shared/floorActionWord';
import type { TFunction } from 'i18next';
import { floorPaused, applyFloorPause, drawOnceWhilePaused, drawSettledWhilePaused, FLOOR_MAX_FPS } from './floorPause';

// The studio floor: a three-storey, side-view dollhouse (studio/layout.ts) drawn
// from procedural pixel art (studio/propArt.ts), with every agent as a side-view
// schoolgirl sprite (sprites/). Layout, palette and cast come from OFFICE_THEME
// (themeRegistry.ts).

/** Where an agent works: a station (with a desk and a screen) or an overflow spot. */
type Seat =
  | { kind: 'station'; station: Station }
  | { kind: 'overflow'; index: number };

interface Home extends Spot { facing: Facing }

interface Runtime {
  character: Character;
  seat: Seat;
  home: Home;
  charName: string;
  prevStatus?: string;
  prevAction?: string;
  prevCarrying?: string;
  prevPrompt?: string;
  prevExit?: string;
  /** The station's screen(s): lit while its agent works. */
  screen?: DeskScreen;
}

/** What the agent is doing right now, for the thought cloud. Prefer the live
 *  `action` (e.g. "edit App.tsx", "bash npm test"), fall back to the prompt we
 *  gave it, then to a caller-supplied generic. Returns '' for the working state
 *  with nothing concrete yet — the bubble renders an animated "…" for that. */
function liveActivity(agent: Agent, fallback: string, t: TFunction): string {
  const action = (agent.action || '').trim();
  const word = floorActionWord(action);
  if (word) return t(word.key, word.vars);
  if (action) return action;
  return firstWords(agent.lastPrompt) || fallback;
}

/** First few words of the last user prompt, for the desk card. */
function firstWords(prompt: string | undefined, maxWords = 6, maxChars = 42): string {
  if (!prompt) return '';
  const words = prompt.trim().split(/\s+/);
  let out = words.slice(0, maxWords).join(' ');
  const truncatedWords = words.length > maxWords;
  if (out.length > maxChars) out = out.slice(0, maxChars).trimEnd();
  else if (truncatedWords) out += '…';
  return out;
}

/** The office floor: the default office, drawn with Pixi inside the shared edge. */
export function OfficeFloor() {
  const { t, i18n } = useTranslation();
  const activity = (a: Agent, fallback = ''): string => liveActivity(a, fallback, t);
  const hostRef = useRef<HTMLDivElement | null>(null);
  // Inside the shared edge (FloorEdge.tsx) the canvas is only as big as the office's floor
  // (its art box, inside its own wall), fitted and centred; the rest is the floor's background.
  const appRef = useRef<Application | null>(null);
  const mountIdRef = useRef(0);
  // Bumped when the WebGL context is evicted; a dep of the effect below, so the
  // whole scene is torn down and rebuilt through the existing mount path rather
  // than through a second, parallel recovery routine.
  const [glGeneration, setGlGeneration] = useState(0);
  // Retries spent on an init that could not GET a context (see glRecovery.ts).
  // A ref, not state: the budget has to survive the rebuilds it schedules, which
  // re-run the effect below and would reset anything scoped to it.
  const initRetriesRef = useRef(0);

  // Is the floor actually on screen? A fullscreen terminal or file editor covers
  // it completely, and a hidden window shows nothing at all — but the Pixi ticker
  // went on running the whole scene regardless: every character, thought cloud,
  // coffee run and envelope animating, and the renderer drawing every frame, into
  // pixels nobody can see. On a floor of twenty agents that is the app's single
  // largest continuous cost, and users who live in the fullscreen terminal (the
  // normal way to work with one agent) paid it 100% of the time.
  //
  // Stop the ticker instead of unmounting: the WebGL context, textures and the
  // whole scene graph stay alive, so coming back out of fullscreen is instant
  // rather than a full reload.
  //
  // A paused floor resumes where it left off. Two things make that true, and it is
  // worth being precise because the obvious claim — "nothing here reads wall-clock
  // time" — is FALSE: Date.now() is read for the aura/coffee timers and for the
  // busy/cheer thresholds. The first sits inside onTick, so a stopped ticker freezes
  // it along with everything else. The second runs in applyState, a store
  // subscription that keeps firing while paused — but it only mutates sprite state
  // that is redrawn on resume, so the worst case is a cosmetic cheer reflecting
  // genuinely-elapsed busy time, invisible while hidden anyway.
  //
  // The frame delta is safe by construction: Pixi clamps elapsedMS to minFPS on
  // start(), so a floor paused for an hour advances a few frames on resume rather
  // than teleporting every character across the map.
  const fullscreenAgentId = useStore((s) => s.fullscreenAgentId);
  const ideOpen = useStore((s) => s.ideOpen);
  const [docHidden, setDocHidden] = useState(() => document.hidden);
  useEffect(() => {
    const onVis = () => setDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  // document.hidden never turns true here: the window keeps
  // backgroundThrottling false for the hive's heartbeat loops, and with that
  // Chromium reports a minimised, hidden or covered window as visible. So main
  // tells this window when it goes off screen (src/main/windowVisibility.ts).
  // Subscribe first, then ask: an event that lands before the answer wins, and
  // a reload asks again, so the floor always starts from main's state.
  const [windowHidden, setWindowHidden] = useState(false);
  useEffect(() => {
    let heard = false;
    const off = window.cth.onWindowVisibility?.((v) => { heard = true; setWindowHidden(v.hidden === true); });
    void window.cth.getWindowVisibility?.().then((v) => { if (!heard) setWindowHidden(v?.hidden === true); }).catch(() => {});
    return () => { off?.(); };
  }, []);
  // A missed 'show' must not leave a frozen floor in front of the person: any
  // pointer move, key press or resize of this window means it is on screen.
  // Listened for only while hidden, so it costs nothing the rest of the time.
  useEffect(() => {
    if (!windowHidden) return;
    const onScreen = () => setWindowHidden(false);
    window.addEventListener('pointermove', onScreen, true);
    window.addEventListener('keydown', onScreen, true);
    window.addEventListener('resize', onScreen, true);
    return () => {
      window.removeEventListener('pointermove', onScreen, true);
      window.removeEventListener('keydown', onScreen, true);
      window.removeEventListener('resize', onScreen, true);
    };
  }, [windowHidden]);
  const paused = floorPaused({ fullscreen: !!fullscreenAgentId, ideOpen, docHidden, windowHidden });
  // Read inside init(), which finishes asynchronously and would otherwise start a
  // ticker the effect below had already been asked to stop.
  const pausedRef = useRef(paused);
  // The scene's task board poll, so a resume can run it at once (the scene
  // effect owns the function; null while no scene is up).
  const taskBoardPollRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    pausedRef.current = paused;
    // Both tickers: the floor's own and Pixi's Ticker.system (floorPause.ts).
    // Before app.init() has made the floor's ticker, init() applies the state.
    applyFloorPause([appRef.current?.ticker, Ticker.system], paused);
    // The poll skipped its beats while paused; catch the board up now.
    if (!paused) taskBoardPollRef.current?.();
  }, [paused]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    while (host.firstChild) host.removeChild(host.firstChild);

    const mountId = ++mountIdRef.current;
    const app = new Application();
    appRef.current = app;

    const runtimes = new Map<string, Runtime>();
    // Station ids and overflow indices taken by an agent on the floor.
    const stationClaims = new Set<string>();
    const overflowClaims = new Set<number>();
    // Agent ids mid addCharacter (seat claimed, sprite frames still loading,
    // not yet in runtimes). syncAgents runs on every store update, including
    // the pty parser's per chunk status writes, so without this guard one agent
    // could get addCharacter several times before the first call finished: each
    // claimed its own seat and made its own Character, only the last landed in
    // runtimes, and the others were orphaned with their seats drained.
    const pendingAdds = new Set<string>();
    // In-flight message envelopes (sender → recipient). Capped so a broadcast
    // doesn't bury the floor in paper.
    const envelopes: MessageEnvelope[] = [];
    const MAX_ENVELOPES = 16;

    const init = async () => {
      const theme = OFFICE_THEME;
      const resolution = Math.max(window.devicePixelRatio || 1, 2);
      await app.init({
        background: theme.palette.background,
        antialias: false,
        roundPixels: true,
        // resolution: 1 let the OS/browser upscale the canvas on scaled and
        // HiDPI displays (125–150% is the Windows laptop default), blurring
        // everything — worst of all the bubble text, which is small to begin
        // with. Render at the real device pixel density instead, floored at 2
        // so the half-scale-supersampled bubble text stays legible even at
        // 100% scaling. autoDensity keeps the canvas CSS size in logical px.
        resolution,
        autoDensity: true,
        width: host.clientWidth || 800,
        height: host.clientHeight || 600,
        // Graphics on GPU: ask for the faster graphics card (the mode this run started with).
        ...(await floorPowerPreference()),
      });
      if (mountIdRef.current !== mountId) { safeDestroy(app); return; }
      while (host.firstChild) host.removeChild(host.firstChild);
      host.appendChild(app.canvas);
      recordFloorRenderer(app); // the GPU this floor really got, for Settings' Graphics line

      // This canvas holds the OLDEST WebGL context in the process (it is built at
      // startup), so it is the one Chromium evicts once enough xterm terminals —
      // each of which takes a context via @xterm/addon-webgl — are open. Pixi
      // reports nothing when that happens: the floor just goes blank forever.
      // Rebuild instead. See glRecovery.ts.
      (app as any).__glRecovery = installContextLossRecovery(app.canvas, {
        onRebuild: () => { if (mountIdRef.current === mountId) setGlGeneration((n) => n + 1); },
        onGiveUp: () => {
          if (mountIdRef.current !== mountId) return;
          host.appendChild(floorNote(t('office.gpuError')));
        }
      });

      // One clear line in the console when the sprite pack is not installed;
      // everyone then shows as a placeholder silhouette.
      warnIfPackMissing();

      const world = new Container();
      app.stage.addChild(world);
      const studio = new StudioRenderer();
      world.addChild(studio.root);
      const charLayer = studio.charLayer;

      const camera = new Camera(world);
      camera.setMapSize(studio.width, studio.height);
      camera.setArt(theme.art.x, theme.art.y, theme.art.w, theme.art.h);
      camera.setResolution(app.renderer.resolution);
      camera.setViewSize(app.screen.width, app.screen.height);
      camera.fitToScreen();

      const agentById = (id: string): Agent | undefined =>
        useStore.getState().agents.find((a) => a.id === id);
      const selectGodAndOpen = (tab: string): void => {
        const st = useStore.getState();
        const god = st.agents.find((a) => a.isGod);
        if (god) st.select(god.id);
        st.requestCommandCenterTab(tab);
      };

      // ─── The manager's wall calendar → TRIGGERS ────────────────────────────
      // A tear-off month page on the glass-office wall. Clicking it selects the
      // manager (the god) and opens the Command Center's TRIGGERS tab:
      // everything that wakes the hive without you, schedules first among them.
      const calG = new Graphics();
      calG.eventMode = 'static';
      calG.cursor = 'pointer';
      calG.position.set(ANCHORS.calendar.x, ANCHORS.calendar.y);
      calG.zIndex = 20;
      calG.on('pointertap', (ev) => { ev.stopPropagation(); selectGodAndOpen('triggers'); });
      calG.rect(7, -2, 2, 2).fill(P.ink700);                 // nail
      calG.rect(0, 0, 16, 20).fill(P.ink700);                // frame
      calG.rect(1, 1, 14, 18).fill(P.cream50);               // the page
      calG.rect(1, 1, 14, 4).fill(P.coral);                  // month banner
      calG.rect(4, 0, 1, 2).fill(P.ink300);                  // binding rings
      calG.rect(11, 0, 1, 2).fill(P.ink300);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 5; c++) calG.rect(2 + c * 3, 7 + r * 4, 2, 2).fill(P.cream300);
      }
      calG.rect(8, 11, 2, 2).fill(P.coral);                  // today
      charLayer.addChild(calG);

      // ─── Seating: every role has its station; the rest take hot desks ──────
      // The manager station is the god's alone. A worker whose character is a
      // studio role takes that role's station when it is free; anyone else (a
      // custom avatar, a second agent of a role) takes a hot desk, then an
      // overflow spot (no desk) once the desks run out.
      const claimSeat = (agent: Agent): Seat => {
        const role = agent.isGod ? 'manager' : theme.cast.roleOf(agent.character);
        const own = role && (agent.isGod || role !== 'manager')
          ? STATIONS.find((s) => s.role === role && !stationClaims.has(s.id))
          : undefined;
        const station = own ?? STATIONS.find((s) => s.role === null && !stationClaims.has(s.id));
        if (station) { stationClaims.add(station.id); return { kind: 'station', station }; }
        let index = 0;
        while (overflowClaims.has(index)) index++;
        overflowClaims.add(index);
        return { kind: 'overflow', index };
      };
      const releaseSeat = (seat: Seat): void => {
        if (seat.kind === 'station') stationClaims.delete(seat.station.id);
        else overflowClaims.delete(seat.index);
      };
      const homeOf = (seat: Seat): Home => {
        if (seat.kind === 'station') return { floor: seat.station.floor, x: seat.station.x, facing: seat.station.facing };
        const spot = OVERFLOW_SPOTS[seat.index % OVERFLOW_SPOTS.length];
        // Past the last spot, step along so two agents never share a pixel.
        const lap = Math.floor(seat.index / OVERFLOW_SPOTS.length);
        return { floor: spot.floor, x: spot.x + (lap % 2 ? -1 : 1) * 10 * Math.ceil(lap / 2), facing: spot.facing };
      };

      // ─── The task boards: hive/tasks.json pinned to the glass-office wall ──
      // BLOCKERS (red header) and TODO (yellow header) side by side, then a
      // little archive shelf where finished tasks pile up. A task in progress
      // (doing + assignee) leaves the boards and sticks to its worker's desk.
      // Clicking any of it selects the manager and opens the TASKS tab.
      const NOTE_COLORS: Record<string, number> = theme.palette.noteColors;
      interface BoardTask { status: string; assignee?: string }
      const boardG = new Graphics();
      boardG.eventMode = 'static';
      boardG.cursor = 'pointer';
      boardG.position.set(ANCHORS.boards.x, ANCHORS.boards.y);
      boardG.zIndex = 20;
      boardG.on('pointertap', (ev) => { ev.stopPropagation(); selectGodAndOpen('tasks'); });
      charLayer.addChild(boardG);
      // One small Graphics per desk currently holding a taken note.
      const deskNoteG = new Map<string, Graphics>();
      const clearDeskNotes = (): void => {
        for (const g of deskNoteG.values()) { g.parent?.removeChild(g); g.destroy(); }
        deskNoteG.clear();
      };

      /** One cork board with a coloured header at local x `ox`; up to 12 notes,
       *  overflow as a corner pile. */
      const drawCork = (ox: number, header: number, notes: string[]): void => {
        boardG.rect(ox, -8, 30, 22).fill(P.woodDeep);
        boardG.rect(ox + 1, -7, 28, 3).fill(header);
        boardG.rect(ox + 1, -4, 28, 17).fill(P.woodDark);
        const n = Math.min(notes.length, 12);
        for (let i = 0; i < n; i++) {
          const x = ox + 3 + (i % 4) * 7;
          const y = -2 + Math.floor(i / 4) * 5;
          boardG.rect(x, y, 5, 4).fill(NOTE_COLORS[notes[i]] ?? P.cream50);
          boardG.rect(x + 2, y, 1, 1).fill(P.ink700);
        }
        if (notes.length > 12) {
          boardG.rect(ox + 22, 8, 5, 4).fill(P.cream200);
          boardG.rect(ox + 23, 7, 5, 4).fill(P.cream50);
        }
      };

      const drawTaskBoard = (tasks: BoardTask[]): void => {
        boardG.clear();
        clearDeskNotes();
        const blocked = tasks.filter((t) => t.status === 'blocked').map(() => 'blocked');
        const todoNotes: string[] = tasks.filter((t) => t.status === 'todo').map(() => 'todo');
        let done = 0;
        // doing → off the wall and onto the assignee's desk. Without a desk on
        // the floor it falls back onto the TODO board as a blue note, so nothing
        // ever silently disappears.
        for (const t of tasks) {
          if (t.status === 'done') { done++; continue; }
          if (t.status !== 'doing') continue;
          const rt = t.assignee ? runtimes.get(t.assignee) : undefined;
          if (!rt) { todoNotes.push('doing'); continue; }
          let g = deskNoteG.get(t.assignee!);
          if (!g) {
            g = new Graphics();
            g.eventMode = 'none';
            const desk = rt.seat.kind === 'station' ? propById(rt.seat.station.desk) : undefined;
            const y = FLOOR_BY_ID[rt.home.floor].walkY;
            // on the desk top (26 px up) beside the screen; on the floor by the feet without a desk
            g.position.set(desk ? desk.tx * 16 + 2 : rt.home.x + 8, desk ? y - 30 : y - 4);
            g.zIndex = 15;
            charLayer.addChild(g);
            deskNoteG.set(t.assignee!, g);
          }
          const idx = (g as any).__count ?? 0;
          (g as any).__count = idx + 1;
          g.rect(idx * 6, -(idx % 2), 5, 4).fill(NOTE_COLORS.doing);
          g.rect(idx * 6 + 2, -(idx % 2), 1, 1).fill(P.ink700);
        }
        drawCork(0, NOTE_COLORS.blocked, blocked);   // left: what's burning
        drawCork(34, NOTE_COLORS.todo, todoNotes);   // right: what's queued
        // The archive shelf: every finished task adds a green sheet to the pile.
        boardG.rect(66, 10, 16, 2).fill(P.woodDark);
        boardG.rect(66, 12, 16, 1).fill(P.woodDeep);
        boardG.rect(67, 13, 1, 3).fill(P.woodDeep);
        boardG.rect(80, 13, 1, 3).fill(P.woodDeep);
        const stack = Math.min(done, 6);
        for (let i = 0; i < stack; i++) {
          boardG.rect(68 + (i % 2), 8 - i * 2, 11, 2).fill(NOTE_COLORS.done);
          boardG.rect(68 + (i % 2), 9 - i * 2, 11, 1).fill(P.leaf);
        }
      };
      drawTaskBoard([]);

      // ─── The clock: clicking it is CLOCKING OUT ────────────────────────────
      // The wall clock by the elevator doubles as the quit entry: a click runs
      // the real close flow (window.close() → the main process intercepts while
      // agents run → the "Quitting now?" dialog). The clock itself is a prop;
      // this is its hit area.
      const clockG = new Graphics();
      clockG.eventMode = 'static';
      clockG.cursor = 'pointer';
      clockG.position.set(ANCHORS.clock.x, ANCHORS.clock.y);
      clockG.hitArea = { contains: (x: number, y: number) => x >= 0 && x <= 16 && y >= 0 && y <= 16 };
      clockG.zIndex = 20;
      clockG.on('pointertap', (ev) => {
        ev.stopPropagation();
        window.close(); // intercepted by the main process while PTYs are alive
      });
      charLayer.addChild(clockG);

      // ─── The ASK ME board: tasks waiting on the HUMAN, first class ─────────
      // In the lobby by the door: one lilac note per open question the god
      // parked for the human. It pulses while anything waits; clicking it opens
      // the Command Center's ASK ME tab.
      const askG = new Graphics();
      askG.eventMode = 'static';
      askG.cursor = 'pointer';
      askG.position.set(ANCHORS.askMe.x, ANCHORS.askMe.y);
      askG.zIndex = 20;
      askG.on('pointertap', (ev) => { ev.stopPropagation(); selectGodAndOpen('human'); });
      charLayer.addChild(askG);
      let askCount = 0;
      let askPulse = 0;
      const ASK_NOTE = P.glass;
      const drawAskBoard = (pulse: number): void => {
        askG.clear();
        askG.rect(0, -8, 30, 22).fill(P.ink700);
        askG.rect(1, -7, 28, 3).fill(ASK_NOTE);
        askG.rect(1, -4, 28, 17).fill(P.woodDark);
        if (askCount === 0) {
          // quiet: a faint "?"
          askG.rect(13, -1, 4, 2).fill(P.wood);
          askG.rect(15, 1, 2, 4).fill(P.wood);
          askG.rect(15, 7, 2, 2).fill(P.wood);
        } else {
          const n = Math.min(askCount, 8);
          for (let i = 0; i < n; i++) {
            const x = 3 + (i % 4) * 7;
            const y = -2 + Math.floor(i / 4) * 6;
            askG.rect(x, y, 5, 4).fill(ASK_NOTE);
            askG.rect(x + 2, y, 1, 1).fill(P.ink700);
          }
          // attention: a frame that blinks while questions wait
          if (Math.floor(pulse * 2) % 2 === 0) {
            askG.rect(-2, -10, 34, 1).fill(P.coral);
            askG.rect(-2, 15, 34, 1).fill(P.coral);
            askG.rect(-2, -10, 1, 26).fill(P.coral);
            askG.rect(31, -10, 1, 26).fill(P.coral);
          }
        }
      };
      drawAskBoard(0);

      const pollTaskBoard = async (): Promise<void> => {
        try {
          const raw = await window.cth.hiveTasks() as { tasks?: Array<{ id?: string; status?: string; assignee?: string; humanQA?: Array<{ q?: string; a?: string }> }> } | null;
          const arr = (raw && Array.isArray(raw.tasks)) ? raw.tasks : [];
          const ledger: BoardTask[] = arr.map((t) => ({
            status: String(t?.status ?? 'todo'),
            assignee: typeof t?.assignee === 'string' && t.assignee ? t.assignee : undefined
          }));
          // Tasks waiting on the HUMAN feed the ASK ME board. Same test as the
          // ASK ME tab (shared/humanAsk, #454), so the board and the tab agree.
          const newAsk = arr.filter((t) => waitsOnHuman(t)).length;
          if (newAsk !== askCount) {
            askCount = newAsk;
            drawAskBoard(askPulse);
          }
          drawTaskBoard(ledger);
        } catch { /* keep the last drawing */ }
      };
      // Nobody sees the board while the floor is paused: skip those beats, and
      // the pause effect polls once at once on resume. The interval stays.
      if (!pausedRef.current) void pollTaskBoard();
      const taskBoardPoll = setInterval(() => { if (!pausedRef.current) void pollTaskBoard(); }, 5000);
      (app as any).__taskBoardPoll = taskBoardPoll;
      taskBoardPollRef.current = () => { if (mountIdRef.current === mountId) void pollTaskBoard(); };

      // An edited custom avatar repaints on the floor without a rebuild: every
      // figure wearing it swaps frames.
      (app as any).__unsubAvatars = subscribeAvatars(() => {
        for (const [id, rt] of runtimes) {
          if (!isCustomAvatarId(rt.charName)) continue;
          void theme.cast.getFrames(rt.charName).then((frames) => {
            if (mountIdRef.current === mountId && runtimes.get(id) === rt) rt.character.setFrames(frames);
          });
        }
      });

      const addCharacter = async (agent: Agent) => {
        const charName = agent.character || theme.cast.defaultCharacter;
        const seat = claimSeat(agent);
        let frames: Awaited<ReturnType<typeof theme.cast.getFrames>>;
        try {
          frames = await theme.cast.getFrames(charName);
        } catch (err) {
          // Give the seat back, or a failed load would hold it for good.
          releaseSeat(seat);
          throw err;
        }
        // Bail if the agent was removed (or the scene torn down) while loading.
        if (mountIdRef.current !== mountId || !useStore.getState().agents.some((a) => a.id === agent.id)) {
          releaseSeat(seat);
          return;
        }
        const home = homeOf(seat);
        const character = new Character({
          agentId: agent.id,
          displayName: agent.name,
          frames,
          spawn: { floor: home.floor, x: home.x },
          facing: home.facing,
          onClick: (id) => useStore.getState().select(id),
          bubbleArea: theme.art,
        });
        character.show(charLayer);
        const rt: Runtime = { character, seat, home, charName };
        if (seat.kind === 'station') {
          const desk = propById(seat.station.desk);
          if (desk) {
            rt.screen = new DeskScreen(stationScreens(seat.station), screenStyleFor(desk.kind));
            charLayer.addChild(rt.screen.container);
          }
        }
        runtimes.set(agent.id, rt);
        applyState(agent, rt, true);
      };

      const removeCharacter = (id: string) => {
        const rt = runtimes.get(id);
        if (!rt) return;
        releaseSeat(rt.seat);
        rt.screen?.destroy();
        rt.character.hide(0);
        // give the fade-out a moment, then destroy
        setTimeout(() => rt.character.destroy(), 700);
        runtimes.delete(id);
      };

      // Map an agent's store state onto its figure.
      const applyState = (agent: Agent, rt: Runtime, force = false) => {
        const exitVerdict = agent.exit?.verdict;
        const changed = force
          || rt.prevStatus !== agent.status
          || rt.prevAction !== agent.action
          || rt.prevCarrying !== agent.carrying
          || rt.prevPrompt !== agent.lastPrompt
          || rt.prevExit !== exitVerdict;
        if (!changed) return;
        rt.prevStatus = agent.status;
        rt.prevAction = agent.action;
        rt.prevCarrying = agent.carrying;
        rt.prevPrompt = agent.lastPrompt;
        rt.prevExit = exitVerdict;

        const c = rt.character;
        c.setBaseAlpha(agent.status === 'ghost' ? 0.5 : 1);
        c.face(rt.home.facing);
        const working = agent.status === 'working' || agent.status === 'thinking'
          || agent.status === 'typing' || agent.status === 'compacting';
        rt.screen?.setOn(working);

        if (exitVerdict === 'crashed' || agent.status === 'looping') {
          c.setStatusGlyph('looping');
          c.play('dead', { loop: false });
          c.showThought(activity(agent, t('office.activity.looping')));
          return;
        }
        if (agent.isGod) {
          c.play(agent.status === 'blocked' ? 'pain' : 'idle');
          c.setStatusGlyph(agent.status === 'blocked' ? 'blocked' : 'none');
          c.showThought(activity(agent, t('office.activity.runningFloor')));
          return;
        }
        switch (agent.status) {
          case 'working':
          case 'thinking':
          case 'typing':
            c.setStatusGlyph('none');
            c.play('idle');
            c.showThought(activity(agent), agent.carrying);
            break;
          case 'compacting':
            c.setStatusGlyph('compacting');
            c.play('idle');
            c.showThought(activity(agent, t('office.activity.compacting')));
            break;
          case 'waiting':
          case 'blocked':
            c.setStatusGlyph('blocked');
            c.play('pain');
            c.showThought(activity(agent, t(agent.status === 'blocked' ? 'office.activity.needsYou' : 'office.activity.waiting')));
            break;
          case 'success':
            c.setStatusGlyph('success');
            c.play('idle');
            c.hideThought();
            break;
          case 'ghost':
            c.setStatusGlyph('none');
            c.play('idle');
            c.hideThought();
            break;
          default:
            c.setStatusGlyph('none');
            c.play('idle');
            c.showThought(activity(agent, t('office.activity.idle')));
            c.hideThought();
        }
      };

      const syncAgents = () => {
        const { agents } = useStore.getState();
        const present = new Set(agents.map((a) => a.id));
        for (const id of Array.from(runtimes.keys())) {
          if (!present.has(id)) removeCharacter(id);
        }
        for (const agent of agents) {
          const rt = runtimes.get(agent.id);
          if (!rt) {
            if (!pendingAdds.has(agent.id)) {
              pendingAdds.add(agent.id);
              // finally, so a getFrames throw cannot keep the agent off the
              // floor for good: the next sync tries again.
              void addCharacter(agent)
                .catch((err) => console.warn('[office] addCharacter failed', err))
                .finally(() => {
                  pendingAdds.delete(agent.id);
                  // A paused floor draws the person in, so the floor can be whole.
                  if (mountIdRef.current === mountId) drawOnceWhilePaused(app.ticker, pausedRef.current);
                });
            }
          }
          else {
            rt.character.setName(agent.name);
            applyState(agent, rt);
          }
        }
      };

      syncAgents();

      let lastSelected: string | null = useStore.getState().selectedId;
      const unsubscribe = useStore.subscribe((s, prev) => {
        if (s.agents !== prev.agents) syncAgents();
        if (s.selectedId !== lastSelected) {
          lastSelected = s.selectedId;
          const rt = s.selectedId ? runtimes.get(s.selectedId) : undefined;
          if (rt) {
            const p = rt.character.getPixelPosition();
            camera.nudgeToward(p.x, p.y);
          }
        }
      });
      (app as any).__unsub = unsubscribe;

      // Fly an envelope from sender to each recipient when the hive routes a
      // message. Endpoints are snapshotted at spawn. 'human' recipients
      // (escalations) fly to the front door.
      const humanPos = { x: ENTRANCE.x + 8, y: FLOOR_BY_ID[ENTRANCE.floor as FloorId].walkY };
      const posFor = (id: string): { x: number; y: number } | null => {
        if (id === 'human') return humanPos;
        const rt = runtimes.get(id);
        return rt ? rt.character.getPixelPosition() : null;
      };
      const spawnHandoff = (fromId: string, toId: string, act: MessageAct, needsHuman: boolean) => {
        if (envelopes.length >= MAX_ENVELOPES) return;
        if (toId === fromId) return; // never mail yourself
        const from = posFor(fromId);
        const to = posFor(toId);
        if (!from || !to) return; // sender or recipient not on the floor
        const env = new MessageEnvelope(from, to, act, needsHuman);
        charLayer.addChild(env.container);
        envelopes.push(env);
      };

      // Real path: the main-process router emits one event per routed message.
      // Guarded so a stale preload bridge degrades to "no envelopes".
      const offMessage = window.cth.onHiveMessage
        ? window.cth.onHiveMessage((e) => {
            for (const target of e.targets) spawnHandoff(e.from, target, e.act, e.needsHuman);
          })
        : () => { /* onHiveMessage unavailable — real handoffs disabled this session */ };
      // Demo path: the mock loops dispatch synthetic handoffs (demo-only).
      const onDemoHandoff = (ev: Event) => {
        const d = (ev as CustomEvent<{ from: string; to: string; act: MessageAct }>).detail;
        if (d) spawnHandoff(d.from, d.to, d.act, false);
      };
      window.addEventListener('cth:demo-handoff', onDemoHandoff);
      (app as any).__offMessage = () => {
        offMessage();
        window.removeEventListener('cth:demo-handoff', onDemoHandoff);
      };

      // Keep two nearby thought clouds from covering each other: stack the
      // overlapping ones upward. Computed from each bubble's BASE rect (ignoring
      // the lift already applied) so the result is stable frame-to-frame.
      const resolveBubbleOverlaps = () => {
        const items: Array<{ rt: Runtime; x: number; y: number; w: number; h: number }> = [];
        for (const rt of runtimes.values()) {
          const lay = rt.character.getThoughtLayout();
          if (lay) items.push({ rt, ...lay });
        }
        if (items.length < 2) {
          for (const it of items) it.rt.character.setThoughtLift(0);
          return;
        }
        items.sort((a, b) => (b.y + b.h) - (a.y + a.h) || a.x - b.x);
        const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
        const pad = 2;
        for (const it of items) {
          let y = it.y;
          let moved = true, guard = 0;
          while (moved && guard++ < 12) {
            moved = false;
            for (const p of placed) {
              const overlapX = it.x < p.x + p.w + pad && it.x + it.w + pad > p.x;
              const overlapY = y < p.y + p.h + pad && y + it.h + pad > p.y;
              if (overlapX && overlapY) { y = p.y - it.h - pad; moved = true; }
            }
          }
          placed.push({ x: it.x, y, w: it.w, h: it.h });
          it.rt.character.setThoughtLift(it.y - y);
        }
      };

      const onTick = (ticker: Ticker) => {
        const dt = ticker.deltaMS / 1000;
        camera.update(dt);
        // Thought clouds counter-scale against the camera so their text never
        // renders below 1:1 screen size when the window/world shrinks.
        const zoom = world.scale.x;
        for (const rt of runtimes.values()) {
          rt.character.setBubbleZoom(zoom);
          rt.character.update(dt);
          rt.screen?.update(dt);
        }
        askPulse += dt;
        if (askCount > 0) drawAskBoard(askPulse);
        resolveBubbleOverlaps();
        for (let i = envelopes.length - 1; i >= 0; i--) {
          if (envelopes[i].update(dt)) {
            envelopes[i].destroy();
            envelopes.splice(i, 1);
          }
        }
      };
      app.ticker.add(onTick);
      // Cap the frame rate (FLOOR_MAX_FPS, floorPause.ts). Every animation here
      // is authored in seconds against ticker.deltaMS, so the cap changes how
      // smooth motion is, never how fast anything happens.
      app.ticker.maxFPS = FLOOR_MAX_FPS;
      // init() is async: the floor may already be behind a fullscreen terminal
      // or in a hidden window by the time we get here, and app.init() starts the
      // ticker itself (and attaching the canvas puts Pixi's event listener on
      // Ticker.system). Apply the pause to both.
      applyFloorPause([app.ticker, Ticker.system], pausedRef.current);
      drawSettledWhilePaused(app.ticker, camera, pausedRef.current);

      const resize = new ResizeObserver((entries) => {
        for (const e of entries) {
          const { width, height } = e.contentRect;
          if (width === 0 || height === 0) continue;
          app.renderer?.resize(width, height);
          camera.setViewSize(width, height);
          // A resize clears the canvas; a paused floor would stay blank, or show the camera half way to its new fit.
          drawSettledWhilePaused(app.ticker, camera, pausedRef.current);
        }
      });
      resize.observe(host);
      (app as any).__resize = resize;
      // The floor is up: give the next crowded start-up a full budget again.
      initRetriesRef.current = 0;
    };

    init().catch((err) => {
      if (mountIdRef.current !== mountId) return;
      const plan = planInitFailure(err, initRetriesRef.current);

      // Pixi could not get a context — usually the GPU process restarting under
      // us — and reports that as "this browser does not support WebGL". Retry
      // through the same rebuild path an eviction uses; the half-built app is
      // torn down by this effect's cleanup when the generation bump re-runs it.
      if (plan.action === 'retry') {
        initRetriesRef.current = plan.attempt;
        console.warn(`[OfficeFloor] could not get a WebGL context (the GPU process may be restarting) — retrying, attempt ${plan.attempt}/${DEFAULT_MAX_INIT_RETRIES}`);
        setTimeout(() => {
          if (mountIdRef.current === mountId) setGlGeneration((n) => n + 1);
        }, plan.delayMs);
        return;
      }

      // Out of budget. The stack would say "does not support WebGL", which is
      // both untrue and unactionable; say what actually helps instead.
      if (plan.action === 'give-up') {
        console.error(`[OfficeFloor] still no WebGL context after ${DEFAULT_MAX_INIT_RETRIES} retries:`, err);
        host.appendChild(floorNote(
          'The office floor could not get a GPU context.\n\n' +
          'The GPU may still be restarting, or too many terminals are\n' +
          'using it at once. Close a few agent terminals, or restart\n' +
          'the app, to bring the floor back.'));
        return;
      }

      console.error('[OfficeFloor] init failed:', err);
      host.appendChild(floorNote(
        'OfficeFloor failed to start:\n' + (err?.stack || err?.message || String(err))));
    });

    return () => {
      mountIdRef.current++;
      const a = appRef.current;
      if (a) {
        (a as any).__glRecovery?.();
        (a as any).__resize?.disconnect?.();
        try { (a as any).__unsub?.(); } catch { /* noop */ }
        try { (a as any).__offMessage?.(); } catch { /* noop */ }
        try { clearInterval((a as any).__taskBoardPoll); } catch { /* noop */ }
        try { (a as any).__unsubAvatars?.(); } catch { /* noop */ }
        safeDestroy(a);
      }
      appRef.current = null;
      taskBoardPollRef.current = null;
      // Ticker.system is Pixi's, shared by the whole page: never leave it stopped
      // for the next scene (a rebuild). The next init() stops it
      // again if the floor is still paused.
      try { Ticker.system.start(); } catch { /* noop */ }
      while (host.firstChild) host.removeChild(host.firstChild);
    };
  }, [glGeneration, i18n.language]);

  return (
    <FloorEdge fill={hex(colors.ink[900])}>
      {(inner) => {
        const r = fitRect(inner.w, inner.h, OFFICE_FLOOR.w, OFFICE_FLOOR.h);
        return <div ref={hostRef} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, overflow: 'hidden', imageRendering: 'pixelated' }} />;
      }}
    </FloorEdge>
  );
}

/** A message where the floor should be — the only thing the user sees when the
 *  scene cannot run, so all three failure paths share one look. */
function floorNote(text: string): HTMLDivElement {
  const note = document.createElement('div');
  note.style.cssText =
    'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;' +
    'padding:24px;color:#ffd0b5;font-family:monospace;font-size:13px;text-align:center;white-space:pre-wrap;';
  note.textContent = text;
  return note;
}
function hex(n: number): string { return '#' + n.toString(16).padStart(6, '0'); }
function safeDestroy(app: Application) {
  try { app.ticker?.stop(); } catch { /* noop */ }
  try { app.destroy(true, { children: true }); } catch { /* noop */ }
}
