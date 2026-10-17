import { Fragment, type ReactNode } from "react";
import { classHighlighter, highlightCode } from "@lezer/highlight";
import { pythonLanguage } from "@codemirror/lang-python";

// Lesson prose is plain markdown with three inline marks: `code`, **bold** and *italic*. Nothing else is
// interpreted, and React escapes the rest, so lesson text can never inject markup.
const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g;

function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const k = `${key}-${i}`;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 1) return <code key={k}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 3) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={k}>{part.slice(1, -1)}</em>;
    return <Fragment key={k}>{part}</Fragment>;
  });
}

/** Paragraphs from blank-line breaks; single newlines fold into spaces, as in markdown. */
export function Prose({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  return (
    <div className={className}>
      {paragraphs.map((p, i) => (
        <p key={i}>{inline(p, String(i))}</p>
      ))}
    </div>
  );
}

/** One line of inline-marked text, for labels and prompts. */
export function Inline({ text }: { text: string }) {
  return <>{inline(text.replace(/\s*\n\s*/g, " ").trim(), "l")}</>;
}

/** Python highlighted with the same token classes the editor uses (tok-keyword, tok-string, ...). */
export function Highlighted({ code, language = "python" }: { code: string; language?: "python" | "text" }) {
  if (language === "text") return <>{code}</>;
  const out: ReactNode[] = [];
  highlightCode(
    code,
    pythonLanguage.parser.parse(code),
    classHighlighter,
    (text, classes) => out.push(classes ? <span key={out.length} className={classes}>{text}</span> : text),
    () => out.push("\n"),
  );
  return <>{out}</>;
}
