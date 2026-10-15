# W11: Mission rail and Archive screens, wired to the API

## Why
Missions 0 and 1a happen on the mission rail, and the Farza brief lives in the Archive. Both concepts are approved
by direction (`design/concepts/mission.html`, `design/concepts/archive.html`). This task builds them for real,
backed by the local API.

## Writes (nothing else)
- `apps/web/src/pages/MissionPage.tsx`, `apps/web/src/pages/mission.css`
- `apps/web/src/pages/ArchivePage.tsx`, `apps/web/src/pages/archive.css`
- `apps/web/src/api/client.ts`: a typed fetch wrapper that sends `X-Academy-Token` read from
  `<meta name="academy-token">`
- `apps/web/src/App.tsx`: add the routes `#/mission/:id` and `#/archive/:company` only
- `apps/web/vite.config.ts`: add a dev proxy `/api` → `http://127.0.0.1:8765`, plus a dev-only plugin that injects
  the token meta from `../../data/session-token`. Leave the rest of the file unchanged.

## Build
1. **Visuals and motion follow each concept 1:1**: fonts, palette, the mission step trail, cards, check results,
   hint ladder, coach box, terms, the lantern-lit banner, the evidence board with seals, ribbon and threads, and the
   chain panel.
2. **The mission rail** loads `GET /api/missions/:id` and renders the steps from the markdown. Section headings
   become steps. The check list and its messages come from the manifest. "Run check" calls
   `POST /api/missions/:id/check` once it exists. Until then, show the button disabled with the note
   "Checks connect in the next build step". Hints come from the manifest's `hints` and reveal one at a time.
3. **The Archive** loads `GET /api/brief/:company`:
   - Note seals follow provenance: gold for `source_verified`, cracked for `unverified_model_claim`, ribbon for
     `user_provided`.
   - The date line comes from `stated_date` and `date_basis`.
   - Clicking a note loads `/chain` and shows the exact words highlighted from `context.match`.
   - The proposal card posts decisions to `/api/proposals/:id/decision` and shows the new status.
   - Card positions come from a deterministic layout. Don't use random placement.
4. Show loading and error states in the same visual language. A failed API call says what went wrong, in plain words.

## Check
- From `apps/web/`: `pnpm typecheck` and `pnpm build` exit 0.
- I'll run the API with the seeded brief and compare screenshots against the concepts at 1470×800, plus the mission
  rail at 520×1000. Then I'll click through the chain, a decision, and the hint ladder.

## Reject if
- Visuals drift from the concepts, or any data is hard-coded that should come from the API.
- The token is stored in localStorage or sent anywhere other than `/api`.
- Anything outside "Writes" changes.
