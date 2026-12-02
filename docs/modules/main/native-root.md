# main/native-root

Native root construction uses one canonical Thistle memory allocation and the native VFS mount and write operations. It restores file permissions and times and retains hard-link identity.

Public names: `NativeRootFile`, `NativeRootImage`, `nativeStatus`, `NativeRoot`.
