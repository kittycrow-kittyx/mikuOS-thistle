import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readBaseImage, prepareNativeImage } from "../main/base-image.js";
import { NativeRoot } from "../main/native-root.js";
import { NativeSession } from "../main/native-session.js";
import { thistleVfsFileSize, thistleVfsMode, thistleVfsUid, thistleVfsGid, thistleVfsInodeCount } from "../../thistle/src/native/vfs.js";
import { thistleAccessInode } from "../../thistle/src/native/kernel.js";

const entries = await readBaseImage(fileURLToPath(new URL("../../.thistle.base/", import.meta.url)));
const root = new NativeRoot(prepareNativeImage(entries));
const m = root.memory;
assert.equal(thistleVfsInodeCount(m), new Set(entries.map(entry => entry.id)).size);
for (const entry of entries) {
  assert.equal(thistleVfsMode(m, entry.id), entry.mode, entry.p);
  assert.equal(thistleVfsUid(m, entry.id), entry.uid, entry.p);
  assert.equal(thistleVfsGid(m, entry.id), entry.gid, entry.p);
  if (entry.k === "f") assert.equal(thistleVfsFileSize(m, entry.id), BigInt(entry.data?.length ?? 0), entry.p);
}
const dd = entries.find(entry => entry.p === "/bin/dd");
assert.ok(dd?.data);
assert.equal(root.resolve("/bin/dd"), dd.id);
assert.equal(thistleAccessInode(m, 0, dd.id, 1), 1);
assert.deepEqual(root.read("/bin/dd"), dd.data);
console.log("Native root mounted: " + entries.length + " entries; /bin/dd bytes and execute permission verified");
if (process.argv.includes("--execute")) {
  const chunks: Uint8Array[] = [];
  const session = new NativeSession(root, {
    async readByte(): Promise<number> { return -1; },
    async write(_descriptor: number, bytes: Uint8Array): Promise<void> {
      chunks.push(bytes);
      await Bun.write(Bun.stdout, bytes);
    },
  });
  assert.equal(await session.run("/bin/dd", ["--version"]), 0);
  assert.match(new TextDecoder().decode(Buffer.concat(chunks)), /GNU coreutils/);
}
