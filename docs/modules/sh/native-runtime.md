# Native shell runtime

`NativeShellRuntime` delegates pathname, file and process operations to the pinned native kernel. It carries userland environment and stream endpoints, but no independent filesystem or process registry. Signal delivery and reboot remain explicit unsupported operations.
