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

## Revision 1 (16 Oct): what failed the audit, and exactly what to change
The audit compared screenshots at 1470×800 and 520×1000 against the concepts. The API client, the token handling
and the CSS port are good, so keep them. Change only the following.

**Archive**
1. **No overlap.** Cards cover the title block. No card may overlap the header (eyebrow, title, subtitle), the
   "Pages saved" line or the legend, at 1470×800 or 1280×720.
2. **The concept's composition, not a grid.** Use the concept's slots, as fractions of the board width (W, the
   board's `clientWidth`) and the window height (H). Place each at left = x·W + 30px and top = y·H, rotated r
   degrees:
   - A (.07, .34, −1.6), B (.30, .25, 1.2), C (.09, .64, 1.4), D (.33, .55, −1), E (.56, .70, 1.8), F (.58, .20, −1.4)
   - The proposal card goes at left = .6·W, top = .42·H.
   - Clamp every top to at least the header's bottom + 16px.
3. **Slot assignment** (deterministic):
   - The proposal's evidence comes first. Its note with a source page goes to D, left of the proposal. Its
     `user_provided` note goes to F, above it. With several, the first by id gets the slot.
   - Every other note, in id order, takes the next free slot in the order A, B, C, E.
   - Notes left over stack behind E. Each one is offset 16px right and 14px up per depth, rotated 1.4° more per
     depth, and drawn behind. A selected note in the stack comes to the front without moving.
4. **Threads**, as in the concept: a quadratic curve from each evidence note to a pin at the proposal's left edge,
   at its middle height, with the control point 30px below the midpoint. The curve leaves from the note's
   right-middle when it's left of the proposal, otherwise from its bottom-centre. Put a pin dot at each end.
5. **Source label.** Use the host of the note's `source_url` without `www.`, plus the path when it's exactly one
   segment ("farza.com", "ycombinator.com", "heyclicky.com/changelog"). A `user_provided` note shows the From you
   ribbon and "You, {D Mon}" from `created_at`.
6. **The line under the board** reads "Pages saved {D Mon} · next look {D Mon}", using the latest `last_success_at`
   and the earliest `next_due_at` across `sources`.
7. **The exact words in the chain panel.**
   - Trim `before` to its last ≤ 90 characters, starting at a word boundary, with "…" first when trimmed.
   - Trim `after` to its first ≤ 60 characters, ending at a word boundary, with "…" last when trimmed.
   - Dim both as in the concept, with the match in `<mark>`.

**Mission rail**
8. **Steps come from `manifest.steps`, in order.** Each step names the exact `## ` heading of its section.
   - The card shows that section's body, titled with the heading minus any leading "N · ".
   - Sections that aren't steps don't appear in the card. The side panel covers hints, the coach and the terms.
9. **The Run check button and the check list** appear only on steps with `"check": true`.
   - The hint ladder appears only on a step with `"hints": "<check id>"`, and uses only that check's ladder.
   - It reads "Need a nudge? (k of n)" and reveals one rung at a time.
10. **The check list** shows every manifest check by its capitalised id ("Runs", "Company", "Committed").
    - Before any result, each one shows "·" and "Not run yet."
    - Results arrive in the next build step. Write this rule now: a check that comes after a failed one shows "·"
      and "Not checked until {earlier name} is right."
11. **The subtitle** is `manifest.summary`.
12. **Full-strength text, as in the concept.** The step card, its body and the check list aren't dimmed. Only the
    disabled Run check button and its note are muted.
13. **No overlap with the footer.** Nothing may overlap the fixed "Rest here" footer at 520×1000 or 1470×800. Give
    the rail enough bottom padding.
14. Keep the embers, the coach box, the terms and everything else that already matches.

**Check:** the same as before, plus no overlap anywhere at 1470×800, 1280×720 and 520×1000.
