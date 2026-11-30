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
