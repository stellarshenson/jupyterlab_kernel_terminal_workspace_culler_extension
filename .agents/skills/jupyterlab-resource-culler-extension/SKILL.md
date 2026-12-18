---
name: jupyterlab-resource-culler-extension
description: List and cull idle Jupyter kernels, terminals and workspaces through the `jupyterlab_resource_culler` CLI of jupyterlab_resource_culler_extension. Use when checking what is idle on a JupyterLab server, freeing memory held by idle kernels or terminals, deleting old workspaces, reading the Resource Culler settings in effect, or "cull idle kernels".
---

# jupyterlab_resource_culler

Runs on the Jupyter server machine; talks to its REST API and loaded culler extension. Read `jupyterlab_resource_culler --help` and `jupyterlab_resource_culler <command> --help` first.

## Rules

- Ask user before `cull`. Cannot undo: kernel variables lost, terminal shell killed, workspace layout deleted. `cull --dry-run` first, show user the rows, then `cull` with same flags
- `cull` flag timeouts are not user's Resource Culler settings. Want user's values: `list --json`, read `culler.settings`, pass as flags
- Never `--include-connected` unless user asked. Exit 0 no proof all culled: read `action` of each row, `failed` = still there
- Token is secret. Leave `--token` off; CLI finds server and token. Never print `jupyter server list` output
