# What's left (planned 18 Oct 2026, 00:40 IST)

Claude's limit resets at 02:30 and Codex's at 04:17. `docs/vision.md` is the bar everything is judged against.

## Tonight, in order

| When | Who | What | Done means |
|---|---|---|---|
| Now | Shubhra | Steer the map painting in ChatGPT, in the chat "Create Fantasy Landscape Image". It's stuck on Thinking, so regenerate it. Say "@claude good to go" when it's right | One map he likes, in the home's style |
| Now | Shubhra | (Optional) Finish Lesson 1's last two steps. The tutor is resting, so ask ChatGPT | Lesson 1 done, reactions tapped |
| 02:30 | Claude | Painted map live | See "The map" below |
| 02:30 | Claude | The lesson screen gets the painting, softened, behind its dark panels | The same world on every screen |
| 02:30 | Claude | ChatGPT side panel in the Mac app (W16) | See "ChatGPT panel" below |
| 04:17 | Codex | W15, the playground: server first, then the screen (`docs/build/w15-playground.md`) | `scripts/quality-check` prints "All green." |
| 04:17 | Codex | The Spotify study playlist (queued in the work chat) | A link in the work chat |
| After W15 | Claude | Audit W15, fix or send back, merge, rebuild the app, restart quietly | Shipped; he can code in the app |

## The map (Claude)
- **Plot it:**
  - his painting goes to `apps/web/public/art/veilwood.webp`, upscaled with Real-ESRGAN
  - lantern, region and path-bend positions go into `data/chart.ts`, in painting pixels
- **The traveller:** a ChatGPT sprite with a transparent background (a hooded traveller holding a lantern). Arrow
  keys or a click to walk. He starts at the lantern where he last rested.
- **Wire it in:** `MapScene` (already committed, `4b248c7`) goes into `ChartPage`. Keep the card, tally and
  banner. "Rest here" opens the lesson, and direct lesson access stays.
- **ChatGPT's notes:**
  - labels with ink on a cream halo, numbered
  - the trail: walked in gold, the next stretch flowing, the way ahead in dots
  - clouds part and regions wake as lessons are done, with no confetti
- **Retire the 3D Chart:** delete `ChartScene`, then add a map walkthrough to `qa/e2e`.

## ChatGPT panel (W16, Claude)
- **The panel:** a native panel in `apps/mac/Academy.swift`, toggled with ⌘⇧G. It's a WKWebView of chatgpt.com in
  its own data store, with a Safari user agent so Google sign-in works. It remembers the last chat.
- **The button:** "Ask ChatGPT about this step" sends the step text to the panel's composer, and he presses send.
  On no-AI steps it asks for hints only.
- **The boundary:** no reading of replies and no access to the local server. ₹0: his own ChatGPT.

## After he's studied lessons 1 to 3 in the full setup
- **First, his data:** read his quality report (`#/quality`), then fix the worst hotspots first.
- **Lessons 4 to 15 of CS101:**
  - Claude writes them; Codex and ChatGPT review them.
  - Draft lessons 4 and 5 while he pilots.
  - Every lesson gets a fresh-variant checkpoint and a planted bug to fix, so L2 means L2.
- **The side quest "Watch an agent"**, after lesson 10.
- **Codex's audit:** Codex re-checks the review-2 and audit fixes (queued earlier) and posts in the work chat.

## Later
- CS102 onward: each course is a region with its own painted art, and the map grows.
- Clean up the old worktrees (`w8-chart`, `w9b-grading`, `w11-screens`, `w14-lessons`) once they're merged or
  dead.

## Rules that hold throughout
- ₹0: only his Claude and ChatGPT plans, no API keys.
- He decides on look and direction.
- No walls of text.
- Checks run before anything ships.
- Restart quietly (`--no-open`) only when he isn't mid-lesson.
