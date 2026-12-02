import { THISTLE_KERNEL_MEMORY_BYTES } from "../../thistle/src/core/kernel-memory.js";
import { THISTLE_VFS_INODE_CAPACITY, THISTLE_VFS_DENTRY_CAPACITY, THISTLE_VFS_MAX_DATA_CAPACITY, P_CWD_INODE, THISTLE_VFS_KIND_FILE, THISTLE_VFS_KIND_DIRECTORY, THISTLE_VFS_KIND_LINK, THISTLE_VFS_KIND_CHARACTER, C_VFS_LOCK, C_MAX_HARTS, THISTLE_HART_EMPTY, THISTLE_HART_EXITED, THISTLE_HART_FAULTED, THISTLE_FD_DIRECTORY, P_PID, P_RUID, P_EUID, P_UMASK, V_MTIME } from "../../thistle/src/native/abi.js";
import { directMemory, loadU32, loadU64, compareExchangeI32, atomicStoreI32 } from "../../thistle/src/native/memory.js";
import type { ThistleMemory } from "../../thistle/src/native/memory.js";
import {
  thistleKernelInitWithVfs, thistleHartInit, thistleProcessInit, thistleProcessPark,
  thistleImageReserve, thistleImageRelease, thistleResolvePath, thistleAccessInode,
  thistleOpenPath, thistleReadDescriptor, thistleCloseDescriptor, thistleDescriptorKind,
  thistleVfsWrite, thistleVfsChmod, thistleVfsUtime, thistleVfsCreate, thistleVfsRename, thistleHartStatus, thistleNextPid, thistleProcessReap, thistleProcessUmask,
} from "../../thistle/src/native/kernel.js";
import { thistleLoadVfs, thistleVfsRoot, thistleVfsFileSize, thistleVfsReadData, thistleVfsKind, thistleVfsCwdPath, thistleVfsChdirInode, thistleVfsInheritCwd, thistleVfsReadEntry, thistleVfsMode, thistleVfsUid, thistleVfsGid, thistleVfsNlink, inodeAt } from "../../thistle/src/native/vfs.js";
import { processForHart, INVALID_POINTER } from "../../thistle/src/native/state.js";
import { absolutePath, splitParent } from "../../thistle/src/fs/paths.js";
import { bad } from "../../thistle/src/core/err.js";
import type { Errno } from "../../thistle/src/core/err.js";
import { errnoNumbers } from "../../thistle/src/core/errno.js";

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

export function checkStatus(status: number, action: string): number {
  if (status >= 0) return status;
  for (const [code, value] of Object.entries(errnoNumbers)) {
    if (value === -status) return bad(code as Errno, action);
  }
  return bad("EIO", action + ": native status " + status);
}

export interface NativeStat {
  kind: "file" | "dir" | "link" | "char";
  uid: number;
  gid: number;
  mode: number;
  size: number;
  nlink: number;
  mt: number;
  target: string | null;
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

  private resolveStatus(path: string, hart: number, follow = true): number {
    const bytes = new TextEncoder().encode(path);
    if (bytes.length === 0) return -2;
    const record = processForHart(this.memory, hart);
    if (record === INVALID_POINTER) return -3;
    const cwd = loadU32(this.memory, record + P_CWD_INODE);
    return this.withBytes(bytes, at => thistleResolvePath(this.memory, hart, cwd, at, bytes.length, follow));
  }

  resolve(path: string, hart = 0, follow = true): number {
    return checkStatus(this.resolveStatus(path, hart, follow), path);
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
    const candidates = explicit ? [name] : path.split(":").map(directory => directory === "" ? name : (directory.endsWith("/") ? directory : directory + "/") + name);
    for (const candidate of candidates) {
      const inode = this.resolveStatus(candidate, hart);
      if (inode <= 0) continue;
      if (!explicit && thistleVfsKind(this.memory, inode) !== THISTLE_VFS_KIND_FILE) continue;
      if (thistleAccessInode(this.memory, hart, inode, 1) === 1) return absolutePath(candidate, this.cwd(hart));
    }
    return null;
  }

  record(hart: number): number {
    const record = processForHart(this.memory, hart);
    if (record === INVALID_POINTER) return bad("ESRCH", "native process");
    return record;
  }

  identity(hart: number, field: "pid" | "uid" | "euid" | "umask"): number {
    const offset = { pid: P_PID, uid: P_RUID, euid: P_EUID, umask: P_UMASK }[field];
    return loadU32(this.memory, this.record(hart) + offset);
  }

  setUmask(hart: number, value: number): void {
    checkStatus(thistleProcessUmask(this.memory, hart, value), "umask");
  }

  /** A native process owns each child; the shell retains only its completion receipt. */
  child(parent: number): { hart: number; pid: number } {
    const m = this.memory, count = loadU32(m, C_MAX_HARTS);
    for (let hart = 1; hart < count; hart++) {
      if (thistleHartStatus(m, hart) !== THISTLE_HART_EMPTY) continue;
      const pid = thistleNextPid(m);
      if (pid === 0) return bad("EAGAIN", "native PID capacity");
      this.createProcess(hart, pid, this.identity(parent, "pid"));
      this.withVfs(() => checkStatus(thistleVfsInheritCwd(m, this.record(parent), this.record(hart)), "inherit cwd"));
      this.setUmask(hart, this.identity(parent, "umask"));
      return { hart, pid };
    }
    return bad("EAGAIN", "native hart capacity");
  }

  reap(parent: number, pid: number): void {
    checkStatus(thistleProcessReap(this.memory, parent, pid), "reap " + pid);
  }

  private withVfs<T>(operation: () => T): T {
    if (compareExchangeI32(this.memory, C_VFS_LOCK, 0, 1) !== 0) return bad("EAGAIN", "native VFS busy");
    try { return operation(); }
    finally { atomicStoreI32(this.memory, C_VFS_LOCK, 0); }
  }

  cd(path: string, hart: number): void {
    const inode = this.resolve(path, hart);
    this.withVfs(() => checkStatus(thistleVfsChdirInode(this.memory, this.record(hart), inode), path));
  }

  private inodeStat(inode: number): NativeStat {
    const m = this.memory, kind = thistleVfsKind(m, inode);
    const name = kind === THISTLE_VFS_KIND_DIRECTORY ? "dir" : kind === THISTLE_VFS_KIND_LINK ? "link" : kind === THISTLE_VFS_KIND_CHARACTER ? "char" : "file";
    return { kind: name, uid: thistleVfsUid(m, inode), gid: thistleVfsGid(m, inode), mode: thistleVfsMode(m, inode), size: Number(thistleVfsFileSize(m, inode)), nlink: thistleVfsNlink(m, inode), mt: Number(loadU64(m, inodeAt(m, inode) + V_MTIME)), target: null };
  }

  stat(path: string, hart: number, follow = true): NativeStat {
    const inode = this.resolve(path, hart, follow);
    return this.withLinkTarget(inode, this.inodeStat(inode));
  }

  private withLinkTarget(inode: number, stat: NativeStat): NativeStat {
    if (stat.kind !== "link") return stat;
    const bytes = this.readInode(inode);
    const target = new TextDecoder().decode(bytes);
    return { ...stat, target, size: target.length };
  }

  list(path: string, hart: number): Array<[string, NativeStat]> {
    const inode = this.resolve(path, hart), m = this.memory;
    const entries = this.withLease(272, at => this.withVfs(() => {
      const entries: Array<[string, NativeStat]> = [];
      let cursor = 0;
      for (;;) {
        const length = checkStatus(thistleVfsReadEntry(m, this.record(hart), inode, cursor, at, 272), path);
        if (length === 0) return entries;
        const child = loadU32(m, at), nameLength = loadU32(m, at + 12);
        cursor = loadU32(m, at + 8);
        entries.push([new TextDecoder().decode(m.bytes.subarray(at + 16, at + 16 + nameLength)), this.inodeStat(child)]);
      }
    }));
    return entries.map(([name, stat]) => [name, stat.kind === "link" ? this.stat((path.endsWith("/") ? path : path + "/") + name, hart, false) : stat]);
  }

  chmod(path: string, mode: number, hart: number): void {
    const inode = this.resolve(path, hart);
    this.withVfs(() => checkStatus(thistleVfsChmod(this.memory, this.record(hart), inode, mode, BigInt(Date.now())), path));
  }

  rename(from: string, to: string, hart: number): void {
    const a = splitParent(from), b = splitParent(to), m = this.memory;
    const parent = this.resolve(a.parent, hart), dest = this.resolve(b.parent, hart);
    const encoder = new TextEncoder(), old = encoder.encode(a.name), next = encoder.encode(b.name);
    const bytes = new Uint8Array(old.length + next.length);
    bytes.set(old); bytes.set(next, old.length);
    this.withBytes(bytes, at => this.withVfs(() => checkStatus(thistleVfsRename(m, this.record(hart), parent, at, old.length, dest, at + old.length, next.length, BigInt(Date.now())), from)));
  }

  write(path: string, data: Uint8Array, hart: number, append = false, mode = 0o666): void {
    const m = this.memory;
    let inode = this.resolveStatus(path, hart);
    if (inode === -2) {
      const parts = splitParent(path), parent = this.resolve(parts.parent, hart), name = new TextEncoder().encode(parts.name);
      inode = this.withBytes(name, at => this.withVfs(() => checkStatus(thistleVfsCreate(m, this.record(hart), parent, at, name.length, THISTLE_VFS_KIND_FILE, mode & ~this.identity(hart, "umask"), BigInt(Date.now())), path)));
    }
    checkStatus(inode, path);
    if (thistleVfsKind(m, inode) !== THISTLE_VFS_KIND_FILE) return bad("EINVAL", path);
    const offset = append ? Number(thistleVfsFileSize(m, inode)) : 0;
    this.withLease(Math.max(1, data.length), at => {
      m.bytes.set(data, at);
      this.withVfs(() => checkStatus(thistleVfsWrite(m, this.record(hart), inode, at, data.length, offset, !append, BigInt(Date.now())), path));
    });
  }

  openRead(path: string, hart: number): number {
    const bytes = new TextEncoder().encode(path);
    const cwd = loadU32(this.memory, this.record(hart) + P_CWD_INODE);
    const fd = this.withBytes(bytes, at => checkStatus(thistleOpenPath(this.memory, hart, cwd, at, bytes.length, 0), path));
    if (thistleDescriptorKind(this.memory, hart, fd) === THISTLE_FD_DIRECTORY) {
      this.close(fd, hart);
      return bad("EISDIR", path);
    }
    return fd;
  }

  close(fd: number, hart: number): void {
    checkStatus(thistleCloseDescriptor(this.memory, hart, fd), "close descriptor");
  }

  readDescriptor(fd: number, length: number, hart: number): Uint8Array {
    if (length === 0) return new Uint8Array();
    return this.withLease(length, at => {
      const count = checkStatus(thistleReadDescriptor(this.memory, hart, fd, at, length), "read descriptor");
      return this.memory.bytes.slice(at, at + count);
    });
  }

  checkRunning(hart: number): void {
    const status = thistleHartStatus(this.memory, hart);
    if (status === THISTLE_HART_EXITED || status === THISTLE_HART_FAULTED || status === THISTLE_HART_EMPTY) bad("EINTR", "native process stopped");
  }

  read(path: string, hart = 0): Uint8Array {
    const inode = this.resolve(path, hart);
    if (thistleAccessInode(this.memory, hart, inode, 4) !== 1) return bad("EACCES", path);
    if (thistleVfsKind(this.memory, inode) === THISTLE_VFS_KIND_DIRECTORY) return bad("EISDIR", path);
    return this.readInode(inode);
  }

  private readInode(inode: number): Uint8Array {
    const length = Number(thistleVfsFileSize(this.memory, inode));
    if (!Number.isSafeInteger(length) || length < 0) throw new Error("Invalid native file size " + inode);
    if (length === 0) return new Uint8Array();
    return this.withLease(length, at => {
      nativeStatus(thistleVfsReadData(this.memory, inode, 0n, at, length), length, "read inode " + inode);
      return this.memory.bytes.slice(at, at + length);
    });
  }
}
