import { bad, recover } from "../../thistle/src/core/err.js";
import type { Kern } from "../../thistle/src/core/kernel.js";
import { resetLiveDirectory } from "./root-files.js";
import { dec, enc } from "../../thistle/src/io/stream.js";
import { apps, refreshBuiltinRescues } from "../apps/index.js";
import type { Toolchain } from "../apps/asm.js";

export const ROOT_IMAGE_VERSION = 6;

export const osRelease = (k: Kern): string => {
  const config = k.config;
  return `NAME="${config.os.name}"\nPRETTY_NAME="${config.os.prettyName}"\nVERSION="v${config.os.version}"\nVERSION_ID="${config.os.version}"\nID=${config.os.id}\nKERNEL_NAME=${config.kernel.name}\nKERNEL_VERSION=${config.kernel.version}\nKERNEL_SOURCE=Thistle\nHOME_URL="${config.os.homeUrl}"\n`;
};

export const bootManifest = (k: Kern): string => {
  const config = k.config;
  return `os_name: ${config.os.name}\nos_release: v${config.os.version}\nkernel_name: ${k.name}\nkernel_source: Thistle\nkernel_release: ${k.release}\nmachine: ${config.kernel.machine}\nhost_compiler: thistlecc\nbuild_policy: host-only-thistlecc\n`;
};

export const identity = (k: Kern, overwrite = true): void => {
  const f = (p: string, x: string, mode = 0o644): void => {
    recover(k.operations, () => {
      if (!overwrite && k.fs.stat(p, k.fs.authority).kind === "file") return;
      k.fs.write(p, x, k.fs.authority, false, mode);
      k.fs.chmod(p, mode, k.fs.authority);
    }, () => { k.fs.mkfile(p, x, k.fs.authority, mode); });
  };
  const config = k.config;
  f("/etc/hostname", `${config.hostName}\n`);
  f("/etc/issue", config.messages.issue);
  f("/etc/motd", config.messages.motd);
  f("/etc/os-release", osRelease(k));
  const boot = bootManifest(k);
  f("/boot/mikuos.yaml", boot);
  f("/boot/thistle.yaml", boot);
};

export interface StockFile {
  path: string;
  data: string | Uint8Array;
  mode: number;
}

/** Install distribution defaults and prepared stock assets before overlay restoration. */
export const image = (k: Kern, stock: readonly StockFile[], toolchain: Toolchain): void => {
  // Shared temporary directories permit guest writes; root's home remains private.
  // Tool examples retain the canonical assembler formats for compatibility guests.
  const d = (p: string, mode = 0o755): void => { k.fs.mkdir(p, k.fs.authority, mode); };
  const f = (p: string, x: string | Uint8Array, mode = 0o644): void => { k.fs.mkfile(p, x, k.fs.authority, mode); };

  for (const p of ["/bin", "/boot", "/dev", "/etc", "/home", "/proc", "/root", "/run", "/sbin", "/tmp", "/usr", "/var"]) d(p, p === "/tmp" ? 0o777 : p === "/root" ? 0o700 : 0o755);
  for (const p of ["/etc/default", "/etc/skel", "/home/guest", "/proc/net", "/usr/bin", "/usr/include", "/usr/lib", "/usr/libexec", "/usr/libexec/mikuos", "/usr/libexec/mikuos/builtin", "/usr/sbin", "/usr/share", "/usr/share/licenses", "/usr/share/mikuos", "/var/lib", "/var/lib/mikuos", "/var/log", "/var/spool", "/var/spool/mail", "/var/tmp"]) d(p, p.includes("tmp") ? 0o777 : 0o755);
  for (const p of ["/usr/include/thistle", "/usr/include/thistle32", "/usr/lib/thistle", "/usr/lib/thistle32", "/usr/share/thistle", "/usr/share/thistle/examples"]) d(p);
  k.fs.chown("/home/guest", 1000, 1000, k.fs.authority);

  f("/etc/passwd", "root:x:0:0:root:/root:/bin/thsh\nguest:x:1000:1000:Guest:/home/guest:/bin/thsh\n");
  f("/etc/group", "root:x:0:\nusers:x:1000:guest\n");
  f("/etc/shadow", "root:!:19723:0:99999:7:::\nguest:!:19723:0:99999:7:::\n", 0o600);
  f("/etc/gshadow", "root:!::\nusers:!::guest\n", 0o600);
  f("/etc/hosts", "127.0.0.1 localhost mikuos\n::1 localhost mikuos\n");
  f("/etc/fstab", "hostfs / thistlefs rw 0 0\nproc /proc procfs ro 0 0\ndev /dev devfs rw 0 0\n");
  f("/etc/profile", "export PATH=/bin:/usr/bin:/sbin:/usr/sbin\nexport LANG=en_GB.UTF-8\n");
  f("/root/readme.txt", "This home belongs to root. Try the pipelines in /usr/share/examples.thsh.\n", 0o600);
  f("/home/guest/readme.txt", k.config.messages.guestReadme, 0o644);
  k.fs.chown("/home/guest/readme.txt", 1000, 1000, k.fs.authority);
  f("/usr/share/examples.thsh", "#!/bin/thsh\necho 'three one two two' | tr ' ' '\\n' | sort | uniq -c\nmkdir -p /tmp/thistle-demo\necho 'written through a redirect' > /tmp/thistle-demo/note\ncat /tmp/thistle-demo/note\n", 0o755);
  for (const file of stock) f(file.path, file.data, file.mode);
  identity(k);
  apps(k, toolchain);
  k.fs.symlink("/bin/thsh", "/bin/-sh", k.fs.authority);
  for (const name of ["hello", "fib", "hello32"]) k.fs.symlink(`/usr/bin/${name}.txe`, `/bin/${name}.txe`, k.fs.authority);
  for (const suffix of ["thx", "39"]) {
    k.fs.symlink("/usr/bin/hello.txe", `/usr/bin/hello.${suffix}`, k.fs.authority);
    k.fs.symlink(`/usr/bin/hello.${suffix}`, `/bin/hello.${suffix}`, k.fs.authority);
  }
  k.log("vfs: root image mounted read-write");
  k.log("native: thistle64 loader and Thistle 1 compatibility registered");
  k.log("net: HTTP transport registered");
  k.log(`userland: ${k.apps.size} executables installed`);
};

/** Rebuild the bits which are alive, rather than files wearing convincing hats. */
export const live = (k: Kern): void => {
  resetLiveDirectory(k, "dev");
  resetLiveDirectory(k, "proc");
  k.fs.mkdir("/proc/net", k.fs.authority);
  const ro = (): never => bad("EROFS", "read-only device");
  const rnd = (n: number): Uint8Array => { const b = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(i + 65536, n))); return b; };

  k.fs.char("/dev/null", () => new Uint8Array(), b => b.length, k.fs.authority);
  k.fs.char("/dev/zero", n => new Uint8Array(n), b => b.length, k.fs.authority, { mode: 0o666, repeat: true });
  k.fs.char("/dev/random", rnd, b => b.length, k.fs.authority, { mode: 0o444, repeat: true });
  k.fs.char("/dev/urandom", rnd, b => b.length, k.fs.authority, { mode: 0o444, repeat: true });
  k.fs.char("/dev/full", () => new Uint8Array(), () => bad("ENOSPC", "/dev/full"), k.fs.authority);
  k.fs.char("/dev/console", () => new Uint8Array(), b => { k.tty(dec(b), false); return b.length; }, k.fs.authority, { mode: 0o620, repeat: false });
  k.fs.symlink("/dev/console", "/dev/tty", k.fs.authority);

  k.fs.char("/proc/version", () => enc(`${k.name} version ${k.release} (${k.executionCore}; thistle64; Thistle 1 compat; WebAssembly guest support)\n`), ro, k.fs.authority, { mode: 0o444, repeat: false });
  k.fs.char("/proc/uptime", () => enc(`${((Date.now() - k.born) / 1000).toFixed(2)} 0.00\n`), ro, k.fs.authority, { mode: 0o444, repeat: false });
  k.fs.char("/proc/loadavg", () => enc(`0.00 0.00 0.00 ${k.ps().filter(p => p.state === "run").length}/${k.ps().length} ${Math.max(...k.ps().map(p => p.pid))}\n`), ro, k.fs.authority, { mode: 0o444, repeat: false });
  k.fs.char("/proc/meminfo", () => enc(`MemTotal:       ${Math.floor(k.lim.mem / 1024)} kB\nMemAvailable:   ${Math.floor(k.lim.mem / 1024)} kB\nVfsTotal:       ${Math.floor(k.fs.cap / 1024)} kB\nVfsUsed:        ${Math.floor(k.fs.used() / 1024)} kB\n`), ro, k.fs.authority, { mode: 0o444, repeat: false });
  k.fs.char("/proc/mounts", () => enc(k.mounts().map(x => `${x.src} ${x.at} ${x.kind} ${x.opt} 0 0`).join("\n") + "\n"), ro, k.fs.authority, { mode: 0o444, repeat: false });
  k.fs.char("/proc/net/dev", () => enc(`Inter-| Receive | Transmit\n host: ${k.net.rx} ${k.net.tx}\nrequests ${k.net.calls} failed ${k.net.fails}\n`), ro, k.fs.authority, { mode: 0o444, repeat: false });
  refreshBuiltinRescues(k);
  k.log("devfs: null zero random console ready");
};
