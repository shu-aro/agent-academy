import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import Editor from "./Editor";
import FileTree from "./FileTree";
import Terminal, { type SendInput } from "./Terminal";

/** The project explorer, open editors and a terminal with an adjustable split. */
export default function Playground({ lessonId, target, ready, reloadKey, registerFlush, registerInput, onRun }: {
  lessonId: string; target: string; ready: boolean | null; reloadKey: number;
  registerFlush: (flush: () => Promise<void>) => void; registerInput: (send: SendInput) => void; onRun: () => void;
}) {
  const [tabs, setTabs] = useState<string[]>([]);
  const [active, setActive] = useState("");
  const [explorer, setExplorer] = useState(true);
  const [split, setSplit] = useState(60);
  const flushers = useRef(new Map<string, () => Promise<void>>());
  const surface = useRef<HTMLDivElement>(null);
  const open = useCallback((file: string) => {
    setTabs((old) => old.includes(file) ? old : [...old, file]);
    setActive(file);
  }, []);
  useEffect(() => { if (ready && target) open(target); }, [ready, target, open]);
  useEffect(() => registerFlush(async () => {
    for (const flush of flushers.current.values()) await flush();
  }), [registerFlush]);
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !surface.current) return;
    const bounds = surface.current.getBoundingClientRect();
    setSplit(Math.max(20, Math.min(80, 100 * (event.clientY - bounds.top) / bounds.height)));
  };
  return <section className="playground" aria-label="Playground">
    <div className="playground-heading"><button type="button" aria-expanded={explorer} onClick={() => setExplorer((old) => !old)}>
      {explorer ? "Hide explorer" : "Show explorer"}</button><span>Playground</span></div>
    <div className={`playground-body ${explorer ? "with-explorer" : ""}`}>
      {explorer ? <FileTree lessonId={lessonId} reloadKey={reloadKey} active={active} onOpen={open} /> : null}
      <div className="playground-split" ref={surface} style={{ gridTemplateRows: `minmax(0, ${split}fr) 8px minmax(0, ${100 - split}fr)` }}>
        <div className="editors">
          <div className="file-tabs" role="tablist" aria-label="Open files">{tabs.map((file) =>
            <button key={file} type="button" role="tab" aria-selected={active === file} onClick={() => setActive(file)}>{file}</button>)}
          </div>
          {!tabs.length ? <p className="playground-empty">{ready ? "Open a file from the explorer." : "Set up your project in the lesson to start coding."}</p> : null}
          {tabs.map((file) => <div className="file-pane" key={file} hidden={active !== file} role="tabpanel" aria-label={file}>
            <Editor lessonId={lessonId} file={file} registerFlush={(flush) => { flushers.current.set(file, flush); }} onRun={onRun} />
          </div>)}
        </div>
        <div className="splitter" role="separator" aria-label="Editor and terminal split" aria-orientation="horizontal"
          aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(split)} tabIndex={0}
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={drag}
          onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
          onKeyDown={(event) => { if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault(); event.stopPropagation(); setSplit((old) => Math.max(20, Math.min(80, old + (event.key === "ArrowUp" ? -5 : 5))));
          } }} />
        {ready ? <Terminal lessonId={lessonId} registerInput={registerInput} /> : <div className="term playground-empty">Your terminal opens after project setup.</div>}
      </div>
    </div>
  </section>;
}
