import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../api";
import "./quality.css";

interface StepRow {
  index: number;
  title: string;
  visits: number;
  seconds: number;
  done: string[];
  tutor: string[];
  tutor_failures: number;
  check_fails: string[];
  reactions: Record<string, number>;
  notes: string[];
}

interface LessonQuality {
  id: string;
  title: string;
  pilot: Record<string, string>;
  active_minutes: number;
  steps: StepRow[];
  hotspots: { severity: "high" | "medium" | "low"; where: string; why: string }[];
}

interface Report {
  lessons: LessonQuality[];
  unstarted: string[];
  markdown: string;
}

const LABEL: Record<string, string> = { clear: "Clear", confusing: "Confusing", slow: "Dragging", too_much: "Too much", bug: "Bug" };

/** What his reactions and his sessions say about each lesson, hotspots first. */
export default function QualityPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    api<Report>("/api/quality").then(setReport).catch(() => setFailed(true));
  }, []);
  const copy = () => {
    if (!report) return;
    void navigator.clipboard.writeText(report.markdown).then(() => setCopied(true));
  };
  return (
    <main className="quality-root">
      <header>
        <Link to="/" className="back">
          Back to the Lantern
        </Link>
        <h1>Quality report</h1>
        <p className="sub">What your reactions and your sessions say about each lesson. The worst spots come first; that's what gets fixed next.</p>
        {report ? (
          <button type="button" className="copy" onClick={copy}>
            {copied ? "Copied" : "Copy for Claude"}
          </button>
        ) : null}
      </header>
      {failed ? <p className="empty">The report couldn't load. Open the Academy app, which starts the server.</p> : null}
      {report && !report.lessons.length ? <p className="empty">No lesson started yet. Do a few steps and come back.</p> : null}
      {report?.lessons.map((l) => (
        <section key={l.id} className="lesson">
          <div className="head">
            <h2>{l.title}</h2>
            <span>
              {l.active_minutes} active minutes
              {l.pilot.useful ? ` · useful: ${l.pilot.useful}` : ""}
              {l.pilot.can_change ? ` · could change it alone: ${l.pilot.can_change}` : ""}
            </span>
          </div>
          {l.hotspots.length ? (
            <ul className="hot">
              {l.hotspots.map((h, i) => (
                <li key={i} className={h.severity}>
                  <b>{h.severity}</b>
                  <span>
                    <em>{h.where}</em> {h.why}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="calm">No hotspots. Every step went the way it was meant to.</p>
          )}
          <details>
            <summary>Every step</summary>
            <table>
              <thead>
                <tr>
                  <th>Step</th>
                  <th>Visits</th>
                  <th>Time</th>
                  <th>Did</th>
                  <th>Asked</th>
                  <th>Reactions</th>
                </tr>
              </thead>
              <tbody>
                {l.steps.map((s) => (
                  <tr key={s.index}>
                    <td>
                      {s.index + 1}. {s.title}
                    </td>
                    <td>{s.visits}</td>
                    <td>{s.seconds < 60 ? `${Math.round(s.seconds)}s` : `${Math.round(s.seconds / 60)}m`}</td>
                    <td>{s.done.join(", ") || "-"}</td>
                    <td>
                      {s.tutor.length}
                      {s.tutor_failures ? ` (+${s.tutor_failures} failed)` : ""}
                    </td>
                    <td>
                      {Object.entries(s.reactions)
                        .filter(([, n]) => n)
                        .map(([k, n]) => `${LABEL[k] ?? k} ${n}`)
                        .join(", ") || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          {l.steps.some((s) => s.notes.length || s.tutor.length) ? (
            <div className="words">
              {l.steps.flatMap((s) => s.notes.map((n, i) => <p key={`n${s.index}-${i}`}><b>Step {s.index + 1}, your note:</b> {n}</p>))}
              {l.steps.flatMap((s) => s.tutor.map((q, i) => <p key={`q${s.index}-${i}`}><b>Step {s.index + 1}, you asked:</b> {q}</p>))}
            </div>
          ) : null}
        </section>
      ))}
    </main>
  );
}
