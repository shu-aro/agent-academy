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
- `apps/web/vite.config.ts`: add a dev proxy `/api` → `http://127.0.0.1:8765`, plus a dev-only plugin
  (`apply: "serve"`) that injects `<meta name="academy-token">` from `../../data/session-token`. Read the file fresh on
  every page load, because the service writes a new token each time it starts. If the file is missing, inject nothing.
  Keep the existing loopback and `cors: false` settings, and leave the rest of the file unchanged.

## Build
1. **Visuals and motion follow each concept 1:1**: fonts, palette, the mission step trail, cards, check results,
   hint ladder, coach box, terms, the lantern-lit banner, the evidence board with seals, ribbon and threads, and the
   chain panel.
2. **The mission rail** loads `GET /api/missions/:id` (`{manifest, markdown}`) and renders the steps from the
   markdown. Section headings become steps. No new dependencies: write a small renderer for exactly what the mission
   files use: `#`/`##` headings, paragraphs whose line breaks are kept, `-` lists, numbered lists whose items continue
   on indented lines, fenced code (with or without a language), tables, `**bold**` and `` `code` ``. Build React
   elements. Never use `dangerouslySetInnerHTML`. The check list and its messages come from the manifest. "Run check" calls
   `POST /api/missions/:id/check` once it exists. Until then, show the button disabled with the note
   "Checks connect in the next build step". Hints come from the manifest's `hints` and reveal one at a time.
3. **The Archive** loads `GET /api/brief/:company`:
   - Note seals follow provenance: gold for `source_verified`, cracked for `unverified_model_claim`, ribbon for
     `user_provided`.
   - The date line comes from `stated_date` and `date_basis`.
   - Clicking a note loads `/chain` and shows the exact words highlighted from `context.match`. When `problem` is
     not null, show it in the chain panel in place of the highlight. It says, in plain words, why the quote no longer
     checks out.
   - The proposal card posts decisions to `/api/proposals/:id/decision` and shows the new status.
   - Card positions come from a deterministic layout. Don't use random placement.
4. Show loading and error states in the same visual language. A failed API call says what went wrong, in plain words.
   Every API error body is `{"error": "<plain words>"}`, so show that text. A 401, or a page with no token meta, means
   the service restarted or isn't running: say "The Academy service isn't running, or it restarted. Start it, then
   reload this page." Don't call the API without a token.

## Check
- From `apps/web/`: `pnpm typecheck` and `pnpm build` exit 0.
- I'll run the API with the seeded brief and compare screenshots against the concepts at 1470×800, plus the mission
  rail at 520×1000. Then I'll click through the chain, a decision, and the hint ladder. I'll also confirm that a
  page from another origin, or a request with a foreign Host, still can't read the dev page or its token.

## Reject if
- Visuals drift from the concepts, or any data is hard-coded that should come from the API.
- The token is stored in localStorage or sessionStorage, is sent to anything but a relative `/api/...` URL, or
  appears anywhere in `dist/` after `pnpm build`.
- Anything outside "Writes" changes.
