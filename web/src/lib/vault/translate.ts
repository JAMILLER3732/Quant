// Plain English -> code-looking text.
//
// Members type their rules in ordinary sentences ("Buy when price breaks above
// the opening range high, stop at 10 ticks"). This turns each sentence into a
// line of pseudo-code in the member's chosen language mode, keeping the
// original sentence above it as a comment. It is a display layer only: the
// stored text is always exactly what the member typed.
//
// The translation is rule-based (no AI service): it knows common trading
// verbs, comparisons, indicators, units and times. Anything it does not
// recognise becomes a readable identifier or stays as a comment, so nothing
// typed is ever lost.

import { caseName, langById, type LangId } from "./lang";

export type Naming = "snake" | "kebab" | "camel" | "pascal";

type Style = {
  comment: string;
  ifLine: (cond: string) => string;
  close: string | null;
  and: string;
  or: string;
  not: (x: string) => string;
  end: string; // statement terminator
  assign: string;
  indent: string;
  sqlLike?: boolean;
};

function styleFor(id: LangId): Style {
  const comment = langById(id).comment;
  const base = { comment, indent: "    " };
  switch (id) {
    case "python":
      return { ...base, ifLine: (c) => `if ${c}:`, close: null, and: "and", or: "or", not: (x) => `not ${x}`, end: "", assign: " = " };
    case "pine":
      return { ...base, ifLine: (c) => `if ${c}`, close: null, and: "and", or: "or", not: (x) => `not ${x}`, end: "", assign: " := " };
    case "julia":
      return { ...base, ifLine: (c) => `if ${c}`, close: "end", and: "&&", or: "||", not: (x) => `!${x}`, end: "", assign: " = " };
    case "r":
      return { ...base, ifLine: (c) => `if (${c}) {`, close: "}", and: "&&", or: "||", not: (x) => `!${x}`, end: "", assign: " <- " };
    case "sql":
      return { ...base, ifLine: (c) => `WHEN ${c} THEN`, close: null, and: "AND", or: "OR", not: (x) => `NOT ${x}`, end: "", assign: " = ", sqlLike: true };
    case "go":
      return { ...base, ifLine: (c) => `if ${c} {`, close: "}", and: "&&", or: "||", not: (x) => `!${x}`, end: "", assign: " := " };
    case "rust":
      return { ...base, ifLine: (c) => `if ${c} {`, close: "}", and: "&&", or: "||", not: (x) => `!${x}`, end: ";", assign: " = " };
    default: // typescript, cpp, csharp
      return { ...base, ifLine: (c) => `if (${c}) {`, close: "}", and: "&&", or: "||", not: (x) => `!${x}`, end: ";", assign: " = " };
  }
}

const ARTICLES = /^(the|a|an|its|our|my|current|today'?s)\s+/i;

function num(s: string): string {
  return String(Number(s.replace(/,/g, "")));
}

const TIME_RE = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s*(?:et|ct|est|cst|ny|chicago))?/i;
const TIME_FULL = /^(?:(\d{1,2}):(\d{2})\s*(am|pm)?|(\d{1,2})\s*(am|pm)|(\d{1,2}))(?:\s*(?:et|ct|est|cst|ny|chicago|eastern|central))?$/i;
const AMOUNT = /^(?:\$\s*[\d,]+|[\d.]+\s*(?:r|ticks?|points?|pts?|handles?|%|x?\s*atrs?))$/i;

function time24(m: RegExpMatchArray): string {
  let h = Number(m[1]);
  const min = m[2] ?? "00";
  const ap = m[3]?.toLowerCase();
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${min}`;
}

class Translator {
  st: Style;
  naming: Naming;
  constructor(st: Style, naming: Naming) {
    this.st = st;
    this.naming = naming;
  }

  id(s: string): string {
    return caseName(s, this.naming);
  }

  fn(name: string, args = ""): string {
    return `${this.id(name)}(${args})`;
  }

  str(s: string): string {
    return this.st.sqlLike ? `'${s}'` : `"${s}"`;
  }

  // A noun phrase -> an expression.
  term(raw: string): string {
    let t = raw.trim().replace(/[.,;:!?]+$/, "").replace(ARTICLES, "").trim();
    t = t.replace(ARTICLES, "").trim();
    if (!t) return this.id("value");
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^\$\s*([\d,]+(?:\.\d+)?)$/))) return num(m[1]);
    if ((m = t.match(/^(-?[\d,]*\.?\d+)\s*%$/))) return String(Number(m[1]) / 100);
    if ((m = t.match(/^(-?[\d,]*\.?\d+)\s*ticks?$/i))) return this.fn("ticks", num(m[1]));
    if ((m = t.match(/^(-?[\d,]*\.?\d+)\s*(points?|pts?|handles?)$/i))) return this.fn("points", num(m[1]));
    if ((m = t.match(/^(-?[\d,]*\.?\d+)\s*(x\s*)?atrs?$/i))) return `${num(m[1])} * ${this.fn("atr", "14")}`;
    if ((m = t.match(/^(-?[\d,]*\.?\d+)\s*r$/i))) return `${num(m[1])} * ${this.id("risk")}`;
    if ((m = t.match(/^(-?[\d,]*\.?\d+)\s*(x\s*)?(the\s*)?average volume$/i))) return `${num(m[1])} * ${this.fn("avg volume", "20")}`;
    if ((m = t.match(/^-?[\d,]*\.?\d+$/))) return num(m[0]);
    if ((m = t.match(/^(\d+)[\s-]*(?:period|day|bar|minute|min|hour)?s?[\s-]*(sma|ema|moving average|ma|exponential moving average|simple moving average)$/i))) {
      return this.fn(/exp|ema/i.test(m[2]) ? "ema" : "sma", m[1]);
    }
    if ((m = t.match(/^(sma|ema|rsi|atr|adx|cci|macd|bollinger upper|bollinger lower)\s*\(?\s*(\d+)?\s*\)?$/i))) {
      const d: Record<string, string> = { rsi: "14", atr: "14", adx: "14", cci: "20", sma: "20", ema: "20" };
      return this.fn(m[1], m[2] ?? d[m[1].toLowerCase()] ?? "");
    }
    if ((m = t.match(/^(moving average|ma)$/i))) return this.fn("sma", "20");
    if (/^(price|last price|last|close|closing price|the close)$/i.test(t)) return this.id("close");
    if (/^(it|that)$/i.test(t)) return this.id("close");
    if (/^vwap$/i.test(t)) return this.id("vwap");
    return this.id(t);
  }

  // A single comparison / condition, e.g. "price crosses above the 20 day ema".
  atom(raw: string, marker = ""): string {
    let t = raw.trim().replace(/[.,;:!?]+$/, "");
    let neg = false;
    if (/^(not|no)\s+/i.test(t)) {
      neg = true;
      t = t.replace(/^(not|no)\s+/i, "");
    }
    let m: RegExpMatchArray | null;
    // Times: "after 10:00", "before 3pm", "between 9:30 and 11"
    const tm = (s: string) => this.str(time24(s.match(TIME_RE)!));
    if (/^(after|once|when)$/i.test(marker) && AMOUNT.test(t.replace(ARTICLES, ""))) {
      return this.wrapNot(`${this.id("open profit")} >= ${this.term(t)}`, neg);
    }
    if ((m = t.match(/^(?:we(?:'re| are)|it(?:'s| is)|price is|trade is|position is|i'?m)\s+(?:up|in profit(?: by)?|ahead)\s+(?:by\s+)?(.+)$/i))) {
      return this.wrapNot(`${this.id("open profit")} >= ${this.term(m[1])}`, neg);
    }
    if (/^(after|before|by)$/i.test(marker) && TIME_FULL.test(t)) {
      const op = /after/i.test(marker) ? ">=" : "<";
      return this.wrapNot(`${this.id("time")} ${op} ${tm(t)}`, neg);
    }
    if ((m = t.match(/^(?:it(?:'s| is)\s+|the time is\s+)?(after|before|past)\s+(\d.*)$/i)) && TIME_FULL.test(m[2].trim())) {
      const op = /before/i.test(m[1]) ? "<" : ">=";
      return this.wrapNot(`${this.id("time")} ${op} ${tm(m[2])}`, neg);
    }
    const isNot = (s: string) => /\b(isn'?t|is not|doesn'?t|does not|did not|didn'?t|not)\b/i.test(s);
    // Crossing / breaking -> function call.
    if ((m = t.match(/^(.*?)\s+(?:crosses|crossed|breaks|broke|break|breaks out|pushes|cuts)\s+(above|over|below|under|through)\s+(.+)$/i))) {
      const dir = /above|over|through/i.test(m[2]) ? "crosses above" : "crosses below";
      return this.wrapNot(this.fn(dir, `${this.term(m[1])}, ${this.term(m[3])}`), neg);
    }
    const cmp: [RegExp, string][] = [
      [/^(.*?)\s+(?:is\s+)?(?:at least|>=|greater than or equal to)\s+(.+)$/i, ">="],
      [/^(.*?)\s+(?:is\s+)?(?:at most|<=|less than or equal to)\s+(.+)$/i, "<="],
      [/^(.*?)\s+(?:(?:is|are|stays?|closes?|closed|trades?|goes|moves|gets|rises?|opens?)\s+)*(?:above|over|greater than|more than|higher than|exceeds?|>)\s+(.+)$/i, ">"],
      [/^(.*?)\s+(?:(?:is|are|stays?|closes?|closed|trades?|goes|moves|gets|falls?|drops?|opens?)\s+)*(?:below|under|less than|lower than|beneath|<)\s+(.+)$/i, "<"],
      [/^(.*?)\s+(?:is\s+|are\s+)?(?:equal to|equals|==|=)\s+(.+)$/i, "=="],
    ];
    for (const [re, op] of cmp) {
      if ((m = t.match(re))) {
        const n2 = isNot(m[1]);
        const lhs = m[1].replace(/\b(isn'?t|is not|doesn'?t|does not|not)\b/gi, "").trim();
        return this.wrapNot(`${this.term(lhs)} ${op} ${this.term(m[2])}`, neg !== n2);
      }
    }
    // "volume is high", "market is trending" -> boolean flag
    if ((m = t.match(/^(.*?)\s+(?:is|are)\s+(not\s+)?(.+)$/i))) {
      return this.wrapNot(this.id(`${m[1]} ${m[3]}`.replace(ARTICLES, "")), neg || !!m[2]);
    }
    if ((m = t.match(/^there(?:'s| is| are)\s+(no\s+)?(.+)$/i))) {
      return this.wrapNot(this.fn(`has ${m[2]}`.replace(/\b(a|an|the)\b\s*/gi, "")), neg || !!m[1]);
    }
    return this.wrapNot(this.id(t.replace(ARTICLES, "")), neg);
  }

  wrapNot(x: string, neg: boolean) {
    return neg ? this.st.not(x) : x;
  }

  condition(raw: string, marker = ""): string {
    // Split on top-level and/or (not inside "between X and Y").
    const between = raw.match(/^(?:it(?:'s| is)\s+)?between\s+(\d[^ ]*(?:\s*(?:am|pm))?)\s+and\s+(\d[^ ]*(?:\s*(?:am|pm))?)(.*)$/i);
    if (between) {
      const a = this.str(time24(between[1].match(TIME_RE)!));
      const b = this.str(time24(between[2].match(TIME_RE)!));
      const rest = between[3].replace(/^\s*(and|,)\s*/i, "");
      const c = `${this.id("time")} >= ${a} ${this.st.and} ${this.id("time")} < ${b}`;
      return rest ? `${c} ${this.st.and} ${this.condition(rest)}` : c;
    }
    const parts = raw.split(/\s+(and|or|but)\s+/i);
    const out: string[] = [];
    for (let i = 0; i < parts.length; i += 2) {
      const piece = parts[i].trim();
      if (!piece) continue;
      if (i > 0) out.push(/or/i.test(parts[i - 1]) ? this.st.or : this.st.and);
      out.push(this.atom(piece, i === 0 ? marker : ""));
    }
    return out.join(" ") || this.id("condition");
  }

  // A value after "stop"/"target": "at 10 ticks", "below the OR low", "of 2R".
  value(raw: string): string {
    const t = raw.trim().replace(/^(at|of|to|is|=|:|below|above|under|beyond|just below|just above|on|around)\s+/i, "").replace(/^(at|of|to)\s+/i, "");
    return t ? this.term(t) : "";
  }

  // An action phrase -> statement(s). Returns null if nothing recognised.
  action(raw: string): string[] | null {
    const t = raw.trim().replace(/[.!]+$/, "");
    const st = this.st;
    let m: RegExpMatchArray | null;
    const qty = () => {
      const q = t.match(/(\d+)\s*(contracts?|lots?|cars?|micros?|minis?)/i);
      return q ? q[1] : "";
    };
    if ((m = t.match(/\bmove\s+(?:the\s+|my\s+)?stop\s+to\s+break\s*-?\s*even\b/i))) return [this.fn("move stop to breakeven") + st.end];
    if ((m = t.match(/\btrail(?:ing)?\s*(?:the\s+)?stop\b(.*)$/i))) return [this.fn("trail stop", this.value(m[1])) + st.end];
    if ((m = t.match(/\b(?:stop[\s-]*loss|stop|sl)\b(.*)$/i)) && !/\bstop\s+trading\b/i.test(t)) return [this.fn("set stop", this.value(m[1])) + st.end];
    if ((m = t.match(/\b(?:profit\s+target|take\s+profit|target|tp)\b(.*)$/i))) return [this.fn("set target", this.value(m[1])) + st.end];
    if ((m = t.match(/\brisk\b.*?(\d+(?:\.\d+)?)\s*%/i))) return [`${this.id("risk per trade")}${st.assign}${Number(m[1]) / 100}${st.end}`];
    if ((m = t.match(/\brisk\b.*?\$\s*([\d,]+)/i))) return [`${this.id("risk per trade")}${st.assign}${num(m[1])}${st.end}`];
    if ((m = t.match(/\bmax(?:imum)?\s+(?:daily\s+|day\s+)?loss\b.*?\$?\s*([\d,]+)/i)) || (m = t.match(/\bstop\s+trading\b.*?(?:down|lose|loss)\b.*?\$?\s*([\d,]+)/i)))
      return [`${this.id("max daily loss")}${st.assign}${num(m[1])}${st.end}`];
    if ((m = t.match(/\b(?:max(?:imum)?|no more than|at most|only)\s+(\d+)\s+trades?\b/i))) return [`${this.id("max trades per day")}${st.assign}${m[1]}${st.end}`];
    if ((m = t.match(/\b(?:max(?:imum)?|no more than|at most)\s+(\d+)\s+(?:contracts?|lots?|cars?)\b/i))) return [`${this.id("max position")}${st.assign}${m[1]}${st.end}`];
    if ((m = t.match(/\b(?:trade|use|size|position size(?: of)?|with)\s+(\d+)\s+(?:contracts?|lots?|cars?|micros?|minis?)\b/i)) && !/\b(buy|sell|long|short)\b/i.test(t))
      return [`${this.id("position size")}${st.assign}${m[1]}${st.end}`];
    if (/\b(don'?t|do not|never|no)\s+(trade|enter|take trades?|trading)\b|\b(skip|avoid|stay out|sit out|no new trades?|stand aside)\b/i.test(t)) return [this.fn("skip trade") + st.end];
    if ((m = t.match(/\b(?:be\s+)?(?:flat|out|exit\w*|close\w*(?:\s+(?:all|everything|out|positions?))?)\s+by\s+(\d.*)$/i))) {
      return this.wrap(`${this.id("time")} >= ${this.str(time24(m[1].match(TIME_RE)!))}`, [this.fn("exit position") + st.end]);
    }
    if (/\b(exit|close|flatten|get out|cover|take (?:it )?off|sell (?:it|out|everything)|liquidate|bail)\b/i.test(t)) return [this.fn("exit position") + st.end];
    if (/\b(go(?:ing)?\s+short|sell\s+short|short|enter\s+short|sell)\b/i.test(t)) return [this.fn("enter short", qty()) + st.end];
    if (/\b(go(?:ing)?\s+long|buy|long|enter\s+long|get\s+long)\b/i.test(t)) return [this.fn("enter long", qty()) + st.end];
    if (/\b(scale|add)\s+(in|to)\b/i.test(t)) return [this.fn("add to position", qty()) + st.end];
    if (/\b(scale|take)\s+(out|partials?|half)\b/i.test(t)) return [this.fn("take partial", "0.5") + st.end];
    return null;
  }

  wrap(cond: string, body: string[]): string[] {
    const st = this.st;
    if (st.sqlLike) return [`${st.ifLine(cond)} ${body.join(" ")}`];
    const lines = [st.ifLine(cond), ...body.map((b) => st.indent + b)];
    if (st.close) lines.push(st.close);
    return lines;
  }

  // One clause (part of a sentence) -> code lines, or null.
  clause(raw: string): string[] | null {
    const t = raw.trim().replace(/^(then|and|also)\s+/i, "");
    if (!t) return null;
    // "Only trade between 9:30 and 11", "Only trade when X" -> skip otherwise
    let o = t.match(/^(?:only\s+(?:trade|enter|take\s+trades?|trade\s+it)|trade\s+only)\s+(?:(if|when|while|between|after|before|during)\s+)?(.+)$/i);
    if (o) {
      const cond = this.condition((o[1]?.toLowerCase() === "between" ? "between " : "") + o[2], o[1] ?? "");
      return this.wrap(this.st.not(`(${cond})`), [this.fn("skip trade") + this.st.end]);
    }
    o = null;
    // Condition first: "If X, buy" / "When X then buy" / "Only trade if X"
    let m = t.match(/^(if|when|whenever|once|as soon as|only if|unless|after|while)\s+(.+?)(?:,\s*|\s+then\s+)(.+)$/i);
    if (m) {
      const body = this.action(m[3]) ?? [this.fn(m[3]) + this.st.end];
      const cond = this.condition(m[2], m[1]);
      return this.wrap(/unless/i.test(m[1]) ? this.st.not(`(${cond})`) : cond, body);
    }
    // Action first: "Buy when X", "Don't trade if X", "Exit after 3pm"
    m = t.match(/^(.+?)\s+(if|when|whenever|once|as soon as|only if|unless|after|before|while)\s+(.+)$/i);
    if (m) {
      const body = this.action(m[1]);
      if (body) {
        const cond = this.condition(m[3], m[2]);
        return this.wrap(/unless/i.test(m[2]) ? this.st.not(`(${cond})`) : cond, body);
      }
    }
    return this.action(t);
  }

  // Split a line into sentences / clauses that each carry an action.
  clauses(line: string): string[] {
    const sentences = line.split(/(?<=[.;!?])\s+|\s*;\s*/);
    const out: string[] = [];
    for (const s of sentences) {
      // "Buy when X, stop at 10 ticks" -> split on ", " before an action word.
      const pieces = s.split(/,\s*(?=(?:and\s+|then\s+)?(?:stop|target|take|exit|close|buy|sell|go|risk|move|trail|don'?t|never|skip|avoid|max|be flat|flatten|scale|add)\b)/i);
      const ps = pieces.map((p) => p.trim()).filter(Boolean);
      // "If X, buy" must stay together: a leading condition with no action yet
      // absorbs the next piece.
      for (let i = 0; i < ps.length; i++) {
        if (/^(if|when|whenever|once|as soon as|only if|unless|while)\b/i.test(ps[i]) && !/,|\bthen\b/i.test(ps[i]) && i + 1 < ps.length) {
          out.push(`${ps[i]}, ${ps[i + 1]}`);
          i++;
        } else out.push(ps[i]);
      }
    }
    return out;
  }
}

export type CodeLine = { text: string; kind: "comment" | "code" | "blank" };

/** Translate free text (one rule per line or sentence) into code lines. */
export function plainToCode(text: string, lang: LangId, naming: Naming = "snake"): CodeLine[] {
  const st = styleFor(lang);
  const tr = new Translator(st, naming);
  const out: CodeLine[] = [];
  const lines = (text ?? "").replace(/\r/g, "").split("\n");
  for (const rawLine of lines) {
    const line = rawLine.replace(/^\s*(?:[-*•>]|\d+[.)])\s+/, "").trim();
    if (!line) {
      if (out.length && out[out.length - 1].kind !== "blank") out.push({ text: "", kind: "blank" });
      continue;
    }
    out.push({ text: `${st.comment} ${line}`, kind: "comment" });
    for (const c of tr.clauses(line)) {
      const code = tr.clause(c);
      if (code) for (const l of code) out.push({ text: l, kind: "code" });
    }
  }
  while (out.length && out[out.length - 1].kind === "blank") out.pop();
  return out;
}

/** Wrap prose as a doc comment block in the chosen language. */
export function docBlock(text: string, lang: LangId): CodeLine[] {
  const body = (text ?? "").replace(/\r/g, "").split("\n");
  const c = langById(lang).comment;
  if (lang === "python") return [{ text: '"""', kind: "comment" }, ...body.map((t) => ({ text: t, kind: "comment" as const })), { text: '"""', kind: "comment" }];
  if (["typescript", "cpp", "csharp", "go", "rust"].includes(lang) && lang !== "rust" && lang !== "go")
    return [{ text: "/**", kind: "comment" }, ...body.map((t) => ({ text: ` * ${t}`.trimEnd(), kind: "comment" as const })), { text: " */", kind: "comment" }];
  const p = lang === "rust" ? "///" : c;
  return body.map((t) => ({ text: `${p} ${t}`.trimEnd(), kind: "comment" as const }));
}
