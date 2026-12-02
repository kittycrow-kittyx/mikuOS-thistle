import { Shell } from "./shell.js";
import { LineEditor } from "./editor.js";
import type { ShellRuntime } from "./runtime.js";
import type { NativeConsole } from "../main/native-session.js";

/** Run the original shell and editor against native userspace services. */
export async function runNativeShell(runtime: ShellRuntime, console: NativeConsole, args: string[]): Promise<number> {
  const shell = new Shell(runtime);
  if (args[0] === "-c") return shell.run(args.slice(1).join(" "), false);
  if (args.length) {
    const path = args.shift();
    if (path === undefined) return 2;
    runtime.setenv("0", path); runtime.setenv("#", String(args.length)); runtime.setenv("*", args.join(" "));
    args.forEach((value, index) => runtime.setenv(String(index + 1), value));
    return shell.run(runtime.read(path).replace(/^#![^\n]*(?:\n|$)/, ""), false);
  }
  shell.ensureUserState(true);
  const commands: Array<{ source: string; bodies: readonly string[] }> = [];
  const output: string[] = [];
  let halt = false;
  const editor = new LineEditor({
    shell, prompt: () => shell.prompt(), busy: () => false,
    write: text => { output.push(text); },
    execute: (source, bodies) => { commands.push({ source, bodies: [...bodies] }); },
    passthrough: () => {},
    halt: () => { halt = true; },
    complete: line => shell.complete(line),
  });
  const decoder = new TextDecoder(), encoder = new TextEncoder();
  const flush = async (): Promise<void> => {
    if (output.length) await console.write(1, encoder.encode(output.splice(0).join("")));
  };
  editor.render();
  await flush();
  while (!halt && !shell.exitRequested) {
    const byte = await console.readByte();
    if (byte < 0) break;
    const input = decoder.decode(Uint8Array.of(byte), { stream: true });
    if (input) editor.key(input);
    await flush();
    while (commands.length) {
      const command = commands.shift();
      if (!command) break;
      await shell.run(command.source, true, command.bodies);
      if (shell.exitRequested) break;
      editor.afterCommand(commands.length === 0);
      await flush();
    }
  }
  return shell.last;
}
