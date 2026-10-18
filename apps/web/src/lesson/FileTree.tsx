import { useEffect, useState } from "react";
import { api } from "../api";

interface Entry { path: string; kind: "dir" | "file"; size?: number }
interface Tree { repo: string; exists: boolean; entries: Entry[] }

/** The real project tree, with foldable folders and a refresh after terminal edits. */
export default function FileTree({ lessonId, reloadKey, active, onOpen }: {
  lessonId: string; reloadKey: number; active: string; onOpen: (path: string) => void;
}) {
  const [tree, setTree] = useState<Tree | null>(null);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api<Tree>(`/api/lessons/${lessonId}/workspace`).then((value) => {
      if (live) { setTree(value); setError(null); }
    }).catch((e: unknown) => live && setError(e instanceof Error ? e.message : "Couldn't load files."));
    return () => { live = false; };
  }, [lessonId, reloadKey, refresh]);
  const entries = [...(tree?.entries ?? [])].sort((a, b) => a.path.localeCompare(b.path));
  return <aside className="file-tree" aria-label="Project files">
    <div className="tree-heading"><span>Explorer</span><button type="button" aria-label="Refresh files" onClick={() => setRefresh((n) => n + 1)}>↻</button></div>
    {error ? <p role="alert">{error}</p> : null}
    {tree?.exists === false ? <p>Set up your project to see its files.</p> : null}
    <ul aria-label="Project tree">{entries.filter((entry) => ![...folded].some((folder) => entry.path.startsWith(folder + "/"))).map((entry) =>
      <li key={entry.path} style={{ paddingLeft: `${entry.path.split("/").length * 10}px` }}>
        <button type="button" className={entry.path === active ? "selected" : ""} title={entry.path}
          aria-label={entry.kind === "file" ? `Open ${entry.path}` : `Toggle ${entry.path}`}
          aria-expanded={entry.kind === "dir" ? !folded.has(entry.path) : undefined}
          onClick={() => entry.kind === "file" ? onOpen(entry.path) : setFolded((old) => {
            const next = new Set(old); if (next.has(entry.path)) next.delete(entry.path); else next.add(entry.path); return next;
          })}>{entry.kind === "dir" ? folded.has(entry.path) ? "▸ " : "▾ " : "· "}{entry.path.split("/").at(-1)}</button>
      </li>)}
    </ul>
  </aside>;
}
