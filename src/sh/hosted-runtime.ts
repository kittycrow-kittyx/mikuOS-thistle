import { bad, ensure, fallbackValue, withValue } from "../../thistle/src/core/err.js";
import { Fd } from "../../thistle/src/core/proc.js";
import type { Io } from "../../thistle/src/core/proc.js";
import type { Sys } from "../../thistle/src/core/sys.js";
import type { ShellRuntime } from "./runtime.js";

/** Preserve canonical hosted descriptor lifetime and restore semantics. */
export function hostedShellRuntime(s: Sys): ShellRuntime {
  return {
    get pid() { return s.pid; },
    get uid() { return s.uid; },
    get euid() { return s.euid; },
    get cwd() { return s.cwd; },
    get umask() { return s.umask; },
    set umask(value) { s.umask = value; },
    operations: s.k.operations,
    read: s.read.bind(s), readb: s.readb.bind(s),
    write: s.write.bind(s), writeb: s.writeb.bind(s),
    chmod: s.chmod.bind(s), mv: s.mv.bind(s), cd: s.cd.bind(s),
    env: s.env.bind(s) as Sys["env"], setenv: s.setenv.bind(s), unset: s.unset.bind(s),
    glob: s.glob.bind(s), out: s.out.bind(s), err: s.err.bind(s),
    which: s.which.bind(s), reap: s.reap.bind(s), kill: s.kill.bind(s), reboot: s.reboot.bind(s),
    stat: s.stat.bind(s), list: s.list.bind(s), apps: s.apps.bind(s), start: s.start.bind(s),
    base: () => base(s),
    withIo: (io, run) => withIo(s, io, run),
  };
}

function base(s: Sys): Io {
  const sin = fallbackValue(withValue(s.p.fds.get(0), value => value.input), () => bad("EBADF", "shell stdin"));
  const sout = fallbackValue(withValue(s.p.fds.get(1), value => value.output), () => bad("EBADF", "shell stdout"));
  const serr = fallbackValue(withValue(s.p.fds.get(2), value => value.output), () => bad("EBADF", "shell stderr"));
  return { sin, sout, serr };
}

async function withIo(s: Sys, io: Io, fn: () => Promise<number>): Promise<number> {
  const descriptors = s.p.fds;
  const saved: Array<[number, number, boolean]> = [];
  try {
    // Keep real canonical descriptor references while replacing the streams.
    // A previously installed Fd is a view, not a reusable installation request.
    for (const number of [0, 1, 2]) {
      const original = descriptors.get(number);
      if (original === null) continue;
      saved.push([number, s.dup(number), original.clo]);
    }
    descriptors.inherit(0, new Fd(io.sin, null, "/dev/stdin", { rd: true, wr: false, add: false, clo: false }));
    descriptors.inherit(1, new Fd(null, io.sout, "/dev/stdout", { rd: false, wr: true, add: false, clo: false }));
    descriptors.inherit(2, new Fd(null, io.serr, "/dev/stderr", { rd: false, wr: true, add: false, clo: false }));
    return await fn();
  } finally {
    for (const [number, backup, cloexec] of saved) {
      const source = descriptors.get(backup);
      ensure(source !== null, () => bad("EBADF", "shell descriptor backup"));
      descriptors.inherit(number, source, cloexec);
      s.close(backup);
    }
  }
}

