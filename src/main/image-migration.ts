import { KErr } from "../../thistle/src/core/err.js";
import type { Kern } from "../../thistle/src/core/kernel.js";
import { rootEntryKind, rootPathKind } from "./root-files.js";
import { ROOT_IMAGE_VERSION, osRelease, bootManifest } from "./image.js";
import { refreshBuiltinRescues } from "../apps/index.js";

const replaceStockFile = (k: Kern, path: string, oldText: string, newText: string): void => {
  // Inspect only canonical directory entries. Missing stock files are left
  // untouched, as are user-supplied symlinks and renamed paths.
  let parent = "/", kind = "dir";
  for (const part of path.split("/").filter(Boolean)) {
    if (kind !== "dir") throw new KErr("ENOTDIR", path);
    const child = rootEntryKind(k, parent, part);
    if (child === null || child === "link") return;
    kind = child;
    parent = parent === "/" ? `/${part}` : `${parent}/${part}`;
  }
  const text = k.fs.read(path, k.fs.authority);
  if (text === oldText) k.fs.write(path, newText, k.fs.authority);
};

const addStockLink = (k: Kern, target: string, path: string): void => {
  if (rootPathKind(k, path) !== null) return;
  const found = k.operations.attempt(() => k.fs.stat(target, k.fs.authority));
  if (!found.ok) return;
  k.fs.symlink(target, path, k.fs.authority);
};

const addStockFile = (k: Kern, path: string, text: string, mode = 0o644): void => {
  if (rootPathKind(k, path) === null) k.fs.mkfile(path, text, k.fs.authority, mode);
};

/** Apply only exact-match stock migrations; missing and user-edited files win. */
export const migrateImage = (k: Kern, from: number): number => {
  // Preserve the mature mikuOS 0.2 userspace while migrating only exact-match
  // stock identity files to the canonical mikuOS 0.3 naming. Local branding
  // and user-edited files remain authoritative.
  if (from < ROOT_IMAGE_VERSION) {
    replaceStockFile(k, "/etc/issue", "HatsuneMiku OS 2.1.0 \\n \\l\n", k.config.messages.issue);
    replaceStockFile(
      k,
      "/etc/os-release",
      "NAME=\"HatsuneMiku OS\"\nPRETTY_NAME=\"初音ミクOS\"\nID=hatsunemiku\nVERSION=2.1.0\nVERSION_ID=2.1.0\nKERNEL_NAME=Thistle\nKERNEL_PRETTY_NAME=\"Thistle Kernel\"\nHOME_URL=\"https://kittycrow.dev\"\n",
      osRelease(k),
    );
    replaceStockFile(
      k,
      "/etc/motd",
      "Welcome to HatsuneMiku OS 2.1.0, the 64-bit TypeScript Unix-like system.\nBased on the Thistle Kernel, HatsuneMiku OS is a free and open-source operating system for the web.\n",
      k.config.messages.motd,
    );
    replaceStockFile(
      k,
      "/boot/thistle.yaml",
      "name: Thistle\ndistro: HatsuneMiku OS\ndistro_display: 初音ミクOS\nrelease: 2.1.0\nkernel: user-space\nabi: [thistle64, thistle32-compat, rv64gc, wasi_snapshot_preview1]\nnative: [as, ld, dis, nm, size, tcc, clang, gcc]\ntoolchain: 2.1.0-r2\nnetwork: http-fetch\nauthor: Kitty Crow\nhome: https://kittycrow.dev\n",
      bootManifest(k),
    );
    addStockFile(k, "/boot/mikuos.yaml", bootManifest(k));
  }
  if (from < 1) {
    replaceStockFile(k, "/etc/issue", "Thistle OS 2.0.0 \\n \\l\n", k.config.messages.issue);
    replaceStockFile(
      k,
      "/etc/os-release",
      "NAME=Thistle\nVERSION=2.0.0\nVERSION_ID=2.0.0\nID=thistle\nPRETTY_NAME=\"Thistle OS 2.0.0\"\nHOME_URL=\"https://example.invalid/thistle\"\n",
      osRelease(k),
    );
  }
  if (from < 2) {
    replaceStockFile(
      k,
      "/etc/motd",
      "Welcome to Thistle 2.0.0, the 64-bit TypeScript Unix-like system.\nRun 'hello.txe' for Thistle64, 'hello32.txe' for compatibility, or 'help'.\n",
      k.config.messages.motd,
    );
  }
  if (from < 3) {
    replaceStockFile(
      k,
      "/etc/os-release",
      `NAME="${k.config.os.name}"\nPRETTY_NAME="${k.config.os.prettyName}"\nVERSION="v${k.config.os.version}"\nVERSION_ID="${k.config.os.version}"\nID=${k.config.os.id}\nKERNEL_NAME=${k.config.kernel.name}\nKERNEL_VERSION=${k.config.kernel.version}\nHOME_URL="${k.config.os.homeUrl}"\n`,
      osRelease(k),
    );
    replaceStockFile(
      k,
      "/etc/motd",
      "Welcome to mikuOS v0.3 on the Thistle 2.1.0 kernel.\nRun 'hello.txe', or compile on the host with thistlecc. Run 'help' for userland.\n",
      k.config.messages.motd,
    );
    replaceStockFile(
      k,
      "/boot/thistle.yaml",
      "name: Thistle\nrelease: 2.0.0\nkernel: user-space\nabi: [thistle64, thistle32-compat, wasi_snapshot_preview1]\nnative: [as, ld, dis, nm, size]\nnetwork: http-fetch\n",
      bootManifest(k),
    );
    addStockLink(k, "/usr/bin/hello.txe", "/usr/bin/hello.thx");
    addStockLink(k, "/usr/bin/hello.txe", "/usr/bin/hello.39");
    addStockLink(k, "/usr/bin/hello.thx", "/bin/hello.thx");
    addStockLink(k, "/usr/bin/hello.39", "/bin/hello.39");
  }
  if (from < 4) {
    replaceStockFile(
      k,
      "/etc/motd",
      "Welcome to mikuOS v0.3 on the direct Thistle 2.1.0 kernel.\nRun 'hello.txe', or compile on the host with thistlecc. Run 'help' for userland.\n",
      k.config.messages.motd,
    );
  }
  if (from < 5) {
    refreshBuiltinRescues(k);
  }
  return ROOT_IMAGE_VERSION;
};

