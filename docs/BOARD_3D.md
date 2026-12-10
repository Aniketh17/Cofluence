# The 3D board

The game board is a real-time 3D Roman island (decision H-43). It replaces the SVG map wherever WebGL2 works, and draws exactly the same game state: no rule, ownership, territory or connection changed.

## Where it lives

| File                           | What it does                                                                                                                                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/client/board3d/Board.tsx` | The component every screen uses. It shows the SVG map while the 3D board loads, fades the 3D board in once its first frame is drawn, and falls back to the SVG map if WebGL is missing or the 3D board fails. `?board=2d` / `?board=3d` switches (remembered per browser). |
| `Board3D.tsx`                  | Scene, camera (oblique 40°, pan and zoom, no rotation, fit to the visible area beside the HUD), tile picking, keyboard controls, overlays.                                                                                                                                 |
| `terrain.ts`                   | Island height field, tile tops, cliffs, coast and shallows.                                                                                                                                                                                                                |
| `scenery.ts`                   | Procedural buildings by facility (villas, temples, towers, amphitheatre, aqueduct, vineyards, fortress Home Bases, triumphal-arch Gates, the CORE rotunda and its bridges) and trees, merged per material.                                                                 |
| `materials.ts`                 | PBR materials from the textures in `public/textures/3d/`; ground blend shader; animated sea.                                                                                                                                                                               |
| `banner.ts`, `medallion.ts`    | Zodiac banners (waving cloth) and bronze medallion numbers, Gate ribbons and order pins.                                                                                                                                                                                   |
| `Board3DLab.tsx`               | Dev-only page at `/board3d`.                                                                                                                                                                                                                                               |

## Layers

Terrain → sea → scenery → banners → medallions and labels → overlays (selection, reach, arrows, Gate marks). Labels and overlays are drawn without depth testing, so scenery never hides game information.

## Limits

- The reference image is a painted render; the browser board approximates it in real time.
- The 3D code is a separate chunk (about 280 KB gzipped) loaded only when a board is shown.
- Tested in desktop Chrome and in phone emulation, not yet on physical phones.
