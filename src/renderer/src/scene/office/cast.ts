// The studio cast: roster metadata + side-view sprite frames.
//
// On the floor every character is one of the three CraftPix schoolgirls in a
// palette variant (sprites/variants.ts). A studio role ('scout', 'editor', …)
// wears its own variant, and so does a name from before the studio ('dwight'),
// as the member castRoster's LEGACY_ALIASES says it stands for. Anything else (a
// custom avatar, a preset) is a recolour of a base girl picked by a hash of its
// name, with the recipe's hair colour and main clothing colour (customVariant).
// Portraits: SpritePortrait crops a team member's idle frame (GirlFrames.portrait)
// and paints the procedural bust (paintCastPortrait) for everyone else.

import { rgbToHex } from '@shared/avatars';
import { paintPortrait, resolveRecipe } from './portraitArt';
import { framesForVariant, type GirlFrames } from './sprites/girlFrames';
import { ROLE_VARIANTS, customVariant, type TeamId, type VariantSpec } from './sprites/variants';

import {
  OFFICE_CAST,
  CAST_BY_NAME,
  DEFAULT_CHARACTER,
  castMemberFor,
  hexToNumber,
  teamMemberOf,
  type OfficeCharacterName,
  type CastMember
} from './castRoster';

// Re-exported so scene code keeps a single import site for roster + frames.
export { OFFICE_CAST, CAST_BY_NAME, DEFAULT_CHARACTER, castMemberFor, hexToNumber };
export type { OfficeCharacterName, CastMember };

/** The studio role a character name stands for (a team id, or a pre-studio
 *  name through its alias), or null when it has none. */
export function roleOfCharacter(name: string): TeamId | null {
  return teamMemberOf(name);
}

/** The palette variant a character wears on the floor. */
export function variantForCharacter(name: string): VariantSpec {
  const role = roleOfCharacter(name);
  if (role) return ROLE_VARIANTS[role];
  const recipe = resolveRecipe(name);
  return customVariant(name, rgbToHex(recipe.hairc), rgbToHex(recipe.c1));
}

/** Side-view frames for a character (cached per variant; never rejects: a
 *  missing sprite pack gives placeholder silhouettes). */
export function getCastFrames(name: OfficeCharacterName | string): Promise<GirlFrames> {
  return framesForVariant(variantForCharacter(name));
}

/**
 * Paint a character's static portrait for cards / the picker (delegates to the
 * custom procedural composer in portraitArt.ts).
 */
export async function paintCastPortrait(
  ctx: CanvasRenderingContext2D,
  name: OfficeCharacterName,
  scale = 2,
): Promise<void> {
  paintPortrait(ctx, name, scale);
}
