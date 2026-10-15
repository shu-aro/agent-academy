# W7b: Port the Lantern home screen into the app

## Why
Shubhra approved `design/concepts/home.html` exactly as it looks and moves. This task moves it into the React
app without changing what he sees. The concept file is the spec. Where this contract and the concept disagree on
visuals or motion, the concept wins.

## Writes (nothing else)
- `apps/web/src/scenes/lantern/LanternScene.ts`: the canvas engine
- `apps/web/src/pages/LanternPage.tsx`: replaces the W7a placeholder
- `apps/web/src/pages/lantern.css`
- `apps/web/src/data/lantern.ts`: the mock data the page shows, until the API exists

## Build
1. **`LanternScene`** is a class:
   - `constructor(canvas: HTMLCanvasElement, opts: { still: boolean; reducedMotion: boolean })`, plus `start()`,
     `stop()`, `resize()`, `setPointer(x: number, y: number)`, `continueTransition(): Promise<void>` and `dispose()`.
   - Port every painter from the concept's script verbatim: conifer, gnarled, forest, ridge, haze, greatTree,
     godRays, foreground, lanternSprite, build and frame. Keep the same seeds, numbers, layer order, glow technique,
     grade, grain, parallax, sway, motes, leaves, fireflies, fog puffs and cursor light.
   - Only add TypeScript types. Don't "improve" the art.
2. **`LanternPage`** renders the concept's overlay markup and CSS 1:1:
   - eyebrow, kinetic title (per-letter spans with a `--i` delay), gold rule, Continue button (gem, shimmer,
     mission line, next line), the four path links (The Chart → `#/chart`; the others go to `#/` for now),
     25 progress dots, the hint
   - the travel overlay and the blackout
   - Every string comes from `data/lantern.ts`: place, eyebrow, mission, next step, lit count, total, demonstrated count.
3. **Keys:** Enter runs the continue transition (push-in, then back after 2.6 s, exactly as in the concept), and `C`
   navigates to `#/chart`.
4. `?still` (read from `location.hash` query or `location.search`) and `prefers-reduced-motion` behave as in the concept.
5. Clean up properly. Unmounting the page stops the animation frame, removes listeners and disposes canvases. Navigating
   away and back must not leak or duplicate loops.

## Check
- From `apps/web/`: `pnpm typecheck` and `pnpm build` exit 0.
- I'll compare `pnpm preview` at `#/?still`, at 1470×800 and 1280×720, against the concept screenshots, and step
  through the motion myself. Don't change the concept file.

## Reject if
- Visuals or motion differ from the concept: palette, fonts, positions, timings, the tree, the lantern or the overlay.
- Fonts come from anywhere but `@fontsource`.
- Animation loops survive unmount, or two loops run after navigating back and forth.
- Anything outside "Writes" changes.
