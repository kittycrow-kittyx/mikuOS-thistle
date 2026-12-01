# main/native-session

The native launcher resolves executable paths in the mounted guest filesystem, loads THX and prepares the initial stack through Thistle. The platform services console requests only; unimplemented kernel calls fail with the syscall number and instruction address.

Public names: `NativeConsole`, `NativeSession`.

The `which` launcher uses the shared userspace command with native pathname and permission checks. Unmigrated built-ins fail explicitly rather than invoking hosted services.
