# Changelog

## [1.0.41] - 2026-12-11

### Fixed

- The terminal cull toast and log line name the cwd relative to the server root folder (`ServerApp.root_dir`, symlinks resolved), as the file browser names folders: `fish - private/jupyterlab/x` instead of `fish - /home/lab/workspace/private/jupyterlab/x`; the root itself shows `.` and a cwd outside the root keeps its absolute path

## [1.0.40] - 2026-12-01

### Changed

- CI no longer carries the unused jupyter-releaser `prep-release.yml` and `publish-release.yml` workflows, which required Actions variables and secrets the repository never held and lacked the template's Checkout step

### Fixed

- The unused catch binding in `src/request.ts` is gone, clearing the last `lint:check` warning

## [1.0.39] - 2026-12-01

### Added

- Terminal cull message names the terminal, the pty's foreground process and its cwd: toast title `Terminal 3 culled after 61 min idle` with detail `claude - /home/lab/ws/graphs`, and log line `[Culler] CULLING TERMINAL 3 - claude, /home/lab/ws/graphs - idle 61.2 min`; a terminal with no live process shows the title alone
- Idle time in the title renders in minutes below 120, hours from 120 and days from 1440
- Batch terminal culls cap the toasts at three and add a `N more terminals culled - see the server log for details` line

### Changed

- The cull result gains `terminal_details` with the name, idle minutes, process and cwd of each culled terminal; `terminals_culled` keeps its list of names
- A cwd longer than the 140-character toast elides in the middle so the leaf directory stays visible; the server log keeps the full path

### Fixed

- A non-UTF-8 process name raised `UnicodeDecodeError` and stopped that terminal's cull on every pass; the guard now catches it and the terminal is culled with the title-only message
- `make test` no longer collects Python test files copied under the gitignored `tmp` directory, which failed the release test step when workflow snapshots were present

## [1.0.28] - 2026-10-02

### Added

- Agent skill for the CLI in `.agents/skills/jupyterlab-kernel-terminal-workspace-culler-extension/SKILL.md`; the wheel installs it to `share/jupyter/agents/skills/`, and the README gives the two commands that link it for an AI assistant

### Changed

- `--help` of the CLI states how the server and token are found, the six environment variables it reads and the exit codes; `list --help` and `cull --help` describe the output and the `--json` fields, and give examples
- CLI error messages name the next step: `--server-url` or `JUPYTER_SERVER_URL` on a connection error, `--token` or `JUPYTER_TOKEN` on HTTP 401 or 403, `jupyter server extension list` when the culler extension does not answer

## [1.0.26] - 2026-09-24

### Added

- "Terminal Maximum Idle" setting (`terminalCullMaxIdleTimeout`, default 10080 minutes = 7 days): a terminal with no input or output for that long is culled even with an open tab or a workspace reference; the terminal idle timeout default stays 60 minutes

### Changed

- Named workspaces are culled like auto-generated ones once idle past the workspace timeout (default 7 days); only the default workspace is kept. Stale named workspaces also stop protecting the terminals their layouts reference
- `culler list` takes the `(protected)` workspace label from the server instead of repeating the server's rule
- After a server restart, workspace culling waits until a JupyterLab page has sent the user's settings, so the built-in defaults never delete a workspace the user's own timeout would keep

### Fixed

- `culler cull` reports a terminal as culled only when the server removed it: it terminates through the extension, which also closes a terminal whose pty an orphaned process holds open, instead of jupyter's `DELETE /api/terminals/<name>`, which answers 204 either way

## [1.0.25] - 2026-09-03

### Fixed

- Idle terminals whose shell has exited but whose pty is still held open by a surviving process are now closed instead of being culled again on every check: the culler runs terminado's end-of-file path itself, which frees the registry entry, the pty master and its event-loop handler
- A terminal is reported as culled only once it has left the terminal manager's registry, so the notification and the log line report the outcome rather than the attempt
- Terminal culling escalates to SIGKILL (`force=True`), matching the built-in `jupyter_server_terminals` culler; previously a shell that ignored SIGHUP, SIGINT and SIGTERM survived
- A terminal that survives a cull is attempted once and skipped afterwards, so a stuck terminal no longer produces one log line and one notification per check interval

### Added

- `docs/acc-crit.md`, the acceptance criteria the culler is verified against (34 criteria, all covered by unit tests)
- Permanent tracked ids and authorship in `docs/defects.md`

## [1.0.24] - 2026-07-16

### Added

- Workspace-aware terminal protection with cull cascade: terminals referenced by any existing workspace are never culled; culling a workspace releases its terminals unless another surviving workspace still references them (cull order is now workspaces before terminals)
- Disconnect grace: a terminal becomes cull-eligible one full idle timeout after its last tab evidence disappears, covering exhausted websocket reconnects and sleep/wake
- CLI honours the documented `JUPYTER_SERVER_URL` environment variable and falls back to the env token chain in every server-resolution branch

### Fixed

- Terminals with open tabs are no longer culled when browser tab throttling stalls frontend reports - the culler now checks terminado's per-terminal websocket clients as ground truth
- CLI `cull` fails closed when the extension endpoint is unavailable instead of terminating open-tab terminals; workspace culling likewise reports an error instead of silent success
- Workspace culler uses the server's configured workspaces directory (`workspaces_dir` trait, `JUPYTERLAB_WORKSPACES_DIR`) instead of resolving its own
- Frontend report staleness is judged against each client's own cadence; a failed settings sync no longer desynchronizes the report interval
- REST handlers validate input atomically (wrong types, non-object or undecodable bodies return 400; a boolean `timeout` no longer computes a 60-second threshold that deleted workspaces)
- Zombie terminal widgets (terminal killed server-side with `closeOnExit: false`) no longer protect unrelated terminals after terminado reuses the name
- CLI `list` marks every non-`auto-*` workspace as protected, matching the server rule

## [1.0.23] - 2026-07-15

### Added

- CLI `cull` skips terminals with an open browser tab by default; `--include-connected` culls them anyway
- CLI warns when multiple Jupyter servers are detected during auto-discovery

### Changed

- Updated build Makefile to v1.34 (project-local nodeenv, prettier via jlpm)

### Fixed

- Per-client active-terminal tracking so a terminal open in one browser tab is no longer culled when another tab reports none
- Workspace culling now targets only auto-generated workspaces (`auto-*`); named and default workspaces are always preserved
- Workspaces directory resolved from the active Jupyter config dir instead of a hardcoded `~/.jupyter` path
- Server-side clamp of culling timeouts and check interval to a minimum of 1 minute
- Rewrote the drifted Python test suite to current behaviour (32 tests pass)

<!-- <START NEW CHANGELOG ENTRY> -->

## [1.0.38] - 2026-11-13

### Changed

- Ignore the PayPal donate link in Check Links

### Fixed

- Re-send the settings to the server on every check interval
- Show culling log lines in the server log and end CLI tracebacks

## [1.0.35] - 2026-10-31

### Changed

- Require Python 3.12

## [1.0.34] - 2026-10-31

### Changed

- Apply the template files and packages the upgrade left out

## [1.0.32] - 2026-10-31

### Changed

- Upgrade to extension template v4.6.5 and Makefile 1.46

### Fixed

- Serve the installed labextension in Galata when no working-tree build exists
- Take the scoped @stellarshenson/jupyterlab-kernel-terminal-workspace-culler-extension npm name

## 1.0.2

- First stable release

### Fixed

- Malformed GitHub URLs in package.json (homepage, bugs.url, repository.url)

<!-- <END NEW CHANGELOG ENTRY> -->

## 0.1.8

### Added

- CI/CD workflows for build, check-release, prep-release, publish-release, and PR label enforcement
- Default Settings table in README
- How Idle Detection Works documentation section
- FAQ section with guidance on long-running calculations, screen/tmux usage, and disabling culling

### Fixed

- Terminal manager access in JupyterHub environments (fallback to `web_app.settings`)
- Notification display showing literal `<br>` tags (changed to `\n` newlines)
- TypeScript lib0 declaration errors (`skipLibCheck: true`)

### Changed

- Default timeouts: kernel 60min, terminal 60min, session 10080min (7 days)

## 0.1.1

### Added

- Server-side `ResourceCuller` class using tornado `PeriodicCallback`
- Kernel culling based on `execution_state` and `last_activity`
- Terminal culling based on WebSocket activity
- Session culling based on associated kernel activity
- REST handlers: `/settings`, `/status`, `/cull-result`
- Frontend settings sync via `ISettingRegistry`
- Notification polling with jupyterlab-notifications integration
- 8 configurable settings in schema/plugin.json
- Unit tests with pytest-asyncio

## 0.1.0

### Added

- Initial project structure for JupyterLab 4.x extension
- TypeScript frontend with Python server extension
- Claude Code configuration and journal tracking
- README with standardized badges
