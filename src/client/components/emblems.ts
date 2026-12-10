import type { EmblemId } from "../../domain/constants.ts";

/**
 * The twelve zodiac glyphs on a 24×24 grid, drawn as paths: never the Unicode zodiac characters,
 * which phones (iOS in particular) render as coloured emoji. `fill` is drawn solid (even-odd) and
 * `stroke` as lines, bold enough to read on a troop chip as well as on a flag or a Gate plaque.
 */
export const EMBLEMS: Record<EmblemId, { fill: string; stroke?: string }> = {
  // ♈ the ram's horns
  aries: {
    fill: "",
    stroke:
      "M12 21.5 V10 M12 10 C12 3.5 3.5 2 3.5 8 C3.5 10.6 6 11.6 7.6 10.2 M12 10 C12 3.5 20.5 2 20.5 8 C20.5 10.6 18 11.6 16.4 10.2",
  },
  // ♉ the bull's head and horns
  taurus: {
    fill: "",
    stroke: "M12 9.6 A5.6 5.6 0 1 1 11.99 9.6 Z M3.2 2.8 C4.4 8.6 8 9.6 12 9.6 C16 9.6 19.6 8.6 20.8 2.8",
  },
  // ♊ the twins
  gemini: {
    fill: "",
    stroke: "M4 3 Q12 6.4 20 3 M4 21 Q12 17.6 20 21 M8.8 4.9 V19.1 M15.2 4.9 V19.1",
  },
  // ♋ the crab's claws
  cancer: {
    fill: "M7.4 6.6 A2.7 2.7 0 1 1 7.39 6.6 Z M16.6 12.2 A2.7 2.7 0 1 1 16.59 12.2 Z",
    stroke: "M20.4 8.8 C17.6 4.2 9.4 3.4 7.4 6.6 M3.6 15.2 C6.4 19.8 14.6 20.6 16.6 17.4",
  },
  // ♌ the lion's mane and tail
  leo: {
    fill: "",
    stroke:
      "M7 13.2 A3.2 3.2 0 1 0 7.01 13.2 M10.2 16.4 C10.2 11.4 7.2 9.4 7.2 6.6 C7.2 3.6 9.6 2 12.4 2 C15.4 2 17.4 3.8 17.4 6.6 C17.4 10.4 13.6 13 13.6 17.2 C13.6 20.2 16 21.6 19.6 19.6",
  },
  // ♍ the maiden
  virgo: {
    fill: "",
    stroke:
      "M3 5.4 C4.6 4.8 5.6 5.8 5.6 7.6 V19 M5.6 8.6 C5.6 4.6 10 4.6 10 8.6 V19 M10 8.6 C10 4.6 14.4 4.6 14.4 8.6 V16.6 C14.4 19.4 15.6 20.6 17.4 20.6 M14.4 13 C16 10.4 21 10.6 20.4 14.6 C20 17.4 17.6 19.8 15.6 21.6",
  },
  // ♎ the scales
  libra: {
    fill: "",
    stroke:
      "M3 20 H21 M3 15.6 H8.2 C6.6 14.2 5.8 12.6 5.8 10.8 C5.8 7.4 8.6 4.8 12 4.8 C15.4 4.8 18.2 7.4 18.2 10.8 C18.2 12.6 17.4 14.2 15.8 15.6 H21",
  },
  // ♏ the scorpion's sting
  scorpio: {
    fill: "M17.6 17.2 L22 20 L17.6 22.8 Z",
    stroke:
      "M3 5.4 C4.6 4.8 5.6 5.8 5.6 7.6 V19 M5.6 8.6 C5.6 4.6 10 4.6 10 8.6 V19 M10 8.6 C10 4.6 14.4 4.6 14.4 8.6 V17 C14.4 19 15.4 20 17.4 20 H19.6",
  },
  // ♐ the archer's arrow
  sagittarius: {
    fill: "M21.4 2.6 L20.6 11 L13 3.4 Z",
    stroke: "M3.4 20.6 L18.8 5.2 M6.6 10.6 L13.4 17.4",
  },
  // ♑ the sea-goat
  capricorn: {
    fill: "",
    stroke:
      "M2.8 5.2 C4.4 4.6 5.6 5.6 5.6 7.4 V19.6 M5.6 8.4 C5.6 4.6 11 4.4 11 8.6 V15 C11 18.8 13 21 16 21 C18.8 21 20.6 19.2 20.6 16.8 C20.6 14.6 19 13 16.8 13 C14.2 13 12.6 15.6 11 18.6",
  },
  // ♒ the water-bearer's waves
  aquarius: {
    fill: "",
    stroke:
      "M2.6 10.4 L6.2 6.8 L9.4 10.4 L12.6 6.8 L15.8 10.4 L19 6.8 L21.4 9.4 M2.6 17.4 L6.2 13.8 L9.4 17.4 L12.6 13.8 L15.8 17.4 L19 13.8 L21.4 16.4",
  },
  // ♓ the two fish
  pisces: {
    fill: "",
    stroke: "M5 2.8 C9.4 6.6 9.4 17.4 5 21.2 M19 2.8 C14.6 6.6 14.6 17.4 19 21.2 M4.4 12 H19.6",
  },
};
