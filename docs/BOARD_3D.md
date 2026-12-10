# The 3D board

The game board is a real-time 3D Roman island (decision H-43). It replaces the SVG map wherever WebGL2 works, and draws exactly the same game state: no rule, ownership, territory or connection changed.

## Where it lives

| File                           | What it does                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/client/board3d/Board.tsx` | The component every screen uses. It shows the SVG map (with a "Preparing the 3D island" note) while the 3D board loads, fades the 3D board in once everything is ready, rebuilds it one tier lower after a failure, and falls back to the SVG map only if the low tier fails too. `?board=2d` / `?board=3d` switches (remembered per browser). |
| `Board3D.tsx`                  | Scene, camera (oblique 40°, pan and zoom, no rotation, fit to the visible area beside the HUD), tile picking, keyboard controls, overlays.                                                                                                                                                                                                     |
| `terrain.ts`                   | Island height field, tile tops, cliffs, coast and shallows.                                                                                                                                                                                                                                                                                    |
| `scenery.ts`                   | Procedural buildings by facility (villas, temples, towers, amphitheatre, aqueduct, vineyards, fortress Home Bases, triumphal-arch Gates, the CORE rotunda and its bridges) and trees, merged per material.                                                                                                                                     |
| `materials.ts`                 | PBR materials from the textures in `public/textures/3d/`; ground blend shader; animated sea.                                                                                                                                                                                                                                                   |
| `banner.ts`, `medallion.ts`    | Zodiac banners (waving cloth) and bronze medallion numbers, Gate ribbons and order pins.                                                                                                                                                                                                                                                       |
| `Board3DLab.tsx`               | Dev-only page at `/board3d`.                                                                                                                                                                                                                                                                                                                   |

## Loading (I-58)

The board stays invisible, with the SVG map working underneath, until all of these are true:

1. the 3D code chunk has loaded;
2. the sky has loaded (high tier);
3. every texture has loaded, or failed (a failed file leaves the plain material colour);
4. every shader has compiled (`compileAsync`, in parallel where the browser supports it);
5. two frames have been drawn.

Then the island fades in at once, complete. Nothing pops in afterwards.

The island's geometry (tile tops, outlines, cliffs, shallows, scenery) is built once per island and cached outside React. React suspends while the sky loads, which used to rebuild that geometry several times.

Progress is recorded as `performance` marks (`board3d:scene`, `:textures`, `:compiled`, `:ready`) and `board3d:build:*` measures.

| Measured on a production build (`.qa/load3d.mjs`) | Before       | After                                                                                           |
| ------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------- |
| Desktop, GPU, first visit                         | 11–13 s      | about 9 s, of which 4.5 s is non-blocking shader compilation (cached by Chrome on later visits) |
| Phone emulation (4× slower CPU, 12 Mbit/s)        | 15 s, 3.4 MB | about 10 s, 1.2 MB                                                                              |

## Quality tiers (I-58)

|                         | high                                 | medium                                                 | low                                    |
| ----------------------- | ------------------------------------ | ------------------------------------------------------ | -------------------------------------- |
| Who                     | Desktops and laptops with a GPU      | Phones, tablets, devices reporting ≤ 4 GB or ≤ 4 cores | Software rendering, or after a failure |
| Textures                | 1024 px, colour + normal + roughness | 512 px, colour + normal                                | 512 px, colour only                    |
| GPU memory for textures | about 220 MB                         | about 40 MB                                            | about 20 MB                            |
| Sky and lighting        | Photographed HDR sky                 | Generated light panels, painted sky                    | Lights only, painted sky               |
| Shadows                 | 2048 px, soft                        | 1024 px, soft                                          | none                                   |
| Pixel ratio             | up to 2                              | up to 1.5                                              | 1                                      |
| Frame rate              | every display frame                  | 30 fps while idle, full rate while panning             | same as medium                         |

- The pixel ratio also drops a step at a time if the frame rate falls (`PerformanceMonitor`).
- If the GPU drops the WebGL context, or the board throws while rendering, the board is rebuilt one tier lower, and that tier is remembered for the browser.
- `?quality=high|medium|low` forces a tier; `?quality=auto` returns to detection.

Every tier draws the same island, buildings, banners, numbers and overlays.

## Camera stability (I-58)

- The camera eases to a new fit or centre over a few frames instead of snapping. This covers the HUD changing size, a panel docking, a window resize and a phone's address bar.
- Changes in the HUD insets under 24 px are ignored.
- Materials that depend on players' colours or the highlight tone are rebuilt only when those change, not on every server message, and old ones are disposed.

## Layers

Terrain → sea → scenery → banners (the CORE holder's tall standard included, H-45) → medallions and labels → overlays (selection, reach, arrows, Gate marks, the CORE Hold ring). Labels and overlays are drawn without depth testing, so scenery never hides game information.

## Limits

- The reference image is a painted render; the browser board approximates it in real time.
- The 3D code is a separate chunk (about 280 KB gzipped) loaded only when a board is shown.
- Tested in desktop Chrome (GPU and emulated phone), not yet on physical phones or in Safari.
