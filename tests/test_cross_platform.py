"""Cross-platform regression & Windows support tests for Fastfetch Studio."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


class TestCollectionsCrossPlatform(unittest.TestCase):
    def test_default_data_dir_linux(self) -> None:
        from backend.collections import default_data_dir

        result = default_data_dir(platform="linux", env={})
        self.assertEqual(result, Path.home() / ".local" / "share" / "fastfetch-studio")

    def test_default_data_dir_windows(self) -> None:
        from backend.collections import default_data_dir

        result = default_data_dir(
            platform="win32",
            env={"LOCALAPPDATA": r"C:\Users\Test\AppData\Local"},
        )
        self.assertEqual(result, Path(r"C:\Users\Test\AppData\Local") / "fastfetch-studio")

    def test_default_data_dir_env_override(self) -> None:
        from backend.collections import default_data_dir

        for plat in ("linux", "win32"):
            result = default_data_dir(
                platform=plat,
                env={"FASTFETCH_STUDIO_DATA_DIR": "/custom/studio-data"},
            )
            self.assertEqual(result, Path("/custom/studio-data"))

    def test_subprocess_kwargs_platform(self) -> None:
        from backend.collections import subprocess_kwargs

        linux_kw = subprocess_kwargs(platform="linux")
        self.assertEqual(linux_kw, {})

        win_kw = subprocess_kwargs(platform="win32")
        self.assertIn("creationflags", win_kw)

    def test_system_preset_candidates_linux_unchanged(self) -> None:
        from backend.collections import get_system_preset_candidates

        cands = get_system_preset_candidates(platform="linux")
        self.assertEqual(
            cands,
            [
                Path("/usr/share/fastfetch/presets"),
                Path("/usr/local/share/fastfetch/presets"),
            ],
        )

    def test_system_preset_candidates_windows_discovers_exe_sibling_and_data_paths(self) -> None:
        from backend.collections import get_system_preset_candidates

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ff_exe = root / "bin" / "fastfetch.exe"
            ff_exe.parent.mkdir(parents=True, exist_ok=True)
            ff_exe.write_bytes(b"")

            sibling_presets = ff_exe.parent / "presets"
            sibling_presets.mkdir(parents=True, exist_ok=True)

            data_path_root = root / "ff-data"
            data_presets = data_path_root / "presets"
            data_presets.mkdir(parents=True, exist_ok=True)

            fake_proc = mock.Mock(returncode=0, stdout=f"{data_path_root}/\n", stderr="")
            with mock.patch("backend.collections.shutil.which", return_value=str(ff_exe)), \
                 mock.patch("backend.collections.subprocess.run", return_value=fake_proc):
                cands = get_system_preset_candidates(platform="win32")

            self.assertIn(data_presets, cands)
            self.assertIn(sibling_presets, cands)

    def test_find_fastfetch_bin_falls_back_to_winget_packages_on_windows(self) -> None:
        from backend.collections import find_fastfetch_bin

        with tempfile.TemporaryDirectory() as tmp:
            pkg_exe = Path(tmp) / "Microsoft" / "WinGet" / "Packages" / "Fastfetch-cli.Fastfetch_abc" / "fastfetch.exe"
            pkg_exe.parent.mkdir(parents=True, exist_ok=True)
            pkg_exe.write_bytes(b"")

            with mock.patch("backend.collections.shutil.which", return_value=None), \
                 mock.patch.dict(os.environ, {"LOCALAPPDATA": tmp}, clear=False):
                found = find_fastfetch_bin(platform="win32")

            self.assertEqual(found, str(pkg_exe))

        with mock.patch("backend.collections.shutil.which", return_value="/usr/bin/fastfetch"):
            self.assertEqual(find_fastfetch_bin(platform="linux"), "/usr/bin/fastfetch")


class TestFastfetchRunnerCrossPlatform(unittest.TestCase):
    def test_fastfetch_runner_imports_on_windows(self) -> None:
        import backend.fastfetch_runner as runner

        self.assertTrue(hasattr(runner, "run_fastfetch_pty"))
        self.assertTrue(hasattr(runner, "build_terminal_command"))

    def test_run_fastfetch_windows_utf8_and_pipe_false(self) -> None:
        import backend.fastfetch_runner as runner

        captured: dict[str, object] = {}

        def fake_run(cmd, **kwargs):
            captured["cmd"] = cmd
            captured["kwargs"] = kwargs
            # Confirm temporary config file exists while fastfetch runs
            cfg_idx = cmd.index("--config") + 1
            captured["cfg_path"] = cmd[cfg_idx]
            captured["cfg_exists_during_run"] = Path(cmd[cfg_idx]).is_file()
            return mock.Mock(returncode=0, stdout="\x1b[32m╭─ Windows 11 ─╮\x1b[0m\n", stderr="")

        with mock.patch("backend.fastfetch_runner.IS_WINDOWS", True), \
             mock.patch("backend.fastfetch_runner.shutil.which", return_value=r"C:\fastfetch\fastfetch.exe"), \
             mock.patch("backend.fastfetch_runner.subprocess.run", side_effect=fake_run):
            out, err, code = runner.run_fastfetch_pty('{"logo": {"type": "none"}}')

        self.assertEqual(code, 0)
        self.assertEqual(err, "")
        self.assertIn("╭─ Windows 11 ─╮", out)
        self.assertIn("--pipe", captured["cmd"])
        self.assertIn("false", captured["cmd"])
        self.assertEqual(captured["kwargs"]["encoding"], "utf-8")
        self.assertEqual(captured["kwargs"]["errors"], "replace")
        self.assertIn("creationflags", captured["kwargs"])
        self.assertTrue(captured["cfg_exists_during_run"])
        self.assertFalse(Path(str(captured["cfg_path"])).exists())

    def test_find_missing_command_filters_posix_on_windows(self) -> None:
        import backend.fastfetch_runner as runner

        with mock.patch("backend.fastfetch_runner.IS_WINDOWS", True):
            self.assertIsNotNone(
                runner._find_missing_command("birth_install=$(stat -c %W /); echo $birth_install")
            )
            self.assertIsNotNone(runner._find_missing_command("hyprctl activewindow"))
            self.assertIsNotNone(runner._find_missing_command("cat /etc/os-release"))

    def test_convert_svg_to_png_skips_windows_convert_exe(self) -> None:
        import backend.fastfetch_runner as runner

        def fake_which(name: str):
            if name == "convert":
                return r"C:\Windows\System32\convert.exe"
            return None

        with tempfile.TemporaryDirectory() as tmp:
            svg = Path(tmp) / "logo.svg"
            png = Path(tmp) / "logo.png"
            svg.write_text("<svg xmlns='http://www.w3.org/2000/svg'></svg>", encoding="utf-8")

            with mock.patch("backend.fastfetch_runner.IS_WINDOWS", True), \
                 mock.patch("backend.fastfetch_runner.shutil.which", side_effect=fake_which), \
                 mock.patch("backend.fastfetch_runner.subprocess.run") as mock_run:
                runner._convert_svg_to_png(svg, png)

            for call in mock_run.call_args_list:
                cmd = call.args[0]
                self.assertNotIn("convert.exe", str(cmd[0]).lower())

    def test_build_terminal_command_linux_unchanged(self) -> None:
        from pathlib import PurePosixPath
        import backend.fastfetch_runner as runner

        cfg = PurePosixPath("/tmp/terminal_preview.jsonc")
        kitty_cmd = runner.build_terminal_command("kitty", cfg, platform="linux")
        self.assertEqual(kitty_cmd[:4], ["kitty", "--title", "Fastfetch Studio Preview", "sh"])
        self.assertEqual(kitty_cmd[4], "-c")
        self.assertIn('fastfetch --config "/tmp/terminal_preview.jsonc"', kitty_cmd[5])

        alac_cmd = runner.build_terminal_command("alacritty", cfg, platform="linux")
        self.assertEqual(alac_cmd[:5], ["alacritty", "--title", "Fastfetch Studio Preview", "-e", "sh"])

    def test_build_terminal_command_windows_quotes_spaces(self) -> None:
        import backend.fastfetch_runner as runner

        cfg = Path(r"C:\Users\Danny Rudd\AppData\Local\fastfetch-studio\tmp\terminal_preview.jsonc")
        wt_cmd = runner.build_terminal_command("wt", cfg, platform="win32")
        self.assertEqual(wt_cmd[0], "wt")
        self.assertIn(str(cfg), " ".join(wt_cmd))

        pwsh_cmd = runner.build_terminal_command("pwsh", cfg, platform="win32")
        self.assertEqual(pwsh_cmd[0], "pwsh")
        self.assertIn(str(cfg), " ".join(pwsh_cmd))

        cmd_cmd = runner.build_terminal_command("cmd", cfg, platform="win32")
        self.assertEqual(cmd_cmd[0], "cmd")
        self.assertIn(str(cfg), " ".join(cmd_cmd))

    def test_prepare_config_windows_backslash_path_jsonc(self) -> None:
        import backend.fastfetch_runner as runner
        from backend.jsonc import parse_jsonc

        with tempfile.TemporaryDirectory() as tmp:
            img = Path(tmp) / "My Logo Folder" / "badge.png"
            img.parent.mkdir(parents=True, exist_ok=True)
            img.write_bytes(b"\x89PNG\r\n\x1a\n" + b"\x00" * 16)

            prepared, info = runner.prepare_config(
                raw_text='{"modules": ["os", "kernel"]}',
                logo_override={"mode": "image", "path": str(img), "width": 28},
                for_preview=False,
                copy_assets_for_apply=False,
            )

        parsed = parse_jsonc(prepared)
        self.assertEqual(parsed["logo"]["source"], str(img))
        self.assertEqual(info["logoImagePath"], str(img))


class TestDesktopAppCrossPlatform(unittest.TestCase):
    def test_find_windows_app_browser_prefers_edge_or_chrome(self) -> None:
        import desktop_app

        with tempfile.TemporaryDirectory() as tmp:
            fake_edge = Path(tmp) / "Microsoft" / "Edge" / "Application" / "msedge.exe"
            fake_edge.parent.mkdir(parents=True, exist_ok=True)
            fake_edge.write_bytes(b"")

            with mock.patch("desktop_app.shutil.which", return_value=None), \
                 mock.patch.dict(os.environ, {"ProgramFiles(x86)": tmp, "ProgramFiles": tmp, "LOCALAPPDATA": tmp}, clear=False):
                found = desktop_app.find_windows_app_browser()

            self.assertEqual(found, str(fake_edge))

    def test_launch_windows_app_window_passes_app_url_and_profile(self) -> None:
        import desktop_app

        fake_proc = mock.Mock()
        fake_proc.wait.return_value = 0

        with mock.patch("desktop_app.find_windows_app_browser", return_value=r"C:\Edge\msedge.exe"), \
             mock.patch("desktop_app.subprocess.Popen", return_value=fake_proc) as mock_popen:
            launched = desktop_app.launch_windows_app_window("http://127.0.0.1:8765")

        self.assertTrue(launched)
        cmd = mock_popen.call_args.args[0]
        self.assertEqual(cmd[0], r"C:\Edge\msedge.exe")
        self.assertIn("--app=http://127.0.0.1:8765", cmd)
        self.assertIn("--window-size=1380,860", cmd)
        self.assertTrue(any(arg.startswith("--user-data-dir=") for arg in cmd))
        fake_proc.wait.assert_called_once()


if __name__ == "__main__":
    unittest.main()
