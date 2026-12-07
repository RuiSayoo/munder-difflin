// Base girls, their recolourable slots, and the palette variant of each team role.
//
// Pure data + small helpers (no DOM, no Pixi). Colours were read from the actual
// CraftPix sheets (every colour of every sheet, per girl) — see the plan for the
// measurement. A slot lists the base colours of one recolourable part, light →
// dark; a variant gives the same number of target colours for that slot.
//
// Rules the tests enforce:
// - a slot never contains a locked colour (outline, skin, eyes, glasses, the
//   white shirt, shoes, the phone);
// - every variant gives exactly as many colours as the slot it recolours;
// - the variants sharing a base girl differ clearly in hair colour.
//
// Shared colours are a property of the art, not a bug: girl 2 shades her hair
// AND her skirt with #14121d, and girl 3 uses #654956 for both the hair shadow
// and the cardigan. A per-colour swap moves such a pair together, so the
// variants below pick colours that work for both parts.

import { normHex, shadeRamp, type ColourMap } from './paletteSwap';

export type GirlId = 1 | 2 | 3;

export interface BaseGirl {
  id: GirlId;
  /** Folder name inside the pack. */
  folder: string;
  /** One-line description, for the contact sheet and docs. */
  look: string;
  /** Recolourable parts: base colours, light → dark. */
  slots: Readonly<Record<string, readonly string[]>>;
  /** Colours that must never be recoloured. */
  locked: readonly string[];
}

/** Locked on every girl: outlines, skin, eyes and blush, white shirt, shoes, the
 *  phone girl 1 holds and throws. */
const LOCKED_COMMON = [
  '#050403', '#060608', '#0e0c0c', // outlines
  '#fad6b8', '#eeb59c', '#ba756a', // skin, skin shade, mouth/shadow
  '#8aa1f6', '#1b2447', '#9a97b9', '#64364b', // eyes
  '#b25266', '#f6a2a8', '#e27285', // blush, eye shine
  '#ffffff', // shirt
  '#271f1b', // shoes
  '#73efe8', '#2d1b1e', '#4f342f', // phone screen and body
] as const;

export const BASE_GIRLS: Readonly<Record<GirlId, BaseGirl>> = {
  1: {
    id: 1,
    folder: 'Schoolgirl_1',
    look: 'blonde side ponytail, holds a phone (throws it on Attack)',
    slots: {
      hair: ['#f8c53a', '#e88a36', '#b05b2c'],
      hairTie: ['#42a459'],
      tie: ['#673931'],
      skirt: ['#242234', '#14121d'],
    },
    locked: [...LOCKED_COMMON],
  },
  2: {
    id: 2,
    folder: 'Schoolgirl_2',
    look: 'black hair with a side tail, red sailor bow',
    slots: {
      hair: ['#464762', '#33272a'],
      // #14121d is the darkest hair shade AND the skirt's shading.
      shade: ['#14121d'],
      // #673931 only shows in the Dead pose, under the bow.
      bow: ['#73172d', '#673931', '#3b1725'],
      skirt: ['#242234'],
    },
    locked: [...LOCKED_COMMON],
  },
  3: {
    id: 3,
    folder: 'Schoolgirl_3',
    look: 'mauve bob, round glasses, cardigan',
    slots: {
      hair: ['#886e6a'],
      // #654956 is the hair shadow AND the cardigan.
      cardigan: ['#654956'],
      skirt: ['#242234', '#14121d'],
    },
    // Her glasses reuse girl 1's hair yellows and a dark red frame: locked here.
    locked: [...LOCKED_COMMON, '#73172d', '#f8c53a', '#e88a36', '#fff089', '#612721'],
  },
};

export interface VariantSpec {
  base: GirlId;
  /** Slot name → target colours (same length and order as the base slot). */
  slots: Readonly<Record<string, readonly string[]>>;
}

/** The eight studio roles. The manager is the orchestrator ("god"). */
export const TEAM_IDS = [
  'manager', 'scout', 'writer', 'swapper', 'editor', 'compliance', 'publisher', 'analyst',
] as const;
export type TeamId = (typeof TEAM_IDS)[number];

/**
 * Base girl and recolour of each role. Hair is the main tell at 1× zoom:
 * black, blonde, mauve, pink, silver-lilac, auburn, teal-green, sky blue.
 */
export const ROLE_VARIANTS: Readonly<Record<TeamId, VariantSpec>> = {
  // Black hair kept; the red bow turns gold.
  manager: { base: 2, slots: { bow: ['#dcab3c', '#b0812a', '#7a5518'] } },
  // Blonde kept; hair tie and tie go teal.
  scout: { base: 1, slots: { hairTie: ['#4f9faf'], tie: ['#2f6b76'] } },
  // Mauve hair and cardigan kept; warm brown skirt.
  writer: { base: 3, slots: { skirt: ['#6b4a35', '#45301f'] } },
  // Pink hair, plum-red skirt, coral tie, mint hair tie.
  swapper: {
    base: 1,
    slots: {
      hair: ['#f7b2c4', '#e27a98', '#a84866'],
      hairTie: ['#5ca97a'],
      tie: ['#d96a62'],
      skirt: ['#7a2e3e', '#4e1a28'],
    },
  },
  // Silver-lilac hair, sky bow, plum skirt (the shared shade goes plum too).
  editor: {
    base: 2,
    slots: {
      hair: ['#cfc6ea', '#9486bd'],
      shade: ['#3a2547'],
      bow: ['#4f9faf', '#3a7f8c', '#2f6b76'],
      skirt: ['#5a3a66'],
    },
  },
  // Auburn hair, burgundy cardigan (and hair shadow).
  compliance: { base: 3, slots: { hair: ['#c4452f'], cardigan: ['#6e2630'] } },
  // Teal-green hair, deep teal skirt, pink tie and hair tie.
  publisher: {
    base: 1,
    slots: {
      hair: ['#8fdcc0', '#4fae94', '#2a6e62'],
      hairTie: ['#f2a7b8'],
      tie: ['#d9758f'],
      skirt: ['#2f5e66', '#1c3a40'],
    },
  },
  // Sky-blue hair, navy cardigan (and hair shadow).
  analyst: { base: 3, slots: { hair: ['#7fb8dc'], cardigan: ['#2e4a78'] } },
};

/** The colour map a variant applies to its base girl. Throws on an unknown
 *  slot or a length mismatch, so a typo fails at load, not as a wrong pixel. */
export function variantMap(spec: VariantSpec): ColourMap {
  const girl = BASE_GIRLS[spec.base];
  if (!girl) throw new Error(`unknown base girl ${spec.base}`);
  const map: Record<string, string> = {};
  for (const [slot, targets] of Object.entries(spec.slots)) {
    const sources = girl.slots[slot];
    if (!sources) throw new Error(`girl ${spec.base} has no slot "${slot}"`);
    if (sources.length !== targets.length) {
      throw new Error(`slot ${slot} of girl ${spec.base} takes ${sources.length} colours, got ${targets.length}`);
    }
    sources.forEach((src, i) => { map[normHex(src)] = normHex(targets[i]); });
  }
  return map;
}

/** Stable cache key for a variant (base + every mapping, sorted). */
export function variantKey(spec: VariantSpec): string {
  const map = variantMap(spec);
  const pairs = Object.keys(map).sort().map((k) => `${k.slice(1)}>${map[k].slice(1)}`);
  return `g${spec.base}|${pairs.join(',')}`;
}

/** The colour that best represents a variant's hair (its first hair target, or
 *  the base hair when the variant keeps it). Used by tests and the picker. */
export function hairColourOf(spec: VariantSpec): string {
  return normHex((spec.slots.hair ?? BASE_GIRLS[spec.base].slots.hair)[0]);
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Side-view look of a custom avatar or preset: a base girl picked by a stable
 * hash of `seed` (the avatar id), with the recipe's hair colour as a hair ramp
 * and its main clothing colour on the uniform (skirt, bow or cardigan).
 */
export function customVariant(seed: string, hairHex: string, clothHex: string): VariantSpec {
  const base = ((hashString(seed) % 3) + 1) as GirlId;
  const girl = BASE_GIRLS[base];
  const hair = shadeRamp(hairHex, girl.slots.hair.length);
  if (base === 1) {
    return { base, slots: { hair, skirt: shadeRamp(clothHex, 2), tie: [shadeRamp(clothHex, 3)[2]] } };
  }
  if (base === 2) {
    return { base, slots: { hair, bow: shadeRamp(clothHex, 3) } };
  }
  return { base, slots: { hair, cardigan: [shadeRamp(clothHex, 3)[1]] } };
}
