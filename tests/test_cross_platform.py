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


if __name__ == "__main__":
    unittest.main()
