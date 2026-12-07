// The floor's contract: what the scene reads about the studio, kept as data so
// OfficeFloor.tsx stays generic. Three parts:
//   layout  – floors, rooms, props, stations, errands, elevator, anchors (studio/layout.ts)
//   palette – the canvas clear colour and the task-note colours (studio/palette.ts)
//   cast    – who wears which sprite frames (cast.ts)
// There is one studio: the default one. Nothing here is a tile map: the art is
// procedural (studio/propArt.ts) and the characters are side-view sprites.

import { colors } from '@/design/tokens';
import * as STUDIO_LAYOUT from './studio/layout';
import { NOTE_KEYS, STUDIO_PALETTE } from './studio/palette';
import type { GirlFrames } from './sprites/girlFrames';
import type { TeamId } from './sprites/variants';
import {
  CAST_BY_NAME,
  DEFAULT_CHARACTER,
  getCastFrames,
  roleOfCharacter,
  type CastMember,
} from './cast';
import { OFFICE_FLOOR } from './framing';

export type StudioLayout = typeof STUDIO_LAYOUT;

/** `background` is the canvas clear colour; `noteColors` the kanban note
 *  colours keyed by task status. */
export interface PaletteConfig {
  background: number;
  noteColors: Record<string, number>;
}

/** Per-theme cast loader: the indirection point for a different roster. */
export interface ThemeCast {
  byName: Record<string, CastMember>;
  getFrames: (name: string) => Promise<GirlFrames>;
  /** The studio role whose station a character takes, or null (hot desk). */
  roleOf: (name: string) => TeamId | null;
  defaultCharacter: string;
}

export interface ThemeConfig {
  layout: StudioLayout;
  palette: PaletteConfig;
  cast: ThemeCast;
  /** The part of the world shown inside the shared edge (FloorEdge.tsx), in world px:
   *  the camera fits it and the canvas is its shape. */
  art: Readonly<{ x: number; y: number; w: number; h: number }>;
}

/** The studio. */
export const OFFICE_THEME: ThemeConfig = {
  layout: STUDIO_LAYOUT,
  art: OFFICE_FLOOR,
  palette: {
    background: colors.ink[900],
    noteColors: Object.fromEntries(
      Object.entries(NOTE_KEYS).map(([status, key]) => [status, STUDIO_PALETTE[key]]),
    ),
  },
  cast: {
    byName: CAST_BY_NAME as Record<string, CastMember>,
    getFrames: (name: string) => getCastFrames(name),
    roleOf: roleOfCharacter,
    defaultCharacter: DEFAULT_CHARACTER,
  },
};
