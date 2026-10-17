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

interface Props {
  lessonId: string;
  file: string;
  /** Hands the page a function that saves any unsaved edit now, so runs and checks see what's on screen. */
  registerFlush: (flush: () => Promise<void>) => void;
  /** Bumped by the page after setup or a run, so the editor reloads from disk. */
  reloadKey: number;
  onRun: () => void;
  onMissing: () => void;
}

/** His real file on disk, edited in place. Saves shortly after he stops typing; Cmd+Enter runs it. */
export default function CodeEditor({ lessonId, file, registerFlush, reloadKey, onRun, onMissing }: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const view = useRef<EditorView | null>(null);
  const mtime = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const runRef = useRef(onRun);
  runRef.current = onRun;
  const pending = useRef<string | null>(null);
  const [status, setStatus] = useState<"loading" | "editing" | "saved" | "saving" | "missing" | "error">("loading");
  const [notice, setNotice] = useState<string | null>(null);
  const path = `/api/lessons/${lessonId}/files/${encodeURIComponent(file)}`;

  const save = (text: string): Promise<void> => {
    setStatus("saving");
    return api<{ mtime: number }>(path, { method: "PUT", body: JSON.stringify({ text, base_mtime: mtime.current }) })
      .then((r) => {
        mtime.current = r.mtime;
        setStatus(pending.current === null ? "saved" : "editing");
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 409) {
          setNotice(`${file} changed outside the lesson, so the editor loaded the new version.`);
          return load();
        }
        setStatus("error");
      });
  };

  /** Save the latest edit right away, if there is one. */
  const flush = (): Promise<void> => {
    window.clearTimeout(timer.current);
    const text = pending.current;
    pending.current = null;
    return text === null ? Promise.resolve() : save(text);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => registerFlush(() => flushRef.current()), [registerFlush]);

  const load = async () => {
    try {
      const body = await api<FileBody>(path);
      mtime.current = body.mtime;
      const v = view.current;
      if (v && v.state.doc.toString() !== body.text) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: body.text } });
      setStatus("saved");
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setStatus("missing");
        onMissing();
      } else setStatus("error");
    }
  };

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
            if (!u.docChanged || !u.transactions.some((t) => t.isUserEvent("input") || t.isUserEvent("delete") || t.isUserEvent("undo") || t.isUserEvent("redo") || t.isUserEvent("move"))) return;
            window.clearTimeout(timer.current);
            pending.current = u.state.doc.toString();
            setStatus("editing");
            timer.current = window.setTimeout(() => void flushRef.current(), 500);
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      window.clearTimeout(timer.current);
      v.destroy();
      view.current = null;
    };
    // The editor is created once per file; save and load read the latest refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId, file]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId, file, reloadKey]);

  return (
    <div className="editor">
      <div className="bar">
        <span>{file}</span>
        <span className={`save ${status}`}>{status === "editing" ? "Editing…" : status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Couldn't save" : ""}</span>
      </div>
      {notice ? (
        <p className="notice" role="status">
          {notice}
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">×</button>
        </p>
      ) : null}
      <div className="cm-host" ref={host} hidden={status === "missing"} />
      {status === "missing" ? <p className="missing">Your Scout folder isn't set up yet. Use the setup step to create it.</p> : null}
    </div>
  );
}
