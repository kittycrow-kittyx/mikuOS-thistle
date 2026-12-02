// This module composes kernel, toolchain or integration-test boundaries and intentionally imports their contracts.
//@cg-expect-warning
import { firstArgument, takeArgument } from "../core/arguments.js";
import { ensure, withValue, indexedValue, requireValue, bad, recover } from "../../thistle/src/core/err.js";
import { App } from "../../thistle/src/apps/base.js";
import type { Sys } from "../../thistle/src/core/sys.js";
import type { Operations } from "../../thistle/src/core/err.js";
import { norm } from "../../thistle/src/fs/vfs.js";
import { Bin, Exe, Obj, codec } from "../../thistle/thistle-asm/fmt.js";
import type { Rel, Sec, Sym } from "../../thistle/thistle-asm/fmt.js";
import { decode, I_SZ, text } from "../../thistle/thistle-asm/isa.js";
import { decode64, I64_SZ, text64 } from "../../thistle/thistle-asm/isa64.js";
import { hex } from "../../thistle/thistle-asm/syn.js";
import { elfParser } from "../elf/parser.js";

/** Assembly source and include reads retain the requesting process's filesystem authority. */
export interface AssemblyRequest {
  operations: Operations;
  include: (name: string, from: string) => { src: string; file: string };
  source: string;
  file: string;
  arch: "thistle32" | "thistle64";
  debug: boolean;
  defs: Record<string, string>;
}

export interface AssemblyResult {
  obj: Obj;
  list: string;
  warn: string[];
}

export interface LinkRequest {
  objects: Obj[];
  entry: string;
  names: string[];
  base: number | null;
  mem: number | null;
}

export interface LinkResult {
  exe: Exe;
  map: string;
}

/** An embedding supplies the canonical assembler and linker, not guest filesystem access. */
export interface Toolchain {
  assemble(request: AssemblyRequest): AssemblyResult;
  link(request: LinkRequest): LinkResult;
}

const dir = (p: string): string => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) || "/" : ".";
const put = (s: Sys, p: string, b: Uint8Array, mode: number): void => { s.writeb(p, b); s.chmod(p, mode); };

/** Search the source directory, explicit include directories and system headers in order. */
function loadInclude(s: Sys, inc: readonly string[], name: string, from: string): { src: string; file: string } {
  const q = name.startsWith("/") ? [name] : [norm(`${dir(from)}/${name}`, s.cwd), ...inc.map(x => norm(`${x}/${name}`, s.cwd)), norm(`/usr/include/${name}`)];
  for (const p of q) {
    const source = recover<string | null>(s.k.operations, () => s.read(p), () => null);
    if (source !== null) return { src: source, file: p };
  }
  throw new Error(`include not found: ${name}`);
}

async function decodeBinary(s: Sys, path: string): Promise<Bin> {
  const bytes = s.readb(path);
  return codec.unpack(bytes);
}

function readBinary(s: Sys, path: string): Promise<Bin> {
  return decodeBinary(s, path).catch(<T>(caughtValue: T): never => {
    const message = caughtValue instanceof Error ? caughtValue.message : String(caughtValue);
    return bad("ENOEXEC", `${path}: ${message}`);
  });
}

// Distinct commands deliberately implement the shared App contract.
abstract class ToolApp extends App {
  protected val(a: string[], i: number, k: string): string {
    const x = (indexedValue(a, i + 1)); if (!x) return bad("EINVAL", `${k} needs a value`); a.splice(i, 2); return x;
  }
}

// Distinct commands deliberately implement the shared App contract.
export class AsApp extends ToolApp {
  constructor(private readonly toolchain: Toolchain) { super("as", "Assemble Thistle64 or compatibility Thistle32 source.", "as [--64|--32] [-g] [-I dir] [-D name[=value]] [-o file] [--listing file] source"); }
  // Resolve options before reading source; assembly must use the selected architecture and include paths.
  override async run(s: Sys, av: string[]): Promise<number> {
    const a = [...av], inc: string[] = [], defs: Record<string, string> = {};
    let out = "a.to", list = "", debug = false, arch: "thistle32" | "thistle64" = "thistle64";
    for (let i = 0; i < a.length;) {
      const x = requireValue(indexedValue(a, i), "src/apps/asm.ts:34");
      switch (true) {
case !!(x === "-g"): {  debug = true; a.splice(i, 1);
break; }
case !!(x === "--64" || x === "-m64"): {  arch = "thistle64"; a.splice(i, 1);
break; }
case !!(x === "--32" || x === "-m32"): {  arch = "thistle32"; a.splice(i, 1);
break; }
case !!(x === "-o"): { out = this.val(a, i, "-o");
break; }
case !!(x === "--listing" || x === "-al"): { list = this.val(a, i, x);
break; }
case !!(x === "-I"): { inc.push(this.val(a, i, "-I"));
break; }
case !!(x.startsWith("-I") && x.length > 2): {  inc.push(x.slice(2)); a.splice(i, 1);
break; }
case !!(x === "-D"): {  const q = this.val(a, i, "-D"), n = q.indexOf("="); defs[n < 0 ? q : q.slice(0, n)] = n < 0 ? "1" : q.slice(n + 1);
break; }
case !!(x.startsWith("-D") && x.length > 2): {  const q = x.slice(2), n = q.indexOf("="); defs[n < 0 ? q : q.slice(0, n)] = n < 0 ? "1" : q.slice(n + 1); a.splice(i, 1);
break; }
case !!(x.startsWith("-" ) && x !== "-"): { bad("EINVAL", `as: unknown option ${x}`);
break; }
default: { i++; }
}
    }
    if (a.length > 1) bad("EINVAL", "as: one translation unit is accepted per object");
    const file = indexedValue(a, 0, "-"), src = file === "-" ? await s.input() : s.read(file);
    const load = (name: string, from: string) => loadInclude(s, inc, name, from);
    const z = this.toolchain.assemble({ operations: s.k.operations, include: load, source: src, file: file === "-" ? "<stdin>" : norm(file, s.cwd), debug, defs, arch });
    for (const w of z.warn) await s.err(`as: warning: ${w}\n`);
    const b = codec.pack(z.obj); if (out === "-") await s.out(b); else put(s, out, b, 0o644);
    if (list) s.write(list, z.list);
    return 0;
  }
}

// Distinct commands deliberately implement the shared App contract.
export class LdApp extends ToolApp {
  constructor(private readonly toolchain: Toolchain) { super("ld", "Link Thistle objects into a native executable.", "ld [-e symbol] [-o file] [--Map file] [--image-base n] [--memory n] object ..."); }
  override async run(s: Sys, av: string[]): Promise<number> {
    // Collect linker options before resolving input objects so missing option values fail before an executable is emitted.
    const a = [...av], files: string[] = [];
    let out = "a.txe", entry = "_start", map = "", base: number | null = null, mem: number | null = null;
    for (let i = 0; i < a.length;) {
      const x = requireValue(indexedValue(a, i), "src/apps/asm.ts:68");
      switch (true) {
case !!(x === "-o"): { out = this.val(a, i, "-o");
break; }
case !!(x === "-e"): { entry = this.val(a, i, "-e");
break; }
case !!(x === "--Map" || x === "-Map"): { map = this.val(a, i, x);
break; }
case !!(x === "--image-base"): { base = Number(this.val(a, i, x));
break; }
case !!(x === "--memory"): { mem = Number(this.val(a, i, x));
break; }
case !!(x.startsWith("-")): { bad("EINVAL", `ld: unknown option ${x}`);
break; }
default: {  files.push(x); i++;  }
}
    }
    if (!files.length) bad("EINVAL", "ld: no input objects");
    const os: Obj[] = [];
    for (const p of files) {
      const x = await readBinary(s, p);
      os.push(x instanceof Obj ? x : bad("ENOEXEC", `${p}: not a relocatable object`));
    }
    const opt: LinkRequest = { objects: os, base: null, mem: null, entry, names: files };
    if (base !== null) { ensure(!(!Number.isSafeInteger(base) || base < 0), () => bad("EINVAL", "ld: bad image base")); opt.base = base; }
    if (mem !== null) { ensure(!(!Number.isSafeInteger(mem) || mem < 0), () => bad("EINVAL", "ld: bad memory size")); opt.mem = mem; }
    const z = this.toolchain.link(opt), b = codec.pack(z.exe); if (out === "-") await s.out(b); else put(s, out, b, 0o755);
    if (map) s.write(map, z.map); return 0;
  }
}

// Distinct commands deliberately implement the shared App contract.
export class Elf2ThxApp extends ToolApp {
  constructor() { super("elf2thx", "Import a static RV64 ELF executable into THX.", "elf2thx [-o file] input"); }
  override async run(s: Sys, av: string[]): Promise<number> {
    const a = [...av];
    let out = "a.thx";
    for (let i = 0; i < a.length;) {
      switch (true) {
case !!((indexedValue(a, i)) === "-o"): { out = this.val(a, i, "-o");
break; }
case !!(requireValue(indexedValue(a, i), "src/apps/asm.ts:94").startsWith("-")): { bad("EINVAL", `elf2thx: unknown option ${(indexedValue(a, i))}`);
break; }
default: { i++; }
}
    }
    if (a.length !== 1) bad("EINVAL", "elf2thx: one input ELF is required");
    const input = requireValue(firstArgument(a), "elf2thx input");
    const result = elfParser.parse(s.readb(input), input), x = result.exe;
    if (x === null) return bad("ENOEXEC", result.message ?? "invalid ELF executable");
    const b = codec.pack(x);
    if (out === "-") await s.out(b); else put(s, out, b, 0o755);
    return 0;
  }
}

export class DisApp extends ToolApp {
  constructor(name = "dis") { super(name, "Inspect and disassemble Thistle objects and executables.", `${name} [-hdr] file ...`); }
  override async run(s: Sys, av: string[]): Promise<number> {
    const a = [...av], f = (withValue((firstArgument(a)), value => value.startsWith("-"))) ? requireValue(takeArgument(a), "src/apps/asm.ts:110").slice(1) : "d";
    if (!a.length) bad("EINVAL", `${this.name}: no input files`);
    for (const p of a) {
      const x = await readBinary(s, p); await s.out(`\n${p}: ${x.machine} ${x.kind === "obj" ? "relocatable object" : "executable"}\n`);
      if (f.includes("h")) for (const q of x.sec) await s.out(`${q.name.padEnd(16)} ${q.flg.padEnd(3)} addr ${hex(q.addr)} off 00000000 size ${hex(q.size)} align ${q.align}\n`);
      if (f.includes("d")) for (const q of x.sec.filter(v => v.flg.includes("x"))) await this.dis(s, x, q);
      if (f.includes("r") && x instanceof Obj) for (const r of x.rel) await s.out(`${r.sec}+0x${hex(r.off)} ${r.type.padEnd(6)} ${r.sym}${r.add ? r.add > 0 ? `+${r.add}` : r.add : ""}\n`);
    }
    return 0;
  }

  private async dis(s: Sys, x: Bin, q: Sec): Promise<void> {
    await s.out(`\nDisassembly of section ${q.name}:\n`);
    const sy = x.sym.filter(v => v.sec === q.name).sort((a, b) => a.val - b.val), rel = x instanceof Obj ? x.rel.filter(v => v.sec === q.name) : [];
    const iz = x.machine === "thistle64" ? I64_SZ : I_SZ;
    for (let at = 0; at + iz <= q.data.length; at += iz) {
      const pc = x instanceof Exe ? q.addr + at : at;
      for (const z of sy.filter(v => (x instanceof Exe ? v.val - q.addr : v.val) === at)) await s.out(`\n${hex(pc)} <${z.name}>:\n`);
      const b = q.data.slice(at, at + iz);
      const relocation = rel.findIndex(v => v.off >= at && v.off < at + iz);
      const r = relocation < 0 ? null : requireValue(indexedValue(rel, relocation), "disassembly relocation");
      const ins = x.machine === "thistle64" ? text64(decode64(q.data, at), BigInt(pc)) : text(decode(q.data, at), pc);
      await s.out(` ${hex(pc)}: ${[...b].map(v => v.toString(16).padStart(2, "0")).join(" ")}  ${ins}${r ? ` ; ${r.type} ${r.sym}${this.add(r)}` : ""}\n`);
    }
    if (q.data.length % iz) await s.out(` ${hex((x instanceof Exe ? q.addr : 0) + q.data.length - q.data.length % iz)}: <trailing data>\n`);
  }

  private add(r: Rel): string { return r.add ? r.add > 0 ? `+${r.add}` : String(r.add) : ""; }
}

export class ObjdumpApp extends DisApp { constructor() { super("objdump"); } }

export class NmApp extends ToolApp {
  constructor() { super("nm", "List symbols in Thistle objects and executables.", "nm [-gun] file ..."); }
  override async run(s: Sys, av: string[]): Promise<number> {
    const a = [...av], fl = (withValue((firstArgument(a)), value => value.startsWith("-"))) ? requireValue(takeArgument(a), "src/apps/asm.ts:143").slice(1) : "";
    for (const p of a) {
      if (a.length > 1) await s.out(`\n${p}:\n`);
      const image = await readBinary(s, p);
      let q = image.sym.filter(x => !fl.includes("g") || x.bind !== "local").filter(x => !fl.includes("u") || !x.sec);
      q = q.sort(fl.includes("n") ? (a, b) => a.val - b.val || a.name.localeCompare(b.name) : (a, b) => a.name.localeCompare(b.name));
      for (const x of q) await s.out(`${x.sec ? hex(x.val) : "        "} ${this.kind(x)} ${x.name}\n`);
    }
    return a.length ? 0 : 1;
  }

  private kind(x: Sym): string {
    if (!x.sec) return x.bind === "weak" ? "w" : "U";
    if (x.bind === "weak") return "W";
    const c = x.sec === "ABS" ? "A" : x.sec.includes("text") ? "T" : x.sec.includes("bss") ? "B" : x.sec.includes("rodata") ? "R" : "D";
    return x.bind === "local" ? c.toLowerCase() : c;
  }
}

// Distinct commands deliberately implement the shared App contract.
export class SizeApp extends ToolApp {
  constructor() { super("size", "Show section sizes in Thistle binaries.", "size file ..."); }
  override async run(s: Sys, a: string[]): Promise<number> {
    if (!a.length) return 1; await s.out("   text    data     bss     dec     hex filename\n");
    for (const p of a) {
      const x = await readBinary(s, p), text = x.sec.filter(q => !q.flg.includes("w")).reduce((n, q) => n + q.size, 0), data = x.sec.filter(q => q.flg.includes("w") && q.data.length).reduce((n, q) => n + q.data.length, 0), bss = x.sec.reduce((n, q) => n + q.size - q.data.length, 0), n = text + data + bss;
      await s.out(`${String(text).padStart(7)} ${String(data).padStart(7)} ${String(bss).padStart(7)} ${String(n).padStart(7)} ${n.toString(16).padStart(7)} ${p}\n`);
    }
    return 0;
  }
}
