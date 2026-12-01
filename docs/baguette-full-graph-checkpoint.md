# Full mikuOS Baguette exception checkpoint

Checked 1 December 2026 against mikuOS integration commit `460e2380e9a4dfdac123b484284956a365e86511`, canonical Thistle `ce1f486444c9f80540ddb78ef568cc106c6de05a`, nested ThistleASM `7b2867560e73adad2f19845d0f24412de8b175d7`, Baguette `2f0dd3864c9121a6720ab1a476814778d3e106e8` (v1.0.2), and Bake `9e323d67b08cdcf75cc82f6364c650a75a52ae0d` (v1.0.3).

Evidence: [complete Baguette CI run](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46464588091), job 142009681681, and [passing Bake run](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46464587441). Bake reports 0 errors, 0 warnings and 109 files emitted. Baguette stops at its AOT validation before AssemblyScript/WAT/WASM emission with **256 BQ2201 diagnostics**. No compiled whole-OS boot is established.

The 256 diagnostic sites span 42 source files: 132 in ThistleASM, 72 in Thistle, 52 in mikuOS. Largest concentrations: ThistleASM assembler.ts 58, fmt.ts 23, preprocessor.ts 19, link.ts 15, expr.ts 10; Thistle native/vfs-image.ts 18, vm/rv64.ts 13, native/memory.ts 9; mikuOS sh/shell.ts 14, sh/lex.ts 10. These counts came from the first AOT diagnostic block of the exact CI job log, excluding the repeated GitHub error annotation.

Baguette's `src/local-exceptions.ts` only accepts synchronous catches with no bound error or finally, and a closed body of primitive expressions and discarded literal throws. `src/compiler.ts` rejects every other try/throw before generation. Expanding its accepted set without lowering runtime behaviour would silently change failure handling. The compiler needs a typed exception representation, propagation and handler dispatch across synchronous calls, plus value-preserving catches and finally paths. Async methods also require exception state carried through suspension and resumption. Preserve original error identity and the cleanup order, including errors thrown during finally. Add focused compiler fixtures for nested calls, rethrow, caught values, finally on normal/return/throw, and asynchronous rejection before attempting the full graph again.

Keep one canonical Thistle kernel and the installed userland/assembler. Maintain the full Bake 0/0 gate and its 109 emitted files, strict Code Guards, TypeScript, hosted 69 tests, actual boot to input and `/bin/dd` byte-copy. The Baguette full-graph workflow already records exact revisions and uploads diagnostics. A passing front-end alone is insufficient: require generated modular WAT and WASM, instantiate the binary, and verify the boot contract. Do not claim success from the current failing experiment.

This document records investigation only. No compiler source was changed in this checkpoint.

## 1 December paired transpiler experiment

Bake candidate [PR 10](https://github.com/kittycrow-kittyx/bake/pull/10), revision `fc7c38440594bc71e988ba514a8c4c58d1b19364`, and Baguette candidate [PR 9](https://github.com/kittycrow-kittyx/baguette/pull/9), revision `52ef4a51f2e3a6012f7bcc3c6a6c58b97165c5fc`, jointly preserve numeric values in a statically closed synchronous catch. The baseline and threaded fixture generated executable WASM and passed ABI results for exceptional and normal paths. Bake lowerer validation and Baguette transpiler validation passed on those candidate commits.

The exact full OS experiment [run 46607337687](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46607337687) still reports **256 BQ2201 diagnostics**, after Bake produced 109 files with 0 errors and 0 warnings. This local catch extension resolves none of the full graph's non-local, bound object, finally and asynchronous exception sites. No whole-OS WASM exists yet. The integration workflow currently selects both candidates for an explicit experiment; neither is released or merged. Continue with semantic exception propagation across calls, catch values, finally and coroutine state, and retain regression checks before promotion. Do not treat the experimental workflow as a production pin.

## Exception shape inventory from exact generated source

On 1 December, the same 256 diagnostics were reproduced locally from the exact 109-file Bake output. Parsing the generated TypeScript AST at each reported position gives 200 throw statements and 56 try statements:

| Owner | Throw | Try |
| --- | ---: | ---: |
| ThistleASM | 130 | 2 |
| Thistle kernel/host | 54 | 18 |
| mikuOS userspace | 16 | 36 |

The try statements include call-based probes, cleanup in `finally`, and awaited operations. For example `src/main/boot.ts` handles optional motd read, clears busy state and flushes after shell execution, and creates a missing file after a failed write. Those behaviours rely on exceptions crossing function calls, including asynchronous calls. Replacing direct throws with traps or ignoring the catches would change guest behaviour.

The pinned AssemblyScript backend itself rejects `try`/`catch` (`AS100: Not implemented: Exceptions`) in a standalone controlled input. Baguette therefore needs its own explicit outcome and propagation lowering before AssemblyScript, covering error payload identity, interprocedural dispatch, cleanup order and coroutine suspension. Prioritise a synchronous nested-call fixture with catch and finally, then an asynchronous rejection and cleanup fixture. Require actual baseline/threaded WASM behaviour for both, followed by this exact full graph. The closed numeric-catch candidate remains validated but has no effect on these 256 sites.
