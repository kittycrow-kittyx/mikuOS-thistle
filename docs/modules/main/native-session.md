# main/native-session

The native launcher resolves executable paths in the mounted guest filesystem, loads THX and prepares the initial stack through Thistle. The platform services console requests only; unimplemented kernel calls fail with the syscall number and instruction address.

Public names: `NativeConsole`, `NativeSession`.
