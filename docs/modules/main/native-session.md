# main/native-session

The native launcher resolves executable paths in the mounted guest filesystem, loads THX and prepares the initial stack through Thistle. The platform services console requests only; unimplemented kernel calls fail with the syscall number and instruction address.

Public names: `NativeConsole`, `NativeSession`.

The `which` launcher uses the shared userspace command with native pathname and permission checks. Unmigrated built-ins fail explicitly rather than invoking hosted services.

The existing shell and line editor use `NativeShellRuntime`; child processes are allocated and reaped by native Thistle. Only migrated TypeScript launchers are available. Unsupported signal delivery, reboot and descriptor overrides fail explicitly; the native shell is not yet a complete replacement for the hosted entry.
