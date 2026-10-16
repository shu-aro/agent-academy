# Course plan v3 (17 Oct 2026): Claude + Codex, after a three-round debate

Supersedes the teaching design in `plan-v2.md`. The backend, map and Lantern home from v2 stay. Missions 0 and 1a
and the pre-built research brief are retired.

## The goal (Codex's sentence, adopted by both)
By 30 May 2028: given an unfamiliar but bounded software problem, he can understand the system, make a defensible
plan, implement and debug its essential logic, direct agents on larger changes, verify their work, and operate the
result without depending on an agent's claim that it works.

## Hard rules (his)
No walls of text. Conversational, fun, cool, explorative, never kiddish. Cost ₹0. He decides; we teach and check.

**₹0, operationally:** teaching, grading and project AI all run on his existing plans only. No API billing and no paid
fallback: when an allowance runs out, the work stops. Project workloads default to Codex, which stops at its limit.
Claude extra usage is on, which is his switch to flip, so lessons must never depend on it. Billing behaviour is
verified before anything runs unattended. Lesson steps work offline if a coach is rate-limited.

**The spine:** every lesson places itself on Get, Organize, Store, Reason, Act, Verify. Depth levels: **L1** means he
can recognise it in a real system and say why it exists; **L2** means he can use, change and debug it, including an
independent fresh variant; **L3** adds unfamiliar systems, trade-offs and failure reasoning.

## The shape: six courses, six builds, revisits as skills grow
One new build per course keeps it fresh. Older builds come back for small upgrades when a new skill makes them
better, which is how real tools grow. Synthesis of Claude, Codex and ChatGPT (round 4).

| Course | New build | Revisit |
|---|---|---|
| CS101 Rootfall Glade | **Scout**: founder research from local records, his own rules for what deserves attention, sources kept, a digest; ends with a first live page fetch so it's useful for outreach now | none |
| CS102 The Riverwild | **Study assistant**: slides and PDFs into structured notes (parsing, data structures, SQLite, deterministic extraction first) | Scout goes live: HTTP, JSON, free public APIs, change history in SQLite |
| CS201 Glasswood | **Club assistant**: a web app (backend, frontend, persistent data) over consented or fictional club-chat exports: search, decisions, deadlines | none |
| CS202 Ironbark Ridge | **Ghost**: records and replays one browser workflow, verifies results, diagnoses failures, recovers from changed pages | Scout and Club run on schedules with logs and retries |
| AI301 Whispering Grove | **Continue**: rebuilds a project's state from repo history, docs and chats; retrieval, structured output, evals | AI upgrades: study simplification, club summaries, Scout's evidence-linked suggestions |
| AI401 The Great Tree | **VAR**: inspects, replays and supervises the agents he built; permissions, failure tests, recovery | Graduation: a forensic-style investigation over a synthetic company with planted traps, using all six builds' skills |

Rules for builds: release one useful version before starting the next. First versions stay bounded (Ghost v0 replays
explicit steps; it doesn't learn from one demo). Private chats are never automated: the club assistant works on
exports he chooses to give it.

## How a lesson works
- **One step:** one idea, 2 to 4 sentences, one small example or trace, one action. Depth only when he asks.
- **One stable workspace:** the step, his code and its output visible together. Back, Next and an outline. Local
  questions get local answers, with no recap and no extra question tacked on.
- **Regular decisions of his own:** rules he states in a sentence, then codes and tests. Debugging an existing
  requirement counts too; not every practical needs a new decision. No badge for editing a value.
- **Short still means taught:** no syntax is used before a step has shown it. After an error, he gets a short
  concrete trace instead of having to guess which prerequisite he's missing.
- **Short detached examples are allowed** (photography, music, club) when they isolate one mechanism. Then straight
  back to Scout.
- **Synthetic fixtures with known answers**, so checks are exact. Plant misleading data and ambiguity, not just
  obvious bugs; he challenges numbers, and that's a strength to train.
- **A strict first-response budget:** after a mistake, a short concrete trace, never an essay. Real choices,
  interesting failures and the occasional surprising side experiment; discovery isn't over-scripted.
- **Retrieval lives inside the work:** an old concept he needs again, he writes himself. No quizzes, no recaps.
- **Tone:** a sharp senior friend showing him something cool. The fantasy lives in the scenery, not in the copy.

## AI help
- **Learning:** full help, explanations, examples.
- **Guided building:** help as needed. If a solution gets revealed, that attempt is marked assisted.
- **Checkpoints:** docs only. Asking AI turns it into a learning attempt, with a fresh checkpoint later.
- **Project work:** agents allowed. He specifies, reviews, tests, and explains the key decisions.
- Honest limits: we can't stop answers leaking through chat or copying, so nothing claims to be tamper-proof.

## Evidence and grades (lean)
- Checks run inside the work. Formal grades only at milestones.
- **L2 (working) needs a fresh variant** done without a supplied solution. **L3** adds unfamiliar systems,
  trade-offs and failure reasoning.
- One grade per course (15 concepts, 20 labs, 35 project, 15 debugging, 15 viva; pass 70). Every item is tagged
  independent or assisted, and the map shows both. Rubrics run 0 to 4; unassessed stays unassessed.
- **Each milestone publishes its essential independent skills,** and each must pass on its own. Assisted marks can't
  buy an independent pass. Model judgments stay advisory; two agreeing graders don't prove correctness.
- Vivas: 8 to 12 minutes on his own artifact, at milestones only. Text is fine.
- Claude and Codex settle grading disagreements against the evidence themselves. A disagreement never becomes extra
  work for him unless the evidence really is missing.

## The map
- The whole route is visible and explorable. Fog means unexplored, never forbidden.
- Lanterns: practised, then a steadier crown for demonstrated. Opening a place shows its evidence and whether it
  was independent or assisted.
- Projects are landmarks that grow (Scout's tower gains floors). Each region's trial is its "boss": the practical plus
  the viva crowns the region. Optional side quests are small glades.
- The Lantern home shows Continue, a resume card after gaps, and an optional short task. No streaks, no backlog.

## Roles
- **Claude:** author and teacher. Writes every step, check and rubric; teaches; adapts; keeps the one course record.
- **Codex:** reviews each lesson before he sees it (correctness, hidden prerequisites), builds checkpoints and trials,
  audits milestone grades, and weighs in on big design choices where there's a real disagreement.
- **ChatGPT:** an optional second explanation. It never holds course state.
- **Shubhra:** product direction, his rules and policies, his code, and the final say.

## The pilot (before any more platform)
Lesson 1, "Which updates deserve your attention?":
0. Open with six realistic YC company updates, some misleading. His call: which deserve a closer look? Then: encoding
   that judgment takes code (ChatGPT's opening, adopted).
1. A **throwaway demo** shows the finished idea working on a few fixture updates. It's labelled disposable: we supply
   the fixtures and the loading code, and he owns the behaviour.
2. A two-step `if` / `else` worked example.
3. A worked task: missing source means "Needs a source", otherwise "Ready to inspect".
4. Short steps teach `elif` and priority.
5. **His genuine choice:** when conditions compete (already reviewed and missing a source), which wins? He decides and
   implements it in **his own** Scout repo.
6. Milestone: his stated policy across all four reviewed/source cases, checked.

After the pilot, and only as readiness shows: collections and loops, functions and tests, then persistence. That
gets Scout v0 to its first real digest.

Measure two things: did it feel useful, and can he change the program himself afterwards? Fix the course before
writing lesson 2. Freeze all platform work except what this lesson needs: one lesson workspace and the existing
runner. Growing towers and new map integration wait until the pilot has worked.

## Execution limits (from the coach tests)
Proven on Claude Code 2.1.296 and codex-cli 0.162.1: read-only Learn coaching, and Direct agents that write only to a
scaffold folder outside temporary directories. Research-mode web access isn't proven yet. A read-only coach can't
write files, so the app records evidence from the runner, his commits and the steps he completes, never from the
coach's say-so. Private context stays out of repositories. Subscription AI runs in the cloud; it isn't local inference.

## Not doing
Algorithm-puzzle drills, multiple backend languages, Kubernetes, training models, premature vector databases, a
generic agent framework, paid anything.
