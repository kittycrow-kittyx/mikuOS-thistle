import type { Exe } from "../../thistle/thistle-asm/fmt.js";
import { ElfParser } from "./parser.js";
export { isElf } from "./parser.js";
export type { ElfResult } from "./parser.js";

// The shared shape is an inherited protocol; runtime identities and payload roles remain distinct.
export class ElfErr extends Error {
  constructor(message: string) { super(message); this.name = "ElfErr"; }
}

/** Preserve the hosted throwing compatibility API over the runtime parser. */
export class Elf extends ElfParser {
  run(b: Uint8Array, name = "a.out"): Exe {
    const result = this.parse(b, name), exe = result.exe;
    if (exe !== null) return exe;
    throw new ElfErr(result.message ?? "invalid ELF executable");
  }
}

export const elf = new Elf();
