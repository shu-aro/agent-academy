import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { chartData, withProgress, type ChartData, type LessonProgress } from "../data/chart";
import { WorldScene, type WorldSpec } from "../scenes/world/WorldScene";
import "./world.css";

/** Audit flags from the real query or from the one inside the hash: ?still, ?progress=<lessons done>. */
function readFlags(): URLSearchParams {
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash, q = hash.indexOf("?");
  if (q >= 0) new URLSearchParams(hash.slice(q + 1)).forEach((value, key) => params.set(key, value));
  return params;
}

/** The trail's lanterns from his real progress (or, for a preview, as if the first N lessons were done). */
function toSpec(world: ChartData, previewDone: number | null): WorldSpec {
  const main = world.places.filter((p) => p.id !== "cs101-side");
  return {
    start: null,
    lanterns: world.places.map((p) => {
      const num = p.id === "cs101-side" ? null : Number(p.id.slice(-2));
      if (previewDone !== null && num !== null) {
        const i = main.findIndex((m) => m.id === p.id);
        return { id: p.id, num, label: p.label, state: i < previewDone ? "done" : i === previewDone ? "cur" : "locked" };
      }
      const state = p.state === "prac" || p.state === "demo" ? "done" : p.state === "cur" ? "cur" : "locked";
      return { id: p.id, num, label: p.label, state };
    }),
  };
}

export default function WorldPage() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<WorldScene | null>(null);
  const navigate = useNavigate();
  const [world, setWorld] = useState<ChartData | null>(null);
  const [ready, setReady] = useState(false);
  const [near, setNear] = useState<string | null>(null);
  const [resting, setResting] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);

  useEffect(() => {
    let live = true;
    api<LessonProgress[]>("/api/lessons")
      .then((lessons) => live && setWorld(withProgress(chartData, lessons)))
      .catch(() => live && setWorld(chartData));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !world) return;
    const flags = readFlags();
    const preview = flags.get("progress");
    const still = flags.has("still");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A fresh canvas per mount: dispose() releases the WebGL context, so a canvas is never reused.
    const canvas = document.createElement("canvas");
    canvas.className = "world-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Rootfall Glade in 3D. Walk with W A S D or the arrow keys; E rests at a lantern.");
    host.appendChild(canvas);
    const scene = new WorldScene(canvas, toSpec(world, preview !== null ? Number(preview) : null), { still, reducedMotion, faceTree: flags.has("tree"), raw: flags.has("raw") });
    sceneRef.current = scene;
    scene.onReady = () => setReady(true);
    scene.onNear = (id) => setNear(id);
    scene.onRest = (id) => setResting(id);
    scene.onBlocked = (message) => {
      setToast(message);
      clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 3200);
    };
    scene.start();
    const onResize = () => scene.resize();
    addEventListener("resize", onResize);
    return () => {
      removeEventListener("resize", onResize);
      clearTimeout(toastTimer.current);
      scene.dispose();
      sceneRef.current = null;
      canvas.remove();
    };
  }, [world]);

  const card = resting && world ? world.cards[resting] : undefined;
  const place = near && world ? world.places.find((p) => p.id === near) : undefined;
  const lit = world?.places.filter((p) => p.state === "prac" || p.state === "demo").length ?? 0;

  // Esc stands him up from a lantern, or leaves the world; Enter opens the lesson he's resting at.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        if (resting) {
          sceneRef.current?.standUp();
          setResting(null);
        } else navigate("/");
      }
      if (e.key === "Enter" && resting && card?.href) window.location.hash = card.href.slice(1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [resting, card, navigate]);

  return (
    <div className={`world-root${ready ? " ready" : ""}`}>
      <div ref={hostRef} />
      <div className="veil" aria-hidden={ready}>
        <p>Lighting the lanterns…</p>
      </div>
      <header className="hud">
        <h1>Rootfall Glade</h1>
        <p>
          <b>{lit}</b> of 15 lanterns lit
        </p>
      </header>
      {place && !resting ? (
        <div className="prompt" role="status">
          <kbd>E</kbd>
          <span>
            Rest at the lantern · <b>{place.label}</b>
          </span>
        </div>
      ) : null}
      {card && resting ? (
        <aside className="rest-card" aria-live="polite">
          <p className="eb">{card.mis} · Rootfall Glade</p>
          <h2>{card.title}</h2>
          <p className="plain">{card.plain}</p>
          <p className="ev">{card.ev}</p>
          <div className="actions">
            {card.href ? (
              <a className="go" href={card.href}>
                {card.go ?? "Open the lesson"} <kbd>Enter</kbd>
              </a>
            ) : null}
            <button
              type="button"
              className="stay"
              onClick={() => {
                sceneRef.current?.standUp();
                setResting(null);
              }}
            >
              Keep exploring <kbd>Esc</kbd>
            </button>
          </div>
        </aside>
      ) : null}
      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
      <footer className="keys" aria-label="Controls">
        <span><kbd>W A S D</kbd> walk</span>
        <span><kbd>Shift</kbd> run</span>
        <span>Drag to look · scroll to zoom</span>
        <span><kbd>E</kbd> rest</span>
        <span><kbd>Esc</kbd> leave</span>
      </footer>
    </div>
  );
}
