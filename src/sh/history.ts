const decodeEscape = (token: string): string | null => {
  switch (token) {
    case '"':
    case "\\":
    case "/": return token;
    case "b": return "\b";
    case "f": return "\f";
    case "n": return "\n";
    case "r": return "\r";
    case "t": return "\t";
    default: return null;
  }
};

const decodeUnicodeEscape = (line: string, at: number, end: number): string | null => {
  const digits = line.slice(at, at + 4);
  if (at + 4 > end || !/^[0-9A-Fa-f]{4}$/.test(digits)) return null;
  return String.fromCharCode(Number.parseInt(digits, 16));
};

const jsonLineSpace = (value: string): boolean => value === " " || value === "\t";

/** Decode a JSON string or retain the original legacy history line. */
const decodeHistoryLine = (line: string): string => {
  let start = 0, end = line.length;
  while (start < end && jsonLineSpace(line.charAt(start))) start++;
  while (end > start && jsonLineSpace(line.charAt(end - 1))) end--;
  if (end - start < 2 || line.charAt(start) !== '"' || line.charAt(end - 1) !== '"') return line;
  let decoded = "";
  for (let at = start + 1; at < end - 1; at++) {
    const character = line.charAt(at);
    if (character === '"' || character.charCodeAt(0) < 32) return line;
    if (character !== "\\") {
      decoded += character;
      continue;
    }
    if (++at >= end - 1) return line;
    const token = line.charAt(at);
    const escaped = token === "u" ? decodeUnicodeEscape(line, at + 1, end - 1) : decodeEscape(token);
    if (escaped === null) return line;
    decoded += escaped;
    at += token === "u" ? 4 : 0;
  }
  return decoded;
};

export const decodeHistory = (src: string): string[] =>
  src.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter(Boolean).map(decodeHistoryLine);
export const encodeHistory=(entries:readonly string[]):string=>entries.map(x=>JSON.stringify(x)).join("\n")+(entries.length?"\n":"");
export const historyMatches = (entries: readonly string[], prefix: string, caseSensitive: boolean): string[] => {
  if (!prefix) return [];
  const needle = caseSensitive ? prefix : prefix.toLocaleLowerCase();
  const out: string[] = [], seen = new Set<string>();
  // Reduce from the newest entry so duplicate commands keep their latest place.
  return entries.reduceRight((matches, entry) => {
    if (entry.includes("\n")) return matches;
    const candidate = caseSensitive ? entry : entry.toLocaleLowerCase();
    if (!candidate.startsWith(needle) || entry === prefix || seen.has(entry)) return matches;
    seen.add(entry);
    matches.push(entry);
    return matches;
  }, out);
};
const dotMatches = (value: string): boolean =>
  value !== "\n" && value !== "\r" && value !== "\u2028" && value !== "\u2029";

/** Match literal characters and wildcards without constructing a regular expression. */
export const globMatches = (pattern: string, value: string): boolean => {
  let p = 0, v = 0, star = -1, retry = 0;
  while (v < value.length) {
    const token = pattern.charAt(p), character = value.charAt(v);
    if (token === "*") {
      star = p++;
      retry = v;
      continue;
    }
    if (token === character || (token === "?" && dotMatches(character))) {
      p++;
      v++;
      continue;
    }
    if (star < 0 || retry >= value.length || !dotMatches(value.charAt(retry))) return false;
    p = star + 1;
    v = ++retry;
  }
  while (pattern.charAt(p) === "*") p++;
  return p === pattern.length;
};
