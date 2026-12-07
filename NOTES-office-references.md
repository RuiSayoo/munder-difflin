# The Office references left in place

The studio reskin (branch `studio-reskin`) replaced the office **floor and its cast** with the
three-storey creator studio and the eight-member team. By design it did **not** rename the app or
rewrite any other reference to *The Office*. This file lists what is left, grouped by kind, so a
later task can take them on deliberately. Counts were taken with `git grep -i` over
`munder|dunder|mifflin|difflin|michael|dwight|jim|pam|scranton|the office|…the cast names…` when
the reskin landed. They are rough, because some cast names (Andy, Kelly, Ryan, …) are common words.

## 1. Branding and persisted identifiers (renaming these breaks installs)

| What | Where |
|---|---|
| App name, `productName: Munder Difflin`, `appId: in.munderdiffl.app` | `package.json` (`"name": "munder-difflin"`), `electron-builder.yml` |
| The `munderdifflin://` deep-link scheme (shareable hires) | `electron-builder.yml`, `src/main/index.ts` |
| Update checks against the upstream GitHub repo (`REPO`) | `src/shared/updateState.ts`, used by `src/main/updater.ts`. Point it at your fork before you ship builds. |
| Website domain `munderdiffl.in` | README, `docs/` |
| localStorage keys `cth.*`, roster file `roster.json`, hive home layout | `src/renderer/src/store/store.ts`, `store/rosterSource.ts`, `src/main/` |
| Code identifiers: the `scene/office/` folder, `OfficeFloor`, `OFFICE_CAST`, `OFFICE_THEME`, `OfficeCharacterName`, i18n namespace `office.*` | renderer. Kept so the diff stays a reskin. |
| Pre-studio character ids (`michael`, `jim`, … `meredith`) in saved agents | Read through `LEGACY_ALIASES` in `scene/office/castRoster.ts` and never rewritten. `CAST_RECIPES` in `portraitArt.ts` keeps their procedural busts for the logo and website tools. |

## 2. The orchestrator's name: "Michael"

- Default god name `DEFAULT_GOD_NAME = 'Michael'`: `src/shared/godIdentity.ts`. The user can rename the
  god, and the locales use `{{godName}}`, so changing the default is a one-line change.
- The god's sprite is now the studio **manager** (Mona's variant). Its *display name* still
  defaults to Michael. That mismatch is expected until the default is changed.
- Realtime voice agent persona `name: 'Michael'`: `src/renderer/src/realtime/session.ts`, plus
  `RealtimeMichaelToggle.tsx` and comments across `src/renderer/src/realtime/` and
  `src/main/realtime*.ts`.
- Comments saying `("Michael")` in config types: `src/main/config.ts`, `src/preload/index.ts`,
  `src/renderer/src/store/config.ts`, `src/shared/agentProvider.ts`.

## 3. UI copy (11 locales, `src/renderer/src/i18n/locales/*.json`, about 130 lines)

- `avatars.picker.cast` = "Munder Difflin" (the picker's group label above the eight team tiles).
- Product name in onboarding and settings copy ("Munder Difflin turns the CLI agent…", "run Munder
  Difflin on open models", …).
- "the office" wording in the Slack setup guides (`settings…slack.polling/socket/webhook`) and
  elsewhere.
- The Add Agent modal's default agent **name** is still `'Jim'`
  (`src/renderer/src/components/AddAgentModal.tsx`). Its default **character** is now `scout`, and
  `jim` aliases to scout, so the two agree on the floor.
- God description "Runs the office, sorts requests…": `src/renderer/src/hooks/useHive.ts`.

## 4. Agent prompts and skills

- Orchestrator protocol "You run the office; you do not do the work yourself" and related lines:
  `src/main/hive.ts` (around lines 2585 and 2691).
- Bundled skills and helpers mentioning the office or Munder Difflin: `resources/skills/*/SKILL.md`,
  `resources/md-secret.cjs`, `resources/md-slack-reply.cjs`.
- Docs that agents read: `HIVE.md`, `SPEC.md`, `hive/docs/integration-templates.md`.

## 5. Floor flavour that is still Office-themed

- Coffee-bar chat lines: `src/renderer/src/scene/office/cafeteriaLines.ts` (Office one-liners and
  "that's what she said" exchanges, keyed by the pre-studio cast). The studio's standing chats
  still use them. Every studio member falls back to the generic pool.
- `RoleGlyph.tsx`: the pre-studio part of `ROLE_BY_CHARACTER` and comments that name the old
  cast ("Pam's character → role table").
- Window-level Halloween season (`design/season.ts`, `HalloweenLayer`, `components/season/*`):
  UI chrome, not part of the floor, left as it was. Only the floor's seasonal props and the
  cast costumes were retired.

## 6. Code comments (about 300 lines across `src/`)

Comments mention Michael, Dwight, Pam, "the office" and Munder Difflin throughout `src/main`,
`src/shared`, `src/renderer/src/components`, `src/renderer/src/hooks` and `src/renderer/src/realtime`.
They are history and explanation, and none of them affects behaviour.

## 7. Docs, website, blog and marketing

- Repository docs: `README.md` (title, Pro edition, parody disclaimer), `CONTRIBUTING.md`,
  `CONTRIBUTORS.md`, `CHANGELOG.md`, `RELEASE.md`, `DESIGN.md`, `SECURITY.md`, `TELEMETRY.md`,
  `MEMORY_GRAPH_SPEC.md`, `build/SIGNING.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `seo/*.md`.
- Website `docs/` (GitHub Pages; about 900 files) and blog `blog/` (about 600 files), plus
  `landing-remotion/` and the website tools in `tools/` (`make-logo.cjs`, `make-ph-*.cjs`,
  `landing-story/`, `landing-halloween/`).
- **Licence follow-up:** the website and blog posts describe the old LimeZu tile map, for example
  `blog/src/posts/building-an-ai-office-floor.md`. Their **screenshots and recordings**
  (`docs/screenshots/`, `docs/media/`, `docs/pr-evidence/`, `docs/blog/`, `blog/src/assets/`)
  show the old floor, so they contain rendered LimeZu art. The reskin removed every LimeZu
  **file** from the tree and from the app. Replace or remove those images before you publish the
  website from this fork.
- `CHANGELOG.md` / `RELEASE.md` entries about the LimeZu licence (#210) are history and stay.

## 8. Tests

About 40 test files use Office names as **fixtures** (agent ids such as `'jim'`, names such as
`'Dwight'`), for example `test/pick-name.test.cjs`, `test/agent-token-cap.test.cjs`,
`test/hive-unknown-recipient.test.cjs` and `test/fixtures/bug-14.renderer.js` (characters
`pam`, `jim`, `kevin`, which now resolve through the legacy aliases). They test behaviour, not
the theme, and pass unchanged.
