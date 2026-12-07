# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev            # Electron app in dev mode (electron-vite)
npm run dev:demo       # dev mode + 8 scripted studio team members, no agent CLI launched (VITE_CTH_STUDIO_DEMO=1, MD_NO_GOD=1)
npm run typecheck      # tsc for main/preload (tsconfig.node.json) and renderer (tsconfig.web.json)
npm run test:focused   # node --test test/*.test.cjs
node --test test/studio-layout.test.cjs   # one test file
npm run build          # electron-vite build -> out/ (gitignored)
npm run check:links    # release-link consistency (CI runs typecheck, check:links, build — not the tests)
```

- Tests are plain `node:test` `.cjs` files. They load TypeScript through `test/load-ts.cjs` (`ts.transpileModule`), which resolves only relative imports and `@shared/…`. It cannot resolve `@/…` or `import.meta.glob`. A module that a test must load has to stay "pure": relative imports only, no Pixi/DOM.
- The suite has ~99 failures that predate the studio reskin (upstream). Compare against that baseline instead of expecting all green.
- **Windows install:** `npm ci` (postinstall `electron-rebuild -f`) fails on this machine. VS 2022's ClangCL rejects Electron's `/LTCG:INCREMENTAL`, and node-pty's winpty breaks on the space in the path `ai station`. What works:
  1. `npm ci --ignore-scripts`
  2. `node node_modules/electron/install.js`
  3. in `node_modules/better-sqlite3`: `node ../prebuild-install/bin.js --runtime electron --target <electron version> --arch x64`
  4. `node tools/ensure-pty-perms.cjs && node tools/patch-node-pty-conpty.cjs`

  node-pty's bundled N-API prebuilds already work with Electron.

## Architecture

Electron 32 + React 18 + TypeScript + Pixi.js v8 + zustand + i18next (11 locales in `src/renderer/src/i18n/locales/`). This is a fork of HarnessMD/munder-difflin: a desktop harness that runs agent CLIs (Claude Code etc.) in PTYs and visualises them as characters on a pixel-art floor.

- `src/main/` — Electron main process.
  - PTYs (`pty.ts`, node-pty).
  - The **hive** (`hive.ts`): the multi-agent message router and registry, plus the god/orchestrator protocol prompts.
  - Hook server, Slack/integrations, config, updater (`REPO` lives in `src/shared/updateState.ts`).
  - `MD_NO_GOD=1` / `--no-god` (dev only) skips booting the orchestrator.
- `src/preload/` — the context-bridge API exposed as `window.cth`.
- `src/shared/` — code shared by main and renderer, imported as `@shared/…`.
- `src/renderer/src/` — the UI.
  - `store/store.ts`: one zustand store, with `Agent` records. Agents persist to localStorage and to `<harnessHome>/roster.json` via `slimAgents`.
  - `hooks/useHive.ts`: god bootstrap and hive sync.
  - `components/`: Command Center, kanban, IDE, terminals, and so on.
  - `DESIGN.md` is the UI design system. Build new UI from the tokens in `design/tokens.ts`.

The terminal plane, the hive/event plane, the Command Center and the IDE are independent of the floor. The floor only *reads* store state.

### The studio floor (`src/renderer/src/scene/office/`)

A side-view, three-storey dollhouse ("Research & Scripts" / "Production" / "Ship & Stats") joined by an elevator.

- **Procedural, data-driven art.** There are no tilesets or maps.
  - `studio/layout.ts` (pure) is the single source of truth: floors, rooms, props, stations, errand and chat spots, elevator, anchors. Rearranging the studio means editing this file.
  - Props are painted by `studio/propArt.ts` using only `studio/palette.ts` keys (23 colours). `test/studio-layout.test.cjs` fails on raw hex outside `palette.ts`.
  - Props are rasterised once to cached `Texture`s (`studio/props.ts`).
  - Rules: 16 px grid, integer zoom (`Camera.ts`), nearest-neighbour, no gradients or anti-aliasing.
- **`OfficeFloor.tsx`** is the scene director. Per tick, per agent, the priority is:
  1. a play-once lock (power move / getting up);
  2. a route in progress (`studio/route.ts` legs; `studio/Elevator.ts` + pure `elevatorCore.ts`);
  3. the pose wanted by the agent's state;
  4. the idle director (errands, strolls, chats).

  It also handles seating (role station, then hot desk, then overflow), task-board choreography from `window.cth.hiveTasks()`, envelopes, and the capped ticker / pause / GL-loss recovery (`floorPause.ts`, `glRecovery.ts`). Keep those perf guards.
- **State → animation** is one table in `stateAnim.ts` (pure): `STATUS_POSE` covers every `StatusKind` (defined in `components/PixelBadge.tsx`). A crashed `exit.verdict` means fainted. `test/state-anim.test.cjs` enforces full coverage.
- **Characters** are the CraftPix "Free Tiny Schoolgirl" sheets, recoloured per role.
  - `sprites/craftpixAssets.ts` holds the only `import.meta.glob`.
  - `sheetMath.ts` covers frames, anchors and the portrait crop.
  - `paletteSwap.ts` and `variants.ts` swap hair and uniform only.
  - `girlFrames.ts` builds the cached textures; `SideSprite.ts` plays them.
  - The sheets are named Hurt/Dead; "pain" is a composite.
  - With the pack missing, the app shows placeholder silhouettes and logs one warning.
- **Cast:**
  - `castRoster.ts` has no Pixi, so modals and the store can import it. It defines the 8 team ids (`manager` = god, `scout`, `writer`, `swapper`, `editor`, `compliance`, `publisher`, `analyst`), `LEGACY_ALIASES` that read old Office names (`jim`, `michael`, …) as team members at draw time (stored data is never rewritten), and `PORTRAIT_W/H`.
  - `cast.ts` maps character to frames. Custom avatars and presets (`custom:<id>`, `preset:<n>`) are hash-picked recolours.
  - `portraitArt.ts` only paints UI busts for custom/preset avatars. Team portraits crop the idle frame (`SpritePortrait.tsx`).
- **Demo mode:**
  - `store/studioDemo.ts` and the pure `store/studioDemoScript.ts`.
  - Demo agents carry `demo: true`. They are never persisted and are skipped by the old `mockEvents.ts` loop.
  - Gated on `import.meta.env.DEV`.

## Hard rules

- **Sprite licence:** the CraftPix pack lives only in the gitignored `src/renderer/src/assets/vendor/craftpix-schoolgirls/`.
  - Never commit, copy, trace or redraw those PNG/PSD files.
  - Never commit screenshots that contain the sprites. Local previews go to `out/` (`tools/studio-preview.cjs`, `tools/sprite-contact-sheet.cjs`).
  - `test/vendor-assets-ignored.test.cjs` guards this.
- No LimeZu art (the old tilesets and `.tmj` maps) may return. Website/blog screenshots under `docs/` and `blog/` still show the old floor; see `NOTES-office-references.md`.
- Don't rename the app or rewrite The Office references (UI copy, prompts, docs, god name "Michael") unless asked. They are inventoried in `NOTES-office-references.md`.
- Keep `LICENSE` (MIT, original copyright) unchanged. Asset licensing is in `LICENSE-ASSETS` and `src/renderer/src/assets/ATTRIBUTION.md`.
- Working files are CRLF (`core.autocrlf=true`). Scripted string replacements must normalise `\r\n` first.
- New user-facing strings need keys in all 11 locale files (tests check array shapes and `{{godName}}` usage).
