// The studio's one palette: 23 colours for every wall, prop and glow on the floor.
//
// Pure data. Props are painted by KEY (see propArt.ts), never by raw hex, so the
// whole studio can be recoloured here and a test can prove nothing strays from it.
// Where DESIGN.md already has the colour (design/tokens.ts) the value is the
// token's; the five marked "new" are the studio's own.

export const STUDIO_PALETTE = {
  // ink / greys
  ink900: 0x1a1320, // outlines
  ink700: 0x3d2e4a,
  ink500: 0x6b5878,
  ink300: 0xa899b5,
  // cream walls
  cream50: 0xfffdf5,
  cream100: 0xfff8e7, // walls
  cream200: 0xf4e9c7,
  cream300: 0xe8d9a0, // trim
  // warm wood
  woodLight: 0xe5c896,
  woodDark: 0xc9a66b, // also parcels
  wood: 0x8b6f47,
  woodDeep: 0x5e4a30, // new
  // soft pink
  pink: 0xf2a7b8, // new
  pinkDark: 0xd9758f, // new
  // teal
  skyLight: 0xcfe5e9, // screen glow
  sky: 0x4f9faf,
  teal: 0x2f6b76, // new
  // plants
  mint: 0x5ca97a,
  leaf: 0x3b7552, // new
  // glows and alerts
  lemon: 0xdcab3c, // ring light, lamps
  lemonLight: 0xf3e4bc, // glow fill
  coral: 0xd96a62, // alert "!", stamp, REC dot
  // glass
  glass: 0xbfe3f0, // new
} as const;

export type PaletteKey = keyof typeof STUDIO_PALETTE;

export const PALETTE_KEYS = Object.keys(STUDIO_PALETTE) as PaletteKey[];

/** `#rrggbb` of a palette key (canvas fillStyle). */
export function paletteCss(key: PaletteKey): string {
  return '#' + STUDIO_PALETTE[key].toString(16).padStart(6, '0');
}

/** Task-note colours on the boards, keyed by task status. Palette keys, so the
 *  boards stay inside the studio palette too. */
export const NOTE_KEYS: Readonly<Record<string, PaletteKey>> = {
  todo: 'lemonLight',
  doing: 'skyLight',
  blocked: 'pink',
  done: 'mint',
};
