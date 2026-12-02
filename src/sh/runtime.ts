import type { Sys } from "../../thistle/src/core/sys.js";
import type { Io } from "../../thistle/src/core/proc.js";
import type { Start } from "../../thistle/src/core/kernel.js";
import type { Operations } from "../../thistle/src/core/err.js";

/** A shell needs a process-scoped userspace service, not a kernel implementation. */
export interface ShellChild {
  readonly pid: number;
  readonly done: Promise<number>;
}

export type ShellRuntime = Pick<Sys, "pid" | "uid" | "euid" | "cwd" | "umask" | "read" | "readb" | "write" | "writeb" | "chmod" | "mv" | "cd" | "env" | "setenv" | "unset" | "glob" | "out" | "err" | "which" | "reap" | "kill" | "reboot"> & {
  readonly operations: Operations;
  stat(path: string, follow?: boolean): { kind: string; uid: number; mode: number };
  list(path: string): Array<[string, { kind: string; mode: number }]>;
  apps(): Array<{ name: string }>;
  start(name: string, args: string[], options: Start): ShellChild;
  base(): Io;
  withIo(io: Io, run: () => Promise<number>): Promise<number>;
};
