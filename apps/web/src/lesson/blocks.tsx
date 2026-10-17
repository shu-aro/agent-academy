import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

import { Highlighted, Inline, Prose } from "./text";
import type { Block, CheckReport, Signal, Update } from "./types";

type Of<K extends Block["kind"]> = Extract<Block, { kind: K }>;

const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The six updates as cards. With onToggle, each one flips between "worth a look" and "skip". */
export function CardGrid({ items, picks, onToggle }: { items: Update[]; picks?: number[]; onToggle?: (n: number) => void }) {
  return (
    <div className={`cards${onToggle ? " choosing" : ""}`} role={onToggle ? "group" : undefined} aria-label={onToggle ? "Mark the updates worth a look" : undefined}>
      {items.map((u) => {
        const yes = picks?.includes(u.n) ?? false;
        const state = picks ? (yes ? "yes" : picks.length ? "no" : "") : "";
        const body = (
          <>
            <span className="co">
              <span>{u.company}</span>
              <em>{u.n}</em>
            </span>
            <span className="hl">{u.headline}</span>
            <span className="src">
              {u.source_label} · {u.posted}
            </span>
            {onToggle ? <span className="verdict">{yes ? "Worth a look" : "Skip"}</span> : null}
          </>
        );
        return onToggle ? (
          <button key={u.n} type="button" className={`ucard ${state}`} data-n={u.n} aria-pressed={yes} onClick={() => onToggle(u.n)}>
            {body}
          </button>
        ) : (
          <article key={u.n} className={`ucard ${state}`} data-n={u.n}>
            {body}
          </article>
        );
      })}
    </div>
  );
}

export function WriteBox({ block, value, onSave }: { block: Of<"write">; value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => setText(value), [value]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <textarea
      className="write"
      rows={3}
      value={text}
      placeholder={block.placeholder ?? ""}
      aria-label="Your sentence"
      maxLength={600}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => onSave(v), 600);
      }}
      onBlur={() => {
        window.clearTimeout(timer.current);
        if (text !== value) onSave(text);
      }}
    />
  );
}

export function Predict({ block, value, onSave }: { block: Of<"predict">; value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="predict">
      <span className="q">
        <Inline text={block.prompt} />
      </span>
      <input
        value={text}
        placeholder="Your guess, before you run it"
        maxLength={300}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== value && onSave(text)}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      />
    </label>
  );
}

export function Deeper({ block }: { block: Of<"deeper"> }) {
  return (
    <details className="deeper">
      <summary>Go deeper</summary>
      <Prose text={block.text} />
    </details>
  );
}

export function Setup({ file, repo, ready, busy, onSetup }: { file: string; repo: string; ready: boolean | null; busy: boolean; onSetup: () => void }) {
  if (ready === null) return <p className="setup">Checking your Scout folder…</p>;
  return ready ? (
    <p className="setup ok">
      <code>
        {repo}/{file}
      </code>{" "}
      is ready.
    </p>
  ) : (
    <div className="setup">
      <p>Your Scout folder doesn't exist yet. This creates it with the starting file, and never touches anything already there.</p>
      <button type="button" className="act" onClick={onSetup} disabled={busy}>
        {busy ? "Setting up…" : "Set up my Scout folder"}
      </button>
    </div>
  );
}

export function Shell({ block, running, onRun }: { block: Of<"shell">; running: boolean; onRun: (cmd: string) => void }) {
  const cmd = block.commands[block.commands.length - 1];
  return (
    <div className="shell">
      <pre>
        {block.code.split("\n").map((line, i) => (
          <span key={i}>
            <i aria-hidden="true">$</i> {line}
            {"\n"}
          </span>
        ))}
      </pre>
      {cmd ? (
        <button type="button" className="act" onClick={() => onRun(cmd)} disabled={running}>
          {running ? "Running…" : "Run it"}
          <kbd>⌘ Enter</kbd>
        </button>
      ) : null}
    </div>
  );
}

export function InlineCode({ block }: { block: Of<"python"> | Of<"text"> }) {
  return (
    <pre className={`snippet ${block.kind}`}>
      <code>
        <Highlighted code={block.code} language={block.kind} />
      </code>
    </pre>
  );
}

export function Task({ block }: { block: Of<"task"> }) {
  return (
    <div className={`task ${block.zone}`}>
      {block.zone === "hands" ? <span className="badge">No AI on this one</span> : null}
      <Prose text={block.text} />
    </div>
  );
}

const IDENT = /^[a-z_][a-z0-9_]*$/;
// Python's keywords and the builtins a beginner is likeliest to reach for. The server checks the full list.
const RESERVED = new Set("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case type print input len str int float bool list dict set tuple range open sum min max sorted any all id".split(" "));

/** Name the signal his sentence used, then mark which updates have it. */
export function SignalBlock({ block, value, taken, onSave }: { block: Of<"signal">; value: Signal | null; taken: string[]; onSave: (v: Signal | null) => Promise<void> }) {
  const [name, setName] = useState(value?.name ?? "");
  const [has, setHas] = useState<number[]>(value?.has ?? []);
  const [open, setOpen] = useState(Boolean(value));
  const [serverError, setServerError] = useState<string | null>(null);
  useEffect(() => {
    setName(value?.name ?? "");
    setHas(value?.has ?? []);
  }, [value]);
  const problem = !name
    ? null
    : !IDENT.test(name)
      ? "Lowercase letters, digits and underscores, starting with a letter. Like raised_money."
      : taken.includes(name)
        ? `Scout already has ${name}. Use it as it is.`
        : RESERVED.has(name)
          ? `${name} already means something in Python. Pick another name.`
          : null;
  const send = (v: Signal | null) => {
    setServerError(null);
    onSave(v).catch((e: unknown) => setServerError(e instanceof Error ? e.message : "Couldn't save the signal."));
  };
  const commit = (n: string, h: number[]) => {
    if (n && IDENT.test(n) && !taken.includes(n) && !RESERVED.has(n)) send({ name: n, has: [...h].sort((a, b) => a - b) });
  };
  const first = block.items[0];
  if (!open)
    return (
      <button type="button" className="act ghost" onClick={() => setOpen(true)}>
        My signal isn't there. Add it
      </button>
    );
  return (
    <div className="signal">
      <label>
        <span>Signal name</span>
        <input value={name} placeholder="raised_money" spellCheck={false} maxLength={40} onChange={(e) => setName(e.target.value.trim())} onBlur={() => commit(name, has)} />
      </label>
      {problem ? <p className="warn">{problem}</p> : serverError ? <p className="warn">{serverError}</p> : null}
      <p className="lbl">Which updates have it?</p>
      <div className="tags">
        {block.items.map((u) => (
          <button
            key={u.n}
            type="button"
            aria-pressed={has.includes(u.n)}
            className={has.includes(u.n) ? "on" : ""}
            onClick={() => {
              const next = has.includes(u.n) ? has.filter((x) => x !== u.n) : [...has, u.n];
              setHas(next);
              commit(name, next);
            }}
          >
            <b>{u.n}</b> {u.company}
          </button>
        ))}
      </div>
      {name && !problem && first ? (
        <p className="hint">
          Add this under the other values in your file: <code>{`${name} = ${has.includes(first.n) ? "True" : "False"}`}</code> (that's update 1).
        </p>
      ) : null}
      {value ? (
        <button type="button" className="link" onClick={() => (send(null), setOpen(false))}>
          Remove this signal
        </button>
      ) : null}
    </div>
  );
}

/** "Scout agrees with your gut on 5 of 6. You split on updates 1 and 6." → the split update numbers. */
function splitOf(message: string): number[] {
  const m = message.match(/split on updates? (.+)\.$/);
  return m?.[1] ? (m[1].match(/\d+/g) ?? []).map(Number) : [];
}

export function CheckBlock({ block, report, checking, error, items, onCheck }: { block: Of<"check">; report: CheckReport | null; checking: boolean; error: string | null; items: Update[]; onCheck: () => void }) {
  const stones = useRef<HTMLDivElement | null>(null);
  const graded = block.checks.filter((c) => c.role !== "compare").map((c) => report?.results.find((r) => r.id === c.id));
  const meter = block.checks.filter((c) => c.role === "compare").map((c) => report?.results.find((r) => r.id === c.id))[0];
  const failed = graded.find((r) => r && !r.passed);
  const split = meter ? (meter.passed ? [] : splitOf(meter.message)) : [];
  const meterReady = Boolean(meter && (meter.passed || split.length));
  useEffect(() => {
    if (!report || !stones.current || reduce()) return;
    gsap.fromTo(stones.current.children, { scale: 0.7, opacity: 0.2 }, { scale: 1, opacity: 1, duration: 0.55, stagger: 0.16, ease: "back.out(2.6)" });
  }, [report]);
  return (
    <div className="check">
      <button type="button" className="act gold" onClick={onCheck} disabled={checking}>
        {checking ? "Checking…" : "Check"}
        <kbd>⌘ ⇧ Enter</kbd>
      </button>
      {error ? (
        <p className="fail" role="alert">
          {error}
        </p>
      ) : null}
      {report ? (
        <div className="results" aria-live="polite">
          {failed ? (
            <p className="fail">{failed.message}</p>
          ) : graded.every(Boolean) ? (
            <p className="pass">Your rule gave every update a clear verdict.</p>
          ) : null}
          {meterReady && !failed ? (
            <>
              <div className="stones" ref={stones}>
                {items.map((u) => (
                  <span key={u.n} className={`stone ${split.includes(u.n) ? "split" : "agree"}`} title={split.includes(u.n) ? `You and Scout split on update ${u.n}` : `You and Scout agree on update ${u.n}`}>
                    {u.n}
                  </span>
                ))}
              </div>
              <p className="meter">
                <b>
                  {items.length - split.length} of {items.length}
                </b>
                {meter?.passed ? "Scout agrees with your gut on every update." : meter?.message.replace(/^Scout agrees with your gut on \d+ of \d+\. ?/, "")}
              </p>
            </>
          ) : meter && !failed ? (
            <p className="meter plain">{meter.message}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
