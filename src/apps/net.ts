import { indexOr, recover } from "../../thistle/src/core/err.js";
import { indexedValue, requireValue } from "../../thistle/src/core/err.js";
import { App } from "../../thistle/src/apps/base.js";
import type { Sys } from "../../thistle/src/core/sys.js";
import { KErr, bad, msg } from "../../thistle/src/core/err.js";
import type { Hdr } from "../../thistle/src/net/net.js";
import { enc } from "../../thistle/src/io/stream.js";
import { size } from "./util.js";

interface WOpt {
  out: string | null;
  quiet: boolean;
  server: boolean;
  spider: boolean;
  nc: boolean;
  timeout: number;
  redirs: number;
  max: number;
  method: string;
  hdr: Hdr;
  body: Uint8Array | null;
  urls: string[];
}

const take = (a: string[], i: number, name: string): string => indexOr(a, i + 1, () => bad("EINVAL", `${name}: missing value`));

const num = (s: string, name: string): number => {
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) bad("EINVAL", `${name}: ${s}`);
  return n;
};

const fname = (s: Sys, raw: string): string => {
  const u = new URL(raw);
  const trimmed = u.pathname.replace(/\/+$/, "");
  const p = trimmed.slice(trimmed.lastIndexOf("/") + 1) || "index.html";
  return recover(s.k.operations, () => decodeURIComponent(p) || "index.html", () => p);
};

const exists = (s: Sys, p: string): boolean => {
  return s.k.operations.attempt(() => s.stat(p)).ok;
};

async function download(s: Sys, o: WOpt, url: string, path: string): Promise<number> {
  if (!o.quiet) await s.err(`${o.spider ? "Spider" : "Request"}: ${url}\n`);
  const q = { body: o.body, url, method: o.spider ? "HEAD" : o.method, hdr: o.hdr, redirs: o.redirs, timeout: o.timeout, max: o.max };
  const r = await s.net(q);
  if (o.server) {
    await s.err(`  HTTP ${r.status} ${r.text}\n`);
    for (const [k, v] of Object.entries(r.hdr)) await s.err(`  ${k}: ${v}\n`);
  }
  if (r.status < 200 || r.status >= 400) {
    await s.err(`${url}: server returned ${r.status} ${r.text}\n`);
    return 8;
  }
  if (o.spider) {
    (!o.quiet) && (await s.err(`Remote file exists (${r.status}).\n`));
    return 0;
  }
  if (path === "-") await s.out(r.body);
  else s.writeb(path, r.body);
  if (!o.quiet) await s.err(`${path === "-" ? "stdout" : path} saved [${size(r.body.length)}]\n`);
  return 0;
}

async function downloadFailure<T>(s: Sys, caughtValue: T): Promise<number> {
  const error = caughtValue instanceof Error ? caughtValue : new Error(String(caughtValue));
  await s.err(`wget: ${msg(error)}\n`);
  return error instanceof KErr && ["EACCES", "EEXIST", "ENOSPC", "EROFS"].includes(error.code) ? 3 : 4;
}

export class Wget extends App {
  constructor() {
    super("wget", "Retrieve files over HTTP or HTTPS.", "wget [-qS] [--spider] [-O file] [-T sec] [--max-size bytes] URL ...");
  }

  override async run(s: Sys, a: string[]): Promise<number> {
    const o = this.parse(a);
    if (!o.urls.length) bad("EINVAL", "wget: missing URL");
    if (o.out !== null && o.urls.length > 1) bad("EINVAL", "wget: -O accepts one URL");
    let code = 0;
    for (const url of o.urls) {
      const path = o.out ?? fname(s, url);
      if (!o.spider && path !== "-" && o.nc && exists(s, path)) { await s.err(`${path}: EEXIST: file exists\n`); code = 1; continue; }
      const result = await download(s, o, url, path).catch(<T>(caughtValue: T) => downloadFailure(s, caughtValue));
      if (result !== 0) code = result;
    }
    return code;
  }

  // HTTP outcome and destination handling preserve command-specific exit status.
  private parse(a: string[]): WOpt {
    const o: WOpt = {"out": null, "body": null, quiet: false, server: false, spider: false, nc: false,
      timeout: 30_000, redirs: 10, max: 12 * 1024 * 1024,
      method: "GET", hdr: {}, urls: [],
    };
    let end = false;
    for (let i = 0; i < a.length; i++) {
      const x = requireValue(indexedValue(a, i), "src/apps/net.ts:83");
      if (end || !x.startsWith("-") || x === "-") { o.urls.push(x); continue; }
      if (x === "--") { end = true; continue; }
      switch (true) {
case !!(x === "-q" || x === "--quiet"): { o.quiet = true;
break; }
case !!(x === "-S" || x === "--server-response"): { o.server = true;
break; }
case !!(x.startsWith("-qO") && x.length > 3): {  o.quiet = true; o.out = x.slice(3);
break; }
case !!(/^-[qS]+$/.test(x)): {  o.quiet ||= x.includes("q"); o.server ||= x.includes("S");
break; }
case !!(x === "--spider"): { o.spider = true;
break; }
case !!(x === "-nc" || x === "--no-clobber"): { o.nc = true;
break; }
case !!(x === "-O" || x === "--output-document"): { o.out = take(a, i++, x);
break; }
case !!(x.startsWith("-O") && x.length > 2): { o.out = x.slice(2);
break; }
case !!(x.startsWith("--output-document=")): { o.out = x.slice(18);
break; }
case !!(x === "-T" || x === "--timeout"): { o.timeout = num(take(a, i++, x), x) * 1000;
break; }
case !!(x.startsWith("-T") && x.length > 2): { o.timeout = num(x.slice(2), "-T") * 1000;
break; }
case !!(x.startsWith("--timeout=")): { o.timeout = num(x.slice(10), "--timeout") * 1000;
break; }
case !!(x === "--max-redirect"): { o.redirs = num(take(a, i++, x), x);
break; }
case !!(x.startsWith("--max-redirect=")): { o.redirs = num(x.slice(15), "--max-redirect");
break; }
case !!(x === "--max-size"): { o.max = num(take(a, i++, x), x);
break; }
case !!(x.startsWith("--max-size=")): { o.max = num(x.slice(11), "--max-size");
break; }
case !!(x === "--method"): { o.method = take(a, i++, x).toUpperCase();
break; }
case !!(x.startsWith("--method=")): { o.method = x.slice(9).toUpperCase();
break; }
case !!(x === "--header"): { this.header(o, take(a, i++, x));
break; }
case !!(x.startsWith("--header=")): { this.header(o, x.slice(9));
break; }
case !!(x === "--user-agent"): { o.hdr["user-agent"] = take(a, i++, x);
break; }
case !!(x.startsWith("--user-agent=")): { o.hdr["user-agent"] = x.slice(13);
break; }
case !!(x === "--post-data"): {  o.body = enc(take(a, i++, x)); o.method = "POST";
break; }
case !!(x.startsWith("--post-data=")): {  o.body = enc(x.slice(12)); o.method = "POST";
break; }
default: { bad("EINVAL", `wget: unknown option ${x}`); }
}
    }
    o.redirs = Math.floor(o.redirs);
    o.max = Math.floor(o.max);
    return o;
  }

  private header(o: WOpt, x: string): void {
    const at = x.indexOf(":");
    if (at < 1) bad("EINVAL", `wget: bad header ${x}`);
    o.hdr[x.slice(0, at).trim().toLowerCase()] = x.slice(at + 1).trim();
  }
}
