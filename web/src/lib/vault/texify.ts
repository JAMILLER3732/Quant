// Turns a formula typed the way you'd type it in a message or a spreadsheet
// ("win rate * average win - loss rate * average loss", "mean(r) / stdev(r) *
// sqrt(252)") into LaTeX, so nobody has to know LaTeX to write a clean formula.
// Anything containing a backslash is taken as LaTeX already and left alone.
// Pure functions, no dependencies: tested in texify.test.mjs.

const GREEK = new Set([
  "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "mu", "nu", "xi",
  "pi", "rho", "sigma", "tau", "phi", "chi", "psi", "omega",
  "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Phi", "Psi", "Omega",
]);
const FUNCS = new Set(["ln", "log", "exp", "max", "min", "sin", "cos", "tan"]);
const SYMBOLS: Record<string, string> = {
  "<=": "\\le", ">=": "\\ge", "!=": "\\ne", "~=": "\\approx", "->": "\\to", "=": "=", "<": "<", ">": ">", "~": "\\sim",
  "≤": "\\le", "≥": "\\ge", "≠": "\\ne", "≈": "\\approx", "→": "\\to",
};

type Tok = { k: "num" | "word" | "op" | "end"; v: string };
/** `tight`: needs brackets when raised to a power. `sum`: needs brackets inside a product. */
type Node = { tex: string; bare?: string; tight?: boolean; sum?: boolean; word?: boolean };

class Unreadable extends Error {}

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s*(?:(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d*\.\d+|\d+)|([A-Za-z][A-Za-z0-9]*'*|[\u0370-\u03ff∞])|(<=|>=|!=|~=|->|\+\/-|\*\*|[-+*/^_()[\]{},=<>|%$!~±×·÷−≤≥≠≈→√∑]))/y;
  let i = 0;
  while (i < src.length) {
    if (!src.slice(i).trim()) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Unreadable();
    if (m[1]) out.push({ k: "num", v: m[1].replace(/,/g, "{,}") });
    else if (m[2]) out.push({ k: "word", v: m[2] });
    else out.push({ k: "op", v: ({ "×": "*", "·": "*", "÷": "/", "−": "-", "**": "^", "+/-": "±" } as Record<string, string>)[m[3]] ?? m[3] });
    i = re.lastIndex;
  }
  out.push({ k: "end", v: "" });
  return out;
}

const brackets = (n: Node) => `\\left(${n.bare ?? n.tex}\\right)`;
const open = (n: Node) => n.bare ?? n.tex;

function word(w: string): string {
  if (w === "∞" || w === "inf" || w === "infinity") return "\\infty";
  if (GREEK.has(w)) return `\\${w}`;
  if (w.length === 1 || /^[A-Za-z]'+$/.test(w)) return w;
  const m = w.match(/^([A-Za-z])(\d+)$/); // d1 reads as d with a small 1
  if (m) return `${m[1]}_{${m[2]}}`;
  return `\\text{${w}}`;
}

class Parser {
  private i = 0;
  private t: Tok[];
  constructor(t: Tok[]) { this.t = t; }
  private get cur() { return this.t[this.i]; }
  private is(v: string) { return this.cur.k === "op" && this.cur.v === v; }
  private eat(v: string) { if (!this.is(v)) return false; this.i++; return true; }
  private need(v: string) { if (!this.eat(v)) throw new Unreadable(); }

  all(): string {
    const n = this.relation();
    if (this.cur.k !== "end") throw new Unreadable();
    return n.tex;
  }

  private relation(): Node {
    let n = this.sum();
    while (this.cur.k === "op" && this.cur.v in SYMBOLS) {
      const s = SYMBOLS[this.t[this.i++].v];
      n = { tex: `${n.tex} ${s} ${this.sum().tex}`, tight: true, sum: true };
    }
    return n;
  }

  private sum(): Node {
    let n: Node;
    if (this.eat("-")) n = { tex: `-${this.factor(this.product())}`, tight: true, sum: true };
    else if (this.eat("±")) n = { tex: `\\pm ${this.factor(this.product())}`, tight: true, sum: true };
    else { this.eat("+"); n = this.product(); }
    while (this.is("+") || this.is("-") || this.is("±")) {
      const op = this.t[this.i++].v === "±" ? "\\pm" : this.t[this.i - 1].v;
      n = { tex: `${n.tex} ${op} ${this.product().tex}`, tight: true, sum: true };
    }
    return n;
  }

  /** Text of a product's factor: a sum inside a product keeps its brackets. */
  private factor(n: Node): string { return n.sum && !n.bare ? brackets(n) : n.tex; }

  private product(): Node {
    let n = this.power();
    for (;;) {
      if (this.eat("*")) n = { tex: `${this.factor(n)} \\cdot ${this.factor(this.signed())}`, tight: true };
      else if (this.eat("/")) n = { tex: `\\frac{${open(n)}}{${open(this.signed())}}`, tight: true };
      else if (this.starts()) n = { tex: `${this.factor(n)}\\,${this.factor(this.power())}`, tight: true };
      else return n;
    }
  }

  private starts() {
    return this.cur.k === "num" || this.cur.k === "word" || this.is("(") || this.is("√") || this.is("$");
  }

  private signed(): Node {
    if (this.eat("-")) return { tex: `-${this.factor(this.power())}`, tight: true, sum: true };
    return this.power();
  }

  private power(): Node {
    const n = this.postfix();
    if (!this.eat("^")) return n;
    const e = this.is("-") ? this.signed() : this.power();
    const base = n.tight && !n.bare ? brackets(n) : n.tex;
    return { tex: `${base}^{${open(e)}}`, tight: true };
  }

  private postfix(): Node {
    let n = this.atom();
    while (this.is("_") || this.is("%") || this.is("!")) {
      const op = this.t[this.i++].v;
      if (op === "_") {
        const s = this.atom();
        // avg_win_loss: keep every part in one subscript
        let sub = open(s);
        while (this.eat("_")) sub += `,\\,${open(this.atom())}`;
        n = { ...n, tex: `${n.tex}_{${sub}}`, word: false };
      } else n = { tex: `${n.tex}${op === "%" ? "\\%" : "!"}`, tight: n.tight };
    }
    return n;
  }

  private args(): Node[] {
    this.need("(");
    const out = [this.relation()];
    while (this.eat(",")) out.push(this.relation());
    this.need(")");
    return out;
  }

  private call(name: string): Node {
    const a = this.args();
    if (name === "sqrt" && a.length === 1) return { tex: `\\sqrt{${open(a[0])}}` };
    if (name === "abs" && a.length === 1) return { tex: `\\left|${open(a[0])}\\right|` };
    if ((name === "sum" || name === "product") && a.length <= 3) {
      const big = name === "sum" ? "\\sum" : "\\prod";
      const lim = (a[1] ? `_{${open(a[1])}}` : "") + (a[2] ? `^{${open(a[2])}}` : "");
      return { tex: `${big}${lim} ${this.factor(a[0])}`, tight: true };
    }
    const f = FUNCS.has(name) ? `\\${name}` : name.length > 1 && !GREEK.has(name) ? `\\operatorname{${name}}` : word(name);
    return { tex: `${f}\\left(${a.map(open).join(",\\, ")}\\right)` };
  }

  private atom(): Node {
    const t = this.cur;
    if (t.k === "num") { this.i++; return { tex: t.v }; }
    if (t.k === "word") {
      this.i++;
      if (this.is("(")) return this.call(t.v);
      // several plain words in a row are one name: "average win"
      const plain = (w: string) => /^[A-Za-z]{2,}$/.test(w) && !GREEK.has(w);
      if (plain(t.v)) {
        const ws = [t.v];
        while (this.cur.k === "word" && /^[A-Za-z]+$/.test(this.cur.v) && !GREEK.has(this.cur.v) && !(this.t[this.i + 1].k === "op" && this.t[this.i + 1].v === "(")) ws.push(this.t[this.i++].v);
        if (ws.length > 1) return { tex: `\\text{${ws.join(" ")}}` };
      }
      return { tex: word(t.v) };
    }
    if (this.eat("$")) { const n = this.atom(); return { tex: `\\$${n.tex}` }; }
    if (this.eat("√")) return { tex: `\\sqrt{${open(this.atom())}}` };
    if (this.eat("∑")) return { tex: `\\sum ${this.factor(this.atom())}`, tight: true };
    if (this.eat("(")) { const n = this.relation(); this.need(")"); return { tex: brackets(n), bare: open(n) }; }
    if (this.eat("{")) { const n = this.relation(); this.need("}"); return { tex: brackets(n), bare: open(n) }; }
    if (this.eat("[")) { const n = this.relation(); this.need("]"); return { tex: `\\left[${open(n)}\\right]` }; }
    if (this.eat("|")) { const n = this.relation(); this.need("|"); return { tex: `\\left|${open(n)}\\right|` }; }
    throw new Unreadable();
  }
}

export type Tex = { tex: string; ok: boolean };

/** `ok` is false when the text can't be read as a formula; `tex` then holds it as written. */
export function toTex(src: string): Tex {
  const s = src.trim();
  if (!s || s.includes("\\")) return { tex: s, ok: true };
  try {
    const rows = s.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => new Parser(lex(l)).all());
    return { tex: rows.length > 1 ? `\\begin{gathered}${rows.join(" \\\\[4pt] ")}\\end{gathered}` : rows[0], ok: true };
  } catch {
    return { tex: s, ok: false };
  }
}

/** Rewrite the $$…$$ parts of a note, leaving code blocks and everything else untouched. */
export function texifyMarkdown(md: string): string {
  return md.replace(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)|\$\$([\s\S]+?)\$\$/g, (m, code: string | undefined, body: string | undefined) => {
    if (code !== undefined || body === undefined) return m;
    const { tex, ok } = toTex(body);
    if (!ok) return m;
    return body.includes("\n") ? `$$\n${tex}\n$$` : `$$${tex}$$`;
  });
}
