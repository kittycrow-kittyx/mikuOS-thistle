import { fallbackValue, lastOr, popOr, indexOr, recover } from "../../thistle/src/core/err.js";
import { firstArgument, takeArgument } from "../core/arguments.js";
import { ensure, withValue, indexedValue, requireValue, bad, KErr } from "../../thistle/src/core/err.js";
import { App } from "../../thistle/src/apps/base.js";
import type { Sys } from "../../thistle/src/core/sys.js";
import { Dir, fmtMode, norm, Reg, Sym } from "../../thistle/src/fs/vfs.js";
import type { VNode } from "../../thistle/src/fs/vfs.js";
import { cols, globRx, size } from "./util.js";

const base = (p: string): string => lastOr(norm(p).split("/").filter(Boolean), () => "/");
const join = (a: string, b: string): string => a === "/" ? `/${b}` : `${a.replace(/\/$/, "")}/${b}`;

// The upstream VFS exposes directory entries, so an existing destination
// need not be manufactured into an EEXIST exception and then caught.
const mkdirIfMissing = (s: Sys, path: string, mode: number): void => {
  const absolute = norm(path, s.cwd);
  const cut = absolute.lastIndexOf("/");
  const parentPath = absolute.slice(0, cut) || "/";
  const name = absolute.slice(cut + 1);
  const parent = s.node(parentPath);
  if (!(parent instanceof Dir)) throw new KErr("ENOTDIR", parentPath);
  if (!parent.ent.has(name)) s.mkdir(absolute, mode);
};

export class Pwd extends App {
  constructor() { super("pwd", "Print the current working directory."); }
  override async run(s: Sys): Promise<number> { await s.out(s.cwd + "\n"); return 0; }
}

interface ListMode {
  all: boolean;
  long: boolean;
  human: boolean;
  recursive: boolean;
}

export interface ListingEntry {
  kind: "file" | "dir" | "link" | "char";
  mode: number;
  uid: number;
  gid: number;
  nlink: number;
  size: number;
  mt: number;
  target: string | null;
}
export interface ListingPort {
  readonly cwd: string;
  out(value: string): Promise<number>;
  entry(path: string): ListingEntry;
  entries(path: string): Array<[string, ListingEntry]>;
}

export class DirectoryListing {
  async run(s: ListingPort, a: string[]): Promise<number> {
    const fl = a.filter(x => /^-[^-]/.test(x)).join("");
    const mode: ListMode = { all: fl.includes("a"), long: fl.includes("l"), human: fl.includes("h"), recursive: fl.includes("R") };
    const ps = a.filter(x => !x.startsWith("-"));
    if (!ps.length) ps.push(".");
    for (let i = 0; i < ps.length; i++) {
      await this.listOne(s, requireValue(indexedValue(ps, i), "ls path"), ps.length > 1, mode);
      if (i < ps.length - 1) await s.out("\n");
    }
    return 0;
  }

  private async listOne(s: ListingPort, p: string, head: boolean, mode: ListMode): Promise<void> {
    const st = s.entry(p);
    if (st.kind !== "dir") { await s.out(this.row(base(p), st, mode.long, mode.human)); return; }
    if (head) await s.out(`${p}:\n`);
    let entries = s.entries(p);
    if (!mode.all) entries = entries.filter(([name]) => !name.startsWith("."));
    if (mode.long) for (const [name, node] of entries) await s.out(this.row(name, node, true, mode.human));
    else await s.out(cols(entries.map(([name]) => name)));
    if (!mode.recursive) return;
    for (const [name, node] of entries) {
      if (node.kind !== "dir" || name === "." || name === "..") continue;
      await s.out("\n");
      await this.listOne(s, join(norm(p, s.cwd), name), true, mode);
    }
  }

  private row(n: string, v: ListingEntry, long: boolean, hum: boolean): string {
    if (!long) return n + "\n";
    const z = v.size;
    const d = new Date(v.mt).toISOString().slice(0, 16).replace("T", " ");
    const tail = v.target !== null ? ` -> ${v.target}` : "";
    return `${fmtMode(v)} ${String(v.nlink).padStart(2)} ${String(v.uid).padStart(4)} ${String(v.gid).padStart(4)} ${(hum ? size(z) : String(z)).padStart(7)} ${d} ${n}${tail}\n`;
  }
}

function listEntry(v: VNode): ListingEntry {
  const target = v instanceof Sym ? v.to : null;
  return { kind: v.kind, mode: v.mode, uid: v.uid, gid: v.gid, nlink: v.nlink, size: v instanceof Reg ? v.size : target?.length ?? 0, mt: v.mt, target };
}

export class Ls extends App {
  constructor() { super("ls", "List directory contents.", "ls [-alhR] [path ...]"); }
  override async run(s: Sys, a: string[]): Promise<number> {
    return new DirectoryListing().run({
      get cwd() { return s.cwd; }, out: value => s.out(value),
      entry: path => listEntry(s.node(path, false)),
      entries: path => s.list(path).map(([name, node]) => [name, listEntry(node)]),
    }, a);
  }
}

async function printCat(s: Pick<Sys, "out">, text: string, line: number | null): Promise<number | null> {
  if (line === null) { await s.out(text); return null; }
  const lines = fallbackValue(withValue(text.match(/.*(?:\n|$)/g), value => value.filter(Boolean)), () => []);
  let next = line;
  for (const value of lines) await s.out(`${String(next++).padStart(6)}\t${value}`);
  return next;
}

export class Cat extends App {
  constructor() { super("cat", "Concatenate files to standard output.", "cat [-n] [file ...]"); }
  // App.run is the required polymorphic command entry point, including stateless commands.
  //@cg-expect-warning
  override async run(s: Pick<Sys, "out" | "input" | "read" | "open" | "chk" | "fdr" | "close">, a: string[]): Promise<number> {
    const num = a.includes("-n");
    const ps = a.filter(x => x !== "-n");
    let line: number | null = num ? 1 : null;
    if (!ps.length) await printCat(s, await s.input(), line);
    else for (const p of ps) {
      // Stream and traversal modes select the applicable I/O checks and exit paths.
      //@cg-expect-warning
      if (p === "-") { line = await printCat(s, await s.input(), line); continue; }
      // Stream and traversal modes select the applicable I/O checks and exit paths.
      //@cg-expect-warning
      if (num) { line = await printCat(s, s.read(p), line); continue; }
      const fd = s.open(p);
      // Stream and traversal modes select the applicable I/O checks and exit paths.
      //@cg-expect-warning
      try { for (;;) { s.chk(); const b = s.fdr(fd, 65536); if (!b.length) break; await s.out(b); } }
      finally { s.close(fd); }
    }
    return 0;
  }
}

export class Touch extends App {
  constructor() { super("touch", "Create files or update their modification time.", "touch file ..."); }
  override async run(s: Sys, a: string[]): Promise<number> {
    if (!a.length) bad("EINVAL", "touch: missing file");
    // A zero-byte append creates missing files and updates existing inode times
    // without needing a read, a replacement write, or an exception fallback.
    const empty = new Uint8Array(0);
    for (const path of a) s.writeb(path, empty, true);
    return 0;
  }
}

export class Mkdir extends App {
  constructor() { super("mkdir", "Create directories.", "mkdir [-p] [-m mode] dir ..."); }
  // App.run is the required polymorphic command entry point, including stateless commands.
  //@cg-expect-warning
  override async run(s: Sys, a: string[]): Promise<number> {
    const p = a.includes("-p");
    const mi = a.indexOf("-m");
    const mode = mi >= 0 ? Number.parseInt(indexedValue(a, mi + 1, ""), 8) : 0o777;
    const ps = a.filter((x, i) => x !== "-p" && x !== "-m" && !(mi >= 0 && i === mi + 1));
    if (!ps.length || !Number.isFinite(mode)) bad("EINVAL", "mkdir arguments");
    for (const x of ps) {
      if (!p) s.mkdir(x, mode);
      else {
        let q = "";
        for (const v of norm(x, s.cwd).split("/").filter(Boolean)) { q += `/${v}`; mkdirIfMissing(s, q, mode); }
      }
    }
    return 0;
  }
}

export class Rmdir extends App {
  constructor() { super("rmdir", "Remove empty directories.", "rmdir dir ..."); }
  override async run(s: Sys, a: string[]): Promise<number> { if (!a.length) bad("EINVAL", "rmdir: missing directory"); for (const p of a) s.rm(p, true); return 0; }
}

export class Rm extends App {
  constructor() { super("rm", "Remove files or directory trees.", "rm [-rf] path ..."); }
  // App.run is the required polymorphic command entry point, including stateless commands.
  //@cg-expect-warning
  override async run(s: Sys, a: string[]): Promise<number> {
    const rec = a.some(x => /^-.*r/.test(x)), force = a.some(x => /^-.*f/.test(x));
    const ps = a.filter(x => !x.startsWith("-"));
    if (!ps.length) bad("EINVAL", "rm: missing path");
    const remove = (p: string): void => {
      if (s.stat(p, false).kind === "dir") {
        ensure(rec, () => bad("EISDIR", p));
        for (const [n] of s.list(p)) go(join(norm(p, s.cwd), n));
        s.rm(p, true);
      } else {
        s.rm(p);
      }
    };
    const go = (p: string): void => {
      if (!force) {
        // No catch boundary: propagate the original error unchanged.
        remove(p);
        return;
      }
      // Forced removal continues with siblings after a failed path.
      s.k.operations.attempt(() => remove(p));
    };
    for (const p of ps) go(p);
    return 0;
  }
}

export class Cp extends App {
  constructor() { super("cp", "Copy files and directory trees.", "cp [-r] source ... dest"); }
  // App.run is the required polymorphic command entry point, including stateless commands.
  //@cg-expect-warning
  override async run(s: Sys, a: string[]): Promise<number> {
    const rec = a.includes("-r") || a.includes("-R");
    const q = a.filter(x => x !== "-r" && x !== "-R");
    if (q.length < 2) bad("EINVAL", "cp: source and destination required");
    const dst = requireValue(popOr(q, () => null), "src/apps/fs.ts:129");
    const many = q.length > 1;
    if (many && s.stat(dst).kind !== "dir") bad("ENOTDIR", dst);
    const go = (a0: string, b0: string): void => {
      const st = s.stat(a0, false);
      switch (true) {
case !!(st.kind === "dir"): {
        if (!rec) bad("EISDIR", a0);
        mkdirIfMissing(s, b0, st.mode);
        for (const [n] of s.list(a0)) go(join(norm(a0, s.cwd), n), join(norm(b0, s.cwd), n));

break; }
case !!(st.kind === "link"): { s.symlink(s.readlink(a0), b0);
break; }
default: {  s.writeb(b0, s.readb(a0)); s.chmod(b0, st.mode);  }
}
    };
    for (const x of q) {
      const to = recover(s.k.operations, () => s.stat(dst).kind === "dir" ? join(norm(dst, s.cwd), base(x)) : dst,
        () => many ? bad("ENOENT", dst) : dst);
      go(x, to);
    }
    return 0;
  }
}

export class Mv extends App {
  constructor() { super("mv", "Move or rename files.", "mv source ... dest"); }
  override async run(s: Sys, a: string[]): Promise<number> {
    if (a.length < 2) bad("EINVAL", "mv: source and destination required");
    const dst = requireValue(popOr(a, () => null), "src/apps/fs.ts:150");
    for (const p of a) {
      const target = recover(s.k.operations, () => s.stat(dst).kind === "dir" ? join(norm(dst, s.cwd), base(p)) : dst, () => dst);
      s.mv(p, target);
    }
    return 0;
  }
}

export class Ln extends App {
  constructor() { super("ln", "Create hard or symbolic links.", "ln [-s] target link"); }
  override async run(s: Sys, a: string[]): Promise<number> { const sym = (firstArgument(a)) === "-s"; if (sym) a.shift(); if (a.length !== 2) bad("EINVAL", "ln: target and link required"); sym ? s.symlink(requireValue(firstArgument(a), "src/apps/fs.ts:158"), requireValue(indexedValue(a, 1), "src/apps/fs.ts:158")) : s.link(requireValue(firstArgument(a), "src/apps/fs.ts:158"), requireValue(indexedValue(a, 1), "src/apps/fs.ts:158")); return 0; }
}

export class Readlink extends App {
  constructor() { super("readlink", "Print symbolic-link targets.", "readlink link ..."); }
  override async run(s: Sys, a: string[]): Promise<number> { for (const p of a) await s.out(s.readlink(p) + "\n"); return a.length ? 0 : 1; }
}

export class StatApp extends App {
  constructor() { super("stat", "Display inode metadata.", "stat path ..."); }
  override async run(s: Sys, a: string[]): Promise<number> {
    for (const p of a) { const z = s.stat(p, false); await s.out(`  File: ${p}\n  Size: ${z.size}\tType: ${z.kind}\nDevice: memfs\tInode: ${z.ino}\tLinks: ${z.nlink}\nAccess: (${z.mode.toString(8).padStart(4, "0")})\tUid: ${z.uid}\tGid: ${z.gid}\nModify: ${new Date(z.mt).toISOString()}\nChange: ${new Date(z.ct).toISOString()}\n`); }
    return a.length ? 0 : 1;
  }
}

const symMode = (old: number, x: string): number => {
  const m = /^([ugoa]*)([+=-])([rwx]+)$/.exec(x);
  if (!m) return bad("EINVAL", `mode ${x}`);
  const who = (indexedValue(m, 1)) || "a";
  let bits = 0;
  for (const w of who.includes("a") ? "ugo" : who) {
    const sh = w === "u" ? 6 : w === "g" ? 3 : 0;
    for (const c of requireValue(indexedValue(m, 3), "src/apps/fs.ts:181")) bits |= (c === "r" ? 4 : c === "w" ? 2 : 1) << sh;
  }
  return (indexedValue(m, 2)) === "+" ? old | bits : (indexedValue(m, 2)) === "-" ? old & ~bits : (old & ~(who.includes("u") || who.includes("a") ? 0o700 : 0) & ~(who.includes("g") || who.includes("a") ? 0o070 : 0) & ~(who.includes("o") || who.includes("a") ? 0o007 : 0)) | bits;
};

export class Chmod extends App {
  constructor() { super("chmod", "Change file mode bits.", "chmod mode path ..."); }
  override async run(s: Sys, a: string[]): Promise<number> { if (a.length < 2) bad("EINVAL", "chmod arguments"); const m = requireValue(takeArgument(a), "src/apps/fs.ts:188"); for (const p of a) s.chmod(p, /^[0-7]+$/.test(m) ? Number.parseInt(m, 8) : symMode(s.stat(p, false).mode, m)); return 0; }
}

export class Chown extends App {
  constructor() { super("chown", "Change file owner and group.", "chown uid[:gid] path ..."); }
  override async run(s: Sys, a: string[]): Promise<number> { if (a.length < 2) bad("EINVAL", "chown arguments"); const parts = requireValue(takeArgument(a), "chown owner").split(":"); const u = indexedValue(parts, 0, ""), g = indexedValue(parts, 1); const uid = Number(u), gid = g === null ? uid : Number(g); if (!Number.isInteger(uid) || !Number.isInteger(gid)) bad("EINVAL", "numeric ids required"); for (const p of a) s.chown(p, uid, gid); return 0; }
}

export class Find extends App {
  constructor() { super("find", "Walk a directory tree.", "find [path] [-name glob] [-type f|d|l]"); }
  override async run(s: Sys, a: string[]): Promise<number> {
    const root = (firstArgument(a)) && !requireValue((firstArgument(a)), "src/apps/fs.ts:201").startsWith("-") ? requireValue(takeArgument(a), "src/apps/fs.ts:199") : ".";
    const ni = a.indexOf("-name"), ti = a.indexOf("-type");
    const rx = ni >= 0 ? globRx(indexedValue(a, ni + 1, "")) : null;
    const ty = ti >= 0 ? (indexedValue(a, ti + 1)) : null;
    for (const p of s.paths(root)) {
      const st = s.stat(p, false);
      const k = st.kind === "file" ? "f" : st.kind === "dir" ? "d" : st.kind === "link" ? "l" : "c";
      if ((!rx || rx.test(base(p))) && (!ty || ty === k)) await s.out((root.startsWith("/") ? p : p === norm(root, s.cwd) ? root : `.${p.slice(s.cwd.length)}`) + "\n");
    }
    return 0;
  }
}

export class BaseName extends App {
  constructor() { super("basename", "Strip directory components.", "basename path"); }
  override async run(s: Sys, a: string[]): Promise<number> { const p = indexOr(a, 0, () => bad("EINVAL", "path required")); await s.out(base(p) + "\n"); return 0; }
}

export class DirName extends App {
  constructor() { super("dirname", "Strip the final path component.", "dirname path"); }
  override async run(s: Sys, a: string[]): Promise<number> { const x = indexOr(a, 0, () => bad("EINVAL", "path required")); const p = x.replace(/\/+$/, ""); await s.out((p.slice(0, p.lastIndexOf("/")) || (p.startsWith("/") ? "/" : ".")) + "\n"); return 0; }
}
