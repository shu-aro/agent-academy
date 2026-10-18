import { useEffect, useRef, useState } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

export type SendInput = (data: string) => Promise<void>;

/** A real terminal that authenticates before input and replaces its buffer with replay on reconnect. */
export default function Terminal({ lessonId, registerInput }: {
  lessonId: string; registerInput: (send: SendInput) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Connecting…");
  useEffect(() => {
    if (!host.current) return;
    const terminal = new XTerm({
      fontFamily: '"Monaspace Neon", monospace', fontSize: 13, cursorBlink: true, scrollback: 3000,
      screenReaderMode: true,
      theme: { background: "#070F0D", foreground: "#E5E4D6", cursor: "#F2C76A", selectionBackground: "#F2C76A38" },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host.current);
    let socket: WebSocket | null = null;
    let disposed = false, authenticated = false, ended = false;
    let retry: number | undefined;
    let attempt = 0;
    const sendSize = () => {
      if (socket?.readyState === WebSocket.OPEN && authenticated)
        socket.send(JSON.stringify({ type: "resize", cols: terminal.cols, rows: terminal.rows }));
    };
    const resize = () => { if (!disposed) { fit.fit(); sendSize(); } };
    const observer = new ResizeObserver(resize);
    observer.observe(host.current);
    void document.fonts.ready.then(resize);
    const send: SendInput = async (data) => {
      if (!socket || socket.readyState !== WebSocket.OPEN || !authenticated || ended)
        throw new Error("The terminal isn't connected yet. Try again when it is ready.");
      socket.send(JSON.stringify({ type: "input", data }));
    };
    registerInput(send);
    const keyboard = terminal.onData((data) => { void send(data).catch(() => undefined); });
    const connect = () => {
      if (disposed) return;
      authenticated = false;
      let first = true;
      socket = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/lessons/${encodeURIComponent(lessonId)}/terminal`);
      const current = socket;
      current.onopen = () => {
        let token = "";
        try { token = localStorage.getItem("academy-token") ?? ""; } catch { /* Auth failure is shown below. */ }
        current.send(JSON.stringify({ type: "auth", token }));
      };
      current.onmessage = (event: MessageEvent<string>) => {
        if (disposed || current !== socket) return;
        const frame = JSON.parse(event.data) as { type: string; data?: string; code?: number };
        if (frame.type === "output") {
          if (first) {
            terminal.reset(); first = false; authenticated = true; attempt = 0;
            setStatus("Connected"); resize();
          }
          terminal.write(frame.data ?? "");
        } else if (frame.type === "exit") {
          ended = true; authenticated = false; setStatus(`Shell exited (${frame.code ?? "unknown"})`);
        }
      };
      current.onclose = (event) => {
        if (disposed || ended || current !== socket) return;
        authenticated = false;
        if ([4401, 4403, 4409].includes(event.code)) {
          setStatus(event.code === 4409 ? event.reason || "Set up your project first." : "Open the lesson from the Academy app to connect the terminal.");
          return;
        }
        setStatus("Reconnecting…");
        retry = window.setTimeout(connect, Math.min(500 * 2 ** attempt++, 5000));
      };
      current.onerror = () => current.close();
    };
    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      observer.disconnect(); keyboard.dispose();
      if (socket) { socket.onclose = null; socket.onerror = null; socket.close(); }
      terminal.dispose();
    };
  }, [lessonId, registerInput]);
  return <section className="term" aria-label="Project terminal">
    <div className="bar"><span>Terminal</span><span role="status" className="terminal-status">{status}</span></div>
    <div ref={host} className="xterm-host" />
  </section>;
}
