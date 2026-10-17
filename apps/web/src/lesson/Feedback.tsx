import { useEffect, useState, type FormEvent } from "react";

import { api } from "../api";

const REACTIONS: [string, string][] = [
  ["clear", "Clear"],
  ["confusing", "Confusing"],
  ["slow", "Dragging"],
  ["too_much", "Too much"],
  ["bug", "Bug"],
];
const ANSWERS: [string, string][] = [
  ["yes", "Yes"],
  ["somewhat", "Somewhat"],
  ["no", "No"],
];

const send = (lessonId: string, body: Record<string, unknown>) =>
  api(`/api/lessons/${lessonId}/feedback`, { method: "POST", body: JSON.stringify(body) }).catch(() => undefined);

/** One tap on how this step went, then an optional note. It feeds the quality report. */
export function StepFeedback({ lessonId, step }: { lessonId: string; step: number }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  useEffect(() => {
    setPicked(null);
    setNote("");
    setSent(false);
  }, [step]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!picked || !note.trim()) return;
    void send(lessonId, { step, kind: "reaction", value: picked, note: note.trim() });
    setSent(true);
  };
  return (
    <div className="feedback">
      <div className="row">
        <span className="lbl">This step</span>
        {REACTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={picked === value ? "on" : ""}
            aria-pressed={picked === value}
            onClick={() => {
              if (picked === value) return;
              setPicked(value);
              void send(lessonId, { step, kind: "reaction", value });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {picked && !sent ? (
        <form onSubmit={submit}>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Say more (optional), then Enter" maxLength={1000} aria-label="A note about this step" />
        </form>
      ) : null}
      {sent ? <p className="thanks">Noted. It's in the quality report.</p> : null}
    </div>
  );
}

/** The two questions the pilot measures, asked when a lesson ends. */
export function LessonQuestions({ lessonId, step }: { lessonId: string; step: number }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const ask = (kind: string, value: string) => {
    setAnswers((a) => ({ ...a, [kind]: value }));
    void send(lessonId, { step, kind, value });
  };
  const rows: [string, string][] = [
    ["useful", "Was this lesson useful?"],
    ["can_change", "Could you change Scout yourself now, without help?"],
  ];
  return (
    <div className="questions">
      {rows.map(([kind, q]) => (
        <div key={kind} className="q">
          <p>{q}</p>
          <div className="opts" role="radiogroup" aria-label={q}>
            {ANSWERS.map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={answers[kind] === value} className={answers[kind] === value ? "on" : ""} onClick={() => ask(kind, value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <a className="report-link" href="#/quality">
        See the quality report
      </a>
    </div>
  );
}
