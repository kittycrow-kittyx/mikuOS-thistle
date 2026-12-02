import { fileURLToPath } from "node:url";
import { readBaseImage, prepareNativeImage } from "./base-image.js";
import { NativeRoot } from "./native-root.js";
import { NativeSession } from "./native-session.js";
import type { NativeConsole } from "./native-session.js";

/** Platform console transport only. No hosted kernel or syscall adapter. */
class TerminalConsole implements NativeConsole {
  private readonly reader = Bun.stdin.stream().getReader();
  private bytes = new Uint8Array();
  private cursor = 0;

  async readByte(): Promise<number> {
    while (this.cursor >= this.bytes.length) {
      const next = await this.reader.read();
      if (next.done) return -1;
      this.bytes = Uint8Array.from(next.value);
      this.cursor = 0;
    }
    const value = this.bytes[this.cursor];
    if (value === undefined) throw new Error("Missing console byte");
    this.cursor++;
    return value;
  }

  async write(descriptor: number, bytes: Uint8Array): Promise<void> {
    const writer = descriptor === 2 ? Bun.stderr : Bun.stdout;
    await Bun.write(writer, bytes);
  }
}

const rootPath = fileURLToPath(new URL("../../.thistle.base/", import.meta.url));
const entries = await readBaseImage(rootPath);
const root = new NativeRoot(prepareNativeImage(entries));
console.log("Kernel source: Thistle.");
const [program = "/bin/thsh", ...args] = process.argv.slice(2);
const interactive = process.stdin.isTTY && args.length === 0 && program === "/bin/thsh";
if (interactive) process.stdin.setRawMode(true);
try { process.exitCode = await new NativeSession(root, new TerminalConsole()).run(program, args); }
finally { if (interactive) process.stdin.setRawMode(false); }
