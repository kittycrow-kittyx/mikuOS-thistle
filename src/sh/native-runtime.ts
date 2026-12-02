import type { Io } from "../../thistle/src/core/proc.js";
import type { Start } from "../../thistle/src/core/kernel.js";
import type { Sig } from "../../thistle/src/core/proc.js";
import { JavaScriptOperations } from "../../thistle/thistle-asm/host-outcome.js";
import { bad, recover } from "../../thistle/src/core/err.js";
import { norm, wild, wrx } from "../../thistle/src/fs/paths.js";
import type { NativeRoot, NativeStat } from "../main/native-root.js";
import type { ShellRuntime, ShellChild } from "./runtime.js";

/** Native filesystem and process calls are delegated to the pinned kernel. */
export class NativeShellRuntime implements ShellRuntime {
  readonly operations = new JavaScriptOperations("kernel");
  constructor(
    private readonly root: NativeRoot,
    private readonly hart: number,
    private readonly environment: Map<string, string>,
    private io: Io,
    private readonly launch: (name: string, args: string[], options: Start) => ShellChild,
  ) {}

  get pid(): number { return this.root.identity(this.hart, "pid"); }
  get uid(): number { return this.root.identity(this.hart, "uid"); }
  get euid(): number { return this.root.identity(this.hart, "euid"); }
  get cwd(): string { return this.root.cwd(this.hart); }
  get umask(): number { return this.root.identity(this.hart, "umask"); }
  set umask(value: number) { this.root.setUmask(this.hart, value); }

  env(): Map<string, string>;
  env(name: string): string | null;
  env(name: string | null = null): Map<string, string> | string | null {
    return name === null ? new Map(this.environment) : this.environment.get(name) ?? null;
  }
  setenv(name: string, value: string): void { this.environment.set(name, value); }
  unset(name: string): void { this.environment.delete(name); }
  cd(path: string): void {
    const old = this.cwd;
    this.root.cd(path, this.hart);
    this.setenv("OLDPWD", old);
    this.setenv("PWD", this.cwd);
  }
  read(path: string): string { return new TextDecoder().decode(this.readb(path)); }
  readb(path: string): Uint8Array { return this.root.read(path, this.hart); }
  write(path: string, value: string, add = false, mode = 0o666): void { this.writeb(path, new TextEncoder().encode(value), add, mode); }
  writeb(path: string, value: Uint8Array, add = false, mode = 0o666): void { this.root.write(path, value, this.hart, add, mode); }
  chmod(path: string, mode: number): void { this.root.chmod(path, mode, this.hart); }
  mv(from: string, to: string): void { this.root.rename(from, to, this.hart); }
  stat(path: string, follow = true): NativeStat { return this.root.stat(path, this.hart, follow); }
  list(path: string): Array<[string, NativeStat]> { return this.root.list(path, this.hart); }
  which(name: string): string {
    return this.root.lookup(name, this.env("PATH") ?? "/bin", this.hart) ?? bad("ENOENT", name);
  }
  apps(): Array<{ name: string }> { return [{ name: "thsh" }, { name: "sh" }, { name: "which" }, { name: "echo" }, { name: "printf" }, { name: "ls" }, { name: "cat" }]; }
  start(name: string, args: string[], options: Start): ShellChild { return this.launch(name, args, options); }
  reap(pid: number): void { this.root.reap(this.hart, pid); }
  kill(_pid: number, _sig?: Sig): number { return bad("ENOSYS", "native signal delivery"); }
  reboot(): void { bad("ENOSYS", "native reboot"); }
  out(value: string | Uint8Array): Promise<number> { return this.io.sout.wr(typeof value === "string" ? new TextEncoder().encode(value) : value); }
  err(value: string | Uint8Array): Promise<number> { return this.io.serr.wr(typeof value === "string" ? new TextEncoder().encode(value) : value); }
  open(path: string): number { return this.root.openRead(path, this.hart); }
  close(fd: number): void { this.root.close(fd, this.hart); }
  fdr(fd: number, length = 65536): Uint8Array { return this.root.readDescriptor(fd, length, this.hart); }
  chk(): void { this.root.checkRunning(this.hart); }
  async input(): Promise<string> {
    const decoder = new TextDecoder();
    let output = "";
    for (;;) {
      this.chk();
      const chunk = await this.io.sin.rd();
      if (chunk.length === 0) return output + decoder.decode();
      output += decoder.decode(chunk, { stream: true });
    }
  }
  base(): Io { return this.io; }
  async withIo(io: Io, run: () => Promise<number>): Promise<number> {
    const previous = this.io;
    this.io = io;
    try { return await run(); }
    finally { this.io = previous; }
  }
  private paths(path: string): string[] {
    const output = [path];
    if (this.stat(path, false).kind !== "dir") return output;
    for (const [name, stat] of this.list(path)) {
      const child = path === "/" ? "/" + name : path + "/" + name;
      if (stat.kind === "dir") output.push(...this.paths(child));
      else output.push(child);
    }
    return output;
  }
  glob(pattern: string): string[] {
    if (!wild(pattern)) return [pattern];
    const cwd = this.cwd, absolute = norm(pattern, cwd);
    const root = absolute.slice(0, Math.max(1, absolute.search(/[*?]|\[[^\]]+\]/)));
    const base = root.slice(0, root.lastIndexOf("/")) || "/", rx = wrx(absolute);
    const prefix = cwd === "/" ? "/" : cwd + "/";
    return recover(this.operations, () => this.paths(base).filter(path => rx.test(path)).map(path => pattern.startsWith("/") || !path.startsWith(prefix) ? path : path.slice(prefix.length)), () => []);
  }
}
