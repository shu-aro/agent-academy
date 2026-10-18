import { useEffect, useRef, useState } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/editor/editor.all";
// Python's rules (indent after a colon) registered up front, not lazily: typing straight after a file opens must indent.
import { conf as pythonConf, language as pythonLanguage } from "monaco-editor/esm/vs/basic-languages/python/python";
// Inline (a blob URL), so WebKit never fetches a separate worker file, which it refused with an access-control error.
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker&inline";
import { api, ApiError } from "../api";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
monaco.languages.register({ id: "python", extensions: [".py"] });
monaco.languages.setLanguageConfiguration("python", pythonConf);
monaco.languages.setMonarchTokensProvider("python", pythonLanguage);
monaco.editor.defineTheme("academy", {
  base: "vs-dark", inherit: true,
  rules: [
    { token: "comment", foreground: "6B8279" },
    { token: "string", foreground: "A3BA91" },
    { token: "keyword", foreground: "E6AD73" },
    { token: "number", foreground: "F2C76A" },
  ],
  colors: {
    "editor.background": "#070F0D", "editor.foreground": "#E5E4D6",
    "editorLineNumber.foreground": "#6B8279", "editorCursor.foreground": "#F2C76A",
    "editor.selectionBackground": "#F2C76A38", "editor.lineHighlightBackground": "#F2C76A0B",
  },
});

type Status = "loading" | "editing" | "saving" | "saved" | "missing" | "error" | "conflict";
interface FileBody { name: string; text: string; mtime: number }
// Monaco 0.52.2 exposes this on its model internally, but omits it from ITextModel.
interface TokenizedModel extends monaco.editor.ITextModel {
  tokenization: { forceTokenization: (lineNumber: number) => void };
}
interface Props {
  lessonId: string;
  file: string;
  registerFlush: (flush: () => Promise<void>) => void;
  onRun: () => void;
}

/** One real project file, with serialized saves and an explicit choice on an external edit. */
export default function Editor({ lessonId, file, registerFlush, onRun }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const mtime = useRef<number | null>(null);
  const dirty = useRef<string | null>(null);
  const conflict = useRef(false);
  const loaded = useRef(false);
  const loadVersion = useRef(0);
  const applying = useRef(false);
  const timer = useRef<number>();
  const chain = useRef(Promise.resolve());
  const runRef = useRef(onRun);
  runRef.current = onRun;
  const [status, setStatus] = useState<Status>("loading");
  const path = `/api/lessons/${lessonId}/workspace/file`;

  const enqueue = (text: string, force = false): Promise<void> => {
    const job = chain.current.then(async () => {
      if (conflict.current && !force) throw new Error(`${file} changed outside the lesson.`);
      setStatus("saving");
      try {
        const result = await api<{ mtime: number }>(path, {
          method: "PUT", body: JSON.stringify({ path: file, text, base_mtime: force ? null : mtime.current }),
        });
        mtime.current = result.mtime;
        if (dirty.current === text) dirty.current = null;
        conflict.current = false;
        setStatus(dirty.current === null ? "saved" : "editing");
      } catch (error) {
        if (dirty.current === null) dirty.current = text;
        if (error instanceof ApiError && error.status === 409) {
          conflict.current = true;
          setStatus("conflict");
        } else setStatus("error");
        throw error;
      }
    });
    chain.current = job.catch(() => undefined);
    return job;
  };
  const flush = async (): Promise<void> => {
    clearTimeout(timer.current);
    await chain.current;
    if (conflict.current) throw new Error(`${file} changed outside the lesson. Choose which version to keep first.`);
    while (dirty.current !== null) await enqueue(dirty.current);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => { registerFlush(() => flushRef.current()); }, [registerFlush]);

  const load = async (): Promise<void> => {
    clearTimeout(timer.current);
    const version = ++loadVersion.current;
    await chain.current;
    try {
      const body = await api<FileBody>(`${path}?path=${encodeURIComponent(file)}`);
      if (version !== loadVersion.current || !view.current) return;
      mtime.current = body.mtime;
      dirty.current = null;
      conflict.current = false;
      applying.current = true;
      view.current?.setValue(body.text);
      applying.current = false;
      loaded.current = true;
      view.current?.updateOptions({ readOnly: false });
      setStatus("saved");
    } catch (error) {
      if (version !== loadVersion.current) return;
      setStatus(error instanceof ApiError && error.status === 404 ? "missing" : "error");
    }
  };
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!host.current) return;
    const model = monaco.editor.createModel("", file.endsWith(".py") ? "python" : "plaintext") as TokenizedModel;
    const editor = monaco.editor.create(host.current, {
      model, theme: "academy", automaticLayout: true, readOnly: true,
      fontFamily: '"Monaspace Neon", monospace', fontSize: 14, lineHeight: 24,
      minimap: { enabled: false }, scrollBeyondLastLine: false, tabSize: 4, insertSpaces: true,
      autoIndent: "full", formatOnPaste: false, wordWrap: "on", padding: { top: 14 }, ariaLabel: `${file}, your code`,
      quickSuggestions: false, suggestOnTriggerCharacters: false, wordBasedSuggestions: "off",
      inlineSuggest: { enabled: false }, stickyScroll: { enabled: false },
      autoClosingBrackets: "never", autoClosingQuotes: "never",
    });
    view.current = editor;
    // Fast typing can outrun background tokenization in Chrome. Monaco skips Enter's
    // indentation rules then, so catch up through the cursor before it handles the key.
    const enter = editor.onKeyDown((event) => {
      const position = editor.getPosition();
      if (event.keyCode === monaco.KeyCode.Enter && position)
        model.tokenization.forceTokenization(position.lineNumber);
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current());
    const change = editor.onDidChangeModelContent(() => {
      if (applying.current || !loaded.current) return;
      dirty.current = editor.getValue();
      if (!conflict.current) setStatus("editing");
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flushRef.current().catch(() => undefined), 500);
    });
    void loadRef.current();
    return () => {
      loadVersion.current++;
      clearTimeout(timer.current);
      void flushRef.current().catch(() => undefined);
      change.dispose();
      enter.dispose();
      editor.dispose();
      model.dispose();
      view.current = null;
    };
  }, [lessonId, file]);

  const keepMine = () => {
    const text = dirty.current ?? view.current?.getValue() ?? "";
    void enqueue(text, true).then(() => flushRef.current()).catch(() => undefined);
  };

  return <div className="editor" data-file={file}>
    <div className="bar"><span>{file}</span><span className={`save ${status}`}>
      {status === "editing" ? "Editing…" : status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Couldn't save" : status === "loading" ? "Loading…" : ""}
    </span></div>
    {status === "conflict" ? <div className="notice" role="alert">
      <span>{file} changed outside the lesson. Which version do you want?</span>
      <span className="choices"><button type="button" onClick={keepMine}>Keep mine</button>
        <button type="button" onClick={() => void loadRef.current()}>Load the file</button></span>
    </div> : null}
    {status === "error" ? <p className="notice" role="alert">Couldn't save {file}. Your edit is still here.
      <button type="button" onClick={() => void (loaded.current ? flushRef.current() : loadRef.current()).catch(() => undefined)}>Retry</button>
    </p> : null}
    <div className="monaco-host" ref={host} hidden={status === "missing"} />
    {status === "missing" ? <p className="missing">This file is missing. Refresh the explorer after setting up your project.</p> : null}
  </div>;
}
