import { JavaScriptOperations } from "../../thistle/thistle-asm/host-outcome.js";
import { hostLimits } from "../../thistle/src/host/limits.js";
import { HostWasiRunner } from "../../thistle/src/wasm/host-wasi.js";
import { hostNet } from "../../thistle/src/net/host-fetch.js";
import type { Net } from "../../thistle/src/net/net.js";
import { boot as start } from "./boot.js";
import { createHostState } from "./host-state.js";
import { stockFiles, canonicalToolchain } from "./stock-files.js";
import type { Host as RuntimeHost, Os } from "./boot.js";

// The hosted API intentionally omits its internally created host adapters.
export type Host = Omit<RuntimeHost, "wasiGuest" | "state" | "lim" | "operations" | "stock" | "toolchain">;

/** Supply host capabilities and persistence callbacks to the canonical boot. */
export const boot = (host: Pick<Host, "put"> & Partial<Host>, net: Net | null = null): Os => {
  const resolved: Host = {
    halt: null, tree: null, requireTree: null, pkg: null, config: null,
    account: null, setId: null, onBootProgress: null, ...host,
  };
  const operations = new JavaScriptOperations("kernel");
  return start({
    ...resolved,
    state: createHostState(resolved),
    lim: hostLimits(),
    wasiGuest: new HostWasiRunner(),
    operations,
    stock: stockFiles(operations),
    toolchain: canonicalToolchain,
  }, net ?? hostNet());
};
