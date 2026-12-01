# apps/asm

Guest assembler, linker, ELF conversion and binary inspection commands expose the pinned toolchain through the command registry. They parse guest arguments, read sources through Sys and write results using guest permissions.

Public names: `AssemblyRequest`, `AssemblyResult`, `LinkRequest`, `LinkResult`, `Toolchain`, `AsApp`, `LdApp`, `Elf2ThxApp`, `DisApp`, `ObjdumpApp`, `NmApp`, `SizeApp`.

Binary decoding is awaited at the command boundary; a rejected read or decode retains the command's ENOEXEC diagnostic. Link inputs are decoded in argument order.

Assembly and linking use the supplied `Toolchain` capability. The commands still perform argument validation, source reads, include resolution and output writes under the requesting process. The hosted implementation uses pinned ThistleASM; native embeddings must provide a corresponding implementation.
