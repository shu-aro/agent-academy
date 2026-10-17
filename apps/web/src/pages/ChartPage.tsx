import { useEffect, useRef, useState } from "react";
import { ChartScene } from "../scenes/chart/ChartScene";
import { api } from "../api";
import { chartData, STATE_TXT, withProgress, type ChartData, type LessonProgress } from "../data/chart";
import "./chart.css";

/** Audit flags from the real query or from the one inside the hash: ?still, ?select=<id>, ?kindle=<seconds>. */
function readFlags(): URLSearchParams {
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash, q = hash.indexOf("?");
  if (q >= 0) new URLSearchParams(hash.slice(q + 1)).forEach((value, key) => params.set(key, value));
  return params;
}

/** The place whose lantern can be lit: the one in progress, if any. */
function currentPlace(data: ChartData): string | null {
  return data.places.find((p) => p.state === "cur")?.id ?? null;
}

/** The data once a place's lantern has been lit: practised, with its card's after-lit words. */
function afterLit(data: ChartData, id: string): ChartData {
  const card = data.cards[id];
  return {
    ...data,
    places: data.places.map((p) => (p.id === id ? { ...p, state: "prac" } : p)),
    cards: card ? { ...data.cards, [id]: { ...card, solo: "Practised", ...(card.afterLit ?? {}) } } : data.cards,
  };
}

export default function ChartPage() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ChartScene | null>(null);
  // The world is built once, from real progress when the engine answers (it's local, so that's quick).
  const [world, setWorld] = useState<ChartData | null>(null);
  const [data, setData] = useState<ChartData>(chartData);
  const [selected, setSelected] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [kindled, setKindled] = useState(false);
  const [bannerText, setBannerText] = useState("");
  const [failed, setFailed] = useState<string | null>(null);
  const currentRef = useRef<string | null>(currentPlace(chartData));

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
    const root = rootRef.current, host = worldRef.current, labelsRoot = labelsRef.current;
    if (!root || !host || !labelsRoot || !world) return;
    setData(world);
    currentRef.current = currentPlace(world);
    const flags = readFlags();
    const still = flags.has("still");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.classList.toggle("still", still);
    // A fresh canvas per mount: dispose() releases the WebGL context, so a canvas is never reused.
    const canvas = document.createElement("canvas");
    canvas.id = "world";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "3D map of Veilwood. Use the place names to explore.");
    host.appendChild(canvas);
    let scene: ChartScene;
    try {
      scene = new ChartScene(canvas, labelsRoot, world, { still, reducedMotion });
    } catch (err) {
      canvas.remove();
      setFailed(err instanceof Error ? err.message : "WebGL unavailable");
      return;
    }
    sceneRef.current = scene;
    scene.onSelect = (id) => {
      setSelected(id);
      if (id) setShown(id);
    };
    scene.onKindle = (phase, id) => {
      const label = world.places.find((p) => p.id === id)?.label ?? "";
      if (phase === "lit") {
        setBannerText(`${label} · practised`);
        setData((d) => ({ ...d, lit: d.lit + 1 }));
        const banner = bannerRef.current;
        if (banner) {
          banner.classList.remove("show");
          void banner.offsetWidth;
          banner.classList.add("show");
        }
      } else {
        setData((d) => afterLit(d, id));
        currentRef.current = null;
      }
    };
    scene.start();
    const select = flags.get("select");
    if (select) scene.select(select, false);
    const kindle = flags.get("kindle");
    if (kindle !== null && currentRef.current && scene.lightLantern(currentRef.current, parseFloat(kindle))) setKindled(true);

    const onResize = () => scene.resize();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") scene.deselect();
      if (e.key.toLowerCase() === "l" && currentRef.current && scene.lightLantern(currentRef.current)) setKindled(true);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      scene.dispose();
      sceneRef.current = null;
      canvas.remove();
    };
  }, [world]);

  const preview = () => {
    const scene = sceneRef.current, id = currentRef.current;
    if (scene && id && scene.lightLantern(id)) setKindled(true);
  };

  const previewOn = readFlags().has("preview");
  const place = shown ? data.places.find((p) => p.id === shown) : undefined;
  const card = shown ? data.cards[shown] : undefined;

  return (
    <div ref={rootRef} className="chart-root">
      <div ref={worldRef} />
      <div ref={labelsRef} id="labels" />
      <header className="ui title">
        <h1>Veilwood</h1>
        <p>
          <b id="tally">{data.lit}</b> of {data.total} lanterns lit
        </p>
      </header>
      <a className="ui back" href="#/">
        Back to the Lantern
      </a>
      <div className="ui legend" aria-label="Legend">
        <span><i className="d" />Demonstrated</span>
        <span><i className="p" />Practised</span>
        <span><i className="s" />Seen</span>
        <span><i className="f" />Not met yet</span>
      </div>
      <div className="ui hints">
        <span>Drag to turn · Scroll to zoom</span>
        {previewOn ? (
          <button className="preview" id="preview" type="button" onClick={preview} disabled={kindled || !currentRef.current}>
            Preview: light a lantern
          </button>
        ) : null}
      </div>
      <aside className={`card${selected ? " open" : ""}`} id="card" aria-live="polite">
        {place && card ? (
          <>
            <button className="x" type="button" aria-label="Close" onClick={() => sceneRef.current?.deselect()}>
              ×
            </button>
            <h2>{card.title ?? place.label}</h2>
            <p className="eb">{card.mis} · Rootfall Glade</p>
            <span className={`chip ${place.state}`}>{STATE_TXT[place.state]}</span>
            <p className="plain">{card.plain}</p>
            <p className="ev">{card.ev}</p>
            <p className="tracks">
              <span><b>Solo</b>{card.solo}</span>
              <span><b>With agents</b>{card.ag}</span>
            </p>
            {card.go ? (
              <a className="go" href={card.href ?? "#/"}>{card.go}</a>
            ) : place.state === "edge" ? (
              <span className="go" aria-disabled="true">Opens after the lessons before it</span>
            ) : (
              <a className="go" href={card.href ?? "#/chart"}>Revisit this lesson</a>
            )}
          </>
        ) : null}
      </aside>
      <div ref={bannerRef} className="banner" id="banner" aria-live="polite">
        <p>Lantern lit</p>
        <em>{bannerText}</em>
      </div>
      <div className="blackout" aria-hidden="true" />
      {failed ? <div className="noscript">The Chart couldn’t start: {failed}</div> : null}
    </div>
  );
}
