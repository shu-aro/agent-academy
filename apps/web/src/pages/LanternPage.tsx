import { useCallback, useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { PaintingScene } from "../scenes/lantern/PaintingScene";
import { lantern, painting } from "../data/lantern";
import { useCurrentLesson } from "../data/lessons";
import "./lantern.css";

/** True when an audit asked for a still frame, in the real query or in the one inside the hash. */
function stillRequested(): boolean {
  return window.location.search.includes("still") || window.location.hash.includes("still");
}

export default function LanternPage() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PaintingScene | null>(null);
  const leavingRef = useRef(false);
  const navigate = useNavigate();
  const current = useCurrentLesson();
  const lessonRef = useRef(current.id);
  lessonRef.current = current.id;

  // Continue: push into the scene and travel into the current lesson. Ignored while it runs.
  const go = useCallback(() => {
    const container = containerRef.current;
    const scene = sceneRef.current;
    if (!container || !scene || leavingRef.current) return;
    leavingRef.current = true;
    container.classList.add("leaving");
    void scene.continueTransition().then(() => {
      leavingRef.current = false;
      navigate(`/lesson/${lessonRef.current}`);
    });
  }, [navigate]);

  useEffect(() => {
    const host = hostRef.current;
    const container = containerRef.current;
    if (!host || !container) return;
    // A fresh canvas per mount: dispose() releases the WebGL context, so a canvas is never reused.
    const canvas = document.createElement("canvas");
    canvas.id = "scene";
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);
    const still = stillRequested();
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.classList.toggle("still", still);
    const scene = new PaintingScene(canvas, painting, { still, reducedMotion });
    sceneRef.current = scene;
    scene.start();

    const onResize = () => scene.resize();
    const onPointerMove = (e: PointerEvent) => scene.setPointer(e.clientX, e.clientY);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("a")) return;
      const k = e.key.toLowerCase();
      if (k === "enter") go();
      if (k === "c") navigate("/chart");
      if (k === "w") navigate("/world");
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("keydown", onKeyDown);
      scene.dispose();
      canvas.remove();
      sceneRef.current = null;
      leavingRef.current = false;
    };
  }, [go, navigate]);

  const title = lantern.place;
  const nextLine =
    current.step > 0
      ? `Step ${current.step + 1} of ${current.stepCount}, where you left off.`
      : current.number === 1
        ? "Six startup updates, and your call on which deserve a look."
        : "Start from the top.";

  return (
    <div ref={containerRef} className="lantern-root">
      <div ref={hostRef} />
      <div className="shade" aria-hidden="true" />
      <main className="rest" aria-labelledby="place">
        <h1 className="place" id="place" aria-label={title}>
          {[...title].map((c, i) =>
            c === " " ? (
              <span key={i} className="sp" aria-hidden="true" />
            ) : (
              <span key={i} className="ch" style={{ "--i": i } as CSSProperties} aria-hidden="true">
                {c}
              </span>
            ),
          )}
        </h1>
        <svg className="rule" viewBox="0 0 330 12" aria-hidden="true">
          <line x1="0" y1="6" x2="155" y2="6" />
          <path d="M165 1 L170 6 L165 11 L160 6 Z" />
          <line x1="330" y1="6" x2="175" y2="6" />
        </svg>
        <button className="continue" id="continue" type="button" onClick={go}>
          <span className="row">
            <span className="gem" aria-hidden="true" />
            <span className="label">{lantern.continueLabel}</span>
            <kbd aria-hidden="true">Enter</kbd>
          </span>
          <span className="mission">
            Lesson {current.number} · {current.title}
          </span>
          <span className="next">{nextLine}</span>
        </button>
        <nav className="paths" aria-label="Elsewhere">
          <a href="#/world">
            Walk Veilwood
            <kbd aria-hidden="true">W</kbd>
          </a>
          <a href="#/chart">
            {lantern.chartLabel}
            <kbd aria-hidden="true">C</kbd>
          </a>
        </nav>
      </main>
      <footer className="lit" aria-label={`${current.done} of ${current.total} lessons done in ${title}`}>
        <div className="dots" id="dots" aria-hidden="true">
          {Array.from({ length: current.total }, (_, i) => {
            const cls = i < current.done ? "on" : i === current.done ? "here" : "";
            return <i key={i} className={cls} style={i < current.done ? ({ "--i": i } as CSSProperties) : undefined} />;
          })}
        </div>
        <p>
          <b>{current.done}</b> of {current.total} lessons
        </p>
      </footer>
      <div className="travel" aria-live="polite">
        <p>
          Lesson {current.number}
          <em>{current.title}</em>
        </p>
      </div>
      <div className="blackout" aria-hidden="true" />
    </div>
  );
}
