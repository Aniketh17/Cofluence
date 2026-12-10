# Textures

Every texture here is free to use, and all of them are served by the game itself. Nothing is loaded from a third-party server.

## Photo textures (CC0, Poly Haven, https://polyhaven.com)

Downloaded at 1k, cropped, tinted and re-encoded to WebP for the board.

| File           | Poly Haven asset                        | Used for                          |
| -------------- | --------------------------------------- | --------------------------------- |
| grass.webp     | aerial_grass_rock                       | open ground                       |
| meadow.webp    | leafy_grass                             | groves and meadows                |
| cliff.webp     | cliff_side                              | island cliffs, rocks              |
| shore.webp     | coast_sand_rocks_02                     | coastal tiles                     |
| marble.webp    | marble_01                               | Gates, the CORE, bridges, columns |
| stonewall.webp | white_sandstone_bricks                  | walls, keeps, arches              |
| roof.webp      | clay_roof_tiles_02                      | terracotta roofs                  |
| linen.webp     | rough_linen                             | flag cloth                        |
| limestone.webp | aerial_beach_01 (bleached and softened) | panels, buttons, the HUD          |

CC0 needs no attribution; it is given here anyway.

## Baked in-house

Made for this project from SVG noise filters (feTurbulence with diffuse and specular lighting), rendered in a browser and saved as WebP. The scripts are kept with the local QA tools (`.qa/tex-*.mjs`, not committed).

| File                                                | What it is                                                                                                                       |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| water.webp, water-glint.webp                        | the sea and its moving highlights                                                                                                |
| sky.webp                                            | sunlit sky with cumulus                                                                                                          |
| linen-shade.webp, stone-shade.webp, rock-shade.webp | black-with-alpha shade maps laid over a colour, so a flag or seat colour keeps its exact hue and still looks like cloth or stone |

## 3D board (`3d/`)

Poly Haven 1k CC0 maps, each set as `_diff`, `_nor` and `_rough` WebP: grass (leafy_grass), field (aerial_grass_rock), foliage (forest_leaves_02), cliff (cliff_side), rock (rocky_terrain_02), marble (marble_01), sandstone (white_sandstone_bricks), plaster (plastered_wall), blocks (large_sandstone_blocks), roof (clay_roof_tiles_02), paving (stone_pavers), sand (coast_sand_01), bark (bark_brown_02).

`sky.hdr` is Poly Haven's kloofendal_48d_partly_cloudy_puresky (1k, CC0). `water_nor.webp` is the three.js example water normal map (MIT).

`3d/512/` holds half-size copies of the same files for the medium and low quality tiers (made by `.qa/tex3d-half.mjs`).
