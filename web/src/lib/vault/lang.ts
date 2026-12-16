// "Language mode": the vault renders records as if they were source files in
// the user's favourite language — file extensions, comment syntax,
// declarations and key/value assignment all follow the chosen language.

export type LangId = "python" | "typescript" | "rust" | "cpp" | "go" | "julia" | "pine" | "sql" | "csharp" | "r";

export type LangSpec = {
  id: LangId;
  label: string;
  ext: string;
  comment: string;
  assign: string; // between key and value
  kwDecl: string; // keyword before a strategy name
  typeDecl: string; // trailing base type / suffix
  open: string; // block opener
  close: string;
  str: (s: string) => string;
  bool: (b: boolean) => string;
  nil: string;
  importLine: (mod: string) => string;
};

export const LANGS: LangSpec[] = [
  { id: "python", label: "Python", ext: "py", comment: "#", assign: " = ", kwDecl: "class", typeDecl: "(Strategy):", open: "", close: "", str: (s) => `"${s}"`, bool: (b) => (b ? "True" : "False"), nil: "None", importLine: (m) => `from vault import ${m}` },
  { id: "typescript", label: "TypeScript", ext: "ts", comment: "//", assign: ": ", kwDecl: "export class", typeDecl: "implements Strategy", open: "{", close: "}", str: (s) => `'${s}'`, bool: (b) => String(b), nil: "null", importLine: (m) => `import { ${m} } from "@vault/core";` },
  { id: "rust", label: "Rust", ext: "rs", comment: "//", assign: ": ", kwDecl: "pub struct", typeDecl: "", open: "{", close: "}", str: (s) => `"${s}"`, bool: (b) => String(b), nil: "None", importLine: (m) => `use vault::${m};` },
  { id: "cpp", label: "C++", ext: "cpp", comment: "//", assign: " = ", kwDecl: "class", typeDecl: ": public Strategy", open: "{", close: "};", str: (s) => `"${s}"`, bool: (b) => String(b), nil: "nullptr", importLine: (m) => `#include <vault/${m.toLowerCase()}.hpp>` },
  { id: "go", label: "Go", ext: "go", comment: "//", assign: ": ", kwDecl: "type", typeDecl: "struct", open: "{", close: "}", str: (s) => `"${s}"`, bool: (b) => String(b), nil: "nil", importLine: (m) => `import "vault/${m.toLowerCase()}"` },
  { id: "julia", label: "Julia", ext: "jl", comment: "#", assign: " = ", kwDecl: "struct", typeDecl: "<: Strategy", open: "", close: "end", str: (s) => `"${s}"`, bool: (b) => String(b), nil: "nothing", importLine: (m) => `using Vault: ${m}` },
  { id: "pine", label: "Pine Script", ext: "pine", comment: "//", assign: " = ", kwDecl: "strategy(", typeDecl: ")", open: "", close: "", str: (s) => `"${s}"`, bool: (b) => String(b), nil: "na", importLine: (m) => `//@version=5 ${m}` },
  { id: "csharp", label: "C# (NinjaTrader)", ext: "cs", comment: "//", assign: " = ", kwDecl: "public class", typeDecl: ": Strategy", open: "{", close: "}", str: (s) => `"${s}"`, bool: (b) => String(b), nil: "null", importLine: (m) => `using NinjaTrader.${m};` },
  { id: "r", label: "R", ext: "R", comment: "#", assign: " <- ", kwDecl: "setRefClass(", typeDecl: ', contains = "Strategy")', open: "", close: "", str: (s) => `"${s}"`, bool: (b) => (b ? "TRUE" : "FALSE"), nil: "NULL", importLine: (m) => `library(${m.toLowerCase()})` },
  { id: "sql", label: "SQL", ext: "sql", comment: "--", assign: " = ", kwDecl: "CREATE TABLE", typeDecl: "", open: "(", close: ");", str: (s) => `'${s}'`, bool: (b) => (b ? "TRUE" : "FALSE"), nil: "NULL", importLine: (m) => `-- schema: ${m}` },
];

export function langById(id: string | undefined): LangSpec {
  return LANGS.find((l) => l.id === id) ?? LANGS[0];
}

function words(s: string): string[] {
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

export function caseName(s: string, naming: "snake" | "kebab" | "camel" | "pascal"): string {
  const w = words(s);
  if (w.length === 0) return "untitled";
  switch (naming) {
    case "kebab":
      return w.join("-");
    case "camel":
      return w[0] + w.slice(1).map((x) => x[0].toUpperCase() + x.slice(1)).join("");
    case "pascal":
      return w.map((x) => x[0].toUpperCase() + x.slice(1)).join("");
    default:
      return w.join("_");
  }
}

export function pascal(s: string): string {
  return caseName(s, "pascal");
}

export function fileName(name: string, lang: LangSpec, naming: "snake" | "kebab" | "camel" | "pascal", ext?: string) {
  return `${caseName(name, naming)}.${ext ?? lang.ext}`;
}
