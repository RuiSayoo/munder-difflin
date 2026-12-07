// The studio cast — ROSTER METADATA ONLY. No pixi, no canvas, no sprite art.
//
// WHY THIS FILE EXISTS, SEPARATE FROM cast.ts. The roster (names, display names,
// shirt colours, blurbs, the default character) is part of the AGENT MODEL: the
// store, useHive and the add/edit-agent modals all need it. `cast.ts` cannot
// serve them, because it imports `Texture` from pixi.js and the procedural
// portrait painter at module top level, so a single value import of OFFICE_CAST
// from a modal was enough to pull the entire sprite and WebGL stack into the
// startup graph.
//
// Splitting the data out costs nothing (it is plain objects). cast.ts
// re-exports everything here, so scene code that wants both the roster and the
// frames can keep importing from cast.ts alone.
//
// THREE KINDS OF CHARACTER. A `character` on an agent is one of:
//   - a built-in name ('manager', 'scout' … 'analyst'): the studio team below;
//   - a legacy name ('michael' … 'meredith'): a cast member from before the
//     studio, still found in saved configs and rosters. It is never rewritten;
//     it is read as the team member LEGACY_ALIASES points at;
//   - `custom:<id>`: a custom avatar kept in config.json and mirrored into
//     avatarRegistry.ts;
//   - `preset:<n>`: one of the generated presets (src/shared/avatars.ts).
// `castMemberFor` turns any of the three into the same CastMember shape the
// floor and the pickers already consume, so nothing downstream has to know
// which kind it holds.

import {
  type CustomAvatarId,
  type PresetAvatarId,
  CUSTOM_PREFIX,
  isCustomAvatarId,
  presetIndexOf,
  presetRecipe,
  rgbToHex
} from '@shared/avatars';
import { getCustomAvatar } from './avatarRegistry';

/** The studio team. Closed on purpose: sprites/variants.ts gives each one a
 *  palette variant, and test/cast-roster checks the two lists agree. */
export type BuiltinCharacterName =
  | 'manager' | 'scout' | 'writer' | 'swapper'
  | 'editor' | 'compliance' | 'publisher' | 'analyst';

/** The cast before the studio. Kept as a type because saved agents may still
 *  hold these names, and portraitArt's CAST_RECIPES (used by the logo and
 *  website tools) is keyed on it. */
export type LegacyCharacterName =
  | 'michael' | 'jim' | 'pam' | 'dwight' | 'kevin' | 'angela'
  | 'oscar' | 'stanley' | 'phyllis' | 'andy' | 'kelly' | 'ryan'
  | 'toby' | 'creed' | 'meredith';

/** Anything an agent's `character` field may hold. See the header. */
export type OfficeCharacterName = BuiltinCharacterName | LegacyCharacterName | CustomAvatarId | PresetAvatarId;

export interface CastMember {
  name: OfficeCharacterName;
  displayName: string;
  /** Signature accent color (hex) — used for the in-scene selection glow. */
  shirt: string;
  /** Blurb shown when this character is picked / has no description yet. */
  blurb: string;
}

/** Selectable roster, in display order (top floor to ground, the manager
 *  first). Built-ins only: custom avatars and presets are listed by the picker
 *  from their own sources. `shirt` is the member's accent token
 *  (design/tokens.ts colors.accent). */
export const OFFICE_CAST: CastMember[] = [
  { name: 'manager',    displayName: 'Mona',  shirt: '#dcab3c', blurb: 'Runs the studio, hands out the work' },
  { name: 'scout',      displayName: 'Skye',  shirt: '#4f9faf', blurb: 'Hunts trending products and hooks' },
  { name: 'writer',     displayName: 'Wren',  shirt: '#d99168', blurb: 'Turns finds into scripts and hooks' },
  { name: 'swapper',    displayName: 'Sasha', shirt: '#d96a62', blurb: 'On camera, films the product swaps' },
  { name: 'editor',     displayName: 'Edie',  shirt: '#9482d3', blurb: 'Cuts clips, captions and timing' },
  { name: 'compliance', displayName: 'Cora',  shirt: '#5ca97a', blurb: 'Checks claims against TikTok Shop policy' },
  { name: 'publisher',  displayName: 'Pia',   shirt: '#5ca97a', blurb: 'Schedules and posts the videos' },
  { name: 'analyst',    displayName: 'Ana',   shirt: '#4f9faf', blurb: 'Reads the numbers, reports back' },
];

export const CAST_BY_NAME: Record<BuiltinCharacterName, CastMember> =
  Object.fromEntries(OFFICE_CAST.map((c) => [c.name, c])) as Record<BuiltinCharacterName, CastMember>;

/** Who each pre-studio cast member is now, by the job they did. */
export const LEGACY_ALIASES: Readonly<Record<LegacyCharacterName, BuiltinCharacterName>> = {
  michael: 'manager',
  jim: 'scout',
  ryan: 'scout',
  pam: 'writer',
  andy: 'swapper',
  kelly: 'swapper',
  creed: 'editor',
  meredith: 'editor',
  dwight: 'compliance',
  angela: 'compliance',
  toby: 'compliance',
  stanley: 'publisher',
  phyllis: 'publisher',
  kevin: 'analyst',
  oscar: 'analyst',
};

/** Always a built-in: it is what an unknown or deleted character falls back to. */
export const DEFAULT_CHARACTER: BuiltinCharacterName = 'scout';

export function isBuiltinCharacter(name: string): name is BuiltinCharacterName {
  return Object.prototype.hasOwnProperty.call(CAST_BY_NAME, name);
}

export function isLegacyCharacter(name: string): name is LegacyCharacterName {
  return Object.prototype.hasOwnProperty.call(LEGACY_ALIASES, name);
}

/** The team member a built-in or legacy name stands for; null for a custom
 *  avatar, a preset or a name nothing can draw. Stored names are never
 *  rewritten: this is read-time only. */
export function teamMemberOf(name: string): BuiltinCharacterName | null {
  if (isBuiltinCharacter(name)) return name;
  if (isLegacyCharacter(name)) return LEGACY_ALIASES[name];
  return null;
}

/** The roster entry for any character the app can draw: a team member (or a
 *  legacy name, as the member it aliases), a custom avatar that is currently
 *  registered, or a preset. Undefined for a name nothing can draw (a deleted
 *  avatar, a typo), which callers treat as DEFAULT_CHARACTER. */
export function castMemberFor(name: string): CastMember | undefined {
  const member = teamMemberOf(name);
  if (member) return CAST_BY_NAME[member];
  if (isCustomAvatarId(name)) {
    const a = getCustomAvatar(name.slice(CUSTOM_PREFIX.length));
    return a ? { name, displayName: a.name, shirt: rgbToHex(a.recipe.c1), blurb: a.name } : undefined;
  }
  const p = presetIndexOf(name);
  if (p !== null) {
    return { name: name as PresetAvatarId, displayName: `Preset ${p + 1}`, shirt: rgbToHex(presetRecipe(p).c1), blurb: `Preset ${p + 1}` };
  }
  return undefined;
}

export function hexToNumber(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

/** Portrait box, in source pixels: every portrait canvas is this size. A team
 *  member's portrait is a crop of her idle frame (sprites/sheetMath.ts
 *  PORTRAIT_CROP_W/H, the same numbers); a custom avatar or preset paints its
 *  procedural bust (BUST_W × BUST_H) centred in it. Lives HERE rather than in
 *  the painters so a component can size its canvas without importing them. */
export const PORTRAIT_W = 24;
export const PORTRAIT_H = 28;
/** The procedural bust (portraitArt.ts) of custom avatars and presets. */
export const BUST_W = 18;
export const BUST_H = 28;
