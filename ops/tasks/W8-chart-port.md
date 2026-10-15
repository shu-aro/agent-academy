# W8: Port the 3D Chart into the app

## Why
Shubhra approved `design/concepts/map.html` ("looks amazing"). This task moves it into the React app without
changing what he sees. The concept file is the spec, and it wins on visuals and motion.

## Writes (nothing else)
- `apps/web/src/scenes/chart/ChartScene.ts`: the Three.js world
- `apps/web/src/pages/ChartPage.tsx`: replaces the W7a placeholder
- `apps/web/src/pages/chart.css`
- `apps/web/src/data/chart.ts`: places, links, regions, card text and states, as mock data until the API exists

## Build
1. **`ChartScene`**:
   - `constructor(canvas: HTMLCanvasElement, labelsRoot: HTMLElement, data: ChartData, opts: { still: boolean; reducedMotion: boolean })`
   - methods `start()`, `stop()`, `resize()`, `select(id: string)`, `deselect()`, `lightLantern(id: string)`, `dispose()`
   - an `onSelect` callback
   
   Port the concept's world verbatim, typed:
   - perlin and fbm, height, edgeOf
   - terrain and vertex colours, water, forest instancing, rocks
   - the Great Tree (tubes, lines, canopy points, light, halo)
   - places (cairns, lanterns, beams, rings, pulse, hit spheres)
   - trails and the flowing guide shader, the fog-of-war layers and mask painting
   - particles, bloom, grade, OutputPass
   - label placement with collision avoidance, camera flights, idle drift, the intro, and the lantern-lit sequence
   
   Same seeds and numbers. `three@0.160.0` comes from npm (no CDN). Its addons import from
   `three/examples/jsm/...`.
2. **`ChartPage`** renders the concept's overlay 1:1: title block, back link, legend, hints, preview button, place
   card and lantern-lit banner. Card content comes from `data/chart.ts`. "Back to the lantern" goes to `#/`.
3. **Keys:** Esc deselects, and `L` previews lantern lit, as in the concept. Support `?still`, `?select=<id>` and
   `?kindle=<seconds>` the same way, for audits.
4. **`dispose()`** frees every geometry, material, texture, render target and the renderer, and removes all
   listeners and label elements. Navigating Chart → Lantern → Chart five times must not grow the WebGL context
   count or leave old loops running.
5. If WebGL is unavailable, show the concept's error message plus a link to the parchment fallback
   (`design/concepts/map-2d.html` is the reference). For now a plain message is enough.

## Check
- From `apps/web/`: `pnpm typecheck` and `pnpm build` exit 0.
- I'll compare screenshots of `pnpm preview` at `#/chart?still`, `?select=loops` and `?kindle=1.2` against the
  concept, check the remount loop, and step through the intro and the lantern-lit motion.

## Reject if
- Visuals or motion differ from the concept, or label overlap returns.
- Anything is loaded from a CDN, or a WebGL context or loop leaks across navigation.
- Anything outside "Writes" changes.
