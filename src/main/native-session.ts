import { NativeRoot, nativeStatus } from "./native-root.js";
import { whichCommand } from "../apps/which.js";
import { NativeShellRuntime } from "../sh/native-runtime.js";
import { runNativeShell } from "../sh/native-shell.js";
import { Echo, Printf } from "../apps/text.js";
import { Cat, DirectoryListing } from "../apps/fs.js";
import { Stream } from "../../thistle/src/io/stream.js";
import type { In, Out } from "../../thistle/src/io/stream.js";
import type { Io } from "../../thistle/src/core/proc.js";
import type { Start } from "../../thistle/src/core/kernel.js";
import type { ShellChild } from "../sh/runtime.js";
import {
  THISTLE_STARTUP_MAGIC, THISTLE_START_OK, THISTLE_THX_OK,
  THISTLE_BATCH_BUDGET, THISTLE_BATCH_EXITED, THISTLE_BATCH_HOST, THISTLE_BATCH_SYSCALL,
  THISTLE_HOST_READ, THISTLE_HOST_WRITE, THISTLE_GUEST_PAGE_SIZE, THISTLE_SEGMENT_READ,
  THISTLE_PROCESS_RUNNING,
} from "../../thistle/src/native/abi.js";
import {
  thistleAccessInode, thistleProcessPrepareImage, thistleProcessRunImage, thistleProcessSetHostState, thistleProcessFinish,
  thistleEnableHostStdin, thistleRunRv64Batch, thistleHartGetX, thistleHartPc, thistleHartExitCode,
  thistleHostOperation, thistleHostDescriptor, thistleHostAddress, thistleHostLength,
  thistleResumeHost, thistleResumeHostRead, thistleGuestAccess, thistleGuestPage,
} from "../../thistle/src/native/kernel.js";
import { thistleLoadThx } from "../../thistle/src/native/thx.js";
import { thistleBuildInitialStack } from "../../thistle/src/native/start.js";

export interface NativeConsole {
  readByte(): Promise<number>;
  write(descriptor: number, bytes: Uint8Array): Promise<void>;
}

/** Encode the canonical startup wire format, not a second stack implementation. */
function startupBlock(args: readonly string[], env: readonly string[]): Uint8Array {
  const encoder = new TextEncoder();
  const values = [...env, ...args].map(value => encoder.encode(value));
  const size = values.reduce((length, value) => length + 4 + value.length, 32);
  const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
  view.setUint32(0, THISTLE_STARTUP_MAGIC, true);
  view.setUint32(4, args.length, true);
  view.setUint32(8, env.length, true);
  crypto.getRandomValues(bytes.subarray(16, 32));
  let at = 32;
  for (const value of values) {
    view.setUint32(at, value.length, true);
    bytes.set(value, at + 4);
    at += 4 + value.length;
  }
  return bytes;
}

class ConsoleInput extends Stream implements In {
  constructor(private readonly console: NativeConsole) { super(); }
  async rd(): Promise<Uint8Array> {
    const byte = await this.console.readByte();
    return byte < 0 ? new Uint8Array() : Uint8Array.of(byte);
  }
}

class ConsoleOutput extends Stream implements Out {
  constructor(private readonly console: NativeConsole, private readonly descriptor: number) { super(); }
  async wr(bytes: Uint8Array): Promise<number> {
    await this.console.write(this.descriptor, bytes);
    return bytes.length;
  }
}

class StreamConsole implements NativeConsole {
  private bytes = new Uint8Array();
  private cursor = 0;
  constructor(private readonly io: Io) {}
  async readByte(): Promise<number> {
    if (this.cursor >= this.bytes.length) {
      this.bytes = Uint8Array.from(await this.io.sin.rd());
      this.cursor = 0;
    }
    return this.bytes[this.cursor++] ?? -1;
  }
  async write(descriptor: number, bytes: Uint8Array): Promise<void> {
    await (descriptor === 2 ? this.io.serr : this.io.sout).wr(bytes);
  }
}

const defaultEnvironment = (): Map<string, string> => new Map([
  ["PATH", "/bin:/usr/bin:/sbin:/usr/sbin"], ["HOME", "/root"], ["USER", "root"],
  ["SHELL", "/bin/thsh"], ["TERM", "xterm"], ["PWD", "/root"], ["HOSTNAME", "mikuos"],
]);

/** Launch a native RV64 executable from the mounted guest filesystem. */
export class NativeSession {
  private readonly hart: number;
  private readonly pid: number;
  private readonly io: Io;
  private readonly runtime: NativeShellRuntime;
  constructor(private readonly root: NativeRoot, private readonly console: NativeConsole,
    child: { hart: number; pid: number } | null = null,
    private readonly environment = defaultEnvironment(), io: Io | null = null) {
    const allocated = child ?? root.child(0);
    this.hart = allocated.hart;
    this.pid = allocated.pid;
    this.io = io ?? { sin: new ConsoleInput(console), sout: new ConsoleOutput(console, 1), serr: new ConsoleOutput(console, 2) };
    this.runtime = new NativeShellRuntime(root, this.hart, environment, this.io, (name, args, options) => this.start(name, args, options));
    const m = root.memory;
    nativeStatus(thistleEnableHostStdin(m), 0, "enable native console");
    if (child === null) root.cd("/root", this.hart);
  }

  private start(name: string, args: string[], options: Start): ShellChild {
    const path = this.runtime.which(name);
    if (options.fds !== null) throw new Error("Native descriptor overrides are not migrated");
    const child = this.root.child(this.hart), base = this.runtime.base();
    const io: Io = { sin: options.io?.sin ?? base.sin, sout: options.io?.sout ?? base.sout, serr: options.io?.serr ?? base.serr };
    if (options.cwd !== null) this.root.cd(options.cwd, child.hart);
    const session = new NativeSession(this.root, new StreamConsole(io), child, options.env ?? this.runtime.env(), io);
    io.sin.holdR(); io.sout.hold(); if (io.serr !== io.sout) io.serr.hold();
    const done = session.runChild(path, args);
    return { pid: child.pid, done };
  }

  private async runChild(path: string, args: string[]): Promise<number> {
    try { return await this.run(path, args); }
    catch (error) {
      await this.runtime.err(path + ": " + (error instanceof Error ? error.message : String(error)) + "\n");
      nativeStatus(thistleProcessFinish(this.root.memory, this.hart, this.pid, 1), 0, "finish failed child");
      return 1;
    } finally {
      this.io.sin.releaseR();
      this.io.sout.close();
      if (this.io.serr !== this.io.sout) this.io.serr.close();
    }
  }

  async run(path: string, args: readonly string[]): Promise<number> {
    const m = this.root.memory;
    nativeStatus(thistleAccessInode(m, this.hart, this.root.resolve(path, this.hart), 1), 1, "execute " + path);
    const bytes = this.root.read(path, this.hart);
    const marker = new TextDecoder().decode(bytes.subarray(0, 128)).match(/^#!thistle:([^\n]+)\n/);
    if (marker !== null) return this.runBuiltin(marker[1] ?? "", args);
    nativeStatus(thistleProcessPrepareImage(m, this.hart), 0, "prepare executable");
    this.root.withBytes(bytes, at => nativeStatus(thistleLoadThx(m, this.hart, at, bytes.length), THISTLE_THX_OK, "load " + path));
    const startup = startupBlock([path, ...args], [...this.environment].map(([name, value]) => name + "=" + value));
    this.root.withBytes(startup, at => nativeStatus(thistleBuildInitialStack(m, this.hart, at, startup.length, 8 * 1024 * 1024), THISTLE_START_OK, "build initial stack"));
    nativeStatus(thistleProcessRunImage(m, this.hart), 0, "publish executable");
    return this.execute(path);
  }

  /** Execute migrated TypeScript userland against the native process record.
   * Unmigrated launchers fail explicitly and never call the hosted kernel. */
  private async runBuiltin(name: string, args: readonly string[]): Promise<number> {
    const m = this.root.memory;
    nativeStatus(thistleProcessSetHostState(m, this.hart, this.pid, THISTLE_PROCESS_RUNNING), 0, "enter userland");
    const status = await this.dispatchBuiltin(name, [...args]);
    nativeStatus(thistleProcessFinish(m, this.hart, this.pid, status), 0, "finish userland");
    return status;
  }

  private dispatchBuiltin(name: string, args: string[]): Promise<number> {
    switch (name) {
      case "which": return whichCommand(args, command => this.writeWhich(command));
      case "thsh": case "sh": return runNativeShell(this.runtime, this.console, args);
      case "echo": return new Echo().run(this.runtime, args);
      case "printf": return new Printf().run(this.runtime, args);
      case "cat": return new Cat().run(this.runtime, args);
      case "ls": return new DirectoryListing().run({
        cwd: this.runtime.cwd, out: value => this.runtime.out(value),
        entry: path => this.runtime.stat(path, false), entries: path => this.runtime.list(path),
      }, args);
      default: throw new Error("Native userland launcher not migrated: " + name);
    }
  }

  private async writeWhich(name: string): Promise<number> {
    const path = this.root.lookup(name, this.runtime.env("PATH") ?? "/bin", this.hart);
    if (path === null) return 1;
    await this.console.write(1, new TextEncoder().encode(path + "\n"));
    return 0;
  }

  private async execute(path: string): Promise<number> {
    const m = this.root.memory;
    for (;;) {
      const status = thistleRunRv64Batch(m, this.hart, 50000, BigInt(Date.now()) * 1000n, 0);
      if (status === THISTLE_BATCH_EXITED) return thistleHartExitCode(m, this.hart);
      if (status === THISTLE_BATCH_HOST) { await this.serviceConsole(); continue; }
      if (status === THISTLE_BATCH_SYSCALL) throw new Error(path + ": native kernel requires syscall " + thistleHartGetX(m, this.hart, 17) + " at PC " + thistleHartPc(m, this.hart).toString(16) + " args " + [10, 11, 12, 13, 14, 15].map(reg => thistleHartGetX(m, this.hart, reg).toString(16)).join(","));
      nativeStatus(status, THISTLE_BATCH_BUDGET, "execute " + path);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  }

  private async serviceConsole(): Promise<void> {
    const m = this.root.memory;
    const operation = thistleHostOperation(m, this.hart);
    if (operation === THISTLE_HOST_READ) {
      nativeStatus(thistleResumeHostRead(m, this.hart, await this.console.readByte()), 0, "resume console read");
      return;
    }
    nativeStatus(operation, THISTLE_HOST_WRITE, "console operation");
    const length = thistleHostLength(m, this.hart);
    const address = thistleHostAddress(m, this.hart);
    const bytes = this.readGuest(address, length);
    await this.console.write(thistleHostDescriptor(m, this.hart), bytes);
    nativeStatus(thistleResumeHost(m, this.hart, BigInt(length)), 0, "resume console write");
  }

  private readGuest(address: bigint, length: number): Uint8Array {
    const m = this.root.memory;
    nativeStatus(thistleGuestAccess(m, this.hart, this.pid, address, length, THISTLE_SEGMENT_READ), 0, "read guest console buffer");
    const bytes = new Uint8Array(length);
    let offset = 0;
    while (offset < length) {
      const at = address + BigInt(offset), page = thistleGuestPage(m, this.hart, at, false);
      if (page > m.bytes.length - THISTLE_GUEST_PAGE_SIZE) throw new Error("Unmapped guest console page");
      const inner = Number(at % BigInt(THISTLE_GUEST_PAGE_SIZE));
      const amount = Math.min(length - offset, THISTLE_GUEST_PAGE_SIZE - inner);
      bytes.set(m.bytes.subarray(page + inner, page + inner + amount), offset);
      offset += amount;
    }
    return bytes;
  }
}
