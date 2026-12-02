# sh/shell

The shell runs guest commands, pipelines, redirections, jobs and built-ins using a process Sys interface. It preserves environment and descriptor scope across execution and handles history, preferences and here-documents as session state.

Public names: `HereDocRequest`, `Shell`.

`exit` and `logout` set `Shell.exitRequested` and retain their numeric status in `Shell.last`. Command execution stops immediately; command substitutions save and restore the enclosing shell’s exit state. The OS and interactive shell entry points handle the request after normal I/O cleanup.

History recording and command execution have separate asynchronous failure boundaries. History failure warns once without preventing command execution; command failure reports the error and sets status 2. Here-document preparation retains its existing boundary.

History metadata, backup-name probing, saving and clearing are awaited in sequence. Only ENOENT is treated as absence; other filesystem errors propagate to the existing history or command error boundary. These methods retain the permission checks of `Sys.stat` and `Sys.mv`.

Built-in dispatch delegates command options, command description and execution,
history operations and preference operations to separate methods. `command -p`
retains its temporary PATH through the awaited operation and restores either the
previous value or its absence. Redirection saves native descriptors and restores
them in finalisation, including command failures and nested substitutions.

Pipelines start their children concurrently and await their numeric terminal receipts in pipeline order. The final child's status determines the pipeline result. Foreground tracking is cleared before synchronous reaping, and background jobs retain their completion status without a Promise callback chain.

The shell receives a process-scoped `ShellRuntime` interface. The hosted adapter retains the original descriptor duplication and restoration implementation; the parser, history, commands and job handling do not instantiate `Kern` or `Sys`.
