import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import ChartScene from "../scenes/chart/ChartScene";
import { CHART_DATA } from "../data/chart";
import "./chart.css";

function readParams(search: string, hash: string) {
  const searchParams = new URLSearchParams(search);
  const hashParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1).split("?")[1] ?? "" : "");
  const still = searchParams.has("still") || hashParams.has("still");
  const select = searchParams.get("select") ?? hashParams.get("select") ?? undefined;
  const kindle = searchParams.get("kindle") ?? hashParams.get("kindle") ?? undefined;
  return { still, select, kindle };
}

export default function ChartPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ChartScene | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const labels = labelsRef.current;
    if (!canvas || !labels) return;
    const { still, select, kindle } = readParams(window.location.search, window.location.hash);
    const scene = new ChartScene(
      canvas,
      labels,
      CHART_DATA as any,
      { still, reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches },
    );
    sceneRef.current = scene;
    scene.start();
    if (select) {
      scene.select(select);
    }
    if (kindle) {
      scene.lightLantern(kindle);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") scene.deselect();
      if (e.key.toLowerCase() === "l") scene.lightLantern();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  return (
    <main className="chart-root">
      <canvas
        id="world"
        ref={canvasRef}
        aria-label="3D map of Veilwood. Use the place names to explore."
        role="img"
      />
      <div id="labels" ref={labelsRef} />
      <header className="ui title">
        <p className="k">The Chart</p>
        <h1>Veilwood</h1>
        <p>
          <b id="tally">6</b> of 25 lanterns lit
        </p>
      </header>
      <Link className="ui back" to="/">
        Back to the lantern
      </Link>
      <div className="ui legend" aria-label="Legend">
        <span>
          <i className="d" />
          Demonstrated
        </span>
        <span>
          <i className="p" />
          Practised
        </span>
        <span>
          <i className="s" />
          Seen
        </span>
        <span>
          <i className="f" />
          Not met yet
        </span>
      </div>
      <div className="ui hints">
        <span>Drag to turn · Scroll to zoom</span>
        <button className="preview" id="preview" type="button">
          Preview: light a lantern
        </button>
      </div>
      <aside className="card" id="card" aria-live="polite" />
      <div className="banner" id="banner" aria-live="polite">
        <p>Lantern lit</p>
        <em>Loops · practised</em>
      </div>
      <div className="blackout" aria-hidden="true" />
      <noscript>
        <div className="noscript">The Chart needs JavaScript and WebGL.</div>
      </noscript>
    </main>
  );
}
