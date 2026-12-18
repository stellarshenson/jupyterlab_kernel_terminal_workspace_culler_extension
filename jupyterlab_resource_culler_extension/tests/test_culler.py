"""Unit tests for the resource culler."""

import json
import logging
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from jupyterlab_resource_culler_extension.culler import ResourceCuller


@pytest.fixture
def mock_server_app():
    """Create a mock server app with kernel and terminal managers."""
    app = MagicMock()
    app.root_dir = "/srv/jupyter"  # ServerApp.root_dir is a str

    # Mock kernel manager
    app.kernel_manager = MagicMock()
    app.kernel_manager.list_kernel_ids.return_value = []
    app.kernel_manager.get_kernel.return_value = None
    app.kernel_manager.shutdown_kernel = AsyncMock()

    # Mock terminal manager
    app.terminal_manager = MagicMock()
    app.terminal_manager.list.return_value = []
    app.terminal_manager.terminals = {}  # real dict: name -> PtyWithClients
    app.terminal_manager.terminate = AsyncMock()

    return app


@pytest.fixture
def culler(mock_server_app):
    """Create a ResourceCuller with a mocked server app and workspace manager.

    The workspace manager is pre-mocked (no workspaces) so the property never
    resolves the real workspaces directory of the machine running the tests.
    """
    c = ResourceCuller(mock_server_app)
    ws_mgr = MagicMock()
    ws_mgr.list_workspaces.return_value = []
    c._workspace_manager = ws_mgr
    return c


class TestDefaultSettings:
    """Test default settings initialization."""

    def test_default_kernel_settings(self, culler):
        settings = culler.get_settings()
        assert settings["kernelCullEnabled"] is True
        assert settings["kernelCullIdleTimeout"] == 60  # 1 hour

    def test_default_terminal_settings(self, culler):
        settings = culler.get_settings()
        assert settings["terminalCullEnabled"] is True
        assert settings["terminalCullIdleTimeout"] == 60  # 1 hour
        assert settings["terminalCullMaxIdleTimeout"] == 10080  # 7 days
        assert settings["terminalCullDisconnectedOnly"] is True

    def test_default_workspace_settings(self, culler):
        settings = culler.get_settings()
        assert settings["workspaceCullEnabled"] is True
        assert settings["workspaceCullIdleTimeout"] == 10080  # 7 days

    def test_default_check_interval(self, culler):
        settings = culler.get_settings()
        assert settings["cullCheckInterval"] == 5

    def test_schema_defaults_match_server_defaults(self, culler):
        """A default lives in the schema and on the server; they must not drift."""
        schema_path = Path(__file__).parents[2] / "schema" / "plugin.json"
        properties = json.loads(schema_path.read_text())["properties"]

        for key, value in culler.get_settings().items():
            assert properties[key]["default"] == value, key


class TestUpdateSettings:
    """Test settings update functionality."""

    def test_update_kernel_settings(self, culler):
        culler.update_settings({"kernelCullEnabled": False, "kernelCullIdleTimeout": 120})
        settings = culler.get_settings()
        assert settings["kernelCullEnabled"] is False
        assert settings["kernelCullIdleTimeout"] == 120

    def test_update_terminal_settings(self, culler):
        culler.update_settings({
            "terminalCullEnabled": False,
            "terminalCullIdleTimeout": 45,
            "terminalCullMaxIdleTimeout": 1440,
        })
        settings = culler.get_settings()
        assert settings["terminalCullEnabled"] is False
        assert settings["terminalCullIdleTimeout"] == 45
        assert settings["terminalCullMaxIdleTimeout"] == 1440

    def test_update_workspace_settings(self, culler):
        culler.update_settings({"workspaceCullEnabled": False, "workspaceCullIdleTimeout": 1440})
        settings = culler.get_settings()
        assert settings["workspaceCullEnabled"] is False
        assert settings["workspaceCullIdleTimeout"] == 1440

    def test_partial_update(self, culler):
        culler.update_settings({"kernelCullEnabled": False})
        settings = culler.get_settings()
        assert settings["kernelCullEnabled"] is False
        # Other settings remain at defaults
        assert settings["terminalCullEnabled"] is True
        assert settings["workspaceCullEnabled"] is True

    def test_clamp_timeouts_and_interval(self, culler):
        """DEF-5: server-side clamp - zero/negative values floor to 1."""
        culler.update_settings({
            "kernelCullIdleTimeout": 0,
            "terminalCullIdleTimeout": -5,
            "terminalCullMaxIdleTimeout": 0,
            "workspaceCullIdleTimeout": 0,
            "cullCheckInterval": 0,
        })
        settings = culler.get_settings()
        assert settings["kernelCullIdleTimeout"] == 1
        assert settings["terminalCullIdleTimeout"] == 1
        assert settings["terminalCullMaxIdleTimeout"] == 1
        assert settings["workspaceCullIdleTimeout"] == 1
        assert settings["cullCheckInterval"] == 1

    def test_bad_type_rejected_without_partial_apply(self, culler):
        """DEF-14: a payload with one bad value must change nothing at all."""
        with pytest.raises(ValueError):
            culler.update_settings({
                "kernelCullEnabled": False,
                "kernelCullIdleTimeout": "abc",
            })
        settings = culler.get_settings()
        assert settings["kernelCullEnabled"] is True  # untouched
        assert settings["kernelCullIdleTimeout"] == 60

    def test_bool_string_rejected(self, culler):
        with pytest.raises(ValueError):
            culler.update_settings({"terminalCullEnabled": "false"})
        assert culler.get_settings()["terminalCullEnabled"] is True

    def test_bool_rejected_for_int_setting(self, culler):
        with pytest.raises(ValueError):
            culler.update_settings({"cullCheckInterval": True})
        assert culler.get_settings()["cullCheckInterval"] == 5

    def test_unknown_keys_ignored(self, culler):
        culler.update_settings({"showNotifications": True, "bogus": 1})
        assert culler.get_settings()["kernelCullEnabled"] is True


class TestCullIdleKernel:
    """Test kernel culling functionality."""

    @pytest.mark.asyncio
    async def test_cull_idle_kernel(self, culler, mock_server_app):
        kernel_id = "test-kernel-123"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)

        mock_kernel = MagicMock()
        mock_kernel.execution_state = "idle"
        mock_kernel.last_activity = idle_time

        mock_server_app.kernel_manager.list_kernel_ids.return_value = [kernel_id]
        mock_server_app.kernel_manager.get_kernel.return_value = mock_kernel

        culled = await culler._cull_kernels()

        assert kernel_id in culled
        mock_server_app.kernel_manager.shutdown_kernel.assert_called_once_with(kernel_id)

    @pytest.mark.asyncio
    async def test_skip_busy_kernel(self, culler, mock_server_app):
        kernel_id = "busy-kernel-123"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)

        mock_kernel = MagicMock()
        mock_kernel.execution_state = "busy"
        mock_kernel.last_activity = idle_time

        mock_server_app.kernel_manager.list_kernel_ids.return_value = [kernel_id]
        mock_server_app.kernel_manager.get_kernel.return_value = mock_kernel

        culled = await culler._cull_kernels()

        assert kernel_id not in culled
        mock_server_app.kernel_manager.shutdown_kernel.assert_not_called()

    @pytest.mark.asyncio
    async def test_skip_active_kernel(self, culler, mock_server_app):
        kernel_id = "active-kernel-123"
        recent_time = datetime.now(timezone.utc) - timedelta(minutes=5)

        mock_kernel = MagicMock()
        mock_kernel.execution_state = "idle"
        mock_kernel.last_activity = recent_time

        mock_server_app.kernel_manager.list_kernel_ids.return_value = [kernel_id]
        mock_server_app.kernel_manager.get_kernel.return_value = mock_kernel

        culled = await culler._cull_kernels()

        assert kernel_id not in culled
        mock_server_app.kernel_manager.shutdown_kernel.assert_not_called()


class TestCullIdleTerminal:
    """Test terminal culling functionality."""

    @pytest.mark.asyncio
    async def test_cull_idle_terminal(self, culler, mock_server_app):
        terminal_name = "terminal-1"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]

        culled = await culler._cull_terminals()

        assert terminal_name in culled
        mock_server_app.terminal_manager.terminate.assert_called_once_with(
            terminal_name, force=True
        )

    @pytest.mark.asyncio
    async def test_skip_active_terminal(self, culler, mock_server_app):
        terminal_name = "terminal-1"
        recent_time = datetime.now(timezone.utc) - timedelta(minutes=5)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": recent_time}
        ]

        culled = await culler._cull_terminals()

        assert terminal_name not in culled
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_cull_terminal_with_iso_string(self, culler, mock_server_app):
        terminal_name = "terminal-1"
        idle_time = (datetime.now(timezone.utc) - timedelta(minutes=120)).isoformat()

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]

        culled = await culler._cull_terminals()

        assert terminal_name in culled

    @pytest.mark.asyncio
    async def test_connected_terminal_not_culled(self, culler, mock_server_app):
        """DEF-1: an idle terminal reported open by a client is protected."""
        terminal_name = "terminal-1"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]
        culler.set_active_terminals([terminal_name], client_id="A")

        culled = await culler._cull_terminals()

        assert terminal_name not in culled
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_disconnected_only_off_culls_connected(self, culler, mock_server_app):
        """With disconnected-only disabled, an idle terminal is culled regardless of tab."""
        terminal_name = "terminal-1"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]
        culler.set_active_terminals([terminal_name], client_id="A")
        culler.update_settings({"terminalCullDisconnectedOnly": False})

        culled = await culler._cull_terminals()

        assert terminal_name in culled


def _pty_with_clients(n_clients: int, alive: bool = False) -> MagicMock:
    """Fake terminado PtyWithClients carrying n attached websocket clients.

    ``alive`` is the shell's state as ``ptyproc.isalive()`` reports it. It
    defaults to False because that is what a terminal looks like once the cull
    has terminated it, and the culler reads it to decide whether an entry still
    in the registry is defunct (DEF-TERM-21).
    """
    pty = MagicMock()
    pty.clients = [MagicMock() for _ in range(n_clients)]
    pty.ptyproc.isalive.return_value = alive
    return pty


class TestTerminalCullMessage:
    """ACC-TERM-43..51: the cull message names the terminal, the foreground
    command line and its cwd; a terminal with no live process shows the title
    alone."""

    @pytest.mark.asyncio
    async def test_cull_result_terminal_details_names_process_and_cwd(
        self, culler, mock_server_app, monkeypatch, caplog
    ):
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "3", "last_activity": idle_time}
        ]
        monkeypatch.setattr(
            culler,
            "_terminal_process_info",
            lambda mgr, name: ("claude --resume", "/home/lab/ws/graphs"),
        )

        with caplog.at_level(logging.INFO):
            await culler._cull_idle_resources()

        result = culler.get_last_cull_result()
        assert result["terminal_details"] == [
            {
                "name": "3",
                "idle_minutes": 120.0,
                "process": "claude --resume",
                "cwd": "/home/lab/ws/graphs",
            }
        ]
        assert (
            "[Culler] CULLING TERMINAL 3 - claude --resume, /home/lab/ws/graphs - "
            "idle 120.0 min"
        ) in caplog.text

    @pytest.mark.asyncio
    async def test_no_live_process_keeps_current_log_and_no_detail(
        self, culler, mock_server_app, monkeypatch, caplog
    ):
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "3", "last_activity": idle_time}
        ]
        monkeypatch.setattr(
            culler, "_terminal_process_info", lambda mgr, name: (None, None)
        )

        with caplog.at_level(logging.INFO):
            await culler._cull_idle_resources()

        assert (
            "[Culler] CULLING TERMINAL 3 - idle 120.0 minutes (threshold: 60)"
        ) in caplog.text
        # the entry still carries the title data; process and cwd stay null so
        # the toast shows the title alone
        assert culler.get_last_cull_result()["terminal_details"] == [
            {"name": "3", "idle_minutes": 120.0, "process": None, "cwd": None}
        ]

    def test_terminal_process_info_guards(self, culler, mock_server_app, monkeypatch):
        """A mock pty, a closed pty fd, a non-tty fd and a pty without a
        foreground group all degrade to no detail instead of raising."""
        mock_server_app.terminal_manager.terminals = {"1": _pty_with_clients(0)}

        # ptyproc.fd is a MagicMock, not an int
        assert culler._terminal_process_info(
            mock_server_app.terminal_manager, "1"
        ) == (None, None)

        # a closed pty reports fd -1
        mock_server_app.terminal_manager.terminals["1"].ptyproc.fd = -1
        assert culler._terminal_process_info(
            mock_server_app.terminal_manager, "1"
        ) == (None, None)

        mock_server_app.terminal_manager.terminals["1"].ptyproc.fd = 7
        monkeypatch.setattr(
            os, "tcgetpgrp", MagicMock(side_effect=OSError("not a tty"))
        )
        assert culler._terminal_process_info(
            mock_server_app.terminal_manager, "1"
        ) == (None, None)

        for pgid in (0, -1):
            monkeypatch.setattr(os, "tcgetpgrp", MagicMock(return_value=pgid))
            assert culler._terminal_process_info(
                mock_server_app.terminal_manager, "1"
            ) == (None, None)

    @staticmethod
    def _mock_proc_files(monkeypatch, pgid, cmdline, comm):
        """Patch the two /proc reads for ``pgid``.

        ``cmdline`` is the bytes returned by read_bytes (or an exception to
        raise); ``comm`` is the str returned by read_text (or an exception).
        """

        def read_bytes(path):
            assert str(path) == f"/proc/{pgid}/cmdline", path
            if isinstance(cmdline, BaseException):
                raise cmdline
            return cmdline

        def read_text(path, *args, **kwargs):
            assert str(path) == f"/proc/{pgid}/comm", path
            if isinstance(comm, BaseException):
                raise comm
            return comm

        monkeypatch.setattr(Path, "read_bytes", read_bytes)
        monkeypatch.setattr(Path, "read_text", read_text)

    @staticmethod
    def _foreground_info(
        culler, mock_server_app, monkeypatch, cmdline, comm, cwd=None
    ):
        """The real _terminal_process_info for a pty whose foreground process
        reads ``cmdline`` and ``comm`` and runs in ``cwd`` (``None``: unknown)."""
        mock_server_app.terminal_manager.terminals = {"1": _pty_with_clients(0)}
        mock_server_app.terminal_manager.terminals["1"].ptyproc.fd = 7
        monkeypatch.setattr(os, "tcgetpgrp", MagicMock(return_value=42))
        TestTerminalCullMessage._mock_proc_files(monkeypatch, 42, cmdline, comm)
        readlink = os.readlink  # os.path.realpath may call it for the root

        def fake_readlink(path):
            if path == "/proc/42/cwd":
                if cwd is None:
                    raise OSError("no cwd")
                return cwd
            return readlink(path)

        monkeypatch.setattr(os, "readlink", fake_readlink)
        return culler._terminal_process_info(mock_server_app.terminal_manager, "1")

    def test_cmdline_arguments_joined_with_spaces(
        self, culler, mock_server_app, monkeypatch
    ):
        assert self._foreground_info(
            culler,
            mock_server_app,
            monkeypatch,
            b"python\0-m\0pip\0install\0",
            "python\n",
        ) == ("python -m pip install", None)

    @pytest.mark.parametrize(
        "control",
        ["\n", "\r", "\x1b", "\t"],
        ids=["newline", "cr", "esc", "tab"],
    )
    def test_control_characters_in_cmdline_arguments_become_spaces(
        self, culler, mock_server_app, monkeypatch, control
    ):
        """Control characters in argv become spaces at the origin so the log
        line, cull result and toast agree."""
        assert self._foreground_info(
            culler,
            mock_server_app,
            monkeypatch,
            f"python\0-c\0pass{control}arg\0".encode(),
            "python\n",
        ) == ("python -c pass arg", None)

    def test_control_characters_in_comm_become_spaces(
        self, culler, mock_server_app, monkeypatch
    ):
        assert self._foreground_info(
            culler, mock_server_app, monkeypatch, b"", "my\ncmd\n"
        ) == ("my cmd", None)

    def test_cmdline_with_trailing_nul_has_no_empty_argument(
        self, culler, mock_server_app, monkeypatch
    ):
        assert self._foreground_info(
            culler,
            mock_server_app,
            monkeypatch,
            b"tail\0-f\0/dev/null\0",
            "tail\n",
        ) == ("tail -f /dev/null", None)

    def test_empty_cmdline_falls_back_to_comm(
        self, culler, mock_server_app, monkeypatch
    ):
        for cmdline in (b"", b"\0\0"):
            assert self._foreground_info(
                culler, mock_server_app, monkeypatch, cmdline, "claude\n"
            ) == ("claude", None)

    def test_cmdline_does_not_need_comm(
        self, culler, mock_server_app, monkeypatch
    ):
        assert self._foreground_info(
            culler,
            mock_server_app,
            monkeypatch,
            b"claude\0--resume\0",
            OSError("comm should not be read"),
        ) == ("claude --resume", None)

    @pytest.mark.parametrize(
        "cmdline",
        [
            b"\xff\xfe\0",
            OSError("unreadable cmdline"),
        ],
        ids=["undecodable", "oserror"],
    )
    def test_bad_cmdline_falls_back_to_comm(
        self, culler, mock_server_app, monkeypatch, cmdline
    ):
        assert self._foreground_info(
            culler, mock_server_app, monkeypatch, cmdline, "fallback\n"
        ) == ("fallback", None)

    @pytest.mark.parametrize(
        "cmdline, comm",
        [
            (b"", OSError("unreadable comm")),
            (
                b"\xff\xfe\0",
                UnicodeDecodeError("utf-8", b"\xff", 0, 1, "invalid start byte"),
            ),
            (b"", " \n"),
        ],
        ids=["comm-oserror", "comm-undecodable", "comm-empty"],
    )
    def test_comm_failure_returns_no_process(
        self, culler, mock_server_app, monkeypatch, cmdline, comm
    ):
        assert self._foreground_info(
            culler, mock_server_app, monkeypatch, cmdline, comm
        ) == (None, None)

    @staticmethod
    def _process_info_in(culler, mock_server_app, monkeypatch, cwd):
        """The real _terminal_process_info for a pty whose foreground process
        is ``claude`` running in ``cwd``."""
        return TestTerminalCullMessage._foreground_info(
            culler, mock_server_app, monkeypatch, b"claude\0", "claude\n", cwd=cwd
        )

    @pytest.mark.parametrize(
        "cwd, shown",
        [
            ("{root}/private/jupyterlab/x", "private/jupyterlab/x"),
            ("{root}", "."),
            ("{root}-sibling/x", "{root}-sibling/x"),
        ],
        ids=["under-root", "root-itself", "outside-root"],
    )
    def test_cwd_shown_relative_to_server_root(
        self, culler, mock_server_app, monkeypatch, tmp_path, cwd, shown
    ):
        """DEF-TERM-30: the cwd inside the server root folder is relative to it,
        "." at the root, and absolute outside it."""
        root = tmp_path.resolve() / "root"
        root.mkdir()
        mock_server_app.root_dir = str(root)
        assert self._process_info_in(
            culler, mock_server_app, monkeypatch, cwd.format(root=root)
        ) == ("claude", shown.format(root=root))

    @pytest.mark.parametrize(
        "cwd, shown",
        [
            ("{root}/dir\nname", "dir name"),
            ("{root}/dir\rname", "dir name"),
            ("{root}/dir\x1bname", "dir name"),
            ("{root}/dir\tname", "dir name"),
            ("/tmp/dir\nname", "/tmp/dir name"),
        ],
        ids=["newline", "cr", "esc", "tab", "absolute-newline"],
    )
    def test_control_characters_in_cwd_become_spaces(
        self, culler, mock_server_app, monkeypatch, tmp_path, cwd, shown
    ):
        """Control characters in the cwd become spaces after the relative
        conversion, so the path is still compared as the real path."""
        root = tmp_path.resolve() / "root"
        root.mkdir()
        mock_server_app.root_dir = str(root)
        assert self._process_info_in(
            culler, mock_server_app, monkeypatch, cwd.format(root=root)
        ) == ("claude", shown)

    def test_cwd_relative_to_symlinked_server_root(
        self, culler, mock_server_app, monkeypatch, tmp_path
    ):
        """DEF-TERM-30: /proc/<pid>/cwd is resolved, so a root_dir that is a
        symlink is resolved before the comparison."""
        root = tmp_path.resolve() / "root"
        (root / "graphs").mkdir(parents=True)
        link = tmp_path / "link"
        link.symlink_to(root)
        mock_server_app.root_dir = str(link)
        assert self._process_info_in(
            culler, mock_server_app, monkeypatch, str(root / "graphs")
        ) == ("claude", "graphs")

    @pytest.mark.asyncio
    async def test_process_info_captured_before_terminate(
        self, culler, mock_server_app, monkeypatch
    ):
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "3", "last_activity": idle_time}
        ]
        mock_server_app.terminal_manager.terminals = {"3": _pty_with_clients(0)}
        seen: list[bool] = []

        def capture(mgr, name):
            seen.append(name in mock_server_app.terminal_manager.terminals)
            return None, None

        monkeypatch.setattr(culler, "_terminal_process_info", capture)

        await culler._cull_terminals()

        assert seen == [True]


class TestWebsocketTabProtection:
    """DEF-9: a live websocket client protects a terminal even when frontend
    reports are absent or stale (browser-throttled background tab)."""

    @pytest.mark.asyncio
    async def test_ws_connected_terminal_not_culled_without_reports(
        self, culler, mock_server_app
    ):
        terminal_name = "terminal-1"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]
        mock_server_app.terminal_manager.terminals = {
            terminal_name: _pty_with_clients(1)
        }

        culled = await culler._cull_terminals()

        assert terminal_name not in culled
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_ws_connected_terminal_not_culled_with_stale_reports(
        self, culler, mock_server_app
    ):
        """Reports stale past the TTL, but the websocket is still attached."""
        terminal_name = "terminal-1"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        stale_minutes = culler._cull_check_interval * culler._ACTIVE_TERMINAL_STALE_INTERVALS + 1
        stale_time = datetime.now(timezone.utc) - timedelta(minutes=stale_minutes)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]
        mock_server_app.terminal_manager.terminals = {
            terminal_name: _pty_with_clients(1)
        }
        culler._active_terminals_by_client["A"] = ({terminal_name}, stale_time)

        culled = await culler._cull_terminals()

        assert terminal_name not in culled
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_terminal_without_ws_clients_culled(self, culler, mock_server_app):
        """Terminal exists in the registry but has zero attached websockets."""
        terminal_name = "terminal-1"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]
        mock_server_app.terminal_manager.terminals = {
            terminal_name: _pty_with_clients(0)
        }

        culled = await culler._cull_terminals()

        assert terminal_name in culled

    def test_connection_status_reflects_ws_clients(self, culler, mock_server_app):
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1"},
            {"name": "2"},
        ]
        mock_server_app.terminal_manager.terminals = {
            "1": _pty_with_clients(1),
            "2": _pty_with_clients(0),
        }

        status = culler.get_terminals_connection_status()

        assert status == {"1": True, "2": False}

    def test_manager_without_registry_falls_back_to_reports(
        self, culler, mock_server_app
    ):
        """A terminal manager without a .terminals dict must not break the check."""
        mock_server_app.terminal_manager.terminals = None
        culler.set_active_terminals(["1"], client_id="A")

        assert culler._terminal_has_active_tab("1") is True
        assert culler._terminal_has_active_tab("2") is False


class TestWorkspaceTerminalProtection:
    """A terminal referenced by any not-yet-culled workspace is not culled before
    the terminal maximum idle; culling the workspace releases it (the cascade)."""

    @staticmethod
    def _ws(ws_id: str, terminal_names: list[str], idle_days: int = 10) -> dict:
        old = (datetime.now(timezone.utc) - timedelta(days=idle_days)).isoformat()
        return {
            "data": {f"terminal:{n}": {} for n in terminal_names},
            "metadata": {"id": ws_id, "last_modified": old},
        }

    @pytest.mark.asyncio
    async def test_workspace_referenced_terminal_never_culled(
        self, culler, mock_server_app
    ):
        """Idle, no tab, no reports - but the default workspace references it."""
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1", "last_activity": idle_time}
        ]
        culler._workspace_manager.list_workspaces.return_value = [
            self._ws("default", ["1"])
        ]

        culled = await culler._cull_terminals()

        assert culled == []
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_listing_failure_fails_safe(self, culler, mock_server_app):
        """If workspace references cannot be verified, cull no terminals."""
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1", "last_activity": idle_time}
        ]
        culler._workspace_manager.list_workspaces.side_effect = OSError("boom")

        culled = await culler._cull_terminals()

        assert culled == []
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_cascade_workspace_culled_then_terminal(
        self, culler, mock_server_app
    ):
        """An idle auto-* workspace is culled first; the terminal only it
        referenced is culled in the same pass."""
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1", "last_activity": idle_time}
        ]
        workspaces = [self._ws("auto-0", ["1"])]
        ws_mgr = culler._workspace_manager
        ws_mgr.list_workspaces.side_effect = lambda: list(workspaces)
        ws_mgr.delete.side_effect = lambda ws_id: workspaces.clear()
        culler.update_settings({})

        await culler._cull_idle_resources()

        ws_mgr.delete.assert_called_once_with("auto-0")
        mock_server_app.terminal_manager.terminate.assert_called_once_with("1", force=True)

    @pytest.mark.asyncio
    async def test_cascade_blocked_by_surviving_workspace(
        self, culler, mock_server_app
    ):
        """The culled workspace's terminal survives when another workspace
        that is not culled still references it."""
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1", "last_activity": idle_time}
        ]
        workspaces = [self._ws("auto-0", ["1"]), self._ws("default", ["1"])]
        ws_mgr = culler._workspace_manager
        ws_mgr.list_workspaces.side_effect = lambda: list(workspaces)
        ws_mgr.delete.side_effect = lambda ws_id: workspaces.pop(0)
        culler.update_settings({})

        await culler._cull_idle_resources()

        ws_mgr.delete.assert_called_once_with("auto-0")
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_cascade_through_named_workspace(self, culler, mock_server_app):
        """DEF-WSPACE-23: a culled named workspace releases its terminals too."""
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1", "last_activity": idle_time}
        ]
        workspaces = [self._ws("probe", ["1"])]
        ws_mgr = culler._workspace_manager
        ws_mgr.list_workspaces.side_effect = lambda: list(workspaces)
        ws_mgr.delete.side_effect = lambda ws_id: workspaces.clear()
        culler.update_settings({})

        await culler._cull_idle_resources()

        ws_mgr.delete.assert_called_once_with("probe")
        mock_server_app.terminal_manager.terminate.assert_called_once_with("1", force=True)

    @pytest.mark.asyncio
    async def test_grace_survives_reference_loss(self, culler, mock_server_app):
        """An open-tab (and workspace-referenced) terminal must anchor its grace
        while alive, so losing the reference (tab closed, workspace culled)
        grants the full idle timeout - not a cull on the next pass."""
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=240)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1", "last_activity": idle_time}
        ]
        # Pass 1: tab open (ws client) AND referenced by the default workspace
        mock_server_app.terminal_manager.terminals = {"1": _pty_with_clients(1)}
        culler._workspace_manager.list_workspaces.return_value = [
            self._ws("default", ["1"])
        ]
        culled = await culler._cull_terminals()
        assert culled == []
        assert "1" in culler._terminal_tab_last_seen  # grace anchor stamped

        # Pass 2: tab closed and reference gone - grace must protect it
        mock_server_app.terminal_manager.terminals = {"1": _pty_with_clients(0)}
        culler._workspace_manager.list_workspaces.return_value = []
        culled = await culler._cull_terminals()
        assert culled == []
        mock_server_app.terminal_manager.terminate.assert_not_called()

    def test_connection_status_includes_workspace_reference(
        self, culler, mock_server_app
    ):
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1"},
            {"name": "2"},
        ]
        mock_server_app.terminal_manager.terminals = {}
        culler._workspace_manager.list_workspaces.return_value = [
            self._ws("default", ["1"], idle_days=0)
        ]

        status = culler.get_terminals_connection_status()

        assert status == {"1": True, "2": False}


class TestDisconnectGrace:
    """DEF-12: a terminal whose tab closed/disconnected gets a fresh idle
    timeout from that moment, so a transient websocket loss cannot cull it."""

    @pytest.mark.asyncio
    async def test_recently_disconnected_terminal_not_culled(
        self, culler, mock_server_app
    ):
        """Idle 120 min, but the tab was still open 5 min ago."""
        terminal_name = "terminal-1"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]
        culler._terminal_tab_last_seen[terminal_name] = datetime.now(
            timezone.utc
        ) - timedelta(minutes=5)

        culled = await culler._cull_terminals()

        assert terminal_name not in culled
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_grace_expires_after_full_timeout(self, culler, mock_server_app):
        """Tab last seen 90 min ago with a 60 min timeout - grace is spent."""
        terminal_name = "terminal-1"
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=240)

        mock_server_app.terminal_manager.list.return_value = [
            {"name": terminal_name, "last_activity": idle_time}
        ]
        culler._terminal_tab_last_seen[terminal_name] = datetime.now(
            timezone.utc
        ) - timedelta(minutes=90)

        culled = await culler._cull_terminals()

        assert terminal_name in culled

    @pytest.mark.asyncio
    async def test_tab_last_seen_recorded_and_pruned(self, culler, mock_server_app):
        """An active tab stamps last-seen; vanished terminals are forgotten."""
        mock_server_app.terminal_manager.list.return_value = [
            {"name": "1", "last_activity": datetime.now(timezone.utc)}
        ]
        mock_server_app.terminal_manager.terminals = {"1": _pty_with_clients(1)}
        culler._terminal_tab_last_seen["gone"] = datetime.now(timezone.utc)

        await culler._cull_terminals()

        assert "1" in culler._terminal_tab_last_seen
        assert "gone" not in culler._terminal_tab_last_seen


class TestWorkspacesDirResolution:
    """DEF-11: the culler must use the workspaces dir the live server uses."""

    def test_extension_app_trait_wins(self, culler, mock_server_app, tmp_path):
        lab_app = MagicMock()
        lab_app.workspaces_dir = str(tmp_path / "ws")
        mock_server_app.extension_manager.extension_apps = {"lab": {lab_app}}

        assert culler._resolve_workspaces_dir() == tmp_path / "ws"

    def test_env_var_honoured_without_trait(
        self, culler, mock_server_app, tmp_path, monkeypatch
    ):
        mock_server_app.extension_manager = None
        monkeypatch.setenv("JUPYTERLAB_WORKSPACES_DIR", str(tmp_path / "envws"))

        assert culler._resolve_workspaces_dir() == tmp_path / "envws"


class TestActiveTerminals:
    """DEF-1: per-client active-terminal tracking with union and TTL."""

    def test_union_across_clients(self, culler):
        culler.set_active_terminals(["1"], client_id="A")
        culler.set_active_terminals(["2"], client_id="B")
        assert culler._terminal_has_active_tab("1") is True
        assert culler._terminal_has_active_tab("2") is True

    def test_empty_report_does_not_clobber(self, culler):
        """A second client's empty report must not wipe the first client's terminals."""
        culler.set_active_terminals(["1"], client_id="A")
        culler.set_active_terminals([], client_id="B")
        assert culler._terminal_has_active_tab("1") is True

    def test_stale_client_expires(self, culler):
        """A client silent beyond the TTL stops protecting its terminals and is pruned."""
        stale_minutes = culler._cull_check_interval * culler._ACTIVE_TERMINAL_STALE_INTERVALS + 1
        stale_time = datetime.now(timezone.utc) - timedelta(minutes=stale_minutes)
        culler._active_terminals_by_client["A"] = ({"1"}, stale_time, culler._cull_check_interval)

        assert culler._terminal_has_active_tab("1") is False
        assert "A" not in culler._active_terminals_by_client

    def test_client_judged_against_own_interval(self, culler):
        """A client on a slower cadence than the server interval stays fresh.

        DEF-13: after an interval change the backend must not expire clients
        that still report at their previously configured (slower) cadence.
        """
        client_interval = 30  # minutes; server default is 5
        age_minutes = culler._cull_check_interval * culler._ACTIVE_TERMINAL_STALE_INTERVALS + 5
        reported_at = datetime.now(timezone.utc) - timedelta(minutes=age_minutes)
        culler._active_terminals_by_client["A"] = ({"1"}, reported_at, client_interval)

        assert culler._terminal_has_active_tab("1") is True

    def test_set_active_terminals_prunes_stale_clients(self, culler):
        """DEF-15: every report prunes, so the per-client map stays bounded."""
        stale_minutes = culler._cull_check_interval * culler._ACTIVE_TERMINAL_STALE_INTERVALS + 1
        stale_time = datetime.now(timezone.utc) - timedelta(minutes=stale_minutes)
        culler._active_terminals_by_client["old"] = ({"1"}, stale_time, culler._cull_check_interval)

        culler.set_active_terminals(["2"], client_id="new")

        assert "old" not in culler._active_terminals_by_client
        assert "new" in culler._active_terminals_by_client

    def test_bogus_report_interval_falls_back_to_server_interval(self, culler):
        culler.set_active_terminals(["1"], client_id="A", interval_minutes=0)
        culler.set_active_terminals(["2"], client_id="B", interval_minutes="60")
        assert culler._active_terminals_by_client["A"][2] == culler._cull_check_interval
        assert culler._active_terminals_by_client["B"][2] == culler._cull_check_interval


class TestCullWorkspaces:
    """Every workspace except default is cull-eligible (DEF-WSPACE-23)."""

    def _ws_mgr(self, ids):
        old = (datetime.now(timezone.utc) - timedelta(days=10)).isoformat()
        ws_mgr = MagicMock()
        ws_mgr.list_workspaces.return_value = [
            {"metadata": {"id": wid, "last_modified": old}} for wid in ids
        ]
        return ws_mgr

    def test_named_and_auto_culled_default_kept(self, culler):
        ws_mgr = self._ws_mgr(["auto-0", "default", "myproject"])
        culler._workspace_manager = ws_mgr

        culled = culler._cull_workspaces()

        assert culled == ["auto-0", "myproject"]
        assert [c.args[0] for c in ws_mgr.delete.call_args_list] == ["auto-0", "myproject"]

    def test_default_never_culled(self, culler):
        ws_mgr = self._ws_mgr(["default", "/default"])
        culler._workspace_manager = ws_mgr

        culled = culler._cull_workspaces()

        assert culled == []
        ws_mgr.delete.assert_not_called()

    def test_named_workspace_culled(self, culler):
        """DEF-WSPACE-23: a named workspace idle past the timeout is deleted."""
        ws_mgr = self._ws_mgr(["myproject", "/analysis"])
        culler._workspace_manager = ws_mgr

        culled = culler._cull_workspaces()

        assert culled == ["myproject", "/analysis"]

    def test_recent_workspace_not_culled(self, culler):
        recent = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        ws_mgr = MagicMock()
        ws_mgr.list_workspaces.return_value = [
            {"metadata": {"id": wid, "last_modified": recent}}
            for wid in ("auto-0", "myproject")
        ]
        culler._workspace_manager = ws_mgr

        culled = culler._cull_workspaces()

        assert culled == []
        ws_mgr.delete.assert_not_called()

    def test_cli_path_culls_named_keeps_default(self, culler):
        ws_mgr = self._ws_mgr(["auto-0", "default", "myproject"])
        culler._workspace_manager = ws_mgr

        result = culler.cull_workspaces_with_timeout(60)

        assert [r["id"] for r in result] == ["auto-0", "myproject"]
        assert all(r["action"] == "culled" for r in result)

    @pytest.mark.asyncio
    async def test_workspaces_wait_for_the_users_settings(self, culler):
        """After a server restart the built-in defaults never delete a workspace:
        the pass waits until the frontend has sent the user's settings."""
        ws_mgr = self._ws_mgr(["probe"])
        culler._workspace_manager = ws_mgr

        await culler._cull_idle_resources()
        ws_mgr.delete.assert_not_called()

        culler.update_settings({})
        await culler._cull_idle_resources()
        ws_mgr.delete.assert_called_once_with("probe")

    def test_listing_marks_only_default_protected(self, culler):
        culler._workspace_manager = self._ws_mgr(["auto-0", "default", "myproject"])

        listed = {w["id"]: w["protected"] for w in culler.list_workspaces()}

        assert listed == {"auto-0": False, "default": True, "myproject": False}


class TestCullResult:
    """Test cull result retrieval."""

    def test_get_last_cull_result_empty(self, culler):
        result = culler.get_last_cull_result()
        assert result["kernels_culled"] == []
        assert result["terminals_culled"] == []
        assert result["workspaces_culled"] == []

    def test_result_consumed_flag(self, culler):
        # First call returns empty (result_consumed True initially)
        culler.get_last_cull_result()

        culler._last_cull_result = {
            "kernels_culled": ["kernel-1"],
            "terminals_culled": [],
            "workspaces_culled": [],
        }
        culler._result_consumed = False

        result2 = culler.get_last_cull_result()
        assert result2["kernels_culled"] == ["kernel-1"]

        result3 = culler.get_last_cull_result()
        assert result3["kernels_culled"] == []


class TestStatus:
    """Test status retrieval."""

    def test_status_not_running(self, culler):
        status = culler.get_status()
        assert status["running"] is False

    def test_status_running(self, culler):
        with patch.object(culler, "_periodic_callback", MagicMock()):
            status = culler.get_status()
            assert status["running"] is True

    def test_status_includes_settings(self, culler):
        status = culler.get_status()
        assert "settings" in status
        assert "kernelCullEnabled" in status["settings"]


class TestDefunctTerminalReap:
    """DEF-TERM-21: a terminal whose pty an orphan holds open must not be culled
    in an endless loop.

    terminado drops a terminal from its registry only in ``on_eof``, which cannot
    fire while a process that outlived the shell keeps the pty slave open, and
    ``terminate`` reports success because the child is already dead.
    """

    @staticmethod
    def _register(mock_server_app, name, alive):
        """Put a terminal in the manager's registry that survives terminate."""
        pty = _pty_with_clients(0, alive=alive)
        mock_server_app.terminal_manager.terminals[name] = pty
        idle_time = datetime.now(timezone.utc) - timedelta(minutes=120)
        mock_server_app.terminal_manager.list.return_value = [
            {"name": name, "last_activity": idle_time}
        ]
        return pty

    @pytest.mark.asyncio
    async def test_defunct_terminal_is_closed_by_hand(self, culler, mock_server_app):
        """Shell dead, entry still registered: run the EOF path and drop it."""
        pty = self._register(mock_server_app, "3", alive=False)

        culled = await culler._cull_terminals()

        mock_server_app.terminal_manager.on_eof.assert_called_once_with(pty)
        assert "3" not in mock_server_app.terminal_manager.terminals
        assert culled == ["3"]

    @pytest.mark.asyncio
    async def test_live_shell_that_survives_is_left_alone(
        self, culler, mock_server_app
    ):
        """A terminal whose shell is still alive is never force-closed by hand."""
        self._register(mock_server_app, "3", alive=True)

        culled = await culler._cull_terminals()

        mock_server_app.terminal_manager.on_eof.assert_not_called()
        assert "3" in mock_server_app.terminal_manager.terminals

    @pytest.mark.asyncio
    async def test_survivor_is_not_reported_as_culled(self, culler, mock_server_app):
        """The registry, not the terminate call, decides what counts as culled."""
        self._register(mock_server_app, "3", alive=True)

        culled = await culler._cull_terminals()

        assert culled == []

    @pytest.mark.asyncio
    async def test_survivor_is_not_attempted_again(self, culler, mock_server_app):
        """One stuck terminal costs one attempt, not one per check interval."""
        self._register(mock_server_app, "3", alive=True)

        await culler._cull_terminals()
        mock_server_app.terminal_manager.terminate.reset_mock()
        culled = await culler._cull_terminals()

        mock_server_app.terminal_manager.terminate.assert_not_called()
        assert culled == []

    @pytest.mark.asyncio
    async def test_eof_failure_still_drops_the_entry(self, culler, mock_server_app):
        """A half-failed EOF must not leave an entry nothing can ever remove."""
        self._register(mock_server_app, "3", alive=False)
        mock_server_app.terminal_manager.on_eof.side_effect = KeyError(7)

        culled = await culler._cull_terminals()

        assert "3" not in mock_server_app.terminal_manager.terminals
        assert culled == ["3"]

    @pytest.mark.asyncio
    async def test_failure_memory_forgets_vanished_terminals(
        self, culler, mock_server_app
    ):
        """The name is only remembered while the terminal is still there."""
        self._register(mock_server_app, "3", alive=True)
        await culler._cull_terminals()
        assert culler._terminal_cull_failed == {"3"}

        mock_server_app.terminal_manager.list.return_value = []
        await culler._cull_terminals()

        assert culler._terminal_cull_failed == set()


class TestTerminalMaxIdle:
    """Past terminalCullMaxIdleTimeout nothing protects a terminal: not an open
    tab, not a frontend report, not a workspace reference, not the tab grace."""

    @staticmethod
    def _terminal(mock_server_app, name, idle, n_clients=0):
        mock_server_app.terminal_manager.list.return_value = [
            {"name": name, "last_activity": datetime.now(timezone.utc) - idle}
        ]
        mock_server_app.terminal_manager.terminals = {name: _pty_with_clients(n_clients)}
        # terminate removes the entry, as terminado's EOF would
        mock_server_app.terminal_manager.terminate.side_effect = (
            lambda n, force: mock_server_app.terminal_manager.terminals.pop(n)
        )

    @staticmethod
    def _referenced_by_default(culler, name):
        culler._workspace_manager.list_workspaces.return_value = [
            {"data": {f"terminal:{name}": {}}, "metadata": {"id": "default"}}
        ]

    @pytest.mark.asyncio
    async def test_open_tab_and_reference_do_not_protect_past_max(
        self, culler, mock_server_app
    ):
        self._terminal(mock_server_app, "1", timedelta(days=8), n_clients=1)
        self._referenced_by_default(culler, "1")
        culler.set_active_terminals(["1"], client_id="A")

        culled = await culler._cull_terminals()

        assert culled == ["1"]
        mock_server_app.terminal_manager.terminate.assert_called_once_with("1", force=True)

    @pytest.mark.asyncio
    async def test_protected_below_max(self, culler, mock_server_app):
        self._terminal(mock_server_app, "1", timedelta(days=6), n_clients=1)
        self._referenced_by_default(culler, "1")

        culled = await culler._cull_terminals()

        assert culled == []
        mock_server_app.terminal_manager.terminate.assert_not_called()

    @pytest.mark.asyncio
    async def test_tab_grace_does_not_extend_max(self, culler, mock_server_app):
        """The grace a closed tab grants delays only the idle timeout."""
        self._terminal(mock_server_app, "1", timedelta(days=8))
        culler._terminal_tab_last_seen["1"] = datetime.now(timezone.utc) - timedelta(minutes=1)

        culled = await culler._cull_terminals()

        assert culled == ["1"]

    @pytest.mark.asyncio
    async def test_max_setting_respected(self, culler, mock_server_app):
        culler.update_settings({"terminalCullMaxIdleTimeout": 180})

        self._terminal(mock_server_app, "1", timedelta(minutes=120), n_clients=1)
        assert await culler._cull_terminals() == []

        self._terminal(mock_server_app, "1", timedelta(minutes=240), n_clients=1)
        assert await culler._cull_terminals() == ["1"]

    @pytest.mark.asyncio
    async def test_max_caps_a_longer_idle_timeout(self, culler, mock_server_app):
        culler.update_settings({"terminalCullIdleTimeout": 20000})
        self._terminal(mock_server_app, "1", timedelta(days=8))

        assert await culler._cull_terminals() == ["1"]


class TestCullTerminalOnRequest:
    """DEF-CLI-22: the CLI's terminate reports what the registry says."""

    @pytest.mark.asyncio
    async def test_removed_terminal_reported_removed(self, culler, mock_server_app):
        mock_server_app.terminal_manager.terminals = {"1": _pty_with_clients(0)}
        mock_server_app.terminal_manager.terminate.side_effect = (
            lambda n, force: mock_server_app.terminal_manager.terminals.pop(n)
        )

        assert await culler.cull_terminal("1") is True
        mock_server_app.terminal_manager.terminate.assert_called_once_with("1", force=True)

    @pytest.mark.asyncio
    async def test_defunct_terminal_reaped(self, culler, mock_server_app):
        pty = _pty_with_clients(0, alive=False)
        mock_server_app.terminal_manager.terminals = {"3": pty}

        assert await culler.cull_terminal("3") is True
        mock_server_app.terminal_manager.on_eof.assert_called_once_with(pty)

    @pytest.mark.asyncio
    async def test_survivor_reported_not_removed(self, culler, mock_server_app):
        mock_server_app.terminal_manager.terminals = {"3": _pty_with_clients(0, alive=True)}

        assert await culler.cull_terminal("3") is False
