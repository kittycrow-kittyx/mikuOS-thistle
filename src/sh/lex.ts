import { ensure, withValue, indexedValue, requireValue, bad, mappedValue } from "../../thistle/src/core/err.js";

export interface Word { v: string; q: boolean; }
export interface Tok extends Word { op: boolean; }
export type Gate = ";" | "&&" | "||";
export type RMode = "r" | "w" | "a" | "here";

export interface Redir {
  fd: 0 | 1 | 2;
  mode: RMode;
  path: Word;
  body: string | null;
  stripTabs: boolean | null;
  expand: boolean | null;
}
export interface Cmd { words: Word[]; redir: Redir[]; }
export interface Unit { pipe: Cmd[]; gate: Gate; bg: boolean; src: string; }
export interface Raw { src: string; gate: Gate; bg: boolean; }

const ops = ["2>>", "2>", "&&", "||", "<<-", "<<", ">>", "|", ";", "&", "<", ">"];

const sub = (s: string, at: number, env: Map<string, string>, pid: number, last: number, bg: number): [string, number] => {
  const c = s.charAt(at + 1);
  if (c === "?") return [String(last), at + 2];
  if (c === "$") return [String(pid), at + 2];
  if (c === "!") return [bg ? String(bg) : "", at + 2];
  if (c === "#") return [mappedValue(env, "#", "0"), at + 2];
  if (c === "*" || c === "@") return [mappedValue(env, "*", ""), at + 2];
  if (c && /[0-9]/.test(c)) return [mappedValue(env, c, ""), at + 2];
  if (c === "{") {
    const z = s.indexOf("}", at + 2);
    ensure(!(z < 0), () => bad("EINVAL", "unclosed variable expansion"));
    const k = s.slice(at + 2, z);
    return [mappedValue(env, k, ""), z + 1];
  }
  const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(at + 1));
  if (!m) return ["$", at + 1];
  return [mappedValue(env, m[0], ""), at + 1 + m[0].length];
};

type ArithmeticToken = {
  kind: "number" | "name" | "operator" | "end";
  value: string;
};

const arithmeticOperators = [
  "||", "&&", "==", "!=", "<=", ">=", "<<", ">>",
  "+", "-", "*", "/", "%", "<", ">", "&", "^", "|",
  "!", "~", "(", ")",
];

const arithmeticPrecedence = new Map<string, number>([
  ["||", 1], ["&&", 2], ["|", 3], ["^", 4], ["&", 5],
  ["==", 6], ["!=", 6], ["<", 7], ["<=", 7], [">", 7], [">=", 7],
  ["<<", 8], [">>", 8], ["+", 9], ["-", 9], ["*", 10], ["/", 10], ["%", 10],
]);

const arithmeticNumber = (
  name: string,
  env: Map<string, string>,
): bigint => {
  const raw = (withValue((mappedValue(env, name)), value => value.trim())) || "0";

  const valid = /^(?:[+-]?[0-9]+|0[xX][0-9a-fA-F]+|0[oO][0-7]+|0[bB][01]+)$/.test(raw);
  return valid ? BigInt(raw) : 0n;
};

/** Consume one numeric or identifier alphabet without advancing past its token. */
const arithmeticWordEnd = (src: string, start: number, alphabet: RegExp): number => {
  let at = start;
  while (at < src.length && alphabet.test(src.charAt(at))) at++;
  return at;
};

const arithmeticAtom = (src: string, start: number): [ArithmeticToken | null, number] => {
  const c = src.charAt(start);
  if (/[0-9]/.test(c)) {
    const hex = c === "0" && /[xX]/.test(src.charAt(start + 1));
    const end = arithmeticWordEnd(src, start + (hex ? 2 : 0), hex ? /[0-9a-fA-F]/ : /[0-9]/);
    return [{ kind: "number", value: src.slice(start, end) }, end];
  }
  if (/[A-Za-z_]/.test(c)) {
    const end = arithmeticWordEnd(src, start + 1, /[A-Za-z0-9_]/);
    return [{ kind: "name", value: src.slice(start, end) }, end];
  }
  for (const operator of arithmeticOperators) {
    if (src.startsWith(operator, start)) {
      return [{ kind: "operator", value: operator }, start + operator.length];
    }
  }
  return [null, start];
};

interface ArithmeticTokens {
  tokens: ArithmeticToken[];
  error: string | null;
}

const arithmeticTokens = (src: string): ArithmeticTokens => {
  const tokens: ArithmeticToken[] = [];
  for (let at = 0; at < src.length;) {
    if (/\s/.test(src.charAt(at))) { at++; continue; }
    const [token, end] = arithmeticAtom(src, at);
    if (token === null) return { tokens, error: `invalid arithmetic token near ${JSON.stringify(src.slice(at))}` };
    tokens.push(token);
    at = end;
  }
  tokens.push({ kind: "end", value: "" });
  return { tokens, error: null };
};

interface ArithmeticValue {
  value: bigint;
  error: string | null;
}

export interface HereDocExpansion {
  value: string;
  error: string | null;
}

interface ParenthesisedExpansion extends HereDocExpansion {
  next: number;
  command: boolean;
}

const arithmeticSuccess = (value: bigint): ArithmeticValue => ({ value: BigInt.asIntN(64, value), error: null });
const arithmeticFailure = (error: string): ArithmeticValue => ({ value: 0n, error });

const evaluateArithmetic = (src: string, env: Map<string, string>): HereDocExpansion => {
  const parsed = arithmeticTokens(src);
  if (parsed.error !== null) return { value: "", error: parsed.error };
  const tokens = parsed.tokens;
  let at = 0;

  const current = (): ArithmeticToken => requireValue(indexedValue(tokens, at), "arithmetic token");
  const take = (): ArithmeticToken => requireValue(indexedValue(tokens, at++), "arithmetic token");

  const group = (): ArithmeticValue => {
    const result = expression(1);
    if (result.error !== null) return result;
    const close = take();
    return close.kind === "operator" && close.value === ")"
      ? result : arithmeticFailure("missing ')' in arithmetic expansion");
  };

  const unary = (operator: string): ArithmeticValue => {
    if (operator === "(") return group();
    if (!["+", "-", "!", "~"].includes(operator)) return arithmeticFailure("expected arithmetic value");
    const result = primary();
    if (result.error !== null) return result;
    switch (operator) {
      case "+": return result;
      case "-": return arithmeticSuccess(-result.value);
      case "!": return arithmeticSuccess(result.value === 0n ? 1n : 0n);
      case "~": return arithmeticSuccess(~result.value);
      default: return arithmeticFailure("expected arithmetic value");
    }
  };

  const primary = (): ArithmeticValue => {
    const token = take();
    switch (token.kind) {
      case "number": return arithmeticSuccess(BigInt(token.value));
      case "name": return arithmeticSuccess(arithmeticNumber(token.value, env));
      case "operator": return unary(token.value);
      default: return arithmeticFailure("expected arithmetic value");
    }
  };

  const apply = (operator: string, left: bigint, right: bigint): ArithmeticValue => {
    switch (operator) {
      case "||": return arithmeticSuccess(left !== 0n || right !== 0n ? 1n : 0n);
      case "&&": return arithmeticSuccess(left !== 0n && right !== 0n ? 1n : 0n);
      case "|": return arithmeticSuccess(left | right);
      case "^": return arithmeticSuccess(left ^ right);
      case "&": return arithmeticSuccess(left & right);
      case "==": return arithmeticSuccess(left === right ? 1n : 0n);
      case "!=": return arithmeticSuccess(left !== right ? 1n : 0n);
      case "<": return arithmeticSuccess(left < right ? 1n : 0n);
      case "<=": return arithmeticSuccess(left <= right ? 1n : 0n);
      case ">": return arithmeticSuccess(left > right ? 1n : 0n);
      case ">=": return arithmeticSuccess(left >= right ? 1n : 0n);
      case "<<": return arithmeticSuccess(left << BigInt.asUintN(6, right));
      case ">>": return arithmeticSuccess(left >> BigInt.asUintN(6, right));
      case "+": return arithmeticSuccess(left + right);
      case "-": return arithmeticSuccess(left - right);
      case "*": return arithmeticSuccess(left * right);
      case "/": return right === 0n ? arithmeticFailure("division by zero") : arithmeticSuccess(left / right);
      case "%": return right === 0n ? arithmeticFailure("division by zero") : arithmeticSuccess(left % right);
      default: return arithmeticFailure(`unsupported arithmetic operator ${operator}`);
    }
  };

  const expression = (minimum: number): ArithmeticValue => {
    let left = primary();
    if (left.error !== null) return left;
    for (;;) {
      const token = current();
      if (token.kind !== "operator" || !arithmeticPrecedence.has(token.value)) break;
      const precedence = requireValue(mappedValue(arithmeticPrecedence, token.value), "arithmetic precedence");
      if (precedence < minimum) break;
      const operator = take().value;
      const right = expression(precedence + 1);
      if (right.error !== null) return right;
      left = apply(operator, left.value, right.value);
      if (left.error !== null) return left;
    }
    return left;
  };

  const result = expression(1);
  if (result.error !== null) return { value: "", error: result.error };
  if (current().kind !== "end") return { value: "", error: "unexpected arithmetic input" };
  return { value: result.value.toString(), error: null };
};

const arithmeticExpansion = (
  src: string,
  start: number,
  env: Map<string, string>,
): ParenthesisedExpansion => {
  let depth = 0;

  for (let i = start + 3; i < src.length; i++) {
    const c = src.charAt(i);

    if (c === "(") {
      depth++;
      continue;
    }

    if (c !== ")") {
      continue;
    }

    if (depth > 0) {
      depth--;
      continue;
    }

    if (src.charAt(i + 1) !== ")") {
      continue;
    }

    const expression = src.slice(start + 3, i);

    const result = evaluateArithmetic(expression, env);
    return { ...result, next: i + 2, command: false };
  }

  return { value: "", error: "unterminated arithmetic expansion", next: start, command: false };
};

const commandExpansion = (
  src: string,
  start: number,
): ParenthesisedExpansion => {
  let depth = 1;
  let quote: "'" | '"' | null = null;
  let quoteDepth = 0;

  for (let i = start + 2; i < src.length; i++) {
    const c = src.charAt(i);

    if (c === "\\" && quote !== "'") {
      i++;
      continue;
    }

    if (quote === "'") {
      (c === "'") && (quote = null);
      continue;
    }

    if (quote === '"') {
      // Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
      //@cg-expect-warning
      if (c === '"') {
        quote = null;
        continue;
      }

      // Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
      //@cg-expect-warning
      if (c === "$" && src.charAt(i + 1) === "(") {
        depth++;
        i++;

        // Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
        //@cg-expect-warning
        if (src.charAt(i + 1) === "(") {
          depth++;
          i++;
        }

        continue;
      }

      (c === ")" && depth > quoteDepth) && (depth--);

      continue;
    }

    if (c === "'" || c === '"') {
      quote = c;
      quoteDepth = depth;
      continue;
    }

    if (c === "(") {
      depth++;
      continue;
    }

    if (c !== ")") continue;

    depth--;

    if (depth === 0) {
      return { value: src.slice(start + 2, i), error: null, next: i + 1, command: true };
    }
  }

  return { value: "", error: "unterminated command substitution", next: start, command: true };
};

const parenthesisedExpansion = (src: string, at: number, env: Map<string, string>): ParenthesisedExpansion | null => {
  if (src.charAt(at) !== "$" || src.charAt(at + 1) !== "(") return null;
  if (src.charAt(at + 2) === "(") return arithmeticExpansion(src, at, env);
  return commandExpansion(src, at);
};

export const expandHereDoc = async (
  src: string,
  env: Map<string, string>,
  pid: number,
  last: number,
  bg: number,
  commandSubstitute: (command: string) => Promise<string>,
): Promise<HereDocExpansion> => {
  let out = "";

  for (let i = 0; i < src.length;) {
    const c = src.charAt(i);

    if (c === "\\") {
      const next = src.charAt(i + 1);

      // Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
      //@cg-expect-warning
      if (next === "\n") {
        i += 2;
        continue;
      }

      // Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
      //@cg-expect-warning
      if (next === "\\" || next === "$" || next === "`") {
        out += next;
        i += 2;
        continue;
      }

      out += c;
      i++;
      continue;
    }

    const expanded = parenthesisedExpansion(src, i, env);
    if (expanded !== null && expanded.error !== null) return { value: "", error: expanded.error };
    if (expanded !== null) {
      out += expanded.command ? await commandSubstitute(expanded.value) : expanded.value;
      i = expanded.next;
      continue;
    }

    if (c === "$") {
      const expanded = sub(src, i, env, pid, last, bg);
      out += expanded[0];
      i = expanded[1];
      continue;
    }

    out += c;
    i++;
  }

  return { value: out, error: null };
};

// Split lists before expansion. Otherwise `export X=y; echo $X` would expand
// both commands against yesterday's environment, which is a pretty odd shell.
export const split = (src: string): Raw[] => {
  const out: Raw[] = [];
  let at = 0, gate: Gate = ";", q = "", esc = false;
  for (let i = 0; i < src.length; i++) {
    const c = src.charAt(i);
    if (esc) { esc = false; continue; }
    if (c === "\\") { esc = true; continue; }
    if (q) { (c === q) && (q = ""); continue; }
    if (c === "'" || c === "\"") { q = c; continue; }
    if (c === "#" && (i === 0 || /\s/.test(src.charAt(i - 1)))) {
      const command = src.slice(at, i).trim();
      (command) && (out.push({ src: command, gate, bg: false }));
      const next = src.indexOf("\n", i);
      // Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
      //@cg-expect-warning
      if (next < 0) return out;
      gate = ";";
      i = next;
      at = next + 1;
      continue;
    }
    const op = src.startsWith("&&", i) ? "&&" : src.startsWith("||", i) ? "||" : c === ";" || c === "\n" ? ";" : c === "&" ? "&" : "";
    if (!op) continue;
    const command = src.slice(at, i).trim();
    if (command) out.push({ src: command, gate, bg: op === "&" });
    gate = op === "&&" || op === "||" ? op : ";";
    i += op.length - 1;
    at = i + 1;
  }
  if (q) bad("EINVAL", `unclosed ${q === "'" ? "single" : "double"} quote`);
  const command = src.slice(at).trim();
  if (command) out.push({ src: command, gate, bg: false });
  return out;
};

// Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
export const lex = (src: string, env: Map<string, string>, pid: number, last: number, bg: number): Tok[] => {
  const out: Tok[] = [];
  let v = "";
  let q = false;
  let hit = false;
  let i = 0;
  const push = (): void => {
    if (!hit) return;
    if (!q && v.startsWith("~") && (v.length === 1 || v.charAt(1) === "/")) v = (mappedValue(env, "HOME", "/")) + v.slice(1);
    out.push({ v, q, op: false });
    v = ""; q = false; hit = false;
  };

  while (i < src.length) {
    const c = src.charAt(i);
    if (/\s/.test(c)) { push(); i++; continue; }
    if (c === "#" && !hit) break;
    const index = ops.findIndex(x => src.startsWith(x, i));
    const op = index < 0 ? null : requireValue(indexedValue(ops, index), "shell operator");
    if (op) { push(); out.push({ v: op, q: false, op: true }); i += op.length; continue; }
    if (c === "\\") {
      ensure(!(++i >= src.length), () => bad("EINVAL", "trailing escape"));
      v += src.charAt(i++); hit = true; q = true; continue;
    }
    if (c === "'") {
      q = true; hit = true; i++;
      const z = src.indexOf("'", i);
      ensure(!(z < 0), () => bad("EINVAL", "unclosed single quote"));
      v += src.slice(i, z); i = z + 1; continue;
    }
    if (c === "\"") {
      q = true; hit = true; i++;
      while (i < src.length && src.charAt(i) !== "\"") {
        // Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
        //@cg-expect-warning
        if (src.charAt(i) === "\\" && /["\\$]/.test(src.charAt(i + 1))) { v += src.charAt(i + 1); i += 2; continue; }
        // Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
        //@cg-expect-warning
        if (src.charAt(i) === "$") { const x = sub(src, i, env, pid, last, bg); v += x[0]; i = x[1]; continue; }
        v += src.charAt(i++);
      }
      ensure(!(src.charAt(i) !== "\""), () => bad("EINVAL", "unclosed double quote"));
      i++; continue;
    }
    if (c === "$") { const x = sub(src, i, env, pid, last, bg); v += x[0]; i = x[1]; hit = true; continue; }
    v += c; hit = true; i++;
  }
  push();
  return out;
};

/** Decode the target word only after the redirection operator has selected its mode. */
const readRedirection = (token: Tok, target: Tok | null): Redir => {
  const here = token.v === "<<" || token.v === "<<-";
  ensure(target !== null && !target.op, () => bad("EINVAL", `${token.v}: missing ${here ? "delimiter" : "path"}`));
  const path: Word = { v: target.v, q: target.q };
  if (here) return { fd: 0, mode: "here", path, body: "", stripTabs: token.v === "<<-", expand: !target.q };
  const fd = token.v.startsWith("2") ? 2 : token.v === "<" ? 0 : 1;
  const mode = token.v === "<" ? "r" : token.v.endsWith(">>") ? "a" : "w";
  return { fd, mode, path, body: null, stripTabs: null, expand: null };
};

// Quote-mode checks consume delimiters and escapes exactly once before advancing offsets.
export const parse = (t: Tok[]): Unit[] => {
  // Redirections bind the following word to the current command; flush pipelines before changing the gate or background state.
  const out: Unit[] = [];
  let pipe: Cmd[] = [];
  let cmd: Cmd = { words: [], redir: [] };
  let gate: Gate = ";";

  const pcmd = (): void => {
    if (!cmd.words.length) bad("EINVAL", "missing command");
    pipe.push(cmd);
    cmd = { words: [], redir: [] };
  };
  const punit = (bg: boolean): void => {
    pcmd();
    out.push({ pipe, gate, bg, src: pipe.map(x => x.words.map(w => w.v).join(" ")).join(" | ") });
    pipe = [];
  };

  for (let i = 0; i < t.length; i++) {
    const x = requireValue(indexedValue(t, i), "src/sh/lex.ts:613");
    if (!x.op) { cmd.words.push({ v: x.v, q: x.q }); continue; }
    if (["<<", "<<-", "<", ">", ">>", "2>", "2>>"].includes(x.v)) {
      cmd.redir.push(readRedirection(x, indexedValue(t, ++i)));
      continue;
    }
    if (x.v === "|") { pcmd(); continue; }
    if (x.v === "&") { punit(true); gate = ";"; continue; }
    if (x.v === ";" || x.v === "&&" || x.v === "||") {
      punit(false);
      gate = x.v;
      continue;
    }
    bad("EINVAL", `unexpected ${x.v}`);
  }
  if (cmd.words.length || pipe.length) punit(false);
  return out;
};
