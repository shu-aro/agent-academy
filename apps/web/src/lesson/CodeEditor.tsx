import { useEffect, useRef, useState } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { python } from "@codemirror/lang-python";
import { classHighlighter } from "@lezer/highlight";

import { ApiError, api } from "../api";

interface FileBody {
  name: string;
  text: string;
  mtime: number;
}

const theme = EditorView.theme(
  {
    "&": { backgroundColor: "transparent", color: "var(--vellum)", height: "100%" },
    ".cm-scroller": { fontFamily: "var(--f-code)", fontSize: "14.5px", lineHeight: "1.8" },
    ".cm-content": { padding: "14px 0", caretColor: "var(--grace)" },
    ".cm-gutters": { backgroundColor: "transparent", color: "var(--mist-3)", border: "none" },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 14px 0 18px", minWidth: "44px" },
    ".cm-activeLine": { backgroundColor: "rgba(242, 199, 106, 0.045)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--mist)" },
    ".cm-cursor": { borderLeftColor: "var(--grace)", borderLeftWidth: "2px" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "rgba(242, 199, 106, 0.22) !important" },
    "&.cm-focused": { outline: "none" },
    ".cm-matchingBracket": { backgroundColor: "rgba(242, 199, 106, 0.18)", outline: "none" },
  },
  { dark: true },
);

type Status = "loading" | "editing" | "saving" | "saved" | "missing" | "error" | "conflict";

interface Props {
  lessonId: string;
  file: string;
  /** Hands the page a function that saves every edit on screen and resolves once it's on disk, or rejects. */
  registerFlush: (flush: () => Promise<void>) => void;
  /** Bumped by the page after setup, so the editor reloads from disk. */
  reloadKey: number;
  onRun: () => void;
  onMissing: () => void;
}

/** His real file on disk, edited in place. Saves one at a time shortly after he stops typing; Cmd+Enter runs it.
 *  An edit is never dropped: a failed save keeps it dirty, leaving the editor saves it, and a file changed
 *  elsewhere asks which version to keep. */
export default function CodeEditor({ lessonId, file, registerFlush, reloadKey, onRun, onMissing }: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const view = useRef<EditorView | null>(null);
  const mtime = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef<string | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const conflict = useRef(false);
  const runRef = useRef(onRun);
  runRef.current = onRun;
  const missingRef = useRef(onMissing);
  missingRef.current = onMissing;
  const [status, setStatus] = useState<Status>("loading");
  const path = `/api/lessons/${lessonId}/files/${encodeURIComponent(file)}`;

  const setDoc = (text: string) => {
    const v = view.current;
    if (v && v.state.doc.toString() !== text) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
  };

  /** One save after another, each against the mtime the previous one left. */
  const enqueue = (text: string, force = false): Promise<void> => {
    const job = chain.current.then(async () => {
      setStatus("saving");
      try {
        const r = await api<{ mtime: number }>(path, { method: "PUT", body: JSON.stringify({ text, base_mtime: force ? null : mtime.current }) });
        mtime.current = r.mtime;
        if (dirty.current === text) dirty.current = null;
        setStatus(dirty.current === null ? "saved" : "editing");
      } catch (e) {
        if (dirty.current === null) dirty.current = text;
        if (e instanceof ApiError && e.status === 409) {
          conflict.current = true;
          setStatus("conflict");
        } else setStatus("error");
        throw e;
      }
    });
    chain.current = job.catch(() => undefined);
    return job;
  };

  /** Save what's on screen now and wait for every save before it. Rejects if the file isn't safely on disk. */
  const flush = async (): Promise<void> => {
    window.clearTimeout(timer.current);
    if (conflict.current) throw new Error(`${file} changed outside the lesson. Choose which version to keep first.`);
    if (dirty.current !== null) await enqueue(dirty.current);
    else await chain.current;
    if (dirty.current !== null) throw new Error(`Couldn't save ${file}.`);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => registerFlush(() => flushRef.current()), [registerFlush]);

  const load = async () => {
    try {
      const body = await api<FileBody>(path);
      mtime.current = body.mtime;
      dirty.current = null;
      conflict.current = false;
      setDoc(body.text);
      setStatus("saved");
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setStatus("missing");
        missingRef.current();
      } else setStatus("error");
    }
  };
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: "",
        extensions: [
          lineNumbers(),
          history(),
          drawSelection(),
          highlightActiveLine(),
          indentOnInput(),
          bracketMatching(),
          indentUnit.of("    "),
          python(),
          syntaxHighlighting(classHighlighter),
          keymap.of([{ key: "Mod-Enter", run: () => (runRef.current(), true) }, indentWithTab, ...defaultKeymap, ...historyKeymap]),
          theme,
          EditorView.contentAttributes.of({ "aria-label": `${file}, your code` }),
          EditorView.updateListener.of((u) => {
            if (!u.docChanged || !u.transactions.some((t) => ["input", "delete", "undo", "redo", "move"].some((k) => t.isUserEvent(k)))) return;
            dirty.current = u.state.doc.toString();
            if (!conflict.current) setStatus("editing");
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => void flushRef.current().catch(() => undefined), 500);
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      // Leaving the step mid-edit still saves the edit.
      window.clearTimeout(timer.current);
      if (dirty.current !== null && !conflict.current) void enqueue(dirty.current).catch(() => undefined);
      v.destroy();
      view.current = null;
    };
    // The editor is built once per file; the callbacks read the latest values through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId, file]);

  useEffect(() => {
    void loadRef.current();
  }, [lessonId, file, reloadKey]);

  const keepMine = () => {
    conflict.current = false;
    const text = dirty.current ?? view.current?.state.doc.toString() ?? "";
    void enqueue(text, true).catch(() => undefined);
  };

  return (
    <div className="editor">
      <div className="bar">
        <span>{file}</span>
        <span className={`save ${status}`}>
          {status === "editing" ? "Editing…" : status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Couldn't save" : ""}
        </span>
      </div>
      {status === "conflict" ? (
        <div className="notice" role="alert">
          <span>{file} changed outside the lesson. Which version do you want?</span>
          <span className="choices">
            <button type="button" onClick={keepMine}>Keep mine</button>
            <button type="button" onClick={() => void loadRef.current()}>Load the file</button>
          </span>
        </div>
      ) : null}
      {status === "error" ? (
        <p className="notice" role="alert">
          Couldn't save {file}. Your edit is still here; it saves on your next change or run.
        </p>
      ) : null}
      <div className="cm-host" ref={host} hidden={status === "missing"} />
      {status === "missing" ? <p className="missing">Your Scout folder isn't set up yet. Use the setup step to create it.</p> : null}
    </div>
  );
}
