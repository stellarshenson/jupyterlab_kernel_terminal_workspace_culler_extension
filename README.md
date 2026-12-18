# jupyterlab_resource_culler_extension

[![GitHub Actions](https://github.com/stellarshenson/jupyterlab_resource_culler_extension/actions/workflows/build.yml/badge.svg)](https://github.com/stellarshenson/jupyterlab_resource_culler_extension/actions/workflows/build.yml)
[![npm version](https://img.shields.io/npm/v/@stellarshenson/jupyterlab-resource-culler-extension.svg)](https://www.npmjs.com/package/@stellarshenson/jupyterlab-resource-culler-extension)
[![PyPI version](https://img.shields.io/pypi/v/jupyterlab-resource-culler-extension.svg)](https://pypi.org/project/jupyterlab-resource-culler-extension/)
[![Total PyPI downloads](https://static.pepy.tech/badge/jupyterlab-resource-culler-extension)](https://pepy.tech/project/jupyterlab-resource-culler-extension)
[![JupyterLab 4](https://img.shields.io/badge/JupyterLab-4-orange.svg)](https://jupyterlab.readthedocs.io/en/stable/)
[![Brought To You By KOLOMOLO](https://img.shields.io/badge/Brought%20To%20You%20By-KOLOMOLO-00ffff?style=flat)](https://kolomolo.com)
[![Donate PayPal](https://img.shields.io/badge/Donate-PayPal-blue?style=flat)](https://www.paypal.com/donate/?hosted_button_id=B4KPBJDLLXTSA)

> [!TIP]
> This extension is part of the [stellars_jupyterlab_extensions](https://github.com/stellarshenson/stellars_jupyterlab_extensions) metapackage. Install all Stellars extensions at once: `pip install stellars_jupyterlab_extensions`

Automatically cull idle kernels, terminals, and workspaces after configurable timeout periods. Helps manage system resources by cleaning up unused resources that accumulate during long JupyterLab usage.

![Resource Culler Screenshot](.resources/screenshot-culler.png)

## Features

- **Idle kernel culling** - Shut down kernels idle beyond timeout (checks `execution_state` and `last_activity`)
- **Idle terminal culling** - Close terminals with no WebSocket activity beyond timeout, and any terminal idle beyond a maximum (7 days by default)
- **Workspace culling** - Remove stale JupyterLab workspaces, named and auto-generated (auto-0, auto-k, etc.), based on last modified time; the default workspace is kept
- **Configurable timeouts** - All timeouts adjustable via JupyterLab Settings
- **Notifications** - Optional toast notifications when resources are culled (requires `jupyterlab-notifications`)
- **Server-side detection** - Uses tornado PeriodicCallback for accurate activity tracking

## Default Settings

| Setting           | Default            | Description                                                              |
| ----------------- | ------------------ | ------------------------------------------------------------------------ |
| Kernel timeout    | 60 min (1 hour)    | Idle kernels culled after this period                                    |
| Terminal timeout  | 60 min (1 hour)    | Inactive terminals culled after this period                              |
| Terminal maximum  | 10080 min (7 days) | Culled after this period even with an open tab or a workspace reference  |
| Disconnected only | enabled            | Only cull terminals with no open browser tab, until the terminal maximum |
| Workspace culling | enabled            | Cull stale workspaces (default workspace protected)                      |
| Workspace timeout | 10080 min (7 days) | Stale workspaces culled after this period                                |
| Check interval    | 5 min              | How often the culler checks for idle resources                           |
| Notifications     | enabled            | Show notification when resources are culled                              |

## How Idle Detection Works

**Kernels**: Checked for `execution_state` (busy kernels are never culled) and `last_activity` timestamp. A kernel is idle when it's not executing and hasn't had activity beyond the timeout.

**Terminals**: A terminal referenced by any existing workspace is not culled - the workspace must be culled first, which releases its terminals unless another surviving workspace still references them (the cascade). Beyond that, only terminals with no active browser tab are culled by default (controlled by "Only Cull Disconnected Terminals" setting). When a terminal tab is open, it maintains a WebSocket connection and the terminal is kept. Once the tab is closed or disconnected, the terminal becomes eligible for culling one full idle timeout later. None of this protection lasts past the terminal maximum idle ("Terminal Maximum Idle", 7 days by default): a terminal with no input or output for that long is culled even with an open tab or a workspace reference. A terminal counts as culled only once the server has actually removed it: a terminal whose shell has exited but whose pty is still held open by a surviving process is closed the way an end-of-file would have closed it, and a terminal that survives a cull anyway is attempted once and then left alone.

**Workspaces**: Based on the workspace file's `last_modified` timestamp. Every workspace except the default one is culled once idle past the workspace timeout: the auto-named workspaces (auto-0, auto-k, etc.) JupyterLab creates when you open multiple windows, and named workspaces you saved yourself. Culling a workspace releases the terminals it referenced, so they can be culled in the same pass (the cascade).

> **Note**: Terminal culling signals the terminal's own shell, starting with SIGHUP and escalating through SIGINT and SIGTERM to SIGKILL if it does not exit. Processes started with `nohup`, `screen` or `tmux` are detached from that shell and survive culling.

## Installation

Requires JupyterLab 4.6.0 or higher.

```bash
pip install jupyterlab-resource-culler-extension
```

## Configuration

Open JupyterLab Settings (`Settings` -> `Settings Editor`) and search for "Resource Culler" to adjust timeouts and enable/disable culling for each resource type.

## Logs

Culling actions are logged at INFO level with `[Culler]` prefix:

```
[Culler] CULLING KERNEL abc123 - idle 65.2 minutes (threshold: 60)
[Culler] Kernel abc123 culled successfully
[Culler] CULLING TERMINAL 3 - claude --resume, projects/graphs - idle 61.2 min
[Culler] Terminal 3 culled successfully
```

The terminal line names the foreground command line of the pty and its working directory (Linux only). The command line is the executable and all its arguments as executed. The working directory is shown relative to the server root folder (`ServerApp.root_dir`), as `.` at the root, and as an absolute path outside it. Control characters (`U+0000` to `U+001F`) in the command line and working directory display as spaces in the log, the cull result and the toast. A terminal with no live process keeps the earlier form without them: `[Culler] CULLING TERMINAL 1 - idle 62.1 minutes (threshold: 60)`.

The toast for each culled terminal shows the same facts: `Terminal 3 culled after 61 min idle`, then `Process: claude --resume` with the command line in bold, then, when known, the working directory in a smaller font with no label (`<span style="font-size: 0.85em">projects/graphs</span>`). A terminal with no live process shows the title alone. Idle time below 120 minutes shows minutes, from 120 hours, from 1440 days. The toast is capped at 140 visible characters, HTML markup not counted. Each detail line also fits the rendered width of the notifications toast in the JupyterLab UI font: the process line, including `Process: `, truncates from the right with an ellipsis to the widest prefix that fits, and the path line is measured in its smaller 0.85em font and truncates from the left with a leading ellipsis to the longest suffix that fits so the leaf directory stays visible. When the title and both lines would exceed the 140-character cap, the path line shortens first, then the command line. Neither line wraps. When the toast stylesheet or canvas is unavailable, the width budget falls back to a conservative em-based estimate. The server log shows the command line and path without elision. A cull of more than three terminals shows three toasts and one line counting the rest.

Run JupyterLab with `--log-level=INFO` to see culling activity.

## FAQ

**Q: My long-running calculation was killed. How do I prevent this?**

Two options:

1. **Increase timeout**: Go to `Settings` -> `Settings Editor` -> `Resource Culler` and increase the kernel/terminal timeout; for a terminal that stays open in a tab, increase "Terminal Maximum Idle"
2. **Use a terminal multiplexer**: Run calculations inside `screen` or `tmux` - these survive terminal culling

```bash
# Using screen
screen -S mysession
python long_calculation.py
# Detach with Ctrl+A, D

# Using tmux
tmux new -s mysession
python long_calculation.py
# Detach with Ctrl+B, D
```

**Q: Will closing my browser tab kill my running process?**

For terminals: By default a terminal with an open browser tab is kept until it has had no input or output for the terminal maximum idle (7 days by default), even while a command runs; after the tab closes, it is culled once the idle timeout expires unless a workspace still references it; closing the browser tab leaves the terminal in the saved workspace, which keeps it until that workspace is culled or the terminal maximum idle passes. Foreground processes receive SIGHUP. Use `nohup`, `screen`, or `tmux` for processes that must survive.

For kernels: The kernel continues running. Activity is tracked server-side, so a busy kernel won't be culled even if the browser is closed.

**Q: What happens to processes started with `nohup`?**

They survive terminal culling. `nohup` makes processes ignore SIGHUP, which is the signal sent when a terminal closes.

**Q: How do I disable culling entirely?**

Go to `Settings` -> `Settings Editor` -> `Resource Culler` and uncheck "Enable Kernel Culling" and "Enable Terminal Culling".

**Q: Can I see when resources were culled?**

Yes. Run JupyterLab with `--log-level=INFO` to see `[Culler]` log messages. If you have `jupyterlab-notifications` installed, you'll also see toast notifications.

## CLI

The extension includes a command-line tool for listing and culling resources from the terminal.

```bash
# Show help
jupyterlab_resource_culler

# List all resources and their idle times
jupyterlab_resource_culler list

# List as JSON
jupyterlab_resource_culler list --json

# Show what would be culled (dry run)
jupyterlab_resource_culler cull --dry-run

# Cull idle resources
jupyterlab_resource_culler cull

# Cull and output as JSON
jupyterlab_resource_culler cull --json

# Custom timeouts (minutes)
jupyterlab_resource_culler cull --kernel-timeout 30 --terminal-timeout 120

# Cull workspaces idle > 1 minute (default is 7 days)
jupyterlab_resource_culler cull --workspace-timeout 1

# Also cull terminals with an open browser tab or a workspace reference (default: skip them)
jupyterlab_resource_culler cull --include-connected
```

By default `cull` skips terminals with an open browser tab or a workspace reference; unlike the extension, it does not apply the terminal maximum idle. Pass `--include-connected` to cull them anyway. A terminal is printed as `culled` only when the server removed it; one that is still registered afterwards is printed as `failed`. `list` marks the workspaces the server never culls as `(protected)`.

The CLI auto-discovers running Jupyter servers. You can also set environment variables:

- `JUPYTER_SERVER_URL` - server URL (e.g., `http://localhost:8888/`)
- `JUPYTER_TOKEN` - authentication token

### Agent skill

The package ships a skill that tells an AI assistant how to use the CLI: `.agents/skills/jupyterlab-resource-culler-extension/SKILL.md`. `pip install` copies it to `<sys.prefix>/share/jupyter/agents/skills/`, a directory no assistant reads, so link it once.

```bash
# After pip install, with the Python that runs JupyterLab
mkdir -p ~/.agents/skills && ln -s "$(python -c 'import sys; print(sys.prefix)')/share/jupyter/agents/skills/jupyterlab-resource-culler-extension" ~/.agents/skills/jupyterlab-resource-culler-extension

# From a clone of this repository
ln -s "$PWD/.agents/skills/jupyterlab-resource-culler-extension" ~/.claude/skills/jupyterlab-resource-culler-extension
```

## Uninstall

```bash
pip uninstall jupyterlab-resource-culler-extension
```
