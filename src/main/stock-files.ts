import type { Operations } from "../../thistle/src/core/err.js";
import { Asm } from "../../thistle/thistle-asm/assembler.js";
import { Link } from "../../thistle/thistle-asm/link.js";
import { codec } from "../../thistle/thistle-asm/fmt.js";
import { CRT032_TAS, CRT0_TAS, FIB_TAS, HELLO32_TAS, HELLO_TAS, SYS32_TAS, SYS_TAS, libInc } from "../../thistle/thistle-asm/lib.js";
import type { StockFile } from "./image.js";
import type { Toolchain, AssemblyRequest, AssemblyResult, LinkRequest, LinkResult } from "../apps/asm.js";

/** The hosted toolchain uses the pinned implementation with process-scoped include reads. */
export const canonicalToolchain: Toolchain = {
  assemble(request: AssemblyRequest): AssemblyResult {
    const { operations, include, source, file, arch, debug, defs } = request;
    return new Asm(operations, include, { arch, debug, defs }).run(source, file);
  },
  link(request: LinkRequest): LinkResult {
    const { objects, entry, names, base, mem } = request;
    return new Link().run(objects, { entry, names, base, mem });
  },
};

/** Produce the stock executable bytes before canonical boot, using the pinned assembler. */
export function stockFiles(operations: Operations): StockFile[] {
  const files: StockFile[] = [
    { path: "/usr/include/thistle/sys.tas", data: SYS_TAS, mode: 0o644 },
    { path: "/usr/include/thistle32/sys.tas", data: SYS32_TAS, mode: 0o644 },
    { path: "/usr/lib/thistle/crt0.tas", data: CRT0_TAS, mode: 0o644 },
    { path: "/usr/lib/thistle32/crt0.tas", data: CRT032_TAS, mode: 0o644 },
    { path: "/usr/share/thistle/examples/hello.tas", data: HELLO_TAS, mode: 0o644 },
    { path: "/usr/share/thistle/examples/hello32.tas", data: HELLO32_TAS, mode: 0o644 },
    { path: "/usr/share/thistle/examples/fib.tas", data: FIB_TAS, mode: 0o644 },
  ];
  files.push(crtFile(operations, "thistle64", "/usr/lib/thistle/crt0", CRT0_TAS));
  files.push(crtFile(operations, "thistle32", "/usr/lib/thistle32/crt0", CRT032_TAS));
  files.push(...exampleFiles(operations, "thistle64", "hello", HELLO_TAS));
  files.push(...exampleFiles(operations, "thistle64", "fib", FIB_TAS));
  files.push(...exampleFiles(operations, "thistle32", "hello32", HELLO32_TAS));
  return files;
}

function crtFile(operations: Operations, arch: "thistle64" | "thistle32", path: string, source: string): StockFile {
  const obj = new Asm(operations, libInc, { defs: {}, arch, debug: true }).run(source, path + ".tas").obj;
  return { path: path + ".to", data: codec.pack(obj), mode: 0o644 };
}

function exampleFiles(operations: Operations, arch: "thistle64" | "thistle32", name: string, source: string): StockFile[] {
  const path = "/usr/share/thistle/examples/" + name;
  const obj = new Asm(operations, libInc, { defs: {}, arch, debug: true }).run(source, path + ".tas").obj;
  const exe = new Link().run([obj], { entry: null, base: null, mem: null, names: [name + ".to"] }).exe;
  return [
    { path: path + ".to", data: codec.pack(obj), mode: 0o644 },
    { path: "/usr/bin/" + name + ".txe", data: codec.pack(exe), mode: 0o755 },
  ];
}
