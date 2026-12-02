# elf/elf

The hosted ELF compatibility API wraps the [runtime parser](parser.md). It preserves the existing throwing `Elf.run` API for host callers and re-exports the shared format check and result type.

Public names: `ElfErr`, `ElfResult`, `isElf`, `Elf`, `elf`.
