"""Cross-platform regression, macOS & Windows support tests for Fastfetch Studio."""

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

    def test_default_data_dir_macos(self) -> None:
        from backend.collections import default_data_dir

        result = default_data_dir(platform="darwin", env={})
        self.assertEqual(result, Path.home() / "Library" / "Application Support" / "fastfetch-studio")

    def test_default_data_dir_env_override(self) -> None:
        from backend.collections import default_data_dir

        for plat in ("linux", "darwin", "win32"):
            result = default_data_dir(
                platform=plat,
                env={"FASTFETCH_STUDIO_DATA_DIR": "/custom/studio-data"},
            )
            self.assertEqual(result, Path("/custom/studio-data"))

    def test_subprocess_kwargs_platform(self) -> None:
        from backend.collections import subprocess_kwargs

        linux_kw = subprocess_kwargs(platform="linux")
        self.assertEqual(linux_kw, {})

        mac_kw = subprocess_kwargs(platform="darwin")
        self.assertEqual(mac_kw, {})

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

    def test_system_preset_candidates_macos_includes_homebrew_and_data_paths(self) -> None:
        from backend.collections import get_system_preset_candidates

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ff_bin = root / "bin" / "fastfetch"
            ff_bin.parent.mkdir(parents=True, exist_ok=True)
            ff_bin.write_bytes(b"")
            os.chmod(ff_bin, 0o755)

            data_root = root / "share" / "fastfetch"
            (data_root / "presets").mkdir(parents=True, exist_ok=True)

            fake_proc = mock.Mock(returncode=0, stdout=f"{data_root}/\n", stderr="")
            with mock.patch("backend.collections.shutil.which", return_value=str(ff_bin)), \
                 mock.patch("backend.collections.subprocess.run", return_value=fake_proc):
                cands = get_system_preset_candidates(platform="darwin")

            self.assertIn(data_root / "presets", cands)
            self.assertIn(Path("/opt/homebrew/share/fastfetch/presets"), cands)
            self.assertIn(Path("/usr/local/share/fastfetch/presets"), cands)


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
        import base64
        import backend.fastfetch_runner as runner

        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "My Folder" / "terminal_preview.jsonc"
            cfg.parent.mkdir(parents=True, exist_ok=True)
            cfg.write_text("{}", encoding="utf-8")

            wt_cmd = runner.build_terminal_command("wt", cfg, platform="win32")
            self.assertEqual(wt_cmd[0], "wt")
            self.assertIn("-EncodedCommand", wt_cmd)
            self.assertFalse(any(";" in arg for arg in wt_cmd), f"wt must not receive raw semicolons: {wt_cmd}")
            enc_idx = wt_cmd.index("-EncodedCommand") + 1
            decoded = base64.b64decode(wt_cmd[enc_idx]).decode("utf-16le")
            self.assertIn(str(cfg), decoded)

            pwsh_cmd = runner.build_terminal_command("pwsh", cfg, platform="win32")
            self.assertEqual(pwsh_cmd[0], "pwsh")
            self.assertIn("-EncodedCommand", pwsh_cmd)

            cmd_cmd = runner.build_terminal_command("cmd", cfg, platform="win32")
            self.assertEqual(cmd_cmd[0], "cmd")
            self.assertEqual(cmd_cmd[1], "/c")
            self.assertTrue(cmd_cmd[2].lower().endswith(".cmd"), f"Expected helper .cmd path, got: {cmd_cmd}")
            self.assertNotIn('"', cmd_cmd[2])
            bat_text = Path(cmd_cmd[2]).read_text(encoding="utf-8")
            self.assertIn(str(cfg), bat_text)

    def test_open_in_terminal_windows_falls_back_on_windowsapps_oserror(self) -> None:
        import backend.fastfetch_runner as runner

        calls: list[list[str]] = []

        def fake_popen(cmd, **kwargs):
            calls.append(cmd)
            if cmd[0] == "wt":
                raise OSError(1920, "The file cannot be accessed by the system")
            return mock.Mock()

        def fake_which(name: str):
            mapping = {
                "wt": r"C:\Users\Test\AppData\Local\Microsoft\WindowsApps\wt.EXE",
                "alacritty": r"C:\Program Files\Alacritty\alacritty.exe",
                "pwsh": r"C:\Users\Test\AppData\Local\Microsoft\WindowsApps\pwsh.EXE",
                "powershell": r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe",
                "fastfetch": r"C:\fastfetch\fastfetch.exe",
            }
            return mapping.get(name)

        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch("backend.fastfetch_runner.IS_WINDOWS", True), \
                 mock.patch("backend.fastfetch_runner.DATA_DIR", Path(tmp)), \
                 mock.patch("backend.fastfetch_runner.shutil.which", side_effect=fake_which), \
                 mock.patch("backend.fastfetch_runner.subprocess.Popen", side_effect=fake_popen):
                res = runner.open_in_terminal(custom_jsonc='{"modules": ["os"]}')

        self.assertTrue(res["ok"])
        self.assertEqual(res["terminal"], "alacritty")
        # Must not try to run inaccessible WindowsApps pwsh stub inside alacritty
        alac_call = [c for c in calls if c[0] == "alacritty"][0]
        self.assertNotIn("WindowsApps", " ".join(alac_call))

    def test_find_missing_command_windows_handles_backslashes_powershell_and_etc(self) -> None:
        import backend.fastfetch_runner as runner

        with mock.patch("backend.fastfetch_runner.IS_WINDOWS", True):
            # POSIX /etc without trailing slash must still be filtered
            self.assertIsNotNone(runner._find_missing_command('find /etc -name "*.conf"'))

            # Valid PowerShell command module must NOT be filtered as POSIX bash
            with mock.patch("backend.fastfetch_runner.shutil.which", side_effect=lambda c: r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" if c.lower() == "powershell" else None):
                self.assertIsNone(
                    runner._find_missing_command('powershell -NoProfile -Command "Write-Output $(Get-Date)"')
                )

    @unittest.skipUnless(os.name == "nt", "needs a real Windows path; POSIX temp paths are filtered by design")
    def test_find_missing_command_keeps_backslashes_in_unquoted_windows_path(self) -> None:
        import backend.fastfetch_runner as runner

        with mock.patch("backend.fastfetch_runner.IS_WINDOWS", True):
            with tempfile.TemporaryDirectory() as tmp:
                exe = Path(tmp) / "mytool.exe"
                exe.write_bytes(b"")
                self.assertIsNone(runner._find_missing_command(str(exe)))

    def test_convert_svg_to_png_windows_chromium_uses_isolated_user_data_dir(self) -> None:
        import backend.fastfetch_runner as runner

        captured_cmds: list[list[str]] = []

        def fake_run(cmd, **kwargs):
            captured_cmds.append(cmd)
            for arg in cmd:
                if str(arg).startswith("--screenshot="):
                    Path(str(arg).split("=", 1)[1]).write_bytes(b"\x89PNG\r\n\x1a\n1234")
            return mock.Mock(returncode=0)

        with tempfile.TemporaryDirectory() as tmp:
            svg = Path(tmp) / "logo.svg"
            png = Path(tmp) / "logo.png"
            svg.write_text("<svg xmlns='http://www.w3.org/2000/svg'></svg>", encoding="utf-8")

            with mock.patch("backend.fastfetch_runner.IS_WINDOWS", True), \
                 mock.patch("backend.fastfetch_runner.shutil.which", return_value=None), \
                 mock.patch("backend.fastfetch_runner._find_windows_chromium", return_value=r"C:\Edge\msedge.exe"), \
                 mock.patch("backend.fastfetch_runner.subprocess.run", side_effect=fake_run):
                ok = runner._convert_svg_to_png(svg, png)

        self.assertTrue(ok)
        self.assertTrue(captured_cmds)
        self.assertTrue(any(str(a).startswith("--user-data-dir=") for a in captured_cmds[0]))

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
        self.assertIn("--disable-background-mode", cmd)
        self.assertTrue(any(arg.startswith("--user-data-dir=") for arg in cmd))
        fake_proc.wait.assert_called_once()

    def test_find_macos_app_browser_discovers_chrome_or_brave(self) -> None:
        import desktop_app

        with tempfile.TemporaryDirectory() as tmp:
            fake_chrome = Path(tmp) / "Google Chrome.app" / "Contents" / "MacOS" / "Google Chrome"
            fake_chrome.parent.mkdir(parents=True, exist_ok=True)
            fake_chrome.write_bytes(b"#!/bin/sh\n")
            os.chmod(fake_chrome, 0o755)

            found = desktop_app.find_macos_app_browser(app_roots=[Path(tmp)])
            self.assertEqual(found, str(fake_chrome))

    def test_launch_macos_app_window_passes_app_url_and_profile(self) -> None:
        import desktop_app

        fake_proc = mock.Mock()
        fake_proc.wait.return_value = 0

        with mock.patch("desktop_app.find_macos_app_browser", return_value="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"), \
             mock.patch("desktop_app.subprocess.Popen", return_value=fake_proc) as mock_popen:
            launched = desktop_app.launch_macos_app_window("http://127.0.0.1:8765")

        self.assertTrue(launched)
        cmd = mock_popen.call_args.args[0]
        self.assertEqual(cmd[0], "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
        self.assertIn("--app=http://127.0.0.1:8765", cmd)
        self.assertIn("--window-size=1380,860", cmd)
        self.assertTrue(any(arg.startswith("--user-data-dir=") for arg in cmd))
        fake_proc.wait.assert_called_once()


class TestMacOSSupport(unittest.TestCase):
    def test_build_terminal_command_macos_terminal_and_iterm2_create_command_helper(self) -> None:
        import backend.fastfetch_runner as runner

        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "My Folder" / "terminal_preview.jsonc"
            cfg.parent.mkdir(parents=True, exist_ok=True)
            cfg.write_text("{}", encoding="utf-8")

            with mock.patch("backend.fastfetch_runner.find_fastfetch_bin", return_value="/opt/homebrew/bin/fastfetch"):
                term_cmd = runner.build_terminal_command("terminal", cfg, platform="darwin")
                self.assertEqual(term_cmd[:3], ["open", "-a", "Terminal"])
                helper = Path(term_cmd[3])
                self.assertTrue(helper.name.endswith(".command"))
                self.assertTrue(helper.is_file())
                script = helper.read_text(encoding="utf-8")
                self.assertIn("/opt/homebrew/bin/fastfetch", script)
                self.assertIn(str(cfg), script)

                iterm_cmd = runner.build_terminal_command("iterm2", cfg, platform="darwin")
                self.assertEqual(iterm_cmd[:3], ["open", "-a", "iTerm"])

                kitty_cmd = runner.build_terminal_command("kitty", cfg, platform="darwin")
                self.assertIn("sh", kitty_cmd)
                self.assertIn("-c", kitty_cmd)

    def test_detect_macos_nerd_font_scans_font_dirs(self) -> None:
        import backend.fastfetch_runner as runner

        with tempfile.TemporaryDirectory() as tmp:
            fdir = Path(tmp)
            (fdir / "JetBrainsMonoNerdFont-Regular.ttf").write_bytes(b"")
            self.assertTrue(runner._detect_macos_nerd_font(font_dirs=[fdir]))

        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch("backend.fastfetch_runner.shutil.which", return_value=None):
                self.assertFalse(runner._detect_macos_nerd_font(font_dirs=[Path(tmp)]))

    def test_find_missing_command_filters_linux_proc_on_macos(self) -> None:
        import backend.fastfetch_runner as runner

        with mock.patch("backend.fastfetch_runner.IS_MACOS", True), \
             mock.patch("backend.fastfetch_runner.IS_WINDOWS", False):
            self.assertEqual(runner._find_missing_command("cat /etc/os-release"), "linux-proc")
            self.assertEqual(runner._find_missing_command("cat /proc/cpuinfo"), "linux-proc")

    def test_convert_svg_to_png_macos_qlmanage_fallback(self) -> None:
        import backend.fastfetch_runner as runner

        def fake_run(cmd, **kwargs):
            if "qlmanage" in str(cmd[0]):
                out_dir = Path(cmd[cmd.index("-o") + 1])
                svg_name = Path(cmd[-1]).name
                (out_dir / f"{svg_name}.png").write_bytes(b"\x89PNG\r\n\x1a\n1234")
            return mock.Mock(returncode=0)

        with tempfile.TemporaryDirectory() as tmp:
            svg = Path(tmp) / "logo.svg"
            png = Path(tmp) / "logo.png"
            svg.write_text("<svg xmlns='http://www.w3.org/2000/svg'></svg>", encoding="utf-8")

            with mock.patch("backend.fastfetch_runner.IS_MACOS", True), \
                 mock.patch("backend.fastfetch_runner.IS_WINDOWS", False), \
                 mock.patch("backend.fastfetch_runner.shutil.which", side_effect=lambda c: "/usr/bin/qlmanage" if c == "qlmanage" else None), \
                 mock.patch("backend.fastfetch_runner.subprocess.run", side_effect=fake_run):
                ok = runner._convert_svg_to_png(svg, png)

            self.assertTrue(ok)
            self.assertTrue(png.is_file())

    def test_anime_cutouts_have_their_own_collection(self) -> None:
        from backend.collections import discover_logos

        by_collection: dict[str, set[str]] = {}
        for logo in discover_logos():
            by_collection.setdefault(logo["collection"], set()).add(Path(logo["relPath"]).name)
        images = REPO_ROOT / "assets" / "builtin-logos" / "images"
        self.assertEqual(by_collection["anime_cutouts"], {p.name for p in images.glob("*.webp")})
        self.assertIn("arch_carbon.png", by_collection["studio"])


if __name__ == "__main__":
    unittest.main()
