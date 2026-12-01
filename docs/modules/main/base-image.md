# main/base-image

The host image reader shares committed root metadata and inode payloads between boot paths. Native preparation serialises metadata through the pinned Thistle image writer and retains payloads for native VFS writes.

Public names: `readBaseImage`, `prepareNativeImage`.
