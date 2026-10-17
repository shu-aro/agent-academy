// The home screen's words and painting. The lesson engine supplies the live values (see useCurrentLesson); these are
// where a new learner starts, used until the server answers.
import type { PaintingSpec } from "../scenes/lantern/PaintingScene";

export const lantern = {
  place: "Rootfall Glade",
  continueLabel: "Continue",
  chartLabel: "The Chart",
} as const;

/** Rootfall Glade at first light: the Great Tree in the middle, the valley's lake and mist below it, and the
 *  lantern on its stone post. Painted in his ChatGPT (17 Oct 2026), upscaled locally. Positions are in the painting's
 *  own 0..1 coordinates. */
export const painting: PaintingSpec = {
  src: "art/rootfall.webp",
  aspect: 1.5,
  light: { x: 0.515, y: 0.235, r: 0.3, k: 0.34 },
  lamp: { x: 0.1432, y: 0.6104, r: 0.016 },
  water: { left: 0.4, top: 0.6, right: 0.86, bottom: 0.79 },
  mist: { top: 0.5, bottom: 0.93 },
  focus: { x: 0.515, y: 0.47 },
  motes: { left: 0, top: 0.04, right: 1, bottom: 0.96 },
  mirror: true,
};
