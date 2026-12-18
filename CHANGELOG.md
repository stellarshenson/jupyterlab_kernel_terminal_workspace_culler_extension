# Changelog

## [1.0.44] - 2026-12-18

### Fixed

- `src/index.ts` loads the toast message helpers lazily inside `pollCullResults`, clearing the last `jupyter/prefer-lazy-imports` lint warning with no behavior change

## [1.0.43] - 2026-12-18

### Fixed

- Toast detail lines wait for the toast webfonts to load before width fitting, so a path containing CJK glyphs no longer wraps when the browser loads Noto Sans SC Variable only during DOM rendering; `terminalCullMessages` awaits `document.fonts.load` and its caller awaits the result

## [1.0.42] - 2026-12-18

### Added

- Terminal cull toast shows the foreground command line in full as executed: `Process: **<command line>**` on its own line in bold, with the working directory below in a smaller unlabelled `<span style="font-size: 0.85em">` path line, relative to the notebook root inside the workspace and absolute outside it
- Real notifications 1.3.9 Playwright functional test renders the toasts and asserts the bold Process line, the 0.85em path span, one line per detail line, right and left ellipsis truncation, the leaf path kept and the 140-visible-character cap

### Changed

- The extension is renamed `jupyterlab_resource_culler_extension` across the Python module and distribution, npm `@stellarshenson/jupyterlab-resource-culler-extension`, plugin and settings id, API namespace `jupyterlab-resource-culler-extension`, CLI `jupyterlab_resource_culler`, shipped agent skill, GitHub repository, workspace submodule and docs; the journal and defect history keep the old name
- Each toast detail line fits the toast's rendered width in the JupyterLab UI font: the Process line truncates from the right, the path line from the left; the path line shortens first under the 140-visible-character cap; a conservative em estimate covers missing toast CSS or canvas
- The shipped agent skill is terse per the jupyterlab-extension CLI skill recipe: under 20 lines, points at `jupyterlab_resource_culler --help` and `<command> --help`, and lists only the rules the help cannot enforce

### Fixed

- C0 control characters in the foreground command line or cwd become spaces at the server origin, so the CULLING TERMINAL log line stays one physical record and matches terminal_details
- Width fitting emits the ellipsis when the glyph it replaces is wider than it, and the fallback width estimates cover wide ASCII, CJK and emoji glyphs so a detail line cannot wrap
- The UI-test server enables the working-tree extension under its new name, and the snapshot-update workflow and ui-tests README install the notifications prerequisite the toast test needs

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

- Agent skill for the CLI in `.agents/skills/jupyterlab-resource-culler-extension/SKILL.md`; the wheel installs it to `share/jupyter/agents/skills/`, and the README gives the two commands that link it for an AI assistant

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
- Take the scoped @stellarshenson/jupyterlab-resource-culler-extension npm name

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
