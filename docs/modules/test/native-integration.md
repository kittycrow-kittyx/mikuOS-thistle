# test/native-integration

The native test mounts the committed distribution and checks canonical inode metadata and the installed GNU dd bytes. Execution mode runs the actual dd executable through native Thistle without a hosted syscall fallback. The independent interactive test requires the real shell prompt, executable lookup and file copy.
