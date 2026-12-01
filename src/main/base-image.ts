import { readTreeManifest } from "../fs/tree-meta.js";
import { fileSum } from "../../thistle/src/fs/tree.js";
import type { TreeEnt } from "../../thistle/src/fs/tree.js";
import { hostModule } from "./host-module.js";
import { serializeThistleVfs } from "../../thistle/src/native/vfs-image.js";
import type { NativeRootImage, NativeRootFile } from "./native-root.js";

const fs = await hostModule("node:fs/promises");
const path = await hostModule("node:path");
const metaName = ".thistle-meta.json";
const td = new TextDecoder();

/** Read the committed base, retaining inode aliases and recorded guest permissions. */
export async function readBaseImage(root: string): Promise<TreeEnt[]> {
  const manifest = readTreeManifest(td.decode(await fs.readFile(path.join(root, metaName))));
  if (manifest.ver !== 1 || !Array.isArray(manifest.ent) || !manifest.ent.some(e => e.p === "/" && e.k === "d")) {
    throw new Error("invalid committed root image metadata");
  }
  const entries: TreeEnt[] = [];
  const payloads = new Map<number, Uint8Array>();
  const seen = new Set<string>();
  for (const entry of manifest.ent) {
    if (!entry.p.startsWith("/") || entry.p.split("/").includes("..") || seen.has(entry.p) ||
        !["d", "f", "l"].includes(entry.k)) throw new Error("invalid committed root path: " + entry.p);
    seen.add(entry.p);
    if (entry.p === "/" + metaName || entry.p === "/dev" || entry.p.startsWith("/dev/") ||
        entry.p === "/proc" || entry.p.startsWith("/proc/")) continue;
    if (entry.k === "f") {
      let data = (payloads.get(entry.id) ?? null);
      // Persistence compares an inode and its current backing file within one update.
      //@cg-expect-warning
      if (!data) {
        data = new Uint8Array(await fs.readFile(path.join(root, entry.p.slice(1))));
        payloads.set(entry.id, data);
      }
      entries.push({"source": null, ...entry, data, sum: fileSum(data), size: data.length });
    } else entries.push({"data": null, "source": null, ...entry });
  }
  return entries;
}


/** The pinned serializer supports a small resident image. Populate larger payloads
 * through native VFS writes after mounting the complete metadata image. */
export function prepareNativeImage(entries: readonly TreeEnt[]): NativeRootImage {
  const files = new Map<number, NativeRootFile>();
  const metadata: TreeEnt[] = [];
  for (const entry of entries) {
    if (entry.k !== "f") { metadata.push(entry); continue; }
    if (entry.data === null) throw new Error("Base image requires resident bytes: " + entry.p);
    if (!files.has(entry.id)) {
      files.set(entry.id, { id: entry.id, data: entry.data, mode: entry.mode, at: entry.at, mt: entry.mt, ct: entry.ct });
    }
    metadata.push({ ...entry, data: new Uint8Array(), size: 0, sum: null, source: null });
  }
  return { metadata: serializeThistleVfs(metadata), files: [...files.values()] };
}
