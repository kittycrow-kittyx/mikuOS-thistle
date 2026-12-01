import { THISTLE_KERNEL_MEMORY_BYTES } from "../../thistle/src/core/kernel-memory.js";
import { THISTLE_VFS_INODE_CAPACITY, THISTLE_VFS_DENTRY_CAPACITY, THISTLE_VFS_MAX_DATA_CAPACITY, P_CWD_INODE, THISTLE_VFS_KIND_FILE } from "../../thistle/src/native/abi.js";
import { directMemory, loadU32 } from "../../thistle/src/native/memory.js";
import type { ThistleMemory } from "../../thistle/src/native/memory.js";
import {
  thistleKernelInitWithVfs, thistleHartInit, thistleProcessInit, thistleProcessPark,
  thistleImageReserve, thistleImageRelease, thistleResolvePath, thistleAccessInode,
  thistleVfsWrite, thistleVfsChmod, thistleVfsUtime,
} from "../../thistle/src/native/kernel.js";
import { thistleLoadVfs, thistleVfsRoot, thistleVfsFileSize, thistleVfsReadData, thistleVfsKind, thistleVfsCwdPath } from "../../thistle/src/native/vfs.js";
import { processForHart, INVALID_POINTER } from "../../thistle/src/native/state.js";
import { absolutePath } from "../../thistle/src/fs/paths.js";

export interface NativeRootFile {
  id: number;
  data: Uint8Array;
  mode: number;
  at: number;
  mt: number;
  ct: number;
}

export interface NativeRootImage {
  metadata: Uint8Array;
  files: readonly NativeRootFile[];
}

/** Check the native status without translating it through the hosted kernel. */
export function nativeStatus(actual: number, expected: number, action: string): void {
  if (actual !== expected) throw new Error(action + ": native status " + actual + " (expected " + expected + ")");
}

/** Own one native memory instance. The filesystem and process records belong to Thistle. */
export class NativeRoot {
  readonly memory: ThistleMemory = directMemory(THISTLE_KERNEL_MEMORY_BYTES);

  constructor(image: NativeRootImage) {
    const m = this.memory;
    nativeStatus(thistleKernelInitWithVfs(m, 32, false, THISTLE_VFS_INODE_CAPACITY, THISTLE_VFS_DENTRY_CAPACITY, THISTLE_VFS_MAX_DATA_CAPACITY), 0, "initialise Thistle");
    this.withBytes(image.metadata, at => nativeStatus(thistleLoadVfs(m, at, image.metadata.length), 0, "mount base metadata"));
    this.createProcess(0, 1, 0);
    const process = processForHart(m, 0);
    if (process === INVALID_POINTER) throw new Error("Missing native root authority");
    for (const file of image.files) this.installPayload(process, file);
  }

  /** Only the native kernel allocates process and descriptor records. */
  createProcess(hart: number, pid: number, parent: number): void {
    nativeStatus(thistleHartInit(this.memory, hart, 0x0000ffffffffffffn, 0n), 0, "initialise hart");
    nativeStatus(thistleProcessInit(this.memory, hart, pid, parent, 0, 0, 0, 0, 0, 0), 0, "initialise process");
    nativeStatus(thistleProcessPark(this.memory, hart), 0, "park process before image loading");
  }

  private installPayload(process: number, file: NativeRootFile): void {
    if (file.data.length === 0) return;
    const m = this.memory;
    this.withBytes(file.data, at => nativeStatus(thistleVfsWrite(m, process, file.id, at, file.data.length, 0, true, BigInt(file.mt)), file.data.length, "restore inode " + file.id));
    nativeStatus(thistleVfsChmod(m, process, file.id, file.mode, BigInt(file.ct)), 0, "restore mode");
    nativeStatus(thistleVfsUtime(m, process, file.id, BigInt(file.at), BigInt(file.mt), BigInt(file.ct)), 0, "restore times");
  }

  /** Native image leases have bounded lifetimes and are not a second memory allocator. */
  withLease<T>(length: number, operation: (at: number) => T): T {
    const at = thistleImageReserve(this.memory, length);
    if (at === INVALID_POINTER) throw new Error("Native image lease unavailable");
    try { return operation(at); }
    finally { nativeStatus(thistleImageRelease(this.memory, at, length), 0, "release image lease"); }
  }

  withBytes<T>(bytes: Uint8Array, operation: (at: number) => T): T {
    return this.withLease(bytes.length, at => {
      this.memory.bytes.set(bytes, at);
      return operation(at);
    });
  }

  private resolveStatus(path: string, hart: number): number {
    const bytes = new TextEncoder().encode(path);
    if (bytes.length === 0) return -2;
    const record = processForHart(this.memory, hart);
    if (record === INVALID_POINTER) return -3;
    const cwd = loadU32(this.memory, record + P_CWD_INODE);
    return this.withBytes(bytes, at => thistleResolvePath(this.memory, hart, cwd, at, bytes.length, true));
  }

  resolve(path: string, hart = 0): number {
    const inode = this.resolveStatus(path, hart);
    if (inode <= 0) throw new Error(path + ": native path resolution " + inode);
    return inode;
  }

  cwd(hart: number): string {
    const record = processForHart(this.memory, hart);
    if (record === INVALID_POINTER) throw new Error("Missing native process");
    return this.withLease(4096, at => {
      const length = thistleVfsCwdPath(this.memory, record, at, 4096);
      if (length <= 0) throw new Error("Native cwd status " + length);
      return new TextDecoder().decode(this.memory.bytes.subarray(at, at + length - 1));
    });
  }

  /** Search guest PATH with native resolution and execute-permission checks. */
  lookup(name: string, path: string, hart: number): string | null {
    const explicit = name.includes("/");
    const candidates = explicit ? [name] : path.split(":").map(directory => (directory.endsWith("/") ? directory : directory + "/") + name);
    for (const candidate of candidates) {
      const inode = this.resolveStatus(candidate, hart);
      if (inode <= 0) continue;
      if (!explicit && thistleVfsKind(this.memory, inode) !== THISTLE_VFS_KIND_FILE) continue;
      if (thistleAccessInode(this.memory, hart, inode, 1) === 1) return absolutePath(candidate, this.cwd(hart));
    }
    return null;
  }

  read(path: string, hart = 0): Uint8Array {
    const inode = this.resolve(path, hart);
    nativeStatus(thistleAccessInode(this.memory, hart, inode, 4), 1, "read access " + path);
    const length = Number(thistleVfsFileSize(this.memory, inode));
    if (!Number.isSafeInteger(length) || length < 0) throw new Error("Invalid native file size " + path);
    if (length === 0) return new Uint8Array();
    return this.withLease(length, at => {
      nativeStatus(thistleVfsReadData(this.memory, inode, 0n, at, length), length, "read " + path);
      return this.memory.bytes.slice(at, at + length);
    });
  }
}
