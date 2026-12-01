import { NativeRoot, nativeStatus } from "./native-root.js";
import { whichCommand } from "../apps/which.js";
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
import { processForHart } from "../../thistle/src/native/state.js";
import { thistleVfsChdirInode } from "../../thistle/src/native/vfs.js";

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

/** Launch a native RV64 executable from the mounted guest filesystem. */
export class NativeSession {
  private readonly hart = 1;
  constructor(private readonly root: NativeRoot, private readonly console: NativeConsole) {
    root.createProcess(this.hart, 2, 1);
    const m = root.memory;
    nativeStatus(thistleEnableHostStdin(m), 0, "enable native console");
    nativeStatus(thistleVfsChdirInode(m, processForHart(m, this.hart), root.resolve("/root", this.hart)), 0, "enter root home");
  }

  async run(path: string, args: readonly string[]): Promise<number> {
    const m = this.root.memory;
    nativeStatus(thistleAccessInode(m, this.hart, this.root.resolve(path, this.hart), 1), 1, "execute " + path);
    const bytes = this.root.read(path, this.hart);
    const marker = new TextDecoder().decode(bytes.subarray(0, 128)).match(/^#!thistle:([^\n]+)\n/);
    if (marker !== null) return this.runBuiltin(marker[1] ?? "", args);
    nativeStatus(thistleProcessPrepareImage(m, this.hart), 0, "prepare executable");
    this.root.withBytes(bytes, at => nativeStatus(thistleLoadThx(m, this.hart, at, bytes.length), THISTLE_THX_OK, "load " + path));
    const startup = startupBlock([path, ...args], ["PATH=/bin:/usr/bin:/sbin:/usr/sbin", "HOME=/root", "USER=root", "SHELL=/bin/thsh", "TERM=xterm", "PWD=/root", "HOSTNAME=mikuos", "PS1=root@mikuos:\\w# "]);
    this.root.withBytes(startup, at => nativeStatus(thistleBuildInitialStack(m, this.hart, at, startup.length, 8 * 1024 * 1024), THISTLE_START_OK, "build initial stack"));
    nativeStatus(thistleProcessRunImage(m, this.hart), 0, "publish executable");
    return this.execute(path);
  }

  /** Execute migrated TypeScript userland against the native process record.
   * Unmigrated launchers fail explicitly and never call the hosted kernel. */
  private async runBuiltin(name: string, args: readonly string[]): Promise<number> {
    if (name !== "which") throw new Error("Native userland launcher not migrated: " + name);
    const m = this.root.memory;
    nativeStatus(thistleProcessSetHostState(m, this.hart, 2, THISTLE_PROCESS_RUNNING), 0, "enter userland");
    const status = await whichCommand(args, command => this.writeWhich(command));
    nativeStatus(thistleProcessFinish(m, this.hart, 2, status), 0, "finish userland");
    return status;
  }

  private async writeWhich(name: string): Promise<number> {
    const path = this.root.lookup(name, "/bin:/usr/bin:/sbin:/usr/sbin", this.hart);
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
      if (status === THISTLE_BATCH_SYSCALL) throw new Error(path + ": native kernel requires syscall " + thistleHartGetX(m, this.hart, 17) + " at PC " + thistleHartPc(m, this.hart).toString(16));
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
    nativeStatus(thistleGuestAccess(m, this.hart, 2, address, length, THISTLE_SEGMENT_READ), 0, "read guest console buffer");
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
