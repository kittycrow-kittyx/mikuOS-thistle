# Canonical mikuOS lowering and validation handover

## Acceptance

- Bake lowers the full graph rooted at `src/main/boot.ts`: zero errors, zero warnings, emitted source files.
- The independent native kernel graph also lowers without diagnostics.
- Strict Code Guards, TypeScript, assembler tests, kernel tests, mikuOS tests, clean checkout build and interactive boot all pass.
- The CLI reaches input using the canonical `.thistle.base` filesystem. `/bin/dd` copies the expected bytes.
- Transpilation and compilation of the complete mikuOS graph with Baguette and Leek are separate milestones.

## Source authority

| Component | Branch or revision |
| --- | --- |
| mikuOS-thistle | `fix/single-kernel-integration` (PR 2) |
| Thistle | `refactor/single-canonical-kernel` (PR 4), `ce1f486444c9f80540ddb78ef568cc106c6de05a` |
| ThistleASM | `fix/explicit-host-outcomes`, `7b2867560e73adad2f19845d0f24412de8b175d7` |
| Bake | `ce02403e8f3e506d0339449b5886dad4f0549f60` |
| Bun | 1.4.5 |

The root Thistle gitlink is the only kernel source. The nested assembler gitlink belongs to Thistle. Dependency receipts identify the same gitlinks. No source copies, lowered stubs, removed commands, diagnostic exclusions or relaxed compiler settings are permitted. Main branches and release tags require separate authorisation.

## Contracts

- The portable kernel and assembler receive a typed synchronous Operations provider. The hosted JavaScript adapter preserves Error identity and the foreign cause. The kernel's non-string foreign failure message is stable.
- Checked collection accessors normalise missing values at the JavaScript API boundary. Lazy defaults run only on absence. Present zero, false and empty strings survive. Map lookup remains constant-time.
- The assembler uses one portable implementation behind its hosted public constructor. Preprocessor diagnostics retain source locations; only unresolved definitions defer.
- Kernel memory owns inode, credential, process, descriptor and quota state. Hosted memory services retain byte/device transport capabilities without duplicating kernel authority.
- The native kernel control and complete boot graph use the same canonical source. The real guest execution test exercises the existing userland.

## CI evidence

| Revision | Check | Result |
| --- | --- | --- |
| OS `4bbb5d4` | [Bake 46435326791](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46435326791) | Pass |
| OS `1aa0758` | [Bake 46434688615](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46434688615) | Full: 0 errors, 0 warnings, 109 emitted files. Kernel: 0 errors, 0 warnings, 30 files. |
| OS `4bbb5d4` | [Validation 46435326834](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46435326834) | TypeScript, hosted userland, provenance and interactive boot/dd pass. Strict guards and clean checkout build fail. |
| Kernel `1ca93fc` | [Validation 46434549026](https://github.com/kittycrow-kittyx/thistle/actions/runs/46434549026) | TypeScript and all kernel test groups pass. 30 strict warnings. |
| Kernel `1ca93fc` | [Compiler 46434548906](https://github.com/kittycrow-kittyx/thistle/actions/runs/46434548906) | Pass |
| ASM `7b28675` | [Validation 46449491839](https://github.com/kittycrow-kittyx/thistle-asm/actions/runs/46449491839) | Strict guards, TypeScript and regression tests pass. |

| Kernel `68cc1c4` | [Validation 46449791672](https://github.com/kittycrow-kittyx/thistle/actions/runs/46449791672) | One strict warning (RV64 syscall dispatcher complexity); process-phase TS2345; all functional test groups pass. |
| OS `632a2c3` | [Validation 46450064388](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46450064388) | One stale guard expectation; process-phase TS2345; hosted and interactive boot/dd pass. |
| OS `632a2c3` | [Bake 46450064401](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46450064401) | Kernel control passes; full graph stops at TS2345. |

| Kernel `e006661` | [Validation 46450522708](https://github.com/kittycrow-kittyx/thistle/actions/runs/46450522708) | TypeScript and all functional groups pass; two CG202 warnings. |
| Kernel `e006661` | [Compiler 46450522851](https://github.com/kittycrow-kittyx/thistle/actions/runs/46450522851) | All target jobs pass. |
| OS `6eca632` | [Bake 46450658671](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46450658671) | Full: 0 errors, 0 warnings, 109 files. Kernel: 0 errors, 0 warnings, 30 files. |
| OS `6eca632` | [Validation 46450658618](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46450658618) | Strict guards, TypeScript, 69 tests, boot/dd and clean checkout pass. |

Current candidate: native phase decoding, six RV64 syscall handler families retaining all 104 cases, and explicit documentation of syscall invariants. Inspect fresh CI for the exact OS head and its kernel pin before declaring acceptance. The OS and kernel checked-access migrations address the reported strict findings; new diagnostic results are authoritative. The assembler contains local checked expectations for unavoidable raw JavaScript lookup and thrown-value boundaries. Each expectation has a justification and regression coverage. No global detector or severity settings change.

Historical evidence and original recovery notes remain available in [the preceding handover](https://github.com/kittycrow-kittyx/mikuOS-thistle/blob/4bbb5d4b7ca78e470f4dae9d4b753d7e9e9e840b/docs/BAKE-LOWERING-HANDOVER.md).

## Reproduction

Use a clean recursive checkout with the exact source pins above and the specified Bake revision in a sibling directory.

```sh
bun install --frozen-lockfile --ignore-scripts
bash scripts/ci/verify-thistle-pin.sh
bun run guards:verified
bun --bun tsc --noEmit -p tsconfig.json
bun --bun tsc --noEmit -p tsconfig.tools.json
bun src/test/all.ts
bun scripts/ci/test-canonical-boot.ts
bun ../bake/src/cli.ts --project tsconfig.bake-kernel.json --out-dir build/lowering/kernel/source --target wasm --engine host --fail-on-warnings --report build/lowering/kernel/bake-report.json
bun ../bake/src/cli.ts --project tsconfig.bake.json --out-dir build/lowering/source --target wasm --engine host --fail-on-warnings --report build/lowering/bake-report.json
```

## Continuation

Inspect the exact PR head, dependency receipts, CI logs and uploaded reports. Repair failed gates rather than weakening them. Retain full graph emission and test the real boot after source changes. Record exact commits and runs in this handover. Publish each coherent source batch through the GitHub connector with an expected-head lease. Verify remote heads and keep work on the isolated branches.

## Full Baguette experiment

The final Bake milestone is verified at OS `8d4d71e058dafe20f8c000343aab7f18e84972c4`, Thistle `ce1f486444c9f80540ddb78ef568cc106c6de05a`, ThistleASM `7b2867560e73adad2f19845d0f24412de8b175d7`. Final CI receipts: [Bake](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46451174859), [OS](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46451175318), [kernel](https://github.com/kittycrow-kittyx/thistle/actions/runs/46451047298), [kernel compiler](https://github.com/kittycrow-kittyx/thistle/actions/runs/46451047160), [assembler](https://github.com/kittycrow-kittyx/thistle-asm/actions/runs/46449491839).

The full Baguette experiment uses the same boot entry, without intrinsic module omissions or source changes. Baguette's kernel-only opt-in provenance contract rejects the host-side kernel adapter and is inappropriate for a whole-programme diagnostic run. The OS pin verifier remains mandatory. General consumer mode is used; this is not a claim of an accepted production ABI. The boot export is the actual existing function, not a replacement stub. The matrix compares Baguette's stock Bake pin against the revision that passed full OS lowering. Both compiler repositories remain unchanged. Inspect the logs and artifacts before claiming transpilation or compilation success. The existing Bake and strict validation workflows remain intact. Do not merge a failing experiment or edit upstream compilers without separate approval.

## Verified full-programme Baguette baseline

[Experiment 46452903619](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46452903619), source `8d42fc6f9481f5fa67be32e177a9bcdfae76169c`. [Stock Bake job](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46452903619/job/141967945419) and [verified Bake revision job](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46452903619/job/141967946129) both completed with failure. Each reports 0 Bake errors, 0 warnings, 109 emitted files, and 107 source modules prepared. Both fail Baguette's TypeScript front end with 377 distinct location/message pairs across 30 files. No complete WASM/WAT generation occurred.

The original OS project uses `strict: true` and `noUncheckedIndexedAccess: true`. Bake's `src/lower.ts` `lowerForOf` emits an unchecked `array[index]` binding for a typed array for-of. Under this configuration that expression can include undefined in its inferred type even when the loop is bounded by length. The firstArgument and argumentPrefix functions in `src/core/arguments.ts` are clear examples. This diagnosis is supported by the original source, lowering implementation and CI logs; no local Bake run is claimed. Audit other lowering transformations before attributing every diagnostic to this single cause.

| Generated source path | Distinct diagnostics |
| --- | ---: |
| `thistle/src/native/vfs-image.ts` | 66 |
| `src/sh/shell.ts` | 63 |
| `thistle/thistle-asm/link.ts` | 51 |
| `thistle/src/vm/rv64.ts` | 29 |
| `src/apps/asm.ts` | 25 |
| `thistle/src/vm/vm.ts` | 20 |
| `src/apps/fs.ts` | 19 |
| `thistle/thistle-asm/assembler.ts` | 15 |
| `src/apps/proc.ts` | 11 |
| `src/apps/text.ts` | 11 |
| `thistle/src/vm/vm64.ts` | 11 |
| `thistle/src/core/kernel.ts` | 8 |
| `thistle/thistle-asm/fmt.ts` | 7 |
| `src/main/image.ts` | 5 |
| `thistle/src/host/backing.ts` | 5 |
| `thistle/src/host/mount.ts` | 5 |
| `src/sh/lex.ts` | 3 |
| `thistle/src/host/snapshot.ts` | 3 |
| `thistle/src/native/host-memory.ts` | 3 |
| `src/apps/file.ts` | 2 |
| `src/apps/net.ts` | 2 |
| `src/apps/sys.ts` | 2 |
| `src/core/arguments.ts` | 2 |
| `thistle/src/core/sys.ts` | 2 |
| `thistle/src/io/stream.ts` | 2 |
| `src/apps/index.ts` | 1 |
| `src/sh/keys.ts` | 1 |
| `thistle/src/core/fd.ts` | 1 |
| `thistle/src/fs/paths.ts` | 1 |
| `thistle/src/vm/linux-events.ts` | 1 |

Next: repair the upstream lowering contract, with authorisation, so the emitted graph passes the same strict TypeScript settings; add output-typechecking and regression tests (generic arrays, sparse arrays, typed arrays, tuple/destructured bindings). Do not hide failures by changing noUncheckedIndexedAccess, inserting blanket non-null assertions, editing generated output, excluding modules or substituting a kernel. Then rerun both full Baguette jobs and examine later AOT validation and ABI errors. Baguette currently rejects JavaScript try/throw and requires a numeric exported ABI; these are possible subsequent blockers, not yet measured by this run. No upstream edits were made. The full boot graph, dependency pins and existing green validation remain unchanged.

## Released Bake strict-output repair

Bake v1.0.2 fixed the iterator type regression; its published tag is unchanged. Bake [v1.0.3](https://github.com/kittycrow-kittyx/bake/releases/tag/v1.0.3) adds relocatable inferred type imports and checks the printed graph at its actual virtual output paths, before publication. Its annotated tag points to `9e323d67b08cdcf75cc82f6364c650a75a52ae0d`. The existing validation-gated release workflow published the source archive and SHA256SUMS. [Validation run 46455717329](https://github.com/kittycrow-kittyx/bake/actions/runs/46455717329) passed strict guards (0 findings), TypeScript, 17 tests and WASM/C/Rust lowering. [Release run 46455962989](https://github.com/kittycrow-kittyx/bake/actions/runs/46455962989) published the release. No old tags were moved and no new branches were created.

The complete mikuOS experiment at [46455478906](https://github.com/kittycrow-kittyx/mikuOS-thistle/actions/runs/46455478906/job/141977171983) uses the same relocation implementation before the final visitor cleanup and version bump. Bake emits 109 files with 0 errors and warnings; Baguette's TypeScript front end passes. The previous 377 distinct diagnostics and four intermediate absolute-path errors are gone. Baguette now reaches its separate AOT validator and rejects `thistle/thistle-asm/checked.ts:4:9` with BQ2201 (throw semantics). This is an independent contract mismatch: Bake's policy explicitly passes exceptions through, whereas Baguette 1.0.1 and even Bake's declared Baguette 0.2.6 revision reject try/throw. Do not claim full transpilation or weaken exception semantics. Implement a verified native exception/outcome contract, then continue with the full boot graph and numeric ABI. Baguette has not been edited. Both OS compiler workflows now select the exact released Bake v1.0.3 commit. The previously validated Thistle and ThistleASM branches are still unreleased; consolidate in their normal approval/release sequence rather than pretending the integration is on main.
