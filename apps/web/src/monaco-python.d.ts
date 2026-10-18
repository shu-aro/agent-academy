// Monaco ships Python's language rules without type declarations; these are the two exports the editor uses.
declare module "monaco-editor/esm/vs/basic-languages/python/python" {
  import type { languages } from "monaco-editor/esm/vs/editor/editor.api";
  export const conf: languages.LanguageConfiguration;
  export const language: languages.IMonarchLanguage;
}
