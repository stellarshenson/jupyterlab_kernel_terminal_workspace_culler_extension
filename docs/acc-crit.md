# Acceptance Criteria - JupyterLab Resource Culler

What the extension guarantees when it ends an idle kernel, terminal or workspace. The periodic culler runs server-side on a fixed interval; the frontend reports which terminals a browser has open, terminado's per-terminal websocket clients are the ground truth behind those reports, and workspace layout files say which terminals a workspace still holds.

## Authors

- `@kj` Konrad Jelen

## Terminal culling `TERM`

which terminals the periodic culler may end, and how it knows one really ended

- [x] `ACC-TERM-1` **Idle terminal culled** - HIGH; a terminal idle past `terminalCullIdleTimeout` with no tab evidence and no workspace reference is terminated
  - evidence: tests/test_culler.py::TestCullIdleTerminal::test_cull_idle_terminal, 75 pytest green
  - test: list one terminal with last_activity 120 minutes old, assert terminate is called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:07Z @kj added
  - log: 2026-09-03T15:59:07Z @kj closed
- [x] `ACC-TERM-2` **Open tab protects** - CRITICAL; a terminal with a live terminado websocket client is not culled before `terminalCullMaxIdleTimeout`, whatever the frontend reports say
  - related: DEF-TERM-9 - the throttled-tab cull this prevents
  - related: ACC-TERM-36 - the maximum idle that ends this protection
  - evidence: tests/test_culler.py::TestWebsocketTabProtection::test_ws_connected_terminal_not_culled_without_reports and test_ws_connected_terminal_not_culled_with_stale_reports
  - test: register a pty carrying one attached client, assert terminate is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:07Z @kj added
  - log: 2026-09-03T15:59:07Z @kj closed
  - log: 2026-09-24T13:23:20Z @kj amended text "a terminal with a live terminado websocket client is never culled, whatever the frontend reports say" -> "a terminal with a live terminado websocket client is not culled before `terminalCullMaxIdleTimeout`, whatever the frontend reports say"
- [x] `ACC-TERM-3` **Frontend report protects** - HIGH; a terminal named in any client's active-terminals report, inside that client's TTL, is not culled before `terminalCullMaxIdleTimeout`
  - related: ACC-TERM-36 - the maximum idle that ends this protection
  - evidence: tests/test_culler.py::TestCullIdleTerminal::test_connected_terminal_not_culled
  - test: post one client report naming the terminal, assert terminate is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:07Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
  - log: 2026-09-24T13:23:20Z @kj amended text "a terminal named in any client's active-terminals report, inside that client's TTL, is never culled" -> "a terminal named in any client's active-terminals report, inside that client's TTL, is not culled before `terminalCullMaxIdleTimeout`"
- [x] `ACC-TERM-4` **One client cannot clobber another** - HIGH; a client reporting no terminals never removes protection another client reported
  - evidence: tests/test_culler.py::TestActiveTerminals::test_empty_report_does_not_clobber and test_union_across_clients
  - test: two clients, one reporting the terminal and one reporting none, assert terminate is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
- [x] `ACC-TERM-5` **Report TTL is per client** - MEDIUM; report staleness is judged against the reporting client's own interval, not the server's
  - evidence: tests/test_culler.py::TestActiveTerminals::test_client_judged_against_own_interval
  - test: report at a 30-minute cadence against a 5-minute server interval, assert the report is still fresh
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
- [x] `ACC-TERM-6` **Disconnect grace** - HIGH; a terminal becomes cull-eligible one full idle timeout after its last tab evidence, not on the next check
  - evidence: tests/test_culler.py::TestDisconnectGrace::test_recently_disconnected_terminal_not_culled and test_grace_expires_after_full_timeout
  - test: attach then detach a client, assert no cull inside the timeout and a cull past it
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
- [x] `ACC-TERM-7` **Workspace reference protects** - CRITICAL; a terminal referenced by any existing workspace is not culled before `terminalCullMaxIdleTimeout`
  - related: DEF-TERM-19 - the grace-anchor ordering behind the cascade
  - related: ACC-TERM-36 - the maximum idle that ends this protection
  - evidence: tests/test_culler.py::TestWorkspaceTerminalProtection::test_workspace_referenced_terminal_never_culled
  - test: list a workspace holding `terminal:1` in its data, assert terminal 1 is not culled
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
  - log: 2026-09-24T13:23:20Z @kj amended text "a terminal referenced by any existing workspace is never culled" -> "a terminal referenced by any existing workspace is not culled before `terminalCullMaxIdleTimeout`"
- [x] `ACC-TERM-8` **Edge: workspace references unreadable** - CRITICAL; when the workspace listing fails, no terminal is culled in that pass
  - evidence: tests/test_culler.py::TestWorkspaceTerminalProtection::test_listing_failure_fails_safe
  - test: raise from list_workspaces, assert terminate is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
- [x] `ACC-TERM-9` **Culled means gone** - HIGH; a terminal is reported culled only once it has left the terminal manager's registry, never on the strength of the terminate call
  - related: DEF-TERM-21 - the endless cull loop this closes
  - evidence: tests/test_culler.py::TestDefunctTerminalReap::test_survivor_is_not_reported_as_culled
  - test: leave the entry in the registry after terminate, assert the name is not in the culled list
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
- [x] `ACC-TERM-10` **Defunct pty closed** - HIGH; a terminal still registered with a dead shell is closed through terminado's EOF path, freeing the entry and the pty master
  - related: DEF-TERM-21 - the defunct pty this reaps
  - evidence: tests/test_culler.py::TestDefunctTerminalReap::test_defunct_terminal_is_closed_by_hand and test_eof_failure_still_drops_the_entry
  - test: registry entry whose ptyproc.isalive() is False, assert on_eof runs and the entry is dropped
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
- [x] `ACC-TERM-11` **Edge: terminal survives the cull** - MEDIUM; a terminal that survives a cull attempt is attempted once and skipped on every later pass
  - evidence: tests/test_culler.py::TestDefunctTerminalReap::test_survivor_is_not_attempted_again
  - test: live shell that ignores terminate, run two passes, assert one terminate call
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:08Z @kj closed
- [x] `ACC-TERM-12` **Live shell left alone** - MEDIUM; a terminal whose shell is still alive is never closed behind terminado's back
  - evidence: tests/test_culler.py::TestDefunctTerminalReap::test_live_shell_that_survives_is_left_alone
  - test: registry entry whose ptyproc.isalive() is True, assert on_eof is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:08Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
- [x] `ACC-TERM-13` **Disconnected-only can be turned off** - MEDIUM; with `terminalCullDisconnectedOnly` false, an idle terminal is culled even with an open tab
  - evidence: tests/test_culler.py::TestCullIdleTerminal::test_disconnected_only_off_culls_connected
  - test: set the setting false, attach a client, assert the idle terminal is culled
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
- [x] `ACC-TERM-14` **Edge: manager without a registry** - LOW; a terminal manager exposing no `terminals` registry falls back to frontend reports instead of failing the pass
  - evidence: tests/test_culler.py::TestWebsocketTabProtection::test_manager_without_registry_falls_back_to_reports
  - test: manager mock with no terminals attribute, assert reports still protect
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
- [x] `ACC-TERM-36` **Maximum idle ends a protected terminal** - HIGH; a terminal idle past `terminalCullMaxIdleTimeout` is terminated even with an open tab, a fresh frontend report or a workspace reference
  - evidence: tests/test_culler.py::TestTerminalMaxIdle::test_open_tab_and_reference_do_not_protect_past_max, test_protected_below_max, test_max_setting_respected; tests/test_functional.py::test_maximum_idle_ends_open_referenced_terminal (real terminado terminals with attached websockets: the 8-day-idle one culled, the 2-hour one kept)
  - test: terminal with an attached websocket client and a workspace reference, last activity 8 days old, assert terminate is called
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-09-24T13:23:08Z @kj added
  - log: 2026-09-24T14:22:46Z @kj closed: verified
- [x] `ACC-TERM-37` **Edge: tab grace does not extend the maximum** - MEDIUM; the maximum is measured from the last pty activity; the grace a closed tab grants delays only `terminalCullIdleTimeout`
  - evidence: tests/test_culler.py::TestTerminalMaxIdle::test_tab_grace_does_not_extend_max and test_max_caps_a_longer_idle_timeout
  - test: tab seen 1 minute ago, last activity 8 days old, assert terminate is called
  - test-tags: UNIT
  - log: 2026-09-24T13:23:08Z @kj added
  - log: 2026-09-24T14:22:46Z @kj closed: verified
- [x] `ACC-TERM-43-CULL-MESSAGE` **Terminal cull message names process and cwd** - MEDIUM; Culled terminal message names terminal, process and cwd. Toast title: Terminal 3 culled after 61 min idle; detail: claude - projects/graphs. Log: CULLING TERMINAL 3 - claude, projects/graphs - idle 61.2 min. cwd relative to the server root folder, "." at the root, absolute outside it. Foreground process group leader named; no live process shows title alone. Idle renders as minutes below 120, hours from 120, days from 1440; a cwd too long for the 140-character toast elides in the middle with the leaf kept.
  - related: DEF-TERM-30-CWD-ROOT - the defect that made the cwd root-relative
  - overridden-by: ACC-TERM-44-TOAST-PROCESS
  - overridden-by: ACC-TERM-45-PROCESS-TRUNCATE
  - overridden-by: ACC-TERM-46-TOAST-PATH
  - overridden-by: ACC-TERM-47-PATH-OUTSIDE
  - overridden-by: ACC-TERM-48-PATH-TRUNCATE
  - overridden-by: ACC-TERM-49-TOAST-TITLE
  - overridden-by: ACC-TERM-50-PATH-ROOT
  - overridden-by: ACC-TERM-51-CULL-LOG
  - evidence: 112 pytest, 11 jest, lint and tsc green; adversarial round 2 SHIP, 0 findings; functional test names sleep and /tmp on a real pty; jest covers elision and idle units; root-relative cwd (DEF-TERM-30-CWD-ROOT): unit test_cwd_shown_relative_to_server_root (under-root, root-itself, outside-root) and test_cwd_relative_to_symlinked_server_root, functional test_culled_terminal_cwd_relative_to_server_root; make test 117 pytest, 11 jest green; adversarial review SHIP
  - test: cull a terminal running claude from fish; toast and log name claude and its cwd
  - test-tags: UNIT, FUNCTIONAL
  - mechanism: 2026-12-01T11:47:18Z @kj tcgetpgrp on the pty master gives the foreground group; /proc/<pid>/comm and cwd name it
  - log: 2026-12-01T11:47:18Z @kj added
  - log: 2026-12-01T12:40:59Z @kj closed
  - log: 2026-12-01T13:06:55Z @kj amended text "Culled terminal message names terminal, process and cwd. Toast title: Terminal 3 culled after 61 min idle; detail: claude - /home/lab/ws/graphs. Log: CULLING TERMINAL 3 - claude, /home/lab/ws/graphs - idle 61.2 min. Foreground process group leader is named; no live process shows title alone." -> "Culled terminal message names terminal, process and cwd. Toast title: Terminal 3 culled after 61 min idle; detail: claude - /home/lab/ws/graphs. Log: CULLING TERMINAL 3 - claude, /home/lab/ws/graphs - idle 61.2 min. Foreground process group leader named; no live process shows title alone. Idle renders as minutes below 120, hours from 120, days from 1440; a cwd too long for the 140-character toast elides in the middle with the leaf kept."; reason: owner approved the two deferred toast rules after the review
  - log: 2026-12-01T13:06:55Z @kj edited evidence "112 pytest, 8 jest, lint and tsc green; adversarial confirming round 2 SHIP, 0 findings; functional test names sleep and /tmp on a real pty" -> "112 pytest, 11 jest, lint and tsc green; adversarial round 2 SHIP, 0 findings; functional test names sleep and /tmp on a real pty; jest covers elision and idle units"
  - log: 2026-12-11T16:18:21Z @kj amended text "Culled terminal message names terminal, process and cwd. Toast title: Terminal 3 culled after 61 min idle; detail: claude - /home/lab/ws/graphs. Log: CULLING TERMINAL 3 - claude, /home/lab/ws/graphs - idle 61.2 min. Foreground process group leader named; no live process shows title alone. Idle renders as minutes below 120, hours from 120, days from 1440; a cwd too long for the 140-character toast elides in the middle with the leaf kept." -> "Culled terminal message names terminal, process and cwd. Toast title: Terminal 3 culled after 61 min idle; detail: claude - projects/graphs. Log: CULLING TERMINAL 3 - claude, projects/graphs - idle 61.2 min. cwd relative to the server root folder, "." at the root, absolute outside it. Foreground process group leader named; no live process shows title alone. Idle renders as minutes below 120, hours from 120, days from 1440; a cwd too long for the 140-character toast elides in the middle with the leaf kept."; reason: DEF-TERM-30-CWD-ROOT made the cwd root-relative; examples changed, rule added, every other rule kept
  - log: 2026-12-11T16:18:21Z @kj edited evidence "112 pytest, 11 jest, lint and tsc green; adversarial round 2 SHIP, 0 findings; functional test names sleep and /tmp on a real pty; jest covers elision and idle units" -> "112 pytest, 11 jest, lint and tsc green; adversarial round 2 SHIP, 0 findings; functional test names sleep and /tmp on a real pty; jest covers elision and idle units; root-relative cwd (DEF-TERM-30-CWD-ROOT): unit test_cwd_shown_relative_to_server_root (under-root, root-itself, outside-root) and test_cwd_relative_to_symlinked_server_root, functional test_culled_terminal_cwd_relative_to_server_root; make test 117 pytest, 11 jest green; adversarial review SHIP"; reason: evidence keeps the original run and adds the DEF-TERM-30-CWD-ROOT tests and review
- [x] `ACC-TERM-44-TOAST-PROCESS` **Toast process line** - MEDIUM; the terminal cull toast second line is `Process: <command line>` with the command line in bold; the command line is the foreground process as executed, executable and all arguments
  - evidence: jest cull-message.spec.ts: lays out title, bold Process line and unlabelled small span path line; shows a command with its arguments in full when it fits. pytest test_culled_terminal_shows_full_command_line_with_arguments and test_cmdline_arguments_joined_with_spaces. make test 31 jest, 142 pytest green; Playwright toast test passed; review SHIP.
  - overrides: ACC-TERM-43-CULL-MESSAGE
  - test: unit-test terminalCullMessage('4', 60, 'claude --resume', 'private/x'); assert line 2 renders Process: with the command line in strong; functional test culls a terminal running a command with arguments and asserts terminal_details and the log carry the full command line
  - test-tags: UNIT, FUNCTIONAL
  - mechanism: 2026-12-17T20:42:30Z @kj the process value is the foreground process group leader /proc/<pgid>/cmdline, NUL-separated arguments joined with spaces, falling back to /proc/<pgid>/comm when empty; the message wraps it in Markdown bold
  - mechanism: 2026-12-17T20:35:45Z @kj the message carries Markdown Process: **<name>**; notifications extension 1.3.9 renders GFM bold in the toast and center
  - log: 2026-12-17T20:35:45Z @kj added
  - log: 2026-12-17T20:42:30Z @kj edited text "the terminal cull toast second line is `Process: <name>` with the process name in bold" -> "the terminal cull toast second line is `Process: <command line>` with the command line in bold; the command line is the foreground process as executed, executable and all arguments"; test "unit-test terminalCullMessage('4', 60, 'claude', 'private/x'); assert line 2 renders Process: with claude in strong" -> "unit-test terminalCullMessage('4', 60, 'claude --resume', 'private/x'); assert line 2 renders Process: with the command line in strong; functional test runs a command with arguments and asserts the command line in the toast"; test-tags "UNIT" -> "UNIT, FUNCTIONAL"
  - log: 2026-12-17T20:57:01Z @kj edited test "unit-test terminalCullMessage('4', 60, 'claude --resume', 'private/x'); assert line 2 renders Process: with the command line in strong; functional test runs a command with arguments and asserts the command line in the toast" -> "unit-test terminalCullMessage('4', 60, 'claude --resume', 'private/x'); assert line 2 renders Process: with the command line in strong; functional test culls a terminal running a command with arguments and asserts terminal_details and the log carry the full command line"
  - log: 2026-12-17T23:26:34Z @kj closed: verified
- [x] `ACC-TERM-45-PROCESS-TRUNCATE` **Process line truncates from the right** - MEDIUM; the process line is one line and never wraps; when the full command line does not fit the toast line, it truncates from the right with an ellipsis
  - evidence: jest cull-message.spec.ts: truncates a long command line from the right to the measured width; fits wide glyphs; truncates both sides on the CJK/ASCII ellipsis seam without overflow; wide W runs within fallback. Playwright toast test checks Process one line; make test 31 jest green; review SHIP.
  - mechanism: 2026-12-17T20:43:44Z @kj the toast CSS wraps long text; the culler truncates the process line to a visible character budget before sending, keeping the first characters and appending an ellipsis
  - overrides: ACC-TERM-43-CULL-MESSAGE
  - test: unit-test a command line longer than the toast line budget; assert one line with no newline, the start kept and the right end an ellipsis
  - test-tags: UNIT
  - log: 2026-12-17T20:35:45Z @kj added
  - log: 2026-12-17T20:42:30Z @kj edited text "the process line is shown in full; when it does not fit the toast, the process name truncates from the right with an ellipsis" -> "the process line shows the full command line; when it does not fit the toast line, the command line truncates from the right with an ellipsis"; test "unit-test a process name longer than the toast line; assert the start is kept and the right end is an ellipsis" -> "unit-test a command line longer than the toast line; assert the start is kept and the right end is an ellipsis"
  - log: 2026-12-17T20:43:44Z @kj edited text "the process line shows the full command line; when it does not fit the toast line, the command line truncates from the right with an ellipsis" -> "the process line is one line and never wraps; when the full command line does not fit the toast line, it truncates from the right with an ellipsis"; test "unit-test a command line longer than the toast line; assert the start is kept and the right end is an ellipsis" -> "unit-test a command line longer than the toast line budget; assert one line with no newline, the start kept and the right end an ellipsis"
  - log: 2026-12-17T23:26:34Z @kj closed: verified
- [x] `ACC-TERM-46-TOAST-PATH` **Toast path line** - MEDIUM; the toast third line shows the cwd without a `Path:` label, in a smaller font via HTML `<span style="font-size: 0.85em">`
  - evidence: jest cull-message.spec.ts: lays out title, bold Process line and unlabelled small span path line; shows a short path unchanged and without a label. Playwright toast test asserts span style font-size 0.85em and pathFontRatio 0.85; make test 31 jest green; review SHIP.
  - overrides: ACC-TERM-43-CULL-MESSAGE
  - test: unit-test the message: line 3 has no label and wraps the cwd in <span style="font-size: 0.85em">; render the toast and see the smaller path
  - test-tags: UNIT
  - mechanism: 2026-12-17T20:35:46Z @kj the path is wrapped in HTML <span style="font-size: 0.85em">, which the notifications extension sanitizer keeps; the CSS keyword small maps to 13px against the 11px toast text and is larger
  - log: 2026-12-17T20:35:46Z @kj added
  - log: 2026-12-17T23:26:34Z @kj closed: verified
- [x] `ACC-TERM-47-PATH-OUTSIDE` **Path outside workspace** - MEDIUM; when the process cwd is outside the workspace, the toast shows the full absolute path
  - evidence: pytest test_cwd_shown_relative_to_server_root outside-root case; test_culled_terminal_names_process_and_cwd asserts /tmp; test_one_pass_records_each_terminals_command_and_cwd asserts /tmp; jest shows a short path unchanged and without a label. make test 31 jest, 142 pytest green; review SHIP.
  - overrides: ACC-TERM-43-CULL-MESSAGE
  - test: unit-test cwd /tmp and /ws-sibling/x under root /ws stay absolute; functional test culls a terminal in /tmp and asserts the absolute cwd in terminal_details and the log
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-12-17T20:35:46Z @kj added
  - log: 2026-12-17T20:57:01Z @kj edited test "unit-test cwd /tmp and /ws-sibling/x under root /ws stay absolute" -> "unit-test cwd /tmp and /ws-sibling/x under root /ws stay absolute; functional test culls a terminal in /tmp and asserts the absolute cwd in terminal_details and the log"; test-tags "UNIT" -> "UNIT, FUNCTIONAL"
  - log: 2026-12-17T23:26:34Z @kj closed: verified
- [x] `ACC-TERM-48-PATH-TRUNCATE` **Path truncates from the left** - MEDIUM; a path too long for the toast line stays on one line without wrapping and truncates from the left with a leading ellipsis so the leaf directory stays visible; the rendered message stays within 140 visible characters, HTML markup not counted
  - evidence: jest cull-message.spec.ts: truncates a long relative path from the left to the measured width, keeping the leaf; same for absolute path; keeps the message at 140 visible chars; extreme title <=140. Playwright checks path one line, <=140 chars; make test 31 jest green; review SHIP.
  - overrides: ACC-TERM-43-CULL-MESSAGE
  - test: unit-test long relative and absolute cwds; assert single line, leading ellipsis, leaf kept, and rendered visible text <= 140 chars
  - test-tags: UNIT
  - mechanism: 2026-12-17T20:43:44Z @kj the toast CSS wraps long text; the culler truncates the path to a visible character budget before sending, keeping the leaf and prefixing an ellipsis; HTML markup tags do not count
  - mechanism: 2026-12-17T20:35:46Z @kj the renderer caps rendered text at 140 visible characters and tags do not count; the path budget is computed from visible text and left-truncated before rendering
  - log: 2026-12-17T20:35:46Z @kj added
  - log: 2026-12-17T20:43:44Z @kj edited text "a path too long for the toast line is truncated from the left with a leading ellipsis so the leaf directory stays visible; the rendered message stays within 140 visible characters, HTML markup not counted" -> "a path too long for the toast line stays on one line without wrapping and truncates from the left with a leading ellipsis so the leaf directory stays visible; the rendered message stays within 140 visible characters, HTML markup not counted"; test "unit-test long relative and absolute cwds; assert leading ellipsis, leaf kept, and rendered visible text <= 140 chars" -> "unit-test long relative and absolute cwds; assert single line, leading ellipsis, leaf kept, and rendered visible text <= 140 chars"
  - log: 2026-12-17T23:26:34Z @kj closed: verified
- [x] `ACC-TERM-49-TOAST-TITLE` **Toast title and idle units** - MEDIUM; the terminal cull toast title is `Terminal <name> culled after <idle> idle`, with minutes below 120, hours from 120 and days from 1440; no live process shows the title alone
  - evidence: jest cull-message.spec.ts: formats idle units as minutes, hours and days (60, 120, 1440, 10080); shows the title alone when there is no process. pytest test_no_live_process_keeps_current_log_and_no_detail. Playwright toast test asserts titles; make test 31 jest, 142 pytest green; review SHIP.
  - overrides: ACC-TERM-43-CULL-MESSAGE
  - test: unit-test title for 60, 120 and 1440 idle minutes and a terminal with no live process; assert title alone
  - test-tags: UNIT
  - log: 2026-12-17T20:35:46Z @kj added
  - log: 2026-12-17T23:26:34Z @kj closed: verified
- [x] `ACC-TERM-50-PATH-ROOT` **Path relative to notebook root** - MEDIUM; when the process cwd is inside the workspace, the toast shows it relative to the notebook root (`ServerApp.root_dir`, symlinks resolved), e.g. `private/ai-assistants/rizz-assistant`, and `.` at the root
  - evidence: pytest test_cwd_shown_relative_to_server_root under-root and root-itself cases; test_cwd_relative_to_symlinked_server_root; test_culled_terminal_cwd_relative_to_server_root; test_culled_terminal_in_server_root_shows_dot_cwd. make test 142 pytest green; review SHIP.
  - overrides: ACC-TERM-43-CULL-MESSAGE
  - related: DEF-TERM-30-CWD-ROOT - the defect that made the cwd root-relative
  - test: unit-test cwd /ws/private/ai-assistants/rizz-assistant under root /ws gives private/ai-assistants/rizz-assistant; root gives .; functional tests cull a terminal from a root subfolder and from the root itself and assert the relative cwd and .
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-12-17T20:35:54Z @kj added
  - log: 2026-12-17T20:57:01Z @kj edited test "unit-test cwd /ws/private/ai-assistants/rizz-assistant under root /ws gives private/ai-assistants/rizz-assistant; root gives .; functional run from a folder under root" -> "unit-test cwd /ws/private/ai-assistants/rizz-assistant under root /ws gives private/ai-assistants/rizz-assistant; root gives .; functional tests cull a terminal from a root subfolder and from the root itself and assert the relative cwd and ."
  - log: 2026-12-17T23:26:34Z @kj closed: verified
- [x] `ACC-TERM-51-CULL-LOG` **Cull log line** - MEDIUM; the server log line is `[Culler] CULLING TERMINAL <name> - <process>, <cwd> - idle <n.n> min`, with <process> the command line as executed, all arguments included, of the foreground process group leader, and <cwd> under the same root-relative or absolute rule
  - evidence: pytest test_cull_result_terminal_details_names_process_and_cwd and test_culled_terminal_control_characters_stay_on_one_log_line; test_culled_terminal_shows_full_command_line_with_arguments, test_one_pass_records_each_terminals_command_and_cwd, test_culled_terminal_cwd_relative_to_server_root, test_culled_terminal_in_server_root_shows_dot_cwd. make test 142 pytest green; review SHIP.
  - overrides: ACC-TERM-43-CULL-MESSAGE
  - test: functional tests cull terminals running commands with arguments from a root subfolder, the root itself and /tmp; assert the CULLING TERMINAL line carries the full command line and the relative or absolute cwd
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-12-17T20:35:54Z @kj added
  - log: 2026-12-17T20:42:30Z @kj edited text "the server log line is `[Culler] CULLING TERMINAL <name> - <process>, <cwd> - idle <n.n> min`, naming the foreground process group leader and the cwd under the same root-relative or absolute rule" -> "the server log line is `[Culler] CULLING TERMINAL <name> - <process>, <cwd> - idle <n.n> min`, with <process> the command line as executed, all arguments included, of the foreground process group leader, and <cwd> under the same root-relative or absolute rule"; test "functional test culls a terminal running claude from a folder; assert CULLING TERMINAL line and cwd; outside root stays absolute" -> "functional test culls a terminal running a command with arguments; assert CULLING TERMINAL line carries the full command line and cwd; outside root stays absolute"
  - log: 2026-12-17T20:57:01Z @kj edited test "functional test culls a terminal running a command with arguments; assert CULLING TERMINAL line carries the full command line and cwd; outside root stays absolute" -> "functional tests cull terminals running commands with arguments from a root subfolder, the root itself and /tmp; assert the CULLING TERMINAL line carries the full command line and the relative or absolute cwd"
  - log: 2026-12-17T23:26:34Z @kj closed: verified
- [x] `ACC-TERM-61-TOAST-FIT` **Toast detail lines fit on one line with loaded fonts** - MEDIUM; the terminal cull toast Process and path detail lines stay on one line in the real notifications renderer on supported JupyterLab 4.x and CI fonts; rendered-width measurement matches the DOM, with the conservative fallback kept
  - evidence: make test 32 jest, 145 pytest; lint and build:prod green; Playwright toast test 4/4 on JupyterLab 4.6.7 and 4.7.0; 4.7.0 CI-font repro failed before fix and passed after; review SHIP round 1
  - test: ui-tests playwright test "terminal cull toasts fit their detail lines through the notifications renderer"; jest src/__tests__/cull-message.spec.ts loads the toast fonts for the detail text before fitting
  - test-tags: FUNCTIONAL, UNIT
  - mechanism: 2026-12-18T09:46:46Z @kj await document.fonts.load for the normal, bold and 0.85em font specs with the detail text before browserToastMetrics fits the lines; fallbackToastMetrics stays unchanged
  - log: 2026-12-18T09:46:46Z @kj added
  - log: 2026-12-18T09:46:48Z @kj closed: verified

## Workspace culling `WSPACE`

which workspaces are cull-eligible, where they are read from, and the cascade into their terminals

- [-] `ACC-WSPACE-15` **Auto workspaces only** - CRITICAL; only ids starting `auto-` are cull-eligible; a named workspace is never deleted
  - related: ACC-WSPACE-35 - the criterion that replaces it
  - test: list one auto-0 and one named workspace past the timeout, assert only auto-0 is deleted
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
  - log: 2026-09-24T13:23:08Z @kj rejected: requirement changed 2026-09-24: named workspaces are culled too (DEF-WSPACE-23); replaced by the named-workspace criterion below
  - log: 2026-09-24T13:23:32Z @kj reopened: reopened to retire the evidence of the auto-only rule before rejecting; evidence retired: tests/test_culler.py::TestCullWorkspaces::test_cull_auto_only and test_named_workspace_preserved
  - log: 2026-09-24T13:23:35Z @kj rejected: requirement changed 2026-09-24: named workspaces are culled too (DEF-WSPACE-23); replaced by ACC-WSPACE-35
- [x] `ACC-WSPACE-16` **Default layout never culled** - CRITICAL; the default workspace is never deleted, with or without a leading slash
  - evidence: tests/test_culler.py::TestCullWorkspaces::test_default_never_culled
  - test: list `default` and `/default` past the timeout, assert delete is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
- [x] `ACC-WSPACE-17` **Idle threshold honoured** - HIGH; a workspace younger than `workspaceCullIdleTimeout` is kept
  - evidence: tests/test_culler.py::TestCullWorkspaces::test_recent_workspace_not_culled (a recent auto-0 and a recent named workspace are both kept)
  - test: list a recently used auto-0, assert delete is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
  - log: 2026-09-24T13:23:08Z @kj amended text "an `auto-*` workspace younger than `workspaceCullIdleTimeout` is kept" -> "a workspace younger than `workspaceCullIdleTimeout` is kept"
  - log: 2026-09-24T14:22:46Z @kj edited evidence "tests/test_culler.py::TestCullWorkspaces::test_recent_auto_not_culled" -> "tests/test_culler.py::TestCullWorkspaces::test_recent_workspace_not_culled (a recent auto-0 and a recent named workspace are both kept)"
- [x] `ACC-WSPACE-18` **Cascade order** - HIGH; workspaces are culled before terminals, so a workspace culled this pass releases its terminals in the same pass
  - evidence: tests/test_culler.py::TestWorkspaceTerminalProtection::test_cascade_workspace_culled_then_terminal
  - test: idle auto-0 referencing terminal 1, assert both go in one call to the culler
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
- [x] `ACC-WSPACE-19` **Cascade blocked by a survivor** - HIGH; a terminal still referenced by a surviving workspace is not released when another workspace holding it is culled
  - evidence: tests/test_culler.py::TestWorkspaceTerminalProtection::test_cascade_blocked_by_surviving_workspace
  - test: two workspaces referencing terminal 1, one idle and one recent, assert the terminal survives
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
- [x] `ACC-WSPACE-20` **Grace survives reference loss** - MEDIUM; a terminal that loses its workspace reference still gets the full disconnect grace before it is eligible
  - evidence: tests/test_culler.py::TestWorkspaceTerminalProtection::test_grace_survives_reference_loss
  - test: reference then drop it, assert no cull on the next pass
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:09Z @kj closed
- [x] `ACC-WSPACE-21` **Workspaces directory comes from the server** - MEDIUM; the culler reads the server's configured workspaces directory, honouring the `workspaces_dir` trait and `JUPYTERLAB_WORKSPACES_DIR`
  - evidence: tests/test_culler.py::TestWorkspacesDirResolution::test_extension_app_trait_wins and test_env_var_honoured_without_trait
  - test: set the trait on a loaded extension app, assert it wins over the config-dir default
  - test-tags: UNIT
  - log: 2026-09-03T15:59:09Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed
- [x] `ACC-WSPACE-35` **Every workspace but default is eligible** - CRITICAL; a named or `auto-*` workspace idle past `workspaceCullIdleTimeout` is deleted; only `default` is exempt
  - evidence: tests/test_culler.py::TestCullWorkspaces::test_named_and_auto_culled_default_kept, test_named_workspace_culled, test_cli_path_culls_named_keeps_default; tests/test_functional.py::test_named_workspaces_culled_default_kept (real server: auto-q and probe deleted, default and a 1-day-old shot kept)
  - related: DEF-WSPACE-23 - the defect this closes
  - test: list one named and one auto-0 workspace past the timeout, assert both are deleted
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-09-24T13:23:08Z @kj added
  - log: 2026-09-24T14:22:46Z @kj closed: verified
- [x] `ACC-WSPACE-41` **Edge: restart before settings arrive** - HIGH; after a server restart no workspace is culled by the periodic pass until a page has POSTed the user's settings; the built-in defaults never delete a workspace
  - evidence: tests/test_culler.py::TestCullWorkspaces::test_workspaces_wait_for_the_users_settings; the functional workspace tests POST settings before the pass; 97 pytest green
  - related: DEF-WSPACE-24 - the defect this closes
  - test: idle named workspace, run a pass before any settings POST, assert it is kept; POST settings, run again, assert it is deleted
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-09-24T14:22:46Z @kj added
  - log: 2026-09-24T14:22:46Z @kj closed: verified

## Kernel culling `KERN`

which kernels the periodic culler may shut down

- [x] `ACC-KERN-22` **Busy kernel protected** - CRITICAL; a kernel whose execution_state is busy is never shut down, however long since its last activity
  - evidence: tests/test_culler.py::TestCullIdleKernel::test_skip_busy_kernel
  - test: kernel busy with last_activity 120 minutes old, assert shutdown_kernel is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:10Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed
- [x] `ACC-KERN-23` **Idle kernel culled** - HIGH; a kernel idle past `kernelCullIdleTimeout` is shut down
  - evidence: tests/test_culler.py::TestCullIdleKernel::test_cull_idle_kernel
  - test: idle kernel 120 minutes old against a 60-minute timeout, assert shutdown_kernel is called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:10Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed
- [x] `ACC-KERN-24` **Recent activity protects** - HIGH; a kernel active inside the timeout is kept
  - evidence: tests/test_culler.py::TestCullIdleKernel::test_skip_active_kernel
  - test: kernel active 5 minutes ago, assert shutdown_kernel is not called
  - test-tags: UNIT
  - log: 2026-09-03T15:59:10Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed

## Settings `CONFIG`

how settings reach the server and which values it accepts

- [x] `ACC-CONFIG-25` **Atomic apply** - HIGH; a settings payload carrying one invalid value changes nothing and answers 400
  - evidence: tests/test_culler.py::TestUpdateSettings::test_bad_type_rejected_without_partial_apply
  - test: post a valid bool with an invalid int, assert the bool did not change and the status is 400
  - test-tags: UNIT
  - log: 2026-09-03T15:59:10Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed
- [x] `ACC-CONFIG-26` **Exact types** - HIGH; a bool where an int is expected, and a numeric string, are both rejected
  - evidence: tests/test_culler.py::TestUpdateSettings::test_bool_rejected_for_int_setting and test_bool_string_rejected
  - test: post a bool and a numeric string as kernelCullIdleTimeout, assert both raise
  - test-tags: UNIT
  - log: 2026-09-03T15:59:10Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed
- [x] `ACC-CONFIG-27` **One minute floor** - MEDIUM; timeouts and the check interval clamp to at least one minute, whatever the payload says
  - evidence: tests/test_culler.py::TestUpdateSettings::test_clamp_timeouts_and_interval
  - test: post 0 and a negative value, assert both read back as 1
  - test-tags: UNIT
  - log: 2026-09-03T15:59:10Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed
- [x] `ACC-CONFIG-28` **Edge: undecodable body** - MEDIUM; a non-object body, invalid UTF-8, or pathologically nested JSON answers 400, never 500
  - evidence: tests/test_routes.py, the non-object, invalid-UTF-8 and deep-nesting cases
  - test: post a bare number, an invalid-UTF-8 body and 200000 open brackets to each POST route, assert 400
  - test-tags: UNIT
  - log: 2026-09-03T15:59:10Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed
- [x] `ACC-CONFIG-29` **Unknown keys ignored** - LOW; a payload key the server does not know is ignored rather than rejected
  - evidence: tests/test_culler.py::TestUpdateSettings::test_unknown_keys_ignored
  - test: post an unknown key alongside a known one, assert the known one applied
  - test-tags: UNIT
  - log: 2026-09-03T15:59:10Z @kj added
  - log: 2026-09-03T15:59:10Z @kj closed
- [x] `ACC-CONFIG-38` **Idle defaults** - HIGH; `terminalCullIdleTimeout` defaults to 60 minutes, `terminalCullMaxIdleTimeout` and `workspaceCullIdleTimeout` to 10080 minutes (7 days), the same in the schema and on a fresh server; all three are editable in Settings
  - evidence: tests/test_culler.py::TestDefaultSettings::test_schema_defaults_match_server_defaults and test_default_terminal_settings; Playwright ui-tests: Settings Editor shows 10080 / 60 / 10080, and a changed maximum reaches the server status route (3 passed)
  - test: read the three defaults from schema/plugin.json and from a new ResourceCuller, assert 60, 10080, 10080
  - test-tags: UNIT, E2E
  - log: 2026-09-24T13:23:20Z @kj added
  - log: 2026-09-24T14:22:47Z @kj edited test-tags "UNIT, FUNCTIONAL" -> "UNIT, E2E"
  - log: 2026-09-24T14:22:47Z @kj closed: verified

## Command line `CLI`

the `culler` command: server resolution, and what it does when it cannot see the truth

- [x] `ACC-CLI-30` **Fail closed on unknown connection status** - HIGH; when the connection endpoint is unavailable, `cull` skips terminals entirely and exits 1
  - evidence: tests/test_cli.py::TestCmdCullFailClosed::test_endpoint_failure_skips_terminal_culling
  - test: connection endpoint returning None, assert no terminate call and exit code 1
  - test-tags: UNIT
  - log: 2026-09-03T15:59:11Z @kj added
  - log: 2026-09-03T15:59:11Z @kj closed
- [x] `ACC-CLI-31` **Connected terminals skipped** - HIGH; `cull` never terminates a terminal the server reports as connected
  - evidence: tests/test_cli.py::TestCmdCullFailClosed::test_connected_terminal_skipped
  - test: connection status True for the idle terminal, assert no terminate call
  - test-tags: UNIT
  - log: 2026-09-03T15:59:11Z @kj added
  - log: 2026-09-03T15:59:11Z @kj closed
- [x] `ACC-CLI-32` **include-connected bypasses the check** - MEDIUM; `--include-connected` culls idle terminals without consulting connection status at all
  - evidence: tests/test_cli.py::TestCmdCullFailClosed::test_include_connected_bypasses_check
  - test: pass the flag, assert the connection endpoint is never queried and the terminal is terminated
  - test-tags: UNIT
  - log: 2026-09-03T15:59:11Z @kj added
  - log: 2026-09-03T15:59:11Z @kj closed
- [x] `ACC-CLI-33` **Workspace endpoint failure is an error** - MEDIUM; an unavailable workspace endpoint is reported on stderr with exit 1, never as nothing to cull
  - evidence: tests/test_cli.py::TestCmdCullFailClosed::test_workspace_endpoint_failure_is_an_error
  - test: workspace culling returning None, assert exit 1 and a stderr line naming workspaces
  - test-tags: UNIT
  - log: 2026-09-03T15:59:11Z @kj added
  - log: 2026-09-03T15:59:11Z @kj closed
- [x] `ACC-CLI-34` **Server resolution order** - MEDIUM; the server is resolved as flag, then `JUPYTER_SERVER_URL`, then auto-detection, with the environment token chain applied in every branch
  - evidence: tests/test_cli.py::TestServerResolution::test_flag_wins, test_env_var_used_when_no_flag and test_flag_url_falls_back_to_env_token
  - test: set the env var with and without the flag, assert the url and token chosen
  - test-tags: UNIT
  - log: 2026-09-03T15:59:11Z @kj added
  - log: 2026-09-03T15:59:11Z @kj closed
- [x] `ACC-CLI-39` **Culled means removed** - HIGH; `culler cull` prints a terminal as culled only when the server removed it from its registry; one still registered after the attempt is printed as failed
  - evidence: tests/test_functional.py::test_cli_reports_defunct_terminal_removed, tests/test_cli.py::TestTerminateReportsRemoval (removed:false and HTTP errors print failed), tests/test_culler.py::TestCullTerminalOnRequest
  - related: DEF-CLI-22 - the defect this closes
  - test: orphan process holding a terminal pty after its shell exits, run cull, assert the terminal is gone and printed culled; a terminal that stays is printed failed
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-09-24T13:23:20Z @kj added
  - log: 2026-09-24T14:22:47Z @kj closed: verified
- [x] `ACC-CLI-40` **Protected label from the server** - MEDIUM; `culler list` marks a workspace protected exactly when the server's cull rule exempts it, so only `default` is marked
  - evidence: tests/test_cli.py::TestListProtectedLabel::test_only_server_protected_workspaces_marked, tests/test_culler.py::TestCullWorkspaces::test_listing_marks_only_default_protected
  - test: list default, one named and one auto workspace, assert only default is marked protected
  - test-tags: UNIT
  - log: 2026-09-24T13:23:20Z @kj added
  - log: 2026-09-24T14:22:47Z @kj closed: verified

## Logs `LOGS`

what the server log shows about culling

- log: 2026-11-13T07:02:33Z @kj category created

- [x] `ACC-LOGS-42-SERVER-LOG` **Culling lines in the server log** - MEDIUM; at `--log-level=INFO` every `[Culler]` line of culler.py is printed by the server's own log handlers
  - evidence: test_culler_log_lines_reach_the_server_log passes; real server at --log-level=INFO prints '[Culler] Started with check interval'
  - test: pytest -k test_culler_log_lines_reach_the_server_log
  - test-tags: INTEGRATION
  - mechanism: 2026-11-13T07:02:33Z @kj the package logger's parent is server_app.log, set when the server extension loads
  - log: 2026-11-13T07:02:33Z @kj added
  - log: 2026-11-13T07:02:39Z @kj closed

## Extension identity `NAME`

the extension name across modules, packaging, API, CLI, agent skill and documentation

- log: 2026-12-17T20:56:55Z @kj category created

- [x] `ACC-NAME-52-MODULE` **Python module renamed** - HIGH; the Python package directory and module are `jupyterlab_resource_culler_extension` and the distribution name in pyproject is `jupyterlab_resource_culler_extension`; imports, server config, build paths and tests use the new name
  - evidence: python -c import jupyterlab_resource_culler_extension succeeds; pyproject name jupyterlab_resource_culler_extension; jupyter-config/server-config/jupyterlab_resource_culler_extension.json; pytest collects and passes jupyterlab_resource_culler_extension/tests: 142 passed, 10 functional; test_agent_skill passes; make test green; review SHIP.
  - test: python -c 'import jupyterlab_resource_culler_extension' succeeds; pytest collects and passes the renamed test package
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-12-17T20:56:55Z @kj added
  - log: 2026-12-17T23:26:35Z @kj closed: verified
- [x] `ACC-NAME-53-LABEXTENSION` **Labextension and plugin id renamed** - HIGH; the npm labextension name is `@stellarshenson/jupyterlab-resource-culler-extension`, the plugin and settings id is `@stellarshenson/jupyterlab-resource-culler-extension:plugin`, and the wheel installs the labextension under that scoped folder
  - evidence: jest spec describe @stellarshenson/jupyterlab-resource-culler-extension; Playwright activation console message and settings id; ui-tests/jupyter_server_test_config.py copies @stellarshenson/jupyterlab-resource-culler-extension; pyproject shared-data installs share/jupyter/labextensions/@stellarshenson/jupyterlab-resource-culler-extension; build:prod and Playwright 4/4 green; review SHIP.
  - test: jest spec names the new plugin id; ui-tests config copies `@stellarshenson/jupyterlab-resource-culler-extension`; grep the scoped name in package.json, pyproject.toml and src/index.ts
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-12-17T20:56:56Z @kj added
  - log: 2026-12-17T23:26:35Z @kj closed: verified
- [x] `ACC-NAME-54-API-CLI` **API namespace and CLI renamed** - HIGH; the server API namespace is `jupyterlab-resource-culler-extension` in routes, frontend requests, CLI and tests; the CLI command is `jupyterlab_resource_culler` and the shipped agent skill is `.agents/skills/jupyterlab-resource-culler-extension/SKILL.md`
  - evidence: test_routes.py NAMESPACE jupyterlab-resource-culler-extension; test_cli.py imports jupyterlab_resource_culler_extension and checks jupyterlab_resource_culler help examples; test_agent_skill.py passes; Playwright status route /jupyterlab-resource-culler-extension/status; make test 142 pytest green; review SHIP.
  - test: test_routes and test_cli pass against the new namespace and command name; test_agent_skill passes with the renamed skill path and content
  - test-tags: UNIT, FUNCTIONAL
  - log: 2026-12-17T20:56:56Z @kj added
  - log: 2026-12-17T23:26:35Z @kj closed: verified
- [x] `ACC-NAME-55-DOCS` **Documentation uses the new name** - MEDIUM; README, CONTRIBUTING, RELEASE, CHANGELOG, the docs article, install.json, package metadata, repository URLs and `.claude/CLAUDE.md` name the extension `jupyterlab_resource_culler_extension` and `Resource Culler`; the journal keeps its old entries
  - evidence: Reviewed README.md, CONTRIBUTING.md, RELEASE.md, CHANGELOG.md, docs/article_jupyterlab-resource-culler.md, install.json, package.json, pyproject.toml, .copier-answers.yml, .agents/skills/jupyterlab-resource-culler-extension/SKILL.md and .claude/CLAUDE.md: new name, Resource Culler and repository URLs; journal old entries kept; review SHIP.
  - test: read the changed docs and grep for the old name outside the journal
  - test-tags: MANUAL
  - log: 2026-12-17T20:56:56Z @kj added
  - log: 2026-12-17T23:26:35Z @kj closed: verified
- [x] `ACC-NAME-56-OLD-NAME` **No old name outside the journal** - MEDIUM; the old name and its dashed and spaced forms appear nowhere in tracked files outside `.agents/JOURNAL.md` and the historical defect tracker
  - evidence: git grep -i 'kernel[-_ ]terminal[-_ ]workspace[-_ ]culler' -- . ':!.agents/JOURNAL.md' ':!docs/defects.md' printed nothing (exit 1); no old name in tracked files outside the two excluded files; review SHIP.
  - test: git grep -i 'kernel[-_ ]terminal[-_ ]workspace[-_ ]culler' -- . ':!.agents/JOURNAL.md' ':!docs/defects.md' prints nothing
  - test-tags: MANUAL
  - log: 2026-12-17T20:57:01Z @kj added
  - log: 2026-12-17T20:58:09Z @kj edited text "the old name and its dashed and spaced forms appear nowhere in tracked files outside `.agents/JOURNAL.md`" -> "the old name and its dashed and spaced forms appear nowhere in tracked files outside `.agents/JOURNAL.md` and the historical defect tracker"; test "git grep -i 'kernel[-_ ]terminal[-_ ]workspace[-_ ]culler' -- . ':!.agents/JOURNAL.md' prints nothing" -> "git grep -i 'kernel[-_ ]terminal[-_ ]workspace[-_ ]culler' -- . ':!.agents/JOURNAL.md' ':!docs/defects.md' prints nothing"
  - log: 2026-12-17T23:26:35Z @kj closed: verified
- [x] `ACC-NAME-58-REPO` **GitHub repository renamed** - HIGH; the GitHub repository is stellarshenson/jupyterlab_resource_culler_extension, the extension origin remote uses the new URL, and workspace .gitmodules and private/jupyterlab/README.md use the new name and URL
  - evidence: GitHub API answers stellarshenson/jupyterlab_resource_culler_extension; origin URL updated; workspace .gitmodules and private/jupyterlab/README.md name the new repo; old URL absent there
  - test: GitHub API lookup answers new name; git remote get-url origin; grep .gitmodules and ../README.md; no old repo URL outside journal and defect history
  - test-tags: MANUAL
  - log: 2026-12-18T08:16:21Z @kj added
  - log: 2026-12-18T08:22:22Z @kj closed: verified
- [x] `ACC-NAME-59-WORKSPACE` **Workspace submodule path and summary updated** - HIGH; workspace submodule lives at private/jupyterlab/jupyterlab_resource_culler_extension, .gitmodules and local submodule config name the new path and URL, the workspace summary links the new repository, and the gitlink records the released commit
  - evidence: workspace commit 3e96f01 moves submodule to private/jupyterlab/jupyterlab_resource_culler_extension at f0dad95; .gitmodules and README updated; git submodule status names new path; old path absent
  - test: git -C /home/lab/workspace submodule status private/jupyterlab/jupyterlab_resource_culler_extension; new path exists, old path absent; workspace status on .gitmodules and private/jupyterlab/README.md
  - test-tags: MANUAL
  - log: 2026-12-18T08:16:21Z @kj added
  - log: 2026-12-18T08:22:22Z @kj closed: verified
- [x] `ACC-NAME-60-METAPACKAGE` **Metapackage uses and releases the renamed extension** - HIGH; stellars_jupyterlab_extensions depends on jupyterlab_resource_culler_extension, README and .claude/CLAUDE.md list the new name, CHANGELOG records the change, and 1.1.24 is published to PyPI and pushed
  - evidence: pyproject dependency, README and .claude/CLAUDE.md use jupyterlab_resource_culler_extension; changelog 1.1.24; pytest 10 passed; make publish uploaded stellars_jupyterlab_extensions 1.1.24 to PyPI; commit 03123f7 pushed
  - test: pytest in stellars_jupyterlab_extensions; grep the pyproject dependency and README link; twine output for 1.1.24; git log -1
  - test-tags: MANUAL
  - log: 2026-12-18T08:16:21Z @kj added
  - log: 2026-12-18T08:22:22Z @kj closed: verified

## Shipped agent skill `SKILL`

The CLI agent skill shipped with the extension

- log: 2026-12-18T08:16:20Z @kj category created

- [x] `ACC-SKILL-57-TERSE` **Agent skill is terse and points at --help** - HIGH; .agents/skills/jupyterlab-resource-culler-extension/SKILL.md has name jupyterlab-resource-culler-extension, is under 30 lines, points at jupyterlab_resource_culler --help and <command> --help first, and lists only rules --help cannot enforce; no command reference, flag list or error table
  - evidence: test_agent_skill.py 6 passed: frontmatter name jupyterlab-resource-culler-extension, 15 lines under 20 bound, points at jupyterlab_resource_culler --help and <command> --help, description names the CLI; wheel shared-data mapping unchanged; independent verifier PASS
  - test: pytest test_agent_skill.py checks frontmatter name, line count, --help pointer and wheel shared-data; read the skill against the jupyterlab-extension cli-agent-skill recipe
  - test-tags: UNIT
  - log: 2026-12-18T08:16:20Z @kj added
  - log: 2026-12-18T08:18:44Z @kj closed: verified

