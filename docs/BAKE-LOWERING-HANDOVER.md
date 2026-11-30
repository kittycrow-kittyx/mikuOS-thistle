# Verified full Bake lowering milestone — 30 November 2026, 14:03 UTC

The full canonical boot graph now **passes Bake in GitHub Actions** at OS head `1aa0758d409c9568952e0c2aadca09e7f8cd35e6` and pinned Thistle `1ca93fc0277a5793faafcc40e47e3b6ad78a2277` (nested ThistleASM `4ddd7da54bd7048e15486cc23c26030753dd947d`). No source changes follow that successful head in this checkpoint: only this handover and independent CI evidence collection.

| Exact check | Result |
| --- | --- |
| Complete boot graph (src/main/boot.ts) | 0 errors, 0 warnings, 109 emitted files |
| Independent native kernel graph | 0 errors, 0 warnings, 30 emitted files |
| Source provenance | Passed |
| Bake revision | ce02403e8f3e506d0339449b5886dad4f0549f60 |
| Bun | 1.4.5 |

Evidence: [GitHub Actions run 46434688615](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46434688615), [exact job log](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46434688615/job/141903397427). Both lowering steps completed successfully and both reports were uploaded. The log records 109 emitted files at 14:03:29 UTC. The prior TS2345 snapshot error is resolved.

The separate strict Code Guards gates are unchanged and are NOT yet green. The assembler candidate's own strict scan previously reported 301 errors (mostly CG305), and further kernel/OS validation is required. This milestone is Bake lowering only, not a claim that every CI gate or Baguette/Leek transpilation passes. The current continuation has not yet verified the 69 hosted tests or real boot/dd at the reconstructed exact source. The OS workflow now runs type checks, pin verification, hosted tests and real boot independently even if the earlier strict build gate fails. The overall job still fails if any gate fails; no continue-on-error or rule weakening.

## Next agent

First inspect the latest PR checks and append their exact results. Preserve the successful lowering graph and candidate pins. Address strict findings through genuine checked presence contracts, not by removing the compiler graph, suppressing undefined types, or weakening guards. Recheck full Bake after changes and preserve the 109-file result. Continue to publish coherent commits and update this handover. Do not merge to main or advance release tags without authorisation.

---

# Recovery checkpoint: 30 November 2026

## Status and scope

This supersedes the counts below. The previous agent reported 0 errors, 0 warnings, 109 emitted files, 69 hosted tests and a successful real boot/dd locally, but its final kernel and OS source were not published. This continuation reconstructs the remaining work from the actual published CI diagnostics. Do not represent the previous local output as evidence for this reconstruction.

Published candidate chain:
- Assembler branch `fix/explicit-host-outcomes`: `4ddd7da54bd7048e15486cc23c26030753dd947d`, based on recovered `2828c3e98422d6dbc5ecfa6a56c93e618e99d825`.
- Kernel branch `refactor/single-canonical-kernel`: `1ca93fc0277a5793faafcc40e47e3b6ad78a2277`, following `9c6ce7d`, `ecb20ed`, `7d4baa0`, and `6f3474a`.
- OS branch `fix/single-kernel-integration`: source reconstruction `295cf578fe65fc73360e323fc01c0e660171c785`, followed by this pin/receipt checkpoint.

The assembler portable constructor takes the explicit Operations provider, including its preprocessor. The hosted Asm wrapper remains available for standalone JavaScript users. The host adapter catches arbitrary JavaScript exceptions, preserves Error identity and the foreign cause, and offers the kernel's previous generic message for non-string foreign failures. The canonical Kern and Vfs use the provider per instance, not a global. mikuOS hosted boot supplies it; the portable boot graph calls the real assembler and retains all installed commands. Kernel and OS lookup changes replace all published non-assembler BK3001 sites with explicit single-evaluation lazy defaults; the pinned assembler candidate contains the earlier 282-warning remediation. No Bake or Baguette source or flag changed. There is no extra kernel copy or disabled strict check.

## Fresh CI evidence

- [Full lowering 46434316635](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46434316635): kernel control passed 0 errors/0 warnings/30 emitted files; full graph stopped on TS2345 at thistle/src/host/snapshot.ts:38 (nullable size captured inside fallback). The full result was 1 error, 0 warnings, 0 emitted files, so Bake diagnostics were not yet established. Kernel commit `1ca93fc0277a5793faafcc40e47e3b6ad78a2277` stores a narrowed const size before creating the lazy closure. This checkpoint selects that fix and requests fresh CI.
- [Kernel compiler validation 46434127165](https://github.com/kittycrow-kittyx/thistle/actions/runs/46434127165) passed for 6f3474a, including native target builds.
- [Kernel strict validation 46434130455](https://github.com/kittycrow-kittyx/thistle/actions/runs/46434130455) was in progress when checked.
- [OS validation 46434317533](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46434317533) was in progress when checked.
- [Assembler validation 46433975695](https://github.com/kittycrow-kittyx/thistle-asm/actions/runs/46433975695) failed strict Code Guards with 301 errors and zero warnings, chiefly CG305 on undefined-sensitive arguments to fallbackValue. Type checks and tests were skipped by the workflow after guard failure. Do not claim guards passed. Replace unchecked lookup arguments with checked array/map/record access contracts, preserve lazy defaults and present falsy values, and address the other strict findings. Do not reduce rule coverage. The hosted wrapper/portable class overlap and preprocessor nested conditional are also reported.

## Next steps

1. Verify this exact OS head and pin, then inspect the new full Bake job log and diagnostic report. Resolve any remaining TS or BK diagnostics without changing the graph, flags, or compiler dependencies. Do not infer a pass from a TypeScript preflight failure.
2. Verify hosted tests (69) and actual boot to input with /bin/dd; inspect fresh kernel and assembler strict CI. Strict guards are distinct from Bake; both need evidence. If guard failure skips tests, arrange separate test steps that run even on guard failure while retaining the failing gate.
3. Publish every coherent source batch and update this handover with exact commit and run IDs. Work is on isolated branches; no main or release update is authorised. The environment in this continuation had no Bun or network to git remote, but the GitHub connector performed actual tree/commit/ref updates and CI reproduced the full source build.

---

# Canonical mikuOS Bake lowering handover

## Current integration checkpoint, 30 November 2026

The root kernel gitlink and both dependency receipts select `cc519c4337af8e7de6d7edaa57bc13d7663e592e` on Thistle's isolated consolidation branch. The OS source is on `fix/single-kernel-integration`. This section supersedes earlier counts below. Bake, its flags, the boot entry, installed commands, and the nested assembler pin are unchanged.

| Exact-source check | Result |
| --- | --- |
| Full OS lowering | 7 BK1002 errors, 345 warnings, no emitted files (previous checkpoint 7/485) |
| Kernel-only control | 0 errors, 0 warnings, 30 emitted files |
| OS TypeScript and hosted suite | Passed; 69 tests |
| Canonical boot | Reached input using .thistle.base, found /bin/dd and copied the expected bytes |
| Kernel suite | 98 passed |
| Strict Code Guards | Consult CI for this revision; local functional success does not establish a pass |

This checkpoint removes 140 warnings from the same full boot graph. Both sparse guest memory backends share their checked little-endian decoder. File operations and Linux compatibility syscalls now request descriptors through the canonical descriptor table. Shell expansion, completion, image metadata and register reads use the shared checked map and index operations. Lookups retain zero, false and empty strings and preserve the order of side effects. TypeScript passed in both projects. The pinned assembler contributes six errors and 282 warnings; changing it is outside the authorised scope. No command or source file was removed from the lowering graph.

The previous 21 kernel-side errors in descriptor inheritance, file creation, globbing, guest decoding, PATH search, startup, process replacement, network requests, VM syscalls, open, rename and mapping rollback no longer occur at those sites. Cleanup runs through finally blocks. Recoverable filesystem probes accept explicit errno lists. Process image replacement retains the actual exception object. Named coroutine methods implement guest writes, open preparation, process execution and redirects. A first trial produced four BK2003 async closure errors; none remain.

Every outstanding error in the exact full report:

| Source | Location | What must be preserved |
| --- | --- | --- |
| thistle/src/core/err.ts | 66 | Synchronous host exceptions can carry arbitrary thrown values. Preserve error identity and translate documented guest errors. |
| thistle/thistle-asm/asm.ts | 96, 100 | Preprocessing and per-line assembly diagnostics; retain original AsmErr and the source location. |
| thistle/thistle-asm/pre.ts | 156, 158 | Include filename decoding and resolver failures; retain file and line. |
| thistle/thistle-asm/pre.ts | 165 | Only defer unresolved definitions; do not swallow unrelated failures. |
| thistle/thistle-asm/pre.ts | 230 | Absolute-expression parsing and safe integer validation. |

A named async entry invokes the host operation immediately and adopts its promise. The rejection path normalises a foreign value and preserves Error identity. Regression checks cover synchronous throw, delayed rejection, EIO translation, and failure-handler invocation count. The OS shell and applications now use the same checked kernel accessor for required operands. No diagnostic flags or exclusions changed.

Next: replace the remaining synchronous host crossing with an explicit typed success/failure contract at the operation and provider boundary. Preserve arbitrary foreign failure handling on the actual external side, and test permission errors, cancellation, exec replacement and rejection after asynchronous I/O. Strengthen tests for primitive throws and messages before relying on full behavioural parity. Do not cast a caught unknown or exclude these functions. The six remaining assembler locations are in immutable ThistleASM v2.1.1, commit `92669473f6581c72c14b3c73ec9fa47773abaa71`. An isolated dependency change requires the owner's decision. Until then preserve installed as/ld and continue integration fixes. Inspect strict CI independently. The full-graph workflow and reproduction commands below remain authoritative.


Updated: 27 November 2026. This is a continuation checkpoint, not a completion claim.

## Objective and acceptance

Lower the complete canonical mikuOS boot graph with Bake: one Thistle kernel implementation, the existing mikuOS shell and applications, and the custom `.thistle.base` userspace. Acceptance requires zero errors, zero warnings and actual emitted files. Preserve real boot to interactive input, `which dd` resolving `/bin/dd`, and actual dd execution.

Transpilation to modular WAT and compilation to WASM are later milestones. The input is `src/main/boot.ts`, including all installed commands and the root image. Code Guards remains strict. No performance benchmarks are required.

## Repository boundaries

- Work on `kittycrow-kittyx/mikuOS-thistle`, branch `fix/single-kernel-integration`, draft PR 2, based on `fix/bake-lowering-mikuos`.
- Canonical kernel consolidation is on `kittycrow-kittyx/thistle`, branch `refactor/single-canonical-kernel`, draft PR 4. The user-invoked single-kernel consolidation handover authorises that isolated branch. It does not authorise edits to published main or release tags.
- Bake, Baguette, ThistleASM and other compiler dependencies are immutable for this task. Do not patch submodules or change dependency pins to conceal failures. Do not edit the original mikuOS Pages repository.
- Production pins and releases remain unchanged. Integration candidate pins must identify real committed kernel source and agree with dependency receipts.
- Equal Teto and mikuOS release SHAs are not the identity criterion. They must use the same canonical kernel implementation. Test the native kernel entry set at the exact candidate used by mikuOS.

## Recovered and verified starting checkpoint

The earlier local worktrees disappeared, but published progress survived. On 27 November the integration was recovered from GitHub at mikuOS `b9fb7b803e105868219ecc5f77ced5c369358acf`, pinning Thistle `d8dce8e05cbe902eebaeb84200f812b0e008fa51`. The only unfinished batch was a host transport ownership refactor which had not been published. Never describe all earlier work as lost.

Exact Bake revision: `ce02403e8f3e506d0339449b5886dad4f0549f60`. Bun: 1.4.5.

| Check at the starting checkpoint | Result |
| --- | --- |
| Full boot graph, `tsconfig.bake.json` | 30 errors, 967 warnings, 0 emitted files |
| Native kernel control, `tsconfig.bake-kernel.json` | 0 errors, 0 warnings, 30 emitted files |
| mikuOS hosted and real RV64 tests | 69 passing |
| Actual CLI boot | `.thistle.base`, interactive prompt, `/bin/dd`, successful byte copy |
| OS validation run 45978258704 | Passed |
| Full Bake run 45978258700 | Failed as expected; reports uploaded |
| Thistle validation run 45971019888 | Passed, including 94 kernel tests |
| Thistle compiler validation run 45971019825 | Passed |

The full report was reproduced locally at those exact commits during this continuation. Diagnostic counts: 27 BK1002 errors, 2 BK1102 errors, 1 BK2003 error, 967 BK3001 warnings. Of the warnings, 105 are in mikuOS-owned files and 862 in imported Thistle host, compatibility and tooling files. All 30 errors are in that imported graph. This is not evidence that the native kernel-only control fails.

Evidence: [mikuOS PR 2](https://github.com/kittycrow-kittyx/mikuOS-thistle/pull/2), [Thistle PR 4](https://github.com/kittycrow-kittyx/thistle/pull/4), [OS validation](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/45978258704), [full lowering](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/45978258700).

## Existing implementation to preserve

The integration uses native kernel process, credential, descriptor and VFS state through non-owning host views. Root restoration uses the canonical root authority. Login cwd is retained only after root restoration. Tests await OS readiness. Shell redirection retains native descriptors through duplication and releases backups. RV64 syscall tests execute actual guest programmes through the loader and canonical memory, rather than invoking private methods with replacement memory.

The kernel candidate fixes unused hart ownership, initialising unused process slots to the invalid sentinel, and corrects vfork attachment lifetime checks. The userspace checkpoint includes checked argument helpers, bounded test-expression operands, preference validation, shell command PATH restoration, text command fixes and reuse of Thistle's FnApp adapter. Do not discard those published changes.

## Remaining work and diagnostic meaning

1. Replace the two global WeakMap registries in `thistle/src/host/backing.ts` and `devices.ts` with external transport services owned by each host memory instance. Kernel permission, inode, process and descriptor state must remain in canonical native memory. Test isolation of two kernel instances and stale inode/descriptor rejection. Do not use a global strong Map instead.
2. Remove the unsupported async closure in `thistle/src/vm/rv64.ts` using an explicit method with the originating session and hart. Preserve asynchronous error propagation and resume behaviour.
3. Resolve unknown catch bindings with typed operations and explicit error contracts. Do not disable strict TypeScript or misrepresent arbitrary exceptions as typed values.
4. Remove undefined-sensitive and effectful nullish reads by establishing actual bounds, nullable values and single evaluation. Prefer existing native accessors and shared helpers. Preserve missing-input behaviour and lazy fallbacks.
5. Review imported assembler and compatibility execution dependencies. They must retain functionality. Moving a host capability is valid only with an explicit contract and working composition; hiding source behind declaration files or dropping installed commands is not whole-system lowering.
6. Re-run full graph and independent kernel control after each substantive batch. Keep actual JSON evidence, test outcomes and exact source commits together.

## Reproduction

Use a clean recursive checkout of the integration branch and the exact Bake revision above. Install the locked dependencies with Bun 1.4.5. The CI workflow `.github/workflows/canonical-lowering.yml` is the authoritative invocation.

```sh
bun --bun tsc --noEmit -p tsconfig.json
bun --bun tsc --noEmit -p tsconfig.tools.json
bun src/test/all.ts --hosted-only
bun scripts/ci/test-canonical-boot.ts
bun ../bake/src/cli.ts --project tsconfig.bake-kernel.json --out-dir build/lowering/kernel/source --target wasm --engine host --fail-on-warnings --report build/lowering/kernel/bake-report.json
bun ../bake/src/cli.ts --project tsconfig.bake.json --out-dir build/lowering/source --target wasm --engine host --fail-on-warnings --report build/lowering/bake-report.json
```

Strict Code Guards is `bun run guards:verified` after pin verification. Local partial deterministic checks are development feedback only, never a replacement for full strict CI.

## Continuation and persistence rules

Publish every substantive batch through the GitHub connector with an expected-head lease. Verify the resulting branch head. Record the commit, exact diagnostic report and validation result. Keep incomplete work in an explicitly identified draft branch, never only in a temporary workspace. Update this handover before ending a turn and provide its GitHub link. Do not claim success from a missing report, zero emitted files, stale CI, or only the kernel control.

The next agent should first read the latest revision of this document and the current PR heads. Resume the remaining work instead of repeating completed migrations. The first source batch is committed to Thistle at `2da874937d18b855df98ec51f3afd0f1bb5d3126`. The integration pin in this checkpoint selects it. The full report is now **27 errors, 734 warnings, 0 emitted files**, down from 30/967. All 69 mikuOS tests and the actual CLI boot/dd test passed locally against that exact kernel. Kernel tests increased to 96 and all passed; type checking and local deterministic guards passed. Full kernel CI is running in runs 46029251461 and 46029251525.

Changes: memory-owned backing/device transports replace WeakMap registries; the host write closure becomes a named method; Linux syscall operands are captured from the native hart with `thistleHartGetX` instead of 227 repeated nullable register reads. Two new tests prove byte/device transport isolation between instances. A trial that broadened generic checked-value helpers to accept undefined was rejected by strict guards and discarded before publication. Do not reinstate that trial.

## Register and scalar reads

Kernel `bd0d8faec18b38a999762904d9ee6760e690c726` retains the public Thistle32 and Thistle64 typed register banks. A DataView reads each operand from those same bytes, using the host register byte order. Instruction fetch and guest memory use the guest byte order. Reads crossing sparse page boundaries still zero-fill absent bytes. The regression covers sign extension, crossing an absent page, signed zero, and the address limit.

At this pin the full boot graph reports **27 errors, 530 warnings, 0 emitted files**. The 69 hosted tests passed. The CLI reached input, resolved `/bin/dd` and copied the test bytes. Of the 530 warnings, 282 come from the pinned ThistleASM source; six of the 27 errors are its catch bindings. The installed assembler and linker directly import that source.

## Operational checkpoint: 30 November 2026

The published OS parent is `04acdb4c734964ea55deedb33e0f7e31657a16c9`, pinning canonical Thistle `bd0d8faec18b38a999762904d9ee6760e690c726`. Its last reproduced complete-graph result is 27 errors, 530 warnings and zero emitted files. This milestone is incomplete. Do not report the kernel-only result as whole-OS success.

The separate Thistle branch now contains `be550f501560b22cdab7df3209e4f136ed2e341b`: descriptor inheritance releases held endpoints on installation failure and preserves the original exception; checked nullable array/map accessors are documented. Local type checking and 97 kernel tests passed before publication. Canonical compiler CI [46139370688](https://github.com/kittycrow-kittyx/thistle/actions/runs/46139370688) passed. Kernel validation [46139370685](https://github.com/kittycrow-kittyx/thistle/actions/runs/46139370685) failed. Read its exact failed logs before advancing the OS kernel pin. Local strict guards had five warnings, including a memory-class overlap and missing documentation for guest-scalar.test.ts; the complete CI log is authoritative.

This OS checkpoint replaces indexed assignment scanning with iteration over actual arguments, matches shell completion's final word without optional capture groups, and selects arithmetic operators by iterating in the existing precedence order. It keeps the current OS kernel pin. These edits require fresh strict CI, shell tests, boot/dd and full Bake validation; no new numerical reduction is claimed before that evidence exists.

Workspace recovery: transient checkouts disappeared between sessions. Published commits above survive. Earlier uncommitted userspace and broad lookup experiments are not published and must not be described as saved or completed. The small source changes in this checkpoint are reconstructed from the exact GitHub source and backed up in this commit.

Next actions: inspect this commit's OS validation and canonical-lowering runs; fix any regressions; record exact diagnostic counts; repair the separate kernel branch's strict findings; then continue full boot-graph lowering. Preserve all installed commands, canonical kernel authority, immutable compiler dependencies, and strict gates. Publish each coherent source batch and update this document through the connector before yielding. The remaining sections provide architecture, boundaries, commands, acceptance criteria and prior evidence independently of the conversation.

### Verified CI result

OS source commit `5d883c925feae96923d95cc38fe3ee1dc6e0e73b` was tested in [full lowering run 46411173780](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46411173780). The native kernel control passed with 0 errors, 0 warnings and 30 emitted files. The complete OS graph reports **27 errors, 525 warnings and zero emitted files**, five fewer warnings than the reproduced baseline. This remains a failing milestone. Check OS validation run 46411173796 before claiming a fresh boot or suite pass.

Kernel CI for be550f5 contained two strict findings: CG103 on ThistleMem64 versus Mem64 and CG408 for missing guest-scalar test documentation. Type checks and subsequent kernel test groups passed. Kernel commit `ad6993a1f569c6c1432fc5a9e5eb0b1f1e5b8a02` adds the missing documentation and index link. Verify its CI. Investigate the memory-adapter overlap against the shared RvMemory contract before changing either implementation.
