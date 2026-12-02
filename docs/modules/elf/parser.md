# elf/parser

The runtime ELF parser checks static RV64 executable headers, load segments and address bounds. It returns either the constructed executable or a validation message, without throwing for malformed ELF input.

Public names: `ElfResult`, `isElf`, `ElfParser`, `elfParser`.
