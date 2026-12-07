# Asset attribution

## The studio floor: original, procedural

The studio floor (the three-storey building, its rooms and every prop on it) is drawn in code.
There is no tileset and no map file. The layout is data in
[`scene/office/studio/layout.ts`](../scene/office/studio/layout.ts), the 23-colour palette is in
[`studio/palette.ts`](../scene/office/studio/palette.ts), and each prop is painted pixel by pixel
in [`studio/propArt.ts`](../scene/office/studio/propArt.ts). Desk screens, the elevator, the
effects, the envelopes and the boards are drawn the same way. All of this is original work,
covered by the MIT License like the rest of the source.

The procedural busts that custom avatars and presets show in the UI
([`scene/office/portraitArt.ts`](../scene/office/portraitArt.ts)) are original work too, under the
same licence.

## Characters: CraftPix "Free Tiny Schoolgirl" (credited, not redistributed)

The characters on the floor and the team members' portraits are drawn with the
**Free Tiny Schoolgirl Pixel Art Sprite Pack** by **CraftPix** (<https://craftpix.net>), under the
CraftPix licence (<https://craftpix.net/file-licenses/>). That licence allows commercial use and
does not allow redistributing the files. So:

- **The sprite files are not in this repository.** Each developer downloads the pack from
  CraftPix and unzips it into `src/renderer/src/assets/vendor/craftpix-schoolgirls/`, a folder
  listed in `.gitignore` (see the README, *Sprite pack*). A test
  (`test/vendor-assets-ignored.test.cjs`) fails if anything in that folder is ever tracked.
- The app recolours the sheets at load time (palette swaps of hair and uniform,
  `scene/office/sprites/`). Nothing derived from them is written to disk or committed.
- Without the pack the app still builds and runs: every character is a simple placeholder
  silhouette, and the console logs one warning saying where to put the pack.

Credit: character sprites by CraftPix — <https://craftpix.net>.

## History

Until the studio reskin this directory held the LimeZu *Modern Interiors* tilesets and two Tiled
maps built on them. That art was licensed to the original authors only. It was removed from the
tree in the studio reskin, along with the map generator that wrote the maps. Older commits still
contain those files. They are not part of anything built from this tree.
