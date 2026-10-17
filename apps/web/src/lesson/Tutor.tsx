import { useEffect, useRef, useState, type FormEvent } from "react";

import { api, ApiError, stream } from "../api";
import { Prose } from "./text";

interface Message {
  who: "you" | "tutor";
  text: string;
  /** Which tutor answered, when it wasn't Claude Code, and why it stepped in. */
  by?: string;
  why?: string;
  /** Why a past question went unanswered. */
  failed?: string;
}

/** One past question, as GET /api/lessons/{id}/tutor returns it. */
interface Turn {
  question: string;
  answer: string;
  tutor: string;
  error: string | null;
}

const fromTurns = (turns: Turn[]): Message[] =>
  turns.flatMap((t) => [
    { who: "you" as const, text: t.question },
    { who: "tutor" as const, text: t.answer, by: t.tutor === "codex" ? "Codex" : undefined, failed: t.error ?? (t.answer ? undefined : "No answer.") },
  ]);

const sessionKey = (lessonId: string) => `academy-tutor-${lessonId}`;

function savedSession(lessonId: string): string | null {
  try {
    return localStorage.getItem(sessionKey(lessonId));
  } catch {
    return null;
  }
}

/** Claude Code, in tutor mode, at the bottom of the lesson. It sees the step, his file and his last run. When
 *  Claude Code can't answer, Codex does, and the answer says so. Past questions come back after a reload. */
export default function Tutor({ lessonId, step }: { lessonId: string; step: number }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const session = useRef<string | null>(savedSession(lessonId));
  const abort = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement | null>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    let live = true;
    api<Turn[]>(`/api/lessons/${lessonId}/tutor`)
      .then((turns) => live && setMessages((m) => (m.length ? m : fromTurns(turns))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lessonId]);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages]);

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setQuestion("");
    setError(null);
    setOpen(true);
    setBusy(true);
    setMessages((m) => [...m, { who: "you", text: q }, { who: "tutor", text: "" }]);
    const controller = new AbortController();
    abort.current = controller;
    try {
      await stream(
        "/api/tutor",
        { lesson_id: lessonId, step, question: q, session_id: session.current },
        ({ event, data }) => {
          if (event === "delta" && typeof data.text === "string") {
            const piece = data.text;
            setMessages((m) => m.map((msg, i) => (i === m.length - 1 ? { ...msg, text: msg.text + piece } : msg)));
          } else if (event === "who" && typeof data.tutor === "string") {
            const by = data.tutor, why = typeof data.why === "string" ? data.why : undefined;
            setMessages((m) => m.map((msg, i) => (i === m.length - 1 ? { ...msg, by, why } : msg)));
          } else if (event === "done" && typeof data.session_id === "string") {
            session.current = data.session_id;
            try {
              localStorage.setItem(sessionKey(lessonId), data.session_id);
            } catch {
              // The conversation simply starts fresh next time.
            }
          } else if (event === "error") {
            setError(typeof data.message === "string" ? data.message : "The tutor stopped.");
          }
        },
        controller.signal,
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof ApiError && err.status === 409 ? "The tutor is still answering. Give it a moment." : "The tutor couldn't start. Is the Academy app running?");
      }
    } finally {
      setBusy(false);
      setMessages((m) => (m.length && m[m.length - 1]?.who === "tutor" && !m[m.length - 1]?.text ? m.slice(0, -1) : m));
    }
  };

  const lastBy = [...messages].reverse().find((m) => m.who === "tutor" && m.text)?.by;

  return (
    <section className={`tutor${open && messages.length ? " open" : ""}`} aria-label="Ask Claude Code about this step">
      {open && messages.length ? (
        <div className="talk">
          <div className="talk-head">
            <span>{lastBy ?? "Claude Code"} · tutor</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Hide the conversation">
              Hide
            </button>
          </div>
          <div className="talk-list" ref={list} aria-live="polite">
            {messages.map((m, i) =>
              m.who === "you" ? (
                <p key={i} className="you">{m.text}</p>
              ) : (
                <div key={i} className="ans">
                  {m.by ? (
                    <span className="by" title={m.why}>
                      {m.by} answered{m.why ? ": Claude Code wasn't available" : ""}
                    </span>
                  ) : null}
                  {m.text ? <Prose text={m.text} /> : m.failed ? null : <span className="thinking" aria-label="Thinking" />}
                  {m.failed ? <p className="err">{m.failed}</p> : null}
                </div>
              ),
            )}
            {error ? <p className="err">{error}</p> : null}
          </div>
        </div>
      ) : null}
      <form className="ask" onSubmit={ask}>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onFocus={() => messages.length && setOpen(true)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          placeholder="Ask about this step…"
          aria-label="Ask Claude Code about this step"
          maxLength={2000}
        />
        <button type="submit" disabled={busy || !question.trim()} aria-label="Ask">
          {busy ? <span className="thinking" /> : <kbd>Enter</kbd>}
        </button>
      </form>
    </section>
  );
}
