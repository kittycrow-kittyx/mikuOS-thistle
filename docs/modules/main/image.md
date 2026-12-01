# main/image

Image creation installs guest directories, accounts, device nodes, rescue commands and prepared stock files into a new kernel. It applies the configured identity and permissions before a session becomes available.

Public names: `ROOT_IMAGE_VERSION`, `osRelease`, `bootManifest`, `StockFile`, `identity`, `image`, `live`.

The supplied stock files include assembler sources, objects and executables. Volatile directories are rebuilt through the kernel namespace operations. [Image migration](image-migration.md) handles existing persisted roots.
