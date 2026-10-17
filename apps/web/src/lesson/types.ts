// Shapes from the lesson engine (docs/build/w14-lesson-engine.md). The page renders these; the server owns them.

export interface Update {
  n: number;
  company: string;
  headline: string;
  source_label: string;
  posted: string;
  [field: string]: unknown;
}

export type Block =
  | { kind: "md"; text: string }
  | { kind: "cards"; src: string; items: Update[] }
  | { kind: "choose"; src: string; items: Update[]; save: string; min_each: number }
  | { kind: "write"; save: string; placeholder?: string | null }
  | { kind: "python"; code: string }
  | { kind: "text"; code: string }
  | { kind: "shell"; code: string; commands: string[] }
  | { kind: "predict"; id: string; prompt: string }
  | { kind: "deeper"; text: string }
  | { kind: "setup"; file: string }
  | { kind: "signal"; src: string; items: Update[]; save: string }
  | { kind: "task"; zone: string; file: string; text: string }
  | { kind: "check"; checks: { id: string; role: string }[] }
  | { kind: "map"; practised: string[] }
  | { kind: "policy"; src: string; items: Update[]; save: string; rows: string; cols: string; verdicts: string[]; fresh: string | null }
  | { kind: "decide"; save: string; options: string[]; prompt: string };

export interface Step {
  index: number;
  title: string;
  blocks: Block[];
}

export interface Lesson {
  id: string;
  course: string;
  title: string;
  build: string;
  learner_repo: string;
  targets: string[];
  concepts: Record<string, string>;
  steps: Step[];
}

export interface CheckResult {
  id: string;
  role: string;
  passed: boolean;
  message: string;
}

export interface CheckReport {
  attempt_id: number;
  results: CheckResult[];
}

export interface LessonState {
  step: number;
  answers: Record<string, unknown>;
  last_check: CheckReport | null;
  done: boolean;
}

export interface RunResult {
  command: string;
  exit_code: number | null;
  stdout: string;
  stderr: string;
  duration_ms: number;
  timed_out: boolean;
}

export interface Signal {
  name: string;
  has: number[];
}

/** His policy table: cell keys are the row field then the column field, T or F. */
export type Policy = Partial<Record<"TT" | "TF" | "FT" | "FF", string>> & { max_days?: number | null };
