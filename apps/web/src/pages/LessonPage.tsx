import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import gsap from "gsap";

import { ApiError, api } from "../api";
import CodeEditor from "../lesson/CodeEditor";
import { PaintedBackdrop } from "../lesson/PaintedBackdrop";
import Tutor from "../lesson/Tutor";
import { LessonQuestions, StepFeedback } from "../lesson/Feedback";
import { CardGrid, CheckBlock, Decide, Deeper, InlineCode, PolicyTable, Predict, Setup, Shell, SignalBlock, Task, WriteBox } from "../lesson/blocks";
import { Highlighted, Prose } from "../lesson/text";
import type { Block, CheckReport, Lesson, LessonState, Policy, RunResult, Signal, Step, Update } from "../lesson/types";
import "./lesson.css";

type Stage = "cards" | "example" | "work" | "policy";
type Of<K extends Block["kind"]> = Extract<Block, { kind: K }>;

const WORK = new Set<Block["kind"]>(["setup", "shell", "task", "check"]);
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable || Boolean(t.closest(".cm-editor")));

/** What the right side shows at a step. Once the lesson reaches his editor it stays there, except for cards and
 *  plain-text previews; before that, a Python sample is shown large on its own. Steps with neither inherit. */
function stageAt(
  steps: Step[],
  index: number,
): { stage: Stage; example: Of<"python"> | Of<"text"> | null; cards: Of<"cards"> | Of<"choose"> | null } {
  let stage: Stage = "cards", example: Of<"python"> | Of<"text"> | null = null, reachedWork = false;
  let cards: Of<"cards"> | Of<"choose"> | null = null;
  for (let i = 0; i <= index; i++) {
    const blocks = steps[i]?.blocks ?? [];
    const text = blocks.find((b): b is Of<"text"> => b.kind === "text");
    const py = blocks.find((b): b is Of<"python"> => b.kind === "python");
    if (blocks.some((b) => WORK.has(b.kind))) (stage = "work"), (reachedWork = true);
    else if (blocks.some((b) => b.kind === "policy")) stage = "policy";
    else if (blocks.some((b) => b.kind === "cards" || b.kind === "choose")) {
      stage = "cards";
      cards = blocks.find((b): b is Of<"choose"> => b.kind === "choose") ?? blocks.find((b): b is Of<"cards"> => b.kind === "cards") ?? null;
    }
    else if (text) (stage = "example"), (example = text);
    else if (py && !reachedWork) (stage = "example"), (example = py);
    else if (reachedWork) stage = "work";
  }
  return { stage, example: stage === "example" ? example : null, cards: stage === "cards" ? cards : null };
}

/** "Values, booleans and if/else practised." from the closing map block. */
function practisedLine(blocks: Block[]): string {
  const map = blocks.find((b): b is Of<"map"> => b.kind === "map");
  const names = (map?.practised ?? []).map((c) => c.replace(/-/g, "/").replace(/^if\/else$/, "if/else"));
  if (!names.length) return "";
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] ?? ""}` : (names[0] ?? "");
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} practised.`;
}

/** One line that says what this step asks of him, from what the step contains. */
function yourMove(blocks: Block[], ready: boolean | null, stage: Stage): string {
  const has = (k: Block["kind"]) => blocks.some((b) => b.kind === k);
  if (has("task")) return "Write the code in scout.py yourself, then run it.";
  if (has("check")) return "Press Check and read what Scout found.";
  if (has("policy")) return "Pick a verdict for all four boxes.";
  if (has("choose")) return "Mark each update: worth a look, or skip.";
  if (has("decide")) return "Make your call.";
  if (has("write")) return "Write one sentence.";
  if (has("setup") && ready === false) return "Set up your Scout folder.";
  if (has("shell") && has("predict")) return "Guess first, then run it.";
  if (has("shell")) return "Run it.";
  if (has("predict") && stage === "work") return "Guess first, then run your file with ⌘ Enter.";
  if (has("predict") && has("deeper")) return "Make a guess, then open Go deeper to check it.";
  if (has("predict")) return "Make a guess, then go on to see.";
  if (has("map")) return "That's the lesson. Head to the Chart when you're ready.";
  return "Read it, then Next.";
}

export default function LessonPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [state, setState] = useState<LessonState | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [runs, setRuns] = useState<RunResult[]>([]);
  const [running, setRunning] = useState(false);
  const [checking, setChecking] = useState(false);
  const [report, setReport] = useState<CheckReport | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const forest = useRef<PaintedBackdrop | null>(null);
  const morph = useRef<HTMLElement | null>(null);
  const prevStage = useRef<Stage | null>(null);
  const flushEdits = useRef<() => Promise<void>>(() => Promise.resolve());
  const registerFlush = useCallback((fn: () => Promise<void>) => {
    flushEdits.current = fn;
  }, []);

  // ---------- load ----------
  useEffect(() => {
    let live = true;
    Promise.all([api<Lesson>(`/api/lessons/${id}`), api<LessonState>(`/api/lessons/${id}/state`)])
      .then(([l, s]) => {
        if (!live) return;
        setLesson(l);
        setState(s);
        setStep(Math.min(Math.max(0, s.step), l.steps.length - 1));
        setReport(s.last_check);
      })
      .catch((e: unknown) => live && setFailure(e instanceof ApiError ? e.message : "The academy server isn't answering."));
    return () => {
      live = false;
    };
  }, [id]);

  const target = lesson?.targets[0] ?? "";
  useEffect(() => {
    if (!lesson || !target) return;
    api(`/api/lessons/${lesson.id}/files/${encodeURIComponent(target)}`)
      .then(() => setReady(true))
      .catch(() => setReady(false));
  }, [lesson, target, reloadKey]);

  // ---------- the painted glade behind the lesson ----------
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    let f: PaintedBackdrop;
    try {
      f = new PaintedBackdrop(c, reduce());
    } catch {
      return;
    }
    forest.current = f;
    f.start();
    const onResize = () => f.resize();
    const onMove = (e: PointerEvent) => gsap.to(f, { mx: e.clientX / innerWidth - 0.5, duration: 1.2, overwrite: true });
    addEventListener("resize", onResize);
    addEventListener("pointermove", onMove);
    return () => {
      removeEventListener("resize", onResize);
      removeEventListener("pointermove", onMove);
      f.dispose();
      forest.current = null;
    };
  }, []);

  const total = lesson?.steps.length ?? 1;
  useEffect(() => {
    const f = forest.current;
    if (!f) return;
    gsap.to(f, { lantern: 0.12 + 0.5 * (step / Math.max(1, total - 1)), duration: 1.6, ease: "power2.out", onUpdate: () => f.refresh() });
  }, [step, total]);

  // ---------- answers and steps ----------
  // Writes go one at a time, and only the reply to the last pending write replaces the page's state, so an older
  // reply never undoes a newer pick. A failed write says so and re-syncs from the server.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pendingWrites = useRef(0);
  const writeSeq = useRef(0);
  const put = useCallback(
    (body: { step?: number; answers?: Record<string, unknown> }): Promise<void> => {
      pendingWrites.current += 1;
      writeSeq.current += 1;
      const job = queue.current.then(() => api<LessonState>(`/api/lessons/${id}/state`, { method: "PUT", body: JSON.stringify(body) }));
      queue.current = job.catch(() => undefined);
      return job.then(
        (s) => {
          pendingWrites.current -= 1;
          if (pendingWrites.current === 0) setState(s);
          setSaveError(null);
        },
        (e: unknown) => {
          pendingWrites.current -= 1;
          setSaveError(e instanceof Error ? e.message : "Couldn't save that.");
          // Re-sync, unless a newer write started meanwhile: its reply is fresher than this one.
          const seen = writeSeq.current;
          api<LessonState>(`/api/lessons/${id}/state`)
            .then((s) => pendingWrites.current === 0 && writeSeq.current === seen && setState(s))
            .catch(() => undefined);
          throw e;
        },
      );
    },
    [id],
  );
  const answers = state?.answers ?? {};
  const save = useCallback(
    (partial: Record<string, unknown>): Promise<void> => {
      setState((s) => (s ? { ...s, answers: { ...s.answers, ...partial } } : s));
      return put({ answers: partial });
    },
    [put],
  );
  const quietly = (p: Promise<void>) => void p.catch(() => undefined);

  const current: Step | undefined = lesson?.steps[step];
  const choose = current?.blocks.find((b): b is Of<"choose"> => b.kind === "choose");
  const picks = (key: string) => (Array.isArray(answers[key]) ? (answers[key] as number[]) : []);
  const policyHere = current?.blocks.find((b): b is Of<"policy"> => b.kind === "policy");
  const blocked = (() => {
    if (policyHere) {
      const pol = (answers[policyHere.save] ?? {}) as Policy;
      return (["TT", "TF", "FT", "FF"] as const).every((c) => pol[c]) ? null : "Pick a verdict for all four boxes.";
    }
    const decision = current?.blocks.find((b): b is Of<"decide"> => b.kind === "decide");
    if (decision && typeof answers[decision.save] !== "string") return "Make your call first.";
    if (!choose) return null;
    const mine = picks(choose.save), n = choose.items.length;
    if (mine.length < choose.min_each) return "Mark at least one worth a look.";
    if (n - mine.length < choose.min_each) return "Leave at least one as a skip.";
    return null;
  })();

  const goTo = useCallback(
    async (i: number) => {
      if (!lesson || i < 0 || i >= lesson.steps.length || i === step) return;
      if (i > step && blocked) return;
      // Never leave with an unsaved edit: wait for it, and stay if it can't be saved.
      try {
        await flushEdits.current();
      } catch (e) {
        setSaveError(e instanceof Error ? e.message : "Your file couldn't be saved.");
        return;
      }
      const card = document.querySelector<HTMLElement>('.stage .ucard[data-n="1"]');
      morph.current = card ? (card.cloneNode(true) as HTMLElement) : null;
      if (morph.current && card) {
        const r = card.getBoundingClientRect();
        Object.assign(morph.current.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      }
      setStep(i);
      setState((s) => (s ? { ...s, step: Math.max(s.step, i) } : s));
      void put({ step: i }).catch(() => undefined);
    },
    [lesson, step, blocked, put],
  );

  const { stage, example, cards } = useMemo(
    () => (lesson ? stageAt(lesson.steps, step) : { stage: "cards" as Stage, example: null, cards: null }),
    [lesson, step],
  );

  // The signature moment: leaving the cards for the first code sample, update 1's card flies into it.
  useLayoutEffect(() => {
    const ghost = morph.current;
    morph.current = null;
    const from = prevStage.current;
    prevStage.current = stage;
    if (!ghost || from !== "cards" || stage !== "example" || reduce()) return;
    const slab = document.querySelector<HTMLElement>(".stage .example");
    if (!slab) return;
    const to = slab.getBoundingClientRect();
    ghost.classList.add("morph-ghost");
    document.body.appendChild(ghost);
    gsap.set(slab, { opacity: 0 });
    gsap
      .timeline({ onComplete: () => ghost.remove() })
      .to(ghost, { left: to.left, top: to.top, width: to.width, height: to.height, duration: 0.95, ease: "expo.inOut" })
      .to(ghost, { opacity: 0, duration: 0.35 }, "-=0.3")
      .to(slab, { opacity: 1, duration: 0.45 }, "<")
      .fromTo(
        slab.querySelectorAll(".tok-string, .tok-bool"),
        { backgroundColor: "rgba(242,199,106,0.38)", boxShadow: "0 0 18px rgba(242,199,106,0.55)" },
        { backgroundColor: "rgba(242,199,106,0)", boxShadow: "0 0 0px rgba(242,199,106,0)", duration: 1.3, stagger: 0.18, ease: "power2.out" },
        "-=0.1",
      );
  }, [stage, step]);

  // ---------- running, setup, checks ----------
  const lastCommand = useMemo(() => {
    for (const s of lesson?.steps ?? []) for (const b of s.blocks) if (b.kind === "shell" && b.commands.length) return b.commands[b.commands.length - 1] ?? null;
    return null;
  }, [lesson]);

  const run = useCallback(
    (command: string | null = lastCommand) => {
      if (!lesson || !command || running) return;
      setRunning(true);
      flushEdits.current()
        .then(() => api<RunResult>(`/api/lessons/${lesson.id}/run`, { method: "POST", body: JSON.stringify({ command }) }))
        .then((r) => setRuns((rs) => [...rs.slice(-5), r]))
        .catch((e: unknown) =>
          setRuns((rs) => [...rs.slice(-5), { command, exit_code: null, stdout: "", stderr: e instanceof Error ? e.message : "The run failed.", duration_ms: 0, timed_out: false }]),
        )
        .finally(() => setRunning(false));
    },
    [lesson, lastCommand, running],
  );

  const setup = useCallback(() => {
    if (!lesson) return;
    setSettingUp(true);
    api(`/api/lessons/${lesson.id}/setup`, { method: "POST" })
      .then(() => {
        setReady(true);
        setReloadKey((k) => k + 1);
      })
      .catch(() => setReady(false))
      .finally(() => setSettingUp(false));
  }, [lesson]);

  const check = useCallback(() => {
    if (!lesson || checking) return;
    setChecking(true);
    setCheckError(null);
    flushEdits.current()
      .then(() => api<CheckReport>(`/api/lessons/${lesson.id}/check`, { method: "POST", body: JSON.stringify({}) }))
      .then((r) => {
        setReport(r);
        const passed = r.results.filter((x) => x.role !== "compare").every((x) => x.passed);
        const f = forest.current;
        if (f && passed) {
          gsap.timeline({ onUpdate: () => f.refresh() }).to(f, { swarm: 1, lantern: 0.95, duration: 2.4, ease: "power2.inOut" }).to(f, { swarm: 0, duration: 3, ease: "power2.inOut" }, "+=2.5");
        }
        return api<LessonState>(`/api/lessons/${lesson.id}/state`).then(setState);
      })
      .catch((e: unknown) => setCheckError(e instanceof Error ? e.message : "The check couldn't run."))
      .finally(() => setChecking(false));
  }, [lesson, checking]);

  // ---------- keys ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.shiftKey && e.key === "Enter" && current?.blocks.some((b) => b.kind === "check")) {
        e.preventDefault();
        check();
        return;
      }
      if (mod && e.key === "Enter" && !typing(e.target)) {
        e.preventDefault();
        run();
        return;
      }
      if (typing(e.target) || mod || e.altKey) return;
      if (e.key === "ArrowRight") void goTo(step + 1);
      if (e.key === "ArrowLeft") void goTo(step - 1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [goTo, step, run, check, current]);

  // ---------- render ----------
  if (failure)
    return (
      <div className="lesson-root">
        <canvas ref={canvas} className="forest" aria-hidden="true" />
        <div className="lesson-msg">
          <p className="where">Rootfall Glade</p>
          <h1>This lesson couldn't load</h1>
          <p>{failure} Open the Academy app, which starts the server, then try again.</p>
          <Link to="/">Back to the Lantern</Link>
        </div>
      </div>
    );

  // The lesson's full set of updates: the longest list any block carries (a step may show just a couple).
  const items: Update[] = (() => {
    let best: Update[] = [];
    for (const s of lesson?.steps ?? [])
      for (const b of s.blocks) if ("items" in b && b.items.length > best.length) best = b.items;
    return best;
  })();
  const chooseKey = (() => {
    for (const s of lesson?.steps ?? []) for (const b of s.blocks) if (b.kind === "choose") return b.save;
    return "";
  })();
  const signal = (answers.my_signal ?? null) as Signal | null;
  const fields = items[0] ? Object.keys(items[0]) : [];
  const number = Number(id.slice(-2)) || 1;

  // The step in plain words, for asking ChatGPT about it. No-AI holds from a hands task until his checks pass.
  const askContext = useMemo(() => {
    const cur = lesson?.steps[step];
    if (!lesson || !cur) return undefined;
    const text = cur.blocks
      .map((b) => ("code" in b && typeof b.code === "string" ? "```\n" + b.code + "\n```" : "text" in b && typeof b.text === "string" ? b.text : "prompt" in b && typeof b.prompt === "string" ? b.prompt : ""))
      .filter(Boolean)
      .join("\n\n");
    const graded = state?.last_check?.results.filter((r) => r.role === "graded") ?? [];
    const passed = graded.length > 0 && graded.every((r) => r.passed);
    const handsOn = !passed && lesson.steps.slice(0, step + 1).some((s) => s.blocks.some((b) => b.kind === "task" && b.zone === "hands"));
    return { lesson: `Lesson ${number} · ${lesson.title}`, title: cur.title, text, handsOn };
  }, [lesson, step, state, number]);
  const visited = Math.max(state?.step ?? 0, step);

  const leftBlock = (b: Block, i: number) => {
    switch (b.kind) {
      case "md":
        return <Prose key={i} text={b.text} className="prose" />;
      case "write":
        return <WriteBox key={i} block={b} value={typeof answers[b.save] === "string" ? (answers[b.save] as string) : ""} onSave={(v) => quietly(save({ [b.save]: v }))} />;
      case "predict":
        return <Predict key={i} block={b} value={typeof answers[b.id] === "string" ? (answers[b.id] as string) : ""} onSave={(v) => quietly(save({ [b.id]: v }))} />;
      case "deeper":
        return <Deeper key={i} block={b} />;
      case "decide":
        return <Decide key={i} block={b} value={typeof answers[b.save] === "string" ? (answers[b.save] as string) : null} onSave={(v) => quietly(save({ [b.save]: v }))} />;
      case "setup":
        return <Setup key={i} file={b.file} repo={lesson?.learner_repo ?? ""} ready={ready} busy={settingUp} onSetup={setup} />;
      case "shell":
        return <Shell key={i} block={b} running={running} onRun={(c) => run(c)} />;
      case "task":
        return <Task key={i} block={b} />;
      case "signal":
        return <SignalBlock key={i} block={b} value={signal} taken={fields} onSave={(v) => save({ [b.save]: v })} />;
      case "check":
        return <CheckBlock key={i} block={b} report={report} checking={checking} error={checkError} items={items} onCheck={check} />;
      case "python":
        return stage === "work" ? <InlineCode key={i} block={b} /> : null;
      case "text":
      case "policy":
        return null;
      case "map":
        return state?.done ? null : (
          <p key={i} className="locked">
            This lantern lights once your rule passes the check. You can go back to it any time.
          </p>
        );
      default:
        return null;
    }
  };

  const isLast = Boolean(lesson && step === lesson.steps.length - 1);
  const kindled = isLast && Boolean(state?.done) && current?.blocks.some((b) => b.kind === "map");

  return (
    <div className={`lesson-root stage-${stage}`}>
      <canvas ref={canvas} className="forest" aria-hidden="true" />
      <header className="lbar">
        <Link to="/chart" className="place" title="Open the Chart">
          Rootfall Glade
        </Link>
        <span className="ltitle">{lesson ? `Lesson ${number} · ${lesson.title}` : "Loading the lesson…"}</span>
        <nav className="diamonds" aria-label="Steps">
          {lesson?.steps.map((s, i) => (
            <button
              key={i}
              type="button"
              className={i === step ? "now" : i <= visited ? "done" : ""}
              disabled={i > visited}
              aria-label={`Step ${i + 1}: ${s.title}`}
              aria-current={i === step ? "step" : undefined}
              onClick={() => goTo(i)}
            />
          ))}
        </nav>
      </header>

      {lesson && current ? (
        <>
          <main className="panel" aria-labelledby="step-title">
            <p className="count">
              Step {step + 1} of {total}
            </p>
            <h1 id="step-title" key={`t${step}`} className="step-title">
              {current.title}
            </h1>
            <p className="move" key={`m${step}`}>
              <b>Your move</b>
              <span>{yourMove(current.blocks, ready, stage)}</span>
            </p>
            <svg className="rule" viewBox="0 0 320 12" aria-hidden="true">
              <path d="M0 6H320" />
              <path className="gem" d="M160 1.5L164.5 6L160 10.5L155.5 6Z" />
            </svg>
            <div className="blocks" key={`b${step}`}>
              {current.blocks.map(leftBlock)}
            </div>
            {isLast ? <LessonQuestions lessonId={lesson.id} step={step} /> : null}
            <StepFeedback lessonId={lesson.id} step={step} />
            {saveError ? (
              <p className="save-error" role="alert">
                Couldn't save that: {saveError}
              </p>
            ) : null}
            <nav className="steps-nav">
              <button type="button" onClick={() => goTo(step - 1)} disabled={step === 0}>
                <kbd>←</kbd>Back
              </button>
              {isLast ? (
                <button type="button" className="fwd" onClick={() => navigate("/chart")}>
                  To the Chart<kbd>→</kbd>
                </button>
              ) : (
                <button type="button" className="fwd" onClick={() => goTo(step + 1)} disabled={Boolean(blocked)} title={blocked ?? undefined}>
                  Next<kbd>→</kbd>
                </button>
              )}
              {blocked ? <span className="why">{blocked}</span> : null}
            </nav>
          </main>

          <section className="stage" aria-label={stage === "work" ? "Your code" : stage === "cards" ? "The updates" : "Example"}>
            {stage === "cards" ? (
              <CardGrid
                items={choose?.items ?? cards?.items ?? items}
                picks={chooseKey ? picks(chooseKey) : undefined}
                onToggle={
                  choose
                    ? (n) => {
                        const mine = picks(choose.save);
                        quietly(save({ [choose.save]: mine.includes(n) ? mine.filter((x) => x !== n) : [...mine, n].sort((a, b) => a - b) }));
                      }
                    : undefined
                }
              />
            ) : null}
            {stage === "policy"
              ? (() => {
                  const pol = lesson.steps.flatMap((s) => s.blocks).find((b): b is Of<"policy"> => b.kind === "policy");
                  return pol ? (
                    <PolicyTable block={pol} value={(answers[pol.save] ?? {}) as Policy} items={pol.items} onSave={(v) => quietly(save({ [pol.save]: v }))} />
                  ) : null;
                })()
              : null}
            {stage === "example" && example ? (
              <pre className={`example ${example.kind}`}>
                <code>
                  <Highlighted code={example.code} language={example.kind} />
                </code>
              </pre>
            ) : null}
            {stage === "work" && target ? (
              <div className="work">
                <CodeEditor lessonId={lesson.id} file={target} registerFlush={registerFlush} reloadKey={reloadKey} onRun={() => run()} onMissing={() => setReady(false)} />
                <div className="term" aria-live="polite">
                  <div className="bar">
                    <span>Output</span>
                    {runs.length ? (
                      <button type="button" onClick={() => setRuns([])}>
                        Clear
                      </button>
                    ) : null}
                  </div>
                  <div className="out">
                    {runs.length === 0 ? <p className="empty">Run your file and its output lands here.</p> : null}
                    {runs.map((r, i) => {
                      const errLines = r.stderr.trimEnd().split("\n");
                      const last = errLines.pop();
                      return (
                        <div key={i} className="run">
                          <p className="cmd">
                            <i>$</i> {r.command}
                          </p>
                          {r.stdout ? <pre className="stdout">{r.stdout}</pre> : null}
                          {r.stderr.trim() ? (
                            <pre className="stderr">
                              {errLines.join("\n")}
                              {errLines.length ? "\n" : ""}
                              <mark>{last}</mark>
                              {i === runs.length - 1 ? <span className="read">Read this line first</span> : null}
                            </pre>
                          ) : null}
                          {r.timed_out ? <p className="stderr">It ran too long and was stopped.</p> : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          <Tutor lessonId={lesson.id} step={step} context={askContext} />
        </>
      ) : (
        <p className="loading">Loading the lesson…</p>
      )}

      {kindled ? (
        <div className="kindle" role="status">
          <div className="sweep" aria-hidden="true" />
          <h2>Rootfall Glade</h2>
          <p>
            Lesson {number} done. {practisedLine(current?.blocks ?? [])}
          </p>
        </div>
      ) : null}
    </div>
  );
}
