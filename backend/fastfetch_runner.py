"""Fastfetch execution, live PTY preview, asset resolution, apply & backup manager."""

from __future__ import annotations

import copy
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path
from typing import Any

from .ansi import ansi_to_html
from .collections import (
    BACKUPS_DIR,
    COLLECTIONS,
    DATA_DIR,
    IS_MACOS,
    IS_WINDOWS,
    REPOS_DIR,
    STATE_FILE,
    UPLOADS_DIR,
    discover_presets,
    ensure_lfs_hydrated,
    find_fastfetch_bin,
    get_collection_root,
    subprocess_kwargs,
)
from .jsonc import IMAGE_EXTENSIONS, IMAGE_LOGO_TYPES, parse_jsonc

if not IS_WINDOWS:
    import fcntl
    import pty
    import select
    import termios

FASTFETCH_CONFIG_DIR = Path(
    os.environ.get("FASTFETCH_CONFIG_DIR") or Path.home() / ".config" / "fastfetch"
)
FASTFETCH_CONFIG_FILE = FASTFETCH_CONFIG_DIR / "config.jsonc"
STUDIO_ASSETS_DIR = FASTFETCH_CONFIG_DIR / "studio-assets"


def load_state() -> dict[str, Any]:
    if STATE_FILE.is_file():
        try:
            data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {"activePresetId": None, "favorites": [], "activeLogoOverride": None}


def save_state(state: dict[str, Any]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
    tmp.replace(STATE_FILE)


def _detect_windows_nerd_font() -> bool:
    """Check standard Windows Fonts folders and Registry for any installed Nerd Font."""
    font_dirs: list[Path] = []
    windir = os.environ.get("WINDIR")
    if windir:
        font_dirs.append(Path(windir) / "Fonts")
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        font_dirs.append(Path(local_app_data) / "Microsoft" / "Windows" / "Fonts")

    for fdir in font_dirs:
        if not fdir.is_dir():
            continue
        try:
            for entry in fdir.iterdir():
                low = entry.name.lower()
                if "nerd" in low or "nf-" in low or "nf." in low or "nerdfont" in low:
                    return True
        except OSError:
            continue

    try:
        import winreg

        reg_path = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts"
        for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
            try:
                with winreg.OpenKey(hive, reg_path) as key:
                    idx = 0
                    while True:
                        name, val, _ = winreg.EnumValue(key, idx)
                        low = f"{name} {val}".lower()
                        if "nerd" in low or "nerdfont" in low:
                            return True
                        idx += 1
            except OSError:
                continue
    except Exception:
        pass
    return False


def _detect_macos_nerd_font(font_dirs: list[Path] | None = None) -> bool:
    """Check standard macOS Font folders (and optional fc-list) for any installed Nerd Font."""
    dirs = font_dirs if font_dirs is not None else [
        Path.home() / "Library" / "Fonts",
        Path("/Library/Fonts"),
        Path("/System/Library/Fonts"),
    ]
    for fdir in dirs:
        if not fdir.is_dir():
            continue
        try:
            for entry in fdir.rglob("*"):
                if not entry.is_file():
                    continue
                low = entry.name.lower()
                if "nerd" in low or "nf-" in low or "nf." in low or "nerdfont" in low:
                    return True
        except OSError:
            continue

    fc_list = shutil.which("fc-list") or (
        "/opt/homebrew/bin/fc-list" if os.path.isfile("/opt/homebrew/bin/fc-list") else None
    )
    if fc_list:
        try:
            out = subprocess.run(
                [fc_list, ":", "family"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=3,
            )
            if "nerd" in out.stdout.lower():
                return True
        except Exception:
            pass
    return False


_MACOS_TERMINAL_APPS: dict[str, tuple[str, str | None]] = {
    "kitty": ("kitty.app", "Contents/MacOS/kitty"),
    "ghostty": ("Ghostty.app", "Contents/MacOS/ghostty"),
    "wezterm": ("WezTerm.app", "Contents/MacOS/wezterm"),
    "iterm2": ("iTerm.app", None),
    "alacritty": ("Alacritty.app", "Contents/MacOS/alacritty"),
    "warp": ("Warp.app", None),
    "terminal": ("Terminal.app", None),
}


def _find_macos_terminal_app(term: str) -> Path | None:
    """Locate a macOS terminal .app bundle in /Applications, ~/Applications, or System Utilities."""
    entry = _MACOS_TERMINAL_APPS.get(term)
    if not entry:
        return None
    app_bundle = entry[0]
    roots = [
        Path("/Applications"),
        Path.home() / "Applications",
        Path("/System/Applications/Utilities"),
        Path("/System/Applications"),
    ]
    for root in roots:
        cand = root / app_bundle
        if cand.is_dir():
            return cand
    return None


def _find_macos_terminal_bin(term: str) -> str | None:
    """Locate a CLI executable for a macOS terminal (PATH, Homebrew, or inside its .app bundle)."""
    found = shutil.which(term)
    if found:
        return found
    for prefix in ("/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"):
        cand = Path(prefix) / term
        if cand.is_file() and os.access(cand, os.X_OK):
            return str(cand)
    entry = _MACOS_TERMINAL_APPS.get(term)
    if entry and entry[1]:
        app_path = _find_macos_terminal_app(term)
        if app_path:
            bin_path = app_path / entry[1]
            if bin_path.is_file() and os.access(bin_path, os.X_OK):
                return str(bin_path)
    return None


def _detect_macos_terminals() -> list[str]:
    """Return available macOS terminal emulators in preferred order."""
    found: list[str] = []
    for term in ("kitty", "ghostty", "wezterm", "iterm2", "alacritty", "warp", "terminal"):
        if term in ("iterm2", "warp", "terminal"):
            if _find_macos_terminal_app(term) is not None:
                found.append(term)
        elif _find_macos_terminal_bin(term) is not None:
            found.append(term)
    return found


def get_system_info() -> dict[str, Any]:
    ff_bin = shutil.which("fastfetch") or find_fastfetch_bin()
    version = "Not installed"
    if ff_bin:
        try:
            out = subprocess.run(
                [ff_bin, "--version"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=3,
                **subprocess_kwargs(),
            )
            version = out.stdout.strip().splitlines()[0] if out.stdout.strip() else "Installed"
        except Exception:
            version = "Installed"

    terminals = []
    if IS_WINDOWS:
        for term in ("wt", "wezterm", "alacritty", "pwsh", "powershell", "cmd"):
            if shutil.which(term):
                terminals.append(term)
    elif IS_MACOS:
        terminals = _detect_macos_terminals()
    else:
        for term in ("kitty", "alacritty", "wezterm", "ghostty", "konsole", "foot", "gnome-terminal"):
            if shutil.which(term):
                terminals.append(term)

    has_nerd_font = False
    if IS_WINDOWS:
        has_nerd_font = _detect_windows_nerd_font()
    elif IS_MACOS:
        has_nerd_font = _detect_macos_nerd_font()
    elif shutil.which("fc-list"):
        try:
            out = subprocess.run(
                ["fc-list", ":", "family"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=3,
            )
            has_nerd_font = "nerd" in out.stdout.lower()
        except Exception:
            pass

    return {
        "platform": sys.platform,
        "isWindows": IS_WINDOWS,
        "isMacOS": IS_MACOS,
        "fastfetchInstalled": bool(ff_bin),
        "fastfetchVersion": version,
        "configPath": str(FASTFETCH_CONFIG_FILE),
        "hasActiveConfig": FASTFETCH_CONFIG_FILE.is_file(),
        "terminals": terminals,
        "hasNerdFont": has_nerd_font,
    }


def find_preset_by_id(preset_id: str) -> dict[str, Any] | None:
    if ":" not in preset_id:
        return None
    col_id, _ = preset_id.split(":", 1)
    for preset in discover_presets(col_id):
        if preset["id"] == preset_id:
            return preset
    return None


def _resolve_asset_path(source: str, preset_file: Path | None, repo_root: Path | None) -> Path | None:
    """Resolve a logo source string to an actual local file path if one exists."""
    if not source or "\n" in source or source.startswith("$("):
        return None

    expanded = os.path.expandvars(os.path.expanduser(source.strip()))
    p = Path(expanded)
    if p.is_absolute() and p.is_file():
        return p

    search_candidates: list[Path] = []
    cleaned = source.replace("$HOME", "").replace("~", "").lstrip("/")
    sub_variants = [source]
    for prefix in (".config/fastfetch/", ".local/share/fastfetch/", "fastfetch/"):
        if cleaned.startswith(prefix):
            sub_variants.append(cleaned[len(prefix) :])
    basename = Path(cleaned).name

    # Prioritize files adjacent to the preset itself (critical for FastCat & per-theme folders)
    if preset_file:
        for sub in sub_variants:
            search_candidates.append(preset_file.parent / sub)
            search_candidates.append(preset_file.parent.parent / sub)
        if basename and "." in basename:
            search_candidates.append(preset_file.parent / basename)
            search_candidates.append(preset_file.parent.parent / basename)

    if repo_root:
        for sub in sub_variants:
            search_candidates.append(repo_root / sub)
            search_candidates.append(repo_root / "Configs/.config/fastfetch" / sub)

        # Fallback: match by basename inside repo
        if basename and "." in basename:
            for root_dir, dirnames, filenames in os.walk(repo_root):
                dirnames[:] = [d for d in dirnames if d != ".git"]
                if basename in filenames:
                    search_candidates.append(Path(root_dir) / basename)
                    break

    for cand in search_candidates:
        try:
            if cand.is_file():
                return cand.resolve()
        except OSError:
            continue
    return None


def _is_image_file(path: Path | None, source: str = "") -> bool:
    if path and path.suffix.lower() in IMAGE_EXTENSIONS:
        return True
    return any(source.lower().endswith(ext) for ext in IMAGE_EXTENSIONS)


SHELL_BUILTINS = {
    "echo", "printf", "if", "then", "else", "elif", "fi", "for", "in", "do", "done",
    "while", "until", "case", "esac", "test", "[", "[[", "true", "false", "export",
    "local", "readonly", "set", "unset", "read", "cd", "pwd", "exit", "return",
    "eval", "exec", "command", "type", "shift", "source", ".", "sh", "bash", "zsh",
    "env", "let", "break", "continue", "trap", "wait", "umask", "ulimit", "hash",
}

HYPRLAND_ONLY_CMDS = {"hyprctl", "hyprpm", "hyprpaper", "hyprlock", "hypridle"}


def _extract_shell_commands(cmd_text: str) -> list[str]:
    """Extract executable names invoked at command positions in a shell snippet."""
    import re
    import shlex

    # Strip arithmetic expansions $(( ... )) and single-quoted strings so regex '|' or math vars aren't misread as commands
    scrubbed = re.sub(r"\$\(\(.*?\)\)", "0", cmd_text, flags=re.S)
    scrubbed = re.sub(r"'[^']*'", "''", scrubbed)

    commands: list[str] = []
    # Split on shell control operators & command substitution $( / backticks
    segments = re.split(r"(?:\|\||&&|[;|`]|\$\(|\n)", scrubbed)
    for seg in segments:
        seg = seg.strip().lstrip("(").strip()
        if not seg or seg.startswith("#"):
            continue
        try:
            tokens = shlex.split(seg, comments=False, posix=not IS_WINDOWS)
        except ValueError:
            tokens = seg.split()

        for tok in tokens:
            if not tok:
                continue
            # Skip leading env var assignments like LANG=C or birth_install=
            if re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", tok):
                continue
            cleaned = tok.strip("()\"'")
            if not cleaned or cleaned.isdigit() or cleaned.startswith(("-", "$", ">", "<", "2>", "&", "''")):
                break
            commands.append(cleaned)
            break

    return commands


WINDOWS_CMD_BUILTINS = {"echo", "ver", "set", "dir", "type", "for", "if", "cd", "cls", "title", "color"}
POSIX_ONLY_TOKENS = {
    "stat", "uname", "pacman", "dpkg", "rpm", "flatpak", "snap", "xbps-query",
    "nix-store", "hyprctl", "swaymsg", "wmctrl", "xrandr", "lspci", "lsblk",
    "lscpu", "uptime", "free", "df", "du", "cat", "date", "printf", "readlink",
    "realpath", "systemctl", "loginctl", "xdg-open", "awk", "sed", "grep",
    "cut", "tr", "wc", "head", "tail", "sort", "uniq", "bash", "zsh", "sh",
}


def _find_missing_command(cmd_text: str, shell: str | None = None) -> str | None:
    """Return the first unavailable executable referenced by a command module, or None."""
    import re

    if IS_WINDOWS:
        # Allow native PowerShell command modules without running POSIX bash heuristics on them.
        if shell and Path(shell).stem.lower() in ("powershell", "pwsh"):
            ps_bin = shutil.which(shell) or shutil.which("powershell") or shutil.which("pwsh")
            return None if ps_bin else Path(shell).name
        ps_match = re.match(r'^\s*(?:"([^"]+)"|\'([^\']+)\'|([^\s]+))', cmd_text)
        if ps_match:
            first_tok = next((g for g in ps_match.groups() if g), "")
            if Path(first_tok).stem.lower() in ("powershell", "pwsh"):
                return None if (shutil.which(first_tok) or os.path.isfile(first_tok)) else Path(first_tok).name

        # On Windows, Fastfetch executes command modules through cmd.exe by default,
        # so POSIX bash one-liners (e.g. $(stat -c %W /), /etc/os-release, var=...) fail.
        if re.search(r"\$\(|\[\[|\b(?:elif|fi|done|esac)\b", cmd_text):
            return "posix-shell"
        if re.search(r"(?:^|[\s\"'])/(?:etc|proc|sys|usr|var|bin|dev|home)(?:/|\b)", cmd_text):
            return "posix-path"
        if re.match(r"^\s*[A-Za-z_][A-Za-z0-9_]*=", cmd_text):
            return "posix-shell"
        for cmd in _extract_shell_commands(cmd_text):
            base = Path(cmd).name if ("/" in cmd or "\\" in cmd) else cmd
            low = base.lower()
            if low in WINDOWS_CMD_BUILTINS:
                continue
            if low in POSIX_ONLY_TOKENS or low in HYPRLAND_ONLY_CMDS:
                return base
            if not re.match(r"^[A-Za-z0-9_.:/\\+-]+$", cmd):
                continue
            if "/" in cmd and not re.match(r"^[A-Za-z]:", cmd):
                return base
            if "\\" in cmd or re.match(r"^[A-Za-z]:", cmd):
                expanded = os.path.expandvars(os.path.expanduser(cmd))
                if not (os.path.isfile(expanded) or shutil.which(expanded)):
                    return base
                continue
            if not shutil.which(cmd):
                return base
        return None

    if IS_MACOS:
        # Filter Linux-only procfs/sysfs/os-release probes that fail on macOS
        if re.search(r"(?:^|[\s\"'])(?:/proc/|/sys/class/|/etc/os-release\b)", cmd_text):
            return "linux-proc"

    for cmd in _extract_shell_commands(cmd_text):
        base = Path(cmd).name if "/" in cmd else cmd
        if base in SHELL_BUILTINS:
            continue
        # Only check plausible command names / paths
        if not re.match(r"^[A-Za-z0-9_./+-]+$", cmd):
            continue
        # Hyprland tools fail outside an active Hyprland session even if installed
        if base in HYPRLAND_ONLY_CMDS:
            if not shutil.which(cmd) or not os.environ.get("HYPRLAND_INSTANCE_SIGNATURE"):
                return base
            continue
        if "/" in cmd:
            expanded = os.path.expandvars(os.path.expanduser(cmd))
            if not (os.path.isfile(expanded) and os.access(expanded, os.X_OK)):
                return base
        elif not shutil.which(cmd):
            if IS_MACOS and any(
                os.path.isfile(os.path.join(p, cmd)) and os.access(os.path.join(p, cmd), os.X_OK)
                for p in ("/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin")
            ):
                continue
            return base
    return None


def _sanitize_command_modules(cfg: dict[str, Any]) -> tuple[bool, list[str]]:
    """Filter out Fastfetch 'command' modules whose binaries are unavailable on this system."""
    modules = cfg.get("modules")
    if not isinstance(modules, list):
        return False, []

    kept: list[Any] = []
    skipped_cmds: list[str] = []

    for mod in modules:
        if isinstance(mod, dict) and str(mod.get("type", "")).lower() == "command":
            text = mod.get("text")
            if isinstance(text, str) and text.strip():
                shell_val = mod.get("shell") if isinstance(mod.get("shell"), str) else None
                missing = _find_missing_command(text, shell=shell_val)
                if missing:
                    skipped_cmds.append(missing)
                    continue
        kept.append(mod)

    if skipped_cmds:
        cfg["modules"] = kept
        return True, skipped_cmds
    return False, []


def prepare_config(
    raw_text: str,
    preset_file: Path | None = None,
    repo_root: Path | None = None,
    logo_override: dict[str, Any] | None = None,
    for_preview: bool = False,
    copy_assets_for_apply: bool = False,
) -> tuple[str, dict[str, Any]]:
    """Resolve asset paths and apply logo overrides.

    Returns (final_jsonc_text, info_dict).
    """
    info: dict[str, Any] = {
        "logoImagePath": None,
        "logoNotice": None,
        "mutated": False,
    }

    try:
        data = parse_jsonc(raw_text)
    except Exception:
        return raw_text, info

    if not isinstance(data, dict):
        return raw_text, info

    cfg = copy.deepcopy(data)
    mutated = False

    # 1. Apply explicit logo override if requested
    if logo_override and logo_override.get("mode") and logo_override.get("mode") != "preset":
        mode = logo_override["mode"]
        mutated = True
        if mode == "default":
            cfg.pop("logo", None)
        elif mode == "small":
            cfg["logo"] = {"type": "small", "padding": {"top": 1, "right": 2}}
        elif mode == "none":
            cfg["logo"] = {"type": "none"}
        elif mode == "image":
            img_path = Path(str(logo_override.get("path", "")))
            if img_path.is_file():
                ensure_lfs_hydrated(img_path)
                target_path = img_path
                if copy_assets_for_apply:
                    target_path = _copy_asset_to_studio(img_path)

                protocol = str(logo_override.get("protocol", "auto") or "auto").lower()
                if protocol not in ("auto", "kitty", "kitty-direct", "kitty-icat", "chafa", "sixel", "iterm"):
                    protocol = "auto"

                width = max(6, min(80, int(logo_override.get("width") or 28)))
                raw_height = logo_override.get("height")
                height = max(4, min(50, int(raw_height))) if raw_height and int(raw_height) > 0 else None
                preserve = bool(logo_override.get("preserveAspectRatio", True))
                pad_top = max(0, min(12, int(logo_override.get("paddingTop", 1))))
                pad_left = max(0, min(12, int(logo_override.get("paddingLeft", 1))))
                pad_right = max(0, min(12, int(logo_override.get("paddingRight", 2))))

                logo_cfg: dict[str, Any] = {
                    "type": protocol,
                    "source": str(target_path),
                    "width": width,
                    "preserveAspectRatio": preserve,
                    "padding": {
                        "top": pad_top,
                        "left": pad_left,
                        "right": pad_right,
                    },
                }
                if height is not None:
                    logo_cfg["height"] = height

                cfg["logo"] = logo_cfg
                info["logoImagePath"] = str(img_path)
                info["logoSizing"] = {
                    "width": width,
                    "height": height,
                    "preserveAspectRatio": preserve,
                    "paddingTop": pad_top,
                    "paddingLeft": pad_left,
                    "paddingRight": pad_right,
                    "protocol": protocol,
                }
        elif mode == "ascii":
            ascii_path = Path(str(logo_override.get("path", "")))
            if ascii_path.is_file():
                target_path = ascii_path
                if copy_assets_for_apply:
                    target_path = _copy_asset_to_studio(ascii_path)
                cfg["logo"] = {
                    "type": "file",
                    "source": str(target_path),
                    "padding": {"top": 1, "right": 2},
                }
        elif mode == "distro":
            distro_name = str(logo_override.get("distro", "") or "").strip()
            if distro_name:
                pad_top = max(0, min(12, int(logo_override.get("paddingTop", 1))))
                pad_right = max(0, min(12, int(logo_override.get("paddingRight", 2))))
                logo_cfg_d: dict[str, Any] = {
                    "type": "builtin",
                    "source": distro_name,
                    "padding": {"top": pad_top, "right": pad_right},
                }
                color_accent = str(logo_override.get("color", "") or "").strip()
                if color_accent and color_accent != "auto":
                    logo_cfg_d["color"] = {"1": color_accent, "2": color_accent}
                cfg["logo"] = logo_cfg_d

    # 2. Inspect and resolve logo paths inside config
    logo = cfg.get("logo")
    if isinstance(logo, dict):
        src = str(logo.get("source", "") or "")
        ltype = str(logo.get("type", "") or "").lower()

        if src and ltype not in ("data", "data-raw", "builtin", "small", "none"):
            resolved = _resolve_asset_path(src, preset_file, repo_root)
            if resolved:
                if _is_image_file(resolved, src):
                    ensure_lfs_hydrated(resolved)
                    info["logoImagePath"] = str(resolved)
                if copy_assets_for_apply:
                    copied = _copy_asset_to_studio(resolved)
                    if str(copied) != src:
                        logo["source"] = str(copied)
                        mutated = True
                elif str(resolved) != src:
                    logo["source"] = str(resolved)
                    mutated = True
            else:
                # Could be a built-in OS logo name (like "arch", "arch_small", "nixos") or missing file
                looks_like_path = "/" in src or "\\" in src or "." in src or src.startswith(("~", "$"))
                if looks_like_path or ltype in ("file", "file-raw", "kitty", "kitty-direct", "kitty-icat", "sixel", "iterm", "chafa"):
                    # Missing local asset (e.g. HyDE wallpaper/script path): gracefully fall back
                    if for_preview or copy_assets_for_apply:
                        cfg["logo"] = {"padding": logo.get("padding", {"top": 1})}
                        mutated = True
                        info["logoNotice"] = (
                            f"Preset referenced '{src}' (not found locally) — using default OS logo. "
                            "Use 'Swap Logo' to pick any custom sticker or ASCII art!"
                        )
        elif ltype in ("kitty", "kitty-direct", "kitty-icat", "sixel", "iterm", "chafa") and not src:
            if for_preview:
                cfg["logo"] = {"padding": logo.get("padding", {"top": 1})}
                mutated = True

        # In web preview mode, render image logos cleanly alongside text instead of raw Kitty graphics escapes
        if for_preview and info["logoImagePath"]:
            cfg["logo"] = {"type": "none"}
            mutated = True

    # 3. Remove broken 'command' modules whose tools aren't available (e.g. hyprctl on KDE/GNOME)
    cmd_mutated, skipped_cmds = _sanitize_command_modules(cfg)
    if cmd_mutated:
        mutated = True
        unique_missing = ", ".join(dict.fromkeys(skipped_cmds))
        cmd_note = f"Auto-skipped unavailable command module(s): {unique_missing}"
        if info["logoNotice"]:
            info["logoNotice"] = f"{info['logoNotice']} · {cmd_note}"
        else:
            info["logoNotice"] = cmd_note

    info["mutated"] = mutated
    if not mutated:
        return raw_text, info

    header = "// Generated by Fastfetch Studio\n"
    return header + json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", info


def _copy_asset_to_studio(src: Path) -> Path:
    STUDIO_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    # Use a deterministic collision-free filename
    parent_tag = src.parent.name.replace(" ", "_")
    safe_name = f"{parent_tag}_{src.name}".replace(" ", "_")
    dest = STUDIO_ASSETS_DIR / safe_name
    if not dest.exists() or dest.stat().st_size != src.stat().st_size:
        shutil.copy2(src, dest)
    return dest


def _run_fastfetch_windows(
    ff_bin: str,
    tmp_path: str,
    cols: int = 132,
    rows: int = 50,
    timeout: float = 8.0,
) -> tuple[str, str, int]:
    """Execute fastfetch on Windows with --pipe false to capture full UTF-8 ANSI output."""
    env = os.environ.copy()
    env["TERM"] = "xterm-256color"
    env["COLORTERM"] = "truecolor"
    env["COLUMNS"] = str(cols)
    env["LINES"] = str(rows)
    env["PYTHONIOENCODING"] = "utf-8"
    env.pop("KITTY_WINDOW_ID", None)
    env.pop("WEZTERM_PANE", None)

    try:
        res = subprocess.run(
            [ff_bin, "--config", tmp_path, "--pipe", "false"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            env=env,
            **subprocess_kwargs("win32"),
        )
        raw_output = res.stdout or ""
        err_output = (res.stderr or "").strip()
        if not raw_output and err_output:
            raw_output = err_output
        return raw_output, err_output if res.returncode != 0 else "", res.returncode
    except subprocess.TimeoutExpired:
        return "", "fastfetch timed out while generating preview.", 124
    except Exception as exc:
        return "", str(exc), 1
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


def run_fastfetch_pty(config_text: str, cols: int = 132, rows: int = 50, timeout: float = 8.0) -> tuple[str, str, int]:
    """Execute fastfetch inside a PTY (Unix) or UTF-8 pipe-false subprocess (Windows) for ANSI output."""
    ff_bin = shutil.which("fastfetch") or find_fastfetch_bin()
    if not ff_bin:
        return "", "fastfetch is not installed on this system.", 127

    with tempfile.NamedTemporaryFile(mode="w", suffix=".jsonc", delete=False, encoding="utf-8") as tmp:
        tmp.write(config_text)
        tmp_path = tmp.name

    if IS_WINDOWS:
        return _run_fastfetch_windows(ff_bin, tmp_path, cols=cols, rows=rows, timeout=timeout)

    master_fd, slave_fd = pty.openpty()
    try:
        # Set PTY window size so fastfetch formats columns cleanly
        winsize = struct.pack("HHHH", rows, cols, 0, 0)
        fcntl.ioctl(slave_fd, termios.TIOCSWINSZ, winsize)

        env = os.environ.copy()
        env["TERM"] = "xterm-256color"
        env["COLORTERM"] = "truecolor"
        env["LANG"] = env.get("LANG") or "en_US.UTF-8"
        env["LC_ALL"] = env.get("LC_ALL") or "en_US.UTF-8"
        if IS_MACOS:
            extra_paths = ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"]
            cur_path = env.get("PATH", "")
            parts = [p for p in cur_path.split(":") if p]
            for ep in reversed(extra_paths):
                if ep not in parts:
                    parts.insert(0, ep)
            env["PATH"] = ":".join(parts)
        # Prevent kitty/sixel/iterm probing hangs in non-interactive PTY
        env.pop("KITTY_WINDOW_ID", None)
        env.pop("WEZTERM_PANE", None)
        env.pop("ITERM_SESSION_ID", None)

        proc = subprocess.Popen(
            [ff_bin, "--config", tmp_path, "--pipe", "false"],
            stdin=slave_fd,
            stdout=slave_fd,
            stderr=slave_fd,
            env=env,
            close_fds=True,
        )
        os.close(slave_fd)
        slave_fd = -1

        chunks: list[bytes] = []
        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                proc.kill()
                break
            rlist, _, _ = select.select([master_fd], [], [], min(0.2, remaining))
            if rlist:
                try:
                    data = os.read(master_fd, 8192)
                    if not data:
                        break
                    chunks.append(data)
                except OSError:
                    break
            elif proc.poll() is not None:
                # Drain any remaining buffered bytes
                while True:
                    r2, _, _ = select.select([master_fd], [], [], 0.05)
                    if not r2:
                        break
                    try:
                        data = os.read(master_fd, 8192)
                        if not data:
                            break
                        chunks.append(data)
                    except OSError:
                        break
                break

        ret = proc.wait(timeout=2)
        raw_output = b"".join(chunks).decode("utf-8", errors="replace")
        return raw_output, "", ret
    except Exception as exc:
        return "", str(exc), 1
    finally:
        if slave_fd >= 0:
            try:
                os.close(slave_fd)
            except OSError:
                pass
        try:
            os.close(master_fd)
        except OSError:
            pass
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


def preview_preset(
    preset_id: str | None = None,
    custom_jsonc: str | None = None,
    logo_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Generate a live HTML + plain-text Fastfetch preview."""
    preset_file: Path | None = None
    repo_root: Path | None = None
    raw_text = custom_jsonc

    if preset_id == "__current__":
        if FASTFETCH_CONFIG_FILE.is_file():
            raw_text = raw_text if raw_text is not None else FASTFETCH_CONFIG_FILE.read_text(encoding="utf-8", errors="replace")
            preset_file = FASTFETCH_CONFIG_FILE
        else:
            raw_text = raw_text if raw_text is not None else "{}"
    elif preset_id:
        preset = find_preset_by_id(preset_id)
        if not preset:
            return {"ok": False, "error": f"Preset not found: {preset_id}"}
        preset_file = Path(preset["filePath"])
        repo_root = get_collection_root(preset["collection"])
        if raw_text is None:
            raw_text = preset_file.read_text(encoding="utf-8", errors="replace")

    if raw_text is None:
        raw_text = "{}"

    prepared, info = prepare_config(
        raw_text=raw_text,
        preset_file=preset_file,
        repo_root=repo_root,
        logo_override=logo_override,
        for_preview=True,
        copy_assets_for_apply=False,
    )

    raw_ansi, err, code = run_fastfetch_pty(prepared)
    html_out, plain_out = ansi_to_html(raw_ansi)

    return {
        "ok": True,
        "exitCode": code,
        "error": err or None,
        "html": html_out,
        "plain": plain_out,
        "rawJsonc": raw_text,
        "logoImagePath": info["logoImagePath"],
        "logoSizing": info.get("logoSizing"),
        "logoNotice": info["logoNotice"],
    }


def _find_windows_chromium() -> str | None:
    """Locate Edge or Chrome on Windows for headless SVG rasterization fallback."""
    candidates = [
        shutil.which("msedge"),
        shutil.which("chrome"),
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"))
        / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"))
        / "Google" / "Chrome" / "Application" / "chrome.exe",
    ]
    for cand in candidates:
        if cand and Path(cand).is_file():
            return str(cand)
    return None


def _find_macos_chromium() -> str | None:
    """Locate Chrome, Brave, Edge, or Chromium on macOS for headless SVG rasterization fallback."""
    app_bins = [
        ("Google Chrome.app", "Contents/MacOS/Google Chrome"),
        ("Brave Browser.app", "Contents/MacOS/Brave Browser"),
        ("Microsoft Edge.app", "Contents/MacOS/Microsoft Edge"),
        ("Chromium.app", "Contents/MacOS/Chromium"),
        ("Vivaldi.app", "Contents/MacOS/Vivaldi"),
    ]
    for root in (Path("/Applications"), Path.home() / "Applications"):
        for app_name, rel_bin in app_bins:
            cand = root / app_name / rel_bin
            if cand.is_file() and os.access(cand, os.X_OK):
                return str(cand)
    return None


def _convert_svg_to_png(svg_path: Path, png_path: Path, size: int = 512) -> bool:
    """Rasterize an SVG to a crisp transparent PNG so Fastfetch renders it cleanly in all terminals."""
    sub_kw = subprocess_kwargs()
    rsvg = shutil.which("rsvg-convert")
    if not rsvg and IS_MACOS:
        for cand in ("/opt/homebrew/bin/rsvg-convert", "/usr/local/bin/rsvg-convert", "/opt/local/bin/rsvg-convert"):
            if os.path.isfile(cand) and os.access(cand, os.X_OK):
                rsvg = cand
                break
    if rsvg:
        try:
            subprocess.run(
                [rsvg, "-w", str(size), "-a", "-o", str(png_path), str(svg_path)],
                check=True,
                capture_output=True,
                timeout=15,
                **sub_kw,
            )
            if png_path.is_file() and png_path.stat().st_size > 0:
                return True
        except Exception:
            pass

    # On Windows, never look up 'convert' because C:\Windows\System32\convert.exe is a disk utility.
    magick = shutil.which("magick") or (None if IS_WINDOWS else shutil.which("convert"))
    if not magick and IS_MACOS:
        for cand in ("/opt/homebrew/bin/magick", "/usr/local/bin/magick", "/opt/homebrew/bin/convert", "/usr/local/bin/convert"):
            if os.path.isfile(cand) and os.access(cand, os.X_OK):
                magick = cand
                break
    if magick:
        try:
            subprocess.run(
                [magick, "-background", "none", "-density", "256", str(svg_path), "-resize", f"{size}x{size}", str(png_path)],
                check=True,
                capture_output=True,
                timeout=15,
                **sub_kw,
            )
            if png_path.is_file() and png_path.stat().st_size > 0:
                return True
        except Exception:
            pass

    if IS_MACOS:
        qlmanage = shutil.which("qlmanage") or ("/usr/bin/qlmanage" if os.path.isfile("/usr/bin/qlmanage") else None)
        if qlmanage:
            try:
                with tempfile.TemporaryDirectory(prefix="ff-svg-ql-") as tmp_dir:
                    subprocess.run(
                        [qlmanage, "-t", "-s", str(size), "-o", tmp_dir, str(svg_path)],
                        check=True,
                        capture_output=True,
                        timeout=15,
                    )
                    generated = Path(tmp_dir) / f"{svg_path.name}.png"
                    if generated.is_file() and generated.stat().st_size > 0:
                        shutil.copy2(generated, png_path)
                        return True
            except Exception:
                pass

        browser = _find_macos_chromium()
        if browser:
            try:
                with tempfile.TemporaryDirectory(prefix="ff-svg-") as tmp_profile:
                    subprocess.run(
                        [
                            browser,
                            "--headless=new",
                            "--disable-gpu",
                            "--hide-scrollbars",
                            "--no-first-run",
                            "--no-default-browser-check",
                            f"--user-data-dir={tmp_profile}",
                            "--default-background-color=00000000",
                            f"--window-size={size},{size}",
                            f"--screenshot={png_path.resolve()}",
                            svg_path.resolve().as_uri(),
                        ],
                        check=True,
                        capture_output=True,
                        timeout=15,
                    )
                if png_path.is_file() and png_path.stat().st_size > 0:
                    return True
            except Exception:
                pass
        return False

    if IS_WINDOWS:
        browser = _find_windows_chromium()
        if browser:
            try:
                with tempfile.TemporaryDirectory(prefix="ff-svg-") as tmp_profile:
                    subprocess.run(
                        [
                            browser,
                            "--headless=new",
                            "--disable-gpu",
                            "--hide-scrollbars",
                            "--no-first-run",
                            "--no-default-browser-check",
                            f"--user-data-dir={tmp_profile}",
                            "--default-background-color=00000000",
                            f"--window-size={size},{size}",
                            f"--screenshot={png_path.resolve()}",
                            svg_path.resolve().as_uri(),
                        ],
                        check=True,
                        capture_output=True,
                        timeout=15,
                        **sub_kw,
                    )
                if png_path.is_file() and png_path.stat().st_size > 0:
                    return True
            except Exception:
                pass
        return False

    try:
        import gi

        gi.require_version("GdkPixbuf", "2.0")
        from gi.repository import GdkPixbuf

        pb = GdkPixbuf.Pixbuf.new_from_file_at_scale(str(svg_path), size, size, True)
        pb.savev(str(png_path), "png", [], [])
        return png_path.is_file() and png_path.stat().st_size > 0
    except Exception:
        return False


def upload_user_logo(filename: str, data_b64: str) -> dict[str, Any]:
    """Save an uploaded user photo (PNG, SVG, JPG, WEBP, GIF) for replacing the distro logo."""
    import base64
    import re

    allowed_exts = {".png", ".svg", ".jpg", ".jpeg", ".webp", ".gif"}
    orig_name = Path(filename or "custom-logo.png").name
    ext = Path(orig_name).suffix.lower()
    if ext not in allowed_exts:
        return {"ok": False, "error": f"Unsupported file format '{ext}'. Please upload PNG, SVG, JPG, WEBP, or GIF."}

    # Strip optional data URI prefix (e.g. data:image/png;base64,...)
    if "," in data_b64 and data_b64.lstrip().startswith("data:"):
        data_b64 = data_b64.split(",", 1)[1]

    try:
        raw_bytes = base64.b64decode(data_b64, validate=False)
    except Exception:
        return {"ok": False, "error": "Invalid base64 image payload."}

    if not raw_bytes:
        return {"ok": False, "error": "Uploaded file is empty."}
    if len(raw_bytes) > 10 * 1024 * 1024:
        return {"ok": False, "error": "Image is too large (max 10 MB)."}

    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    clean_stem = re.sub(r"[^a-zA-Z0-9._-]+", "_", Path(orig_name).stem).strip("._") or "logo"
    dest = UPLOADS_DIR / f"{clean_stem}{ext}"
    idx = 1
    while dest.exists() or (ext == ".svg" and dest.with_suffix(".png").exists()):
        dest = UPLOADS_DIR / f"{clean_stem}_{idx}{ext}"
        idx += 1

    dest.write_bytes(raw_bytes)

    final_path = dest
    converted_svg = False
    if ext == ".svg":
        png_dest = dest.with_suffix(".png")
        if _convert_svg_to_png(dest, png_dest, size=512):
            final_path = png_dest
            converted_svg = True

    return {
        "ok": True,
        "convertedFromSvg": converted_svg,
        "logo": {
            "id": f"uploads:{final_path.name}",
            "kind": "image",
            "collection": "uploads",
            "collectionName": "My Uploads",
            "name": final_path.stem.replace("-", " ").replace("_", " "),
            "category": "Uploaded",
            "relPath": final_path.name,
            "filePath": str(final_path.resolve()),
            "deletable": True,
        },
    }


def delete_user_logo(rel_name: str) -> dict[str, Any]:
    """Delete a previously uploaded user logo."""
    safe_name = Path(rel_name).name
    target = (UPLOADS_DIR / safe_name).resolve()
    try:
        target.relative_to(UPLOADS_DIR.resolve())
    except ValueError:
        return {"ok": False, "error": "Invalid path."}

    if not target.is_file():
        return {"ok": False, "error": "File not found."}

    target.unlink(missing_ok=True)
    # Also clean up paired source .svg if present
    paired_svg = target.with_suffix(".svg")
    if paired_svg.is_file():
        paired_svg.unlink(missing_ok=True)

    return {"ok": True, "deleted": safe_name}


def list_backups() -> list[dict[str, Any]]:
    if not BACKUPS_DIR.is_dir():
        return []
    items = []
    for f in sorted(BACKUPS_DIR.glob("config_*.jsonc"), reverse=True):
        try:
            st = f.stat()
            items.append(
                {
                    "filename": f.name,
                    "createdAt": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
                    "size": st.st_size,
                }
            )
        except OSError:
            continue
    return items[:25]


def create_backup() -> str | None:
    if not FASTFETCH_CONFIG_FILE.is_file():
        return None
    BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = BACKUPS_DIR / f"config_{ts}.jsonc"
    idx = 1
    while dest.exists():
        dest = BACKUPS_DIR / f"config_{ts}_{idx}.jsonc"
        idx += 1
    shutil.copy2(FASTFETCH_CONFIG_FILE, dest)
    return dest.name


def apply_preset(
    preset_id: str | None = None,
    custom_jsonc: str | None = None,
    logo_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """One-click apply a preset to ~/.config/fastfetch/config.jsonc with automatic backup."""
    preset_file: Path | None = None
    repo_root: Path | None = None
    preset_name = "Custom Config"
    raw_text = custom_jsonc

    if preset_id and preset_id != "__current__":
        preset = find_preset_by_id(preset_id)
        if not preset:
            return {"ok": False, "error": f"Preset not found: {preset_id}"}
        preset_file = Path(preset["filePath"])
        repo_root = get_collection_root(preset["collection"])
        preset_name = preset["name"]
        if raw_text is None:
            raw_text = preset_file.read_text(encoding="utf-8", errors="replace")

    if raw_text is None:
        return {"ok": False, "error": "No configuration content provided."}

    prepared, info = prepare_config(
        raw_text=raw_text,
        preset_file=preset_file,
        repo_root=repo_root,
        logo_override=logo_override,
        for_preview=False,
        copy_assets_for_apply=True,
    )

    backup_name = create_backup()
    FASTFETCH_CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    tmp = FASTFETCH_CONFIG_FILE.with_suffix(".jsonc.tmp")
    tmp.write_text(prepared, encoding="utf-8")
    tmp.replace(FASTFETCH_CONFIG_FILE)

    state = load_state()
    state["activePresetId"] = preset_id
    state["activePresetName"] = preset_name
    state["activeLogoOverride"] = logo_override
    state["appliedAt"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    save_state(state)

    return {
        "ok": True,
        "configPath": str(FASTFETCH_CONFIG_FILE),
        "backupFile": backup_name,
        "presetName": preset_name,
        "logoNotice": info["logoNotice"],
        "backups": list_backups(),
    }


def restore_backup(filename: str) -> dict[str, Any]:
    safe_name = Path(filename).name
    src = BACKUPS_DIR / safe_name
    if not src.is_file():
        return {"ok": False, "error": f"Backup not found: {safe_name}"}

    FASTFETCH_CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, FASTFETCH_CONFIG_FILE)

    state = load_state()
    state["activePresetId"] = "__current__"
    state["activePresetName"] = f"Restored ({safe_name})"
    save_state(state)

    return {"ok": True, "restored": safe_name, "configPath": str(FASTFETCH_CONFIG_FILE)}


def _find_windows_powershell() -> str:
    """Prefer a runnable pwsh (skipping inaccessible WindowsApps aliases) or fall back to powershell."""
    pwsh = shutil.which("pwsh")
    if pwsh and "microsoft\\windowsapps" not in pwsh.lower():
        return pwsh
    return shutil.which("powershell") or "powershell"


def build_terminal_command(chosen: str, tmp_cfg: Path, platform: str | None = None) -> list[str]:
    """Build the command list to open a native terminal preview on Linux, macOS, or Windows."""
    plat = sys.platform if platform is None else platform
    if plat == "win32":
        import base64

        cfg_str = str(tmp_cfg)
        ff_exe = shutil.which("fastfetch") or find_fastfetch_bin("win32") or "fastfetch"
        ps_ff = ff_exe.replace("'", "''")
        ps_cfg = cfg_str.replace("'", "''")
        ps_script = f"& '{ps_ff}' --config '{ps_cfg}'; Write-Host ''; Read-Host 'Press Enter to close'"
        encoded_cmd = base64.b64encode(ps_script.encode("utf-16le")).decode("ascii")
        ps_exe = _find_windows_powershell()

        if chosen == "wt":
            return ["wt", "--title", "Fastfetch Studio Preview", ps_exe, "-NoLogo", "-EncodedCommand", encoded_cmd]
        if chosen == "wezterm":
            return ["wezterm", "start", "--", ps_exe, "-NoLogo", "-EncodedCommand", encoded_cmd]
        if chosen == "alacritty":
            return ["alacritty", "--title", "Fastfetch Studio Preview", "-e", ps_exe, "-NoLogo", "-EncodedCommand", encoded_cmd]
        if chosen in ("pwsh", "powershell"):
            return [chosen, "-NoLogo", "-EncodedCommand", encoded_cmd]

        helper_cmd = tmp_cfg.with_suffix(".cmd")
        try:
            helper_cmd.parent.mkdir(parents=True, exist_ok=True)
            helper_cmd.write_text(
                f'@echo off\r\n"{ff_exe}" --config "{cfg_str}"\r\necho.\r\necho Press any key to close...\r\npause >nul\r\n',
                encoding="utf-8",
            )
        except OSError:
            pass
        return ["cmd", "/c", str(helper_cmd)]

    if plat == "darwin":
        import shlex

        ff_exe = find_fastfetch_bin("darwin") or "fastfetch"
        shell_cmd = (
            f"{shlex.quote(ff_exe)} --config {shlex.quote(str(tmp_cfg))}; "
            'echo ""; echo "Press Enter to close..."; read -r _'
        )
        if chosen == "kitty":
            bin_path = _find_macos_terminal_bin("kitty") or "kitty"
            return [bin_path, "--title", "Fastfetch Studio Preview", "sh", "-c", shell_cmd]
        if chosen == "ghostty":
            bin_path = _find_macos_terminal_bin("ghostty") or "ghostty"
            return [bin_path, "-e", "sh", "-c", shell_cmd]
        if chosen == "wezterm":
            bin_path = _find_macos_terminal_bin("wezterm") or "wezterm"
            return [bin_path, "start", "--", "sh", "-c", shell_cmd]
        if chosen == "alacritty":
            bin_path = _find_macos_terminal_bin("alacritty") or "alacritty"
            return [bin_path, "--title", "Fastfetch Studio Preview", "-e", "sh", "-c", shell_cmd]

        helper_cmd = tmp_cfg.with_suffix(".command")
        try:
            helper_cmd.parent.mkdir(parents=True, exist_ok=True)
            helper_cmd.write_text(
                "#!/usr/bin/env bash\n"
                'export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:$PATH"\n'
                f"{shlex.quote(ff_exe)} --config {shlex.quote(str(tmp_cfg))}\n"
                'echo ""\n'
                'read -r -p "Press Enter to close..." _\n',
                encoding="utf-8",
            )
            os.chmod(helper_cmd, 0o755)
        except OSError:
            pass

        app_name = {"iterm2": "iTerm", "warp": "Warp", "terminal": "Terminal"}.get(chosen, "Terminal")
        return ["open", "-a", app_name, str(helper_cmd)]

    shell_cmd = f'fastfetch --config "{tmp_cfg}"; echo ""; echo "Press Enter to close..."; read -r _'
    if chosen == "kitty":
        return ["kitty", "--title", "Fastfetch Studio Preview", "sh", "-c", shell_cmd]
    if chosen == "alacritty":
        return ["alacritty", "--title", "Fastfetch Studio Preview", "-e", "sh", "-c", shell_cmd]
    if chosen == "konsole":
        return ["konsole", "-e", "sh", "-c", shell_cmd]
    if chosen == "wezterm":
        return ["wezterm", "start", "--", "sh", "-c", shell_cmd]
    if chosen == "ghostty":
        return ["ghostty", "-e", "sh", "-c", shell_cmd]
    if chosen == "foot":
        return ["foot", "sh", "-c", shell_cmd]
    return [chosen, "--", "sh", "-c", shell_cmd]


def open_in_terminal(
    preset_id: str | None = None,
    custom_jsonc: str | None = None,
    logo_override: dict[str, Any] | None = None,
    preferred_terminal: str | None = None,
) -> dict[str, Any]:
    """Launch a real terminal emulator on Linux, macOS, or Windows."""
    preset_file: Path | None = None
    repo_root: Path | None = None
    raw_text = custom_jsonc

    if preset_id == "__current__":
        if FASTFETCH_CONFIG_FILE.is_file():
            raw_text = raw_text if raw_text is not None else FASTFETCH_CONFIG_FILE.read_text(encoding="utf-8", errors="replace")
            preset_file = FASTFETCH_CONFIG_FILE
    elif preset_id:
        preset = find_preset_by_id(preset_id)
        if preset:
            preset_file = Path(preset["filePath"])
            repo_root = get_collection_root(preset["collection"])
            if raw_text is None:
                raw_text = preset_file.read_text(encoding="utf-8", errors="replace")

    if raw_text is None:
        raw_text = "{}"

    prepared, _ = prepare_config(
        raw_text=raw_text,
        preset_file=preset_file,
        repo_root=repo_root,
        logo_override=logo_override,
        for_preview=False,
        copy_assets_for_apply=False,
    )

    tmp_dir = DATA_DIR / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_cfg = tmp_dir / "terminal_preview.jsonc"
    tmp_cfg.write_text(prepared, encoding="utf-8")

    candidates = [preferred_terminal] if preferred_terminal else []
    if IS_WINDOWS:
        candidates.extend(["wt", "wezterm", "alacritty", "pwsh", "powershell", "cmd"])
        available = [t for t in dict.fromkeys(candidates) if t and shutil.which(t)]
        if not available:
            return {"ok": False, "error": "No supported terminal emulator found (Windows Terminal, PowerShell, Alacritty, or cmd)."}
        flags = getattr(subprocess, "CREATE_NEW_CONSOLE", 0)
        last_err = "Could not launch terminal."
        for chosen in available:
            cmd = build_terminal_command(chosen, tmp_cfg)
            try:
                subprocess.Popen(cmd, creationflags=flags)
                return {"ok": True, "terminal": chosen}
            except OSError as exc:
                last_err = str(exc)
                continue
        return {"ok": False, "error": last_err}

    if IS_MACOS:
        detected = _detect_macos_terminals()
        candidates.extend(detected)
        if "terminal" not in candidates:
            candidates.append("terminal")
        available = [t for t in dict.fromkeys(candidates) if t]
        last_err = "Could not launch terminal."
        for chosen in available:
            cmd = build_terminal_command(chosen, tmp_cfg, platform="darwin")
            try:
                subprocess.Popen(cmd, start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return {"ok": True, "terminal": chosen}
            except OSError as exc:
                last_err = str(exc)
                continue
        return {"ok": False, "error": last_err}

    # Prefer Kitty when available because it natively supports image protocols
    candidates.extend(["kitty", "ghostty", "wezterm", "alacritty", "konsole", "foot", "gnome-terminal"])

    chosen = next((t for t in candidates if t and shutil.which(t)), None)
    if not chosen:
        return {"ok": False, "error": "No supported terminal emulator found (kitty, alacritty, konsole, etc.)."}

    cmd = build_terminal_command(chosen, tmp_cfg)

    try:
        subprocess.Popen(cmd, start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"ok": True, "terminal": chosen}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
