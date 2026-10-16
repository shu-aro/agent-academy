import { useCallback, useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { LanternScene } from "../scenes/lantern/LanternScene";
import { lantern } from "../data/lantern";
import "./lantern.css";

/** True when an audit asked for a still frame, in the real query or in the one inside the hash. */
function stillRequested(): boolean {
  return window.location.search.includes("still") || window.location.hash.includes("still");
}

export default function LanternPage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<LanternScene | null>(null);
  const leavingRef = useRef(false);
  const navigate = useNavigate();

  // Continue: push into the scene, hold, then ease back, as in the concept. Ignored while it runs.
  const go = useCallback(() => {
    const container = containerRef.current;
    const scene = sceneRef.current;
    if (!container || !scene || leavingRef.current) return;
    leavingRef.current = true;
    container.classList.add("leaving");
    void scene.continueTransition().then(() => {
      container.classList.remove("leaving");
      leavingRef.current = false;
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const still = stillRequested();
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.classList.toggle("still", still);
    const scene = new LanternScene(canvas, { still, reducedMotion });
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
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("keydown", onKeyDown);
      scene.dispose();
      sceneRef.current = null;
      leavingRef.current = false;
    };
  }, [go, navigate]);

  const title = lantern.place;
  const demonstrated = lantern.demonstratedCount;
  const lit = lantern.litCount;
  const total = lantern.totalCount;

  return (
    <div ref={containerRef} className="lantern-root">
      <canvas ref={canvasRef} id="scene" aria-hidden="true" />
      <div className="shade" aria-hidden="true" />
      <main className="rest" aria-labelledby="place">
        <p className="eyebrow">{lantern.eyebrow}</p>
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
          </span>
          <span className="mission">{lantern.mission}</span>
          <span className="next">{lantern.nextStep}</span>
        </button>
        <nav className="paths" aria-label="Elsewhere">
          {lantern.paths.map((p) => (
            <a key={p.label} href={p.href}>
              {p.label}
              {"badge" in p && p.badge ? <sup>{p.badge}</sup> : null}
            </a>
          ))}
        </nav>
      </main>
      <footer className="lit" aria-label={`${lit} of ${total} lanterns lit`}>
        <div className="dots" id="dots" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => {
            const on = i < lit;
            const cls = on ? (i < demonstrated ? "on demo" : "on") : "";
            return <i key={i} className={cls} style={on ? ({ "--i": i } as CSSProperties) : undefined} />;
          })}
        </div>
        <p>
          <b>{lit}</b> of {total} lanterns lit
        </p>
      </footer>
      <p className="hint" aria-hidden="true">
        {lantern.hint}
      </p>
      <div className="travel" aria-live="polite">
        <p>
          {lantern.travelTitle}
          <em>{lantern.travelEm}</em>
        </p>
      </div>
      <div className="blackout" aria-hidden="true" />
    </div>
  );
}
