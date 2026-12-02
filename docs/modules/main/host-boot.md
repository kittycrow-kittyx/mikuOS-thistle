# main/host-boot

`boot(host, net)` supplies hosted startup defaults for the CLI, browser session and integration tests. `Host` reuses the operating-system host contract while the adapter constructs the existing `HostWasiRunner` and supplies `hostNet()` when no network is provided.

Native hosts call `main/boot.boot` with explicit WASI and network capabilities. The pinned kernel also imports hosted defaults, which still pulls `fetch` into the analysed dependency graph.

The hosted entry also obtains the resource ceilings and supplies them to canonical boot, so boot itself does not perform host environment discovery.

The adapter prepares the stock assembly assets with the canonical assembler before constructing the OS. Interactive assembler commands remain part of the guest command registry.

The hosted adapter supplies `canonicalToolchain` for the interactive assembler and linker. Native embeddings must supply equivalent functionality explicitly.
