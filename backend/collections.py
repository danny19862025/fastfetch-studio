"""Fastfetch config collection definitions, Git syncing, and preset/logo discovery."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .jsonc import IMAGE_EXTENSIONS, analyze_preset, is_fastfetch_config, parse_jsonc

IS_WINDOWS = sys.platform == "win32"
IS_MACOS = sys.platform == "darwin"

APP_ROOT = Path(__file__).resolve().parent.parent
BUILTIN_LOGOS_DIR = APP_ROOT / "assets" / "builtin-logos"


def subprocess_kwargs(platform: str | None = None) -> dict[str, Any]:
    """Return platform-specific subprocess kwargs (hides console flash on Windows)."""
    plat = sys.platform if platform is None else platform
    if plat == "win32":
        return {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)}
    return {}


def default_data_dir(platform: str | None = None, env: dict[str, str] | None = None) -> Path:
    """Return the platform-appropriate data directory for Fastfetch Studio."""
    plat = sys.platform if platform is None else platform
    environ = os.environ if env is None else env
    override = environ.get("FASTFETCH_STUDIO_DATA_DIR")
    if override:
        return Path(override)
    if plat == "win32":
        local_app_data = environ.get("LOCALAPPDATA")
        base = Path(local_app_data) if local_app_data else (Path.home() / "AppData" / "Local")
        return base / "fastfetch-studio"
    if plat == "darwin":
        return Path.home() / "Library" / "Application Support" / "fastfetch-studio"
    return Path.home() / ".local" / "share" / "fastfetch-studio"


DATA_DIR = default_data_dir()
REPOS_DIR = DATA_DIR / "repos"
BACKUPS_DIR = DATA_DIR / "backups"
UPLOADS_DIR = DATA_DIR / "uploads"
STATE_FILE = DATA_DIR / "state.json"

SYSTEM_PRESET_CANDIDATES = [
    Path("/usr/share/fastfetch/presets"),
    Path("/usr/local/share/fastfetch/presets"),
]


def find_fastfetch_bin(platform: str | None = None) -> str | None:
    """Locate the fastfetch executable (checking Homebrew/MacPorts on macOS and Winget/Scoop/Choco on Windows)."""
    found = shutil.which("fastfetch")
    if found:
        return found

    plat = sys.platform if platform is None else platform
    if plat == "darwin":
        mac_candidates = [
            Path("/opt/homebrew/bin/fastfetch"),
            Path("/usr/local/bin/fastfetch"),
            Path("/opt/local/bin/fastfetch"),
            Path("/run/current-system/sw/bin/fastfetch"),
            Path.home() / ".nix-profile" / "bin" / "fastfetch",
            Path.home() / ".local" / "bin" / "fastfetch",
        ]
        for cand in mac_candidates:
            try:
                if cand.is_file() and os.access(cand, os.X_OK):
                    return str(cand)
            except OSError:
                continue
        return None

    if plat != "win32":
        return None

    local_app_data = os.environ.get("LOCALAPPDATA")
    candidates: list[Path] = []
    if local_app_data:
        winget_root = Path(local_app_data) / "Microsoft" / "WinGet"
        candidates.append(winget_root / "Links" / "fastfetch.exe")
        pkgs_dir = winget_root / "Packages"
        if pkgs_dir.is_dir():
            for pkg in sorted(pkgs_dir.glob("Fastfetch-cli.Fastfetch*"), reverse=True):
                candidates.append(pkg / "fastfetch.exe")

    candidates.append(Path.home() / "scoop" / "shims" / "fastfetch.exe")
    candidates.append(Path.home() / "scoop" / "apps" / "fastfetch" / "current" / "fastfetch.exe")

    prog_files = os.environ.get("ProgramFiles")
    if prog_files:
        candidates.append(Path(prog_files) / "fastfetch" / "fastfetch.exe")

    prog_data = os.environ.get("ProgramData")
    if prog_data:
        candidates.append(Path(prog_data) / "chocolatey" / "bin" / "fastfetch.exe")

    for cand in candidates:
        try:
            if cand.is_file():
                return str(cand)
        except OSError:
            continue
    return None


def get_system_preset_candidates(platform: str | None = None) -> list[Path]:
    """Return candidate directories for Fastfetch's built-in official presets."""
    plat = sys.platform if platform is None else platform
    if plat not in ("win32", "darwin"):
        return list(SYSTEM_PRESET_CANDIDATES)

    candidates: list[Path] = []
    seen: set[str] = set()

    def add(p: Path) -> None:
        key = str(p).lower() if plat == "win32" else str(p)
        if key not in seen:
            seen.add(key)
            candidates.append(p)

    ff_bin = find_fastfetch_bin(plat)
    if ff_bin:
        try:
            res = subprocess.run(
                [ff_bin, "--list-data-paths"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=3,
                **subprocess_kwargs(plat),
            )
            if res.returncode == 0:
                for line in res.stdout.splitlines():
                    cleaned = line.strip().rstrip("/\\")
                    if cleaned:
                        add(Path(cleaned) / "presets")
        except Exception:
            pass

        for ff_path in (Path(ff_bin), Path(ff_bin).resolve()):
            ff_dir = ff_path.parent
            add(ff_dir / "presets")
            add(ff_dir.parent / "presets")
            add(ff_dir.parent / "share" / "fastfetch" / "presets")

    if plat == "darwin":
        for mac_dir in (
            Path("/opt/homebrew/share/fastfetch/presets"),
            Path("/usr/local/share/fastfetch/presets"),
            Path("/opt/local/share/fastfetch/presets"),
            Path("/usr/share/fastfetch/presets"),
        ):
            add(mac_dir)
        return candidates

    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        winget_pkgs = Path(local_app_data) / "Microsoft" / "WinGet" / "Packages"
        if winget_pkgs.is_dir():
            for pkg in winget_pkgs.glob("Fastfetch-cli.Fastfetch*"):
                add(pkg / "presets")

    for env_key, rel_parts in (
        ("ProgramFiles", ("fastfetch", "presets")),
        ("ProgramFiles", ("fastfetch", "share", "fastfetch", "presets")),
        ("ProgramData", ("chocolatey", "lib", "fastfetch", "tools", "presets")),
    ):
        base = os.environ.get(env_key)
        if base:
            add(Path(base).joinpath(*rel_parts))

    add(Path.home() / "scoop" / "apps" / "fastfetch" / "current" / "presets")
    return candidates


@dataclass(frozen=True)
class CollectionSpec:
    id: str
    name: str
    repo: str
    url: str
    badge: str
    description: str
    accent: str
    builtin: bool = False
    sparse_paths: tuple[str, ...] = ()
    logo_only: bool = False
    # Optional friendly ordering / subtitles


# The full repo has 3,000+ renders, mostly symbols and skin-tone variants, so only these are synced.
FLUENT_3D_ICONS = (
    "Alien", "Alien monster", "Astonished face", "Badger", "Bat", "Bear", "Beaver", "Black cat", "Blowfish",
    "Bomb", "Brain", "Bubble tea", "Butterfly", "Cactus", "Cat", "Cat face", "Cherry blossom", "Clown face",
    "Comet", "Crab", "Crocodile", "Crown", "Crystal ball", "Cyclone", "Desktop computer", "Dodo",
    "Dog face", "Dolphin", "Dragon", "Dragon face", "Duck", "Eagle", "Elephant", "Eyes", "Fire",
    "Floppy disk", "Flamingo", "Flying saucer", "Four leaf clover", "Fox", "Frog", "Gear", "Gem stone",
    "Ghost", "Glowing star", "Goblin", "Gorilla", "Guitar", "Hamburger", "Hamster", "Headphone", "Hedgehog",
    "High voltage", "Hot beverage", "Jack-o-lantern", "Jellyfish", "Joystick", "Keyboard", "Koala",
    "Laptop", "Lion", "Lizard", "Magic wand", "Milky way", "Moai", "Monkey face", "Mushroom", "Octopus",
    "Ogre", "Otter", "Owl", "Panda", "Parrot", "Peacock", "Penguin", "Phoenix bird", "Pizza", "Polar bear",
    "Potted plant", "Rabbit face", "Raccoon", "Ringed planet", "Robot", "Rocket", "Rose", "Sauropod",
    "Shark", "Skull", "Sloth", "Smiling face with sunglasses", "Snake", "Snowman", "Sparkles",
    "Spouting whale", "Squid", "Star", "Sunflower", "T-rex", "Teddy bear", "Tiger face", "Trophy", "Turtle",
    "Unicorn", "Video game", "Volcano", "Wolf", "Yarn",
)

# Matched by name because applied configs point at these files, so they can't move to their own folder.
ANIME_CUTOUT_PREFIXES = ("airi_", "azure", "long_hair", "nova_", "renpy_", "short_hair", "taisei_", "touhou_")

COLLECTIONS: list[CollectionSpec] = [
    CollectionSpec(
        id="official",
        name="Official Presets",
        repo="fastfetch-cli/fastfetch",
        url="https://github.com/fastfetch-cli/fastfetch/tree/dev/presets/examples",
        badge="Built-in",
        description="The example presets that ship with fastfetch",
        accent="#89b4fa",
        builtin=True,
    ),
    CollectionSpec(
        id="anime_cutouts",
        name="Anime Cutouts",
        repo="danny19862025/fastfetch-studio",
        url="https://github.com/danny19862025/fastfetch-studio/blob/main/assets/builtin-logos/CREDITS.md",
        badge="Built-in",
        description="Anime characters with no background, ready offline",
        accent="#f5a3c7",
        builtin=True,
        logo_only=True,
    ),
    CollectionSpec(
        id="lierb",
        name="LierB Collection",
        repo="LierB/fastfetch",
        url="https://github.com/LierB/fastfetch.git",
        badge="Most Starred",
        description="Rounded borders, Nerd Font icons and optional image logos",
        accent="#cba6f7",
    ),
    CollectionSpec(
        id="maheswara",
        name="Maheswara Suite",
        repo="Maheswara660/fastfetch",
        url="https://github.com/Maheswara660/fastfetch.git",
        badge="250+ Logos",
        description="14 layouts and 250 anime, gaming and tech logos",
        accent="#f38ba8",
    ),
    CollectionSpec(
        id="nuclearwarhead",
        name="Minimal & Clean",
        repo="iamanuclearwarhead/fastfetch-configs",
        url="https://github.com/iamanuclearwarhead/fastfetch-configs.git",
        badge="Minimalist",
        description="Boxed layouts in Catppuccin, Nord, Gruvbox and Tokyo Night colors",
        accent="#a6e3a1",
    ),
    CollectionSpec(
        id="hyde",
        name="HyDE Rice Presets",
        repo="HyDE-Project/HyDE",
        url="https://github.com/HyDE-Project/HyDE.git",
        badge="Wayland / Hyprland",
        description="The presets from the HyDE desktop for Hyprland",
        accent="#94e2d5",
        sparse_paths=(
            "Configs/.config/fastfetch",
            "Configs/.local/share/fastfetch",
        ),
    ),
    CollectionSpec(
        id="fastcat",
        name="FastCat Theme Pack",
        repo="m3tozz/FastCat",
        url="https://github.com/m3tozz/FastCat.git",
        badge="74 Themes",
        description="74 themes in large and small sizes, with 48 ASCII artworks",
        accent="#fb923c",
    ),
    CollectionSpec(
        id="janrex",
        name="Double-Box & Color",
        repo="jan-rex/my-fastfetch-config",
        url="https://github.com/jan-rex/my-fastfetch-config.git",
        badge="Double Box",
        description="Double boxes and colored backgrounds with ASCII headers",
        accent="#facc15",
    ),
    CollectionSpec(
        id="fetchlogos",
        name="Distro Fetch Logos",
        repo="HANCORE-linux/fetch-logos",
        url="https://github.com/HANCORE-linux/fetch-logos.git",
        badge="Arch / Nix / Cachy",
        description="Presets and 24 logos for Arch, CachyOS, NixOS and Omarchy",
        accent="#38bdf8",
    ),
    CollectionSpec(
        id="deckster",
        name="Deckster's Lab",
        repo="decksters-lab/fastfetch",
        url="https://github.com/decksters-lab/fastfetch.git",
        badge="46 Logos",
        description="One Linux layout with 46 stickers",
        accent="#c084fc",
    ),
    CollectionSpec(
        id="ffthemes",
        name="FFThemes Gallery",
        repo="CheikhNaro/ffthemes",
        url="https://github.com/CheikhNaro/ffthemes.git",
        badge="100+ Images",
        description="Themes including Noctalia, with 108 images and 14 ASCII artworks",
        accent="#fb7185",
    ),
    CollectionSpec(
        id="endeavour_logos",
        name="EndeavourOS Logos",
        repo="Noodly-EnOS/EndeavourOS-Fastfetch-Logos",
        url="https://github.com/Noodly-EnOS/EndeavourOS-Fastfetch-Logos.git",
        badge="96 Logos",
        description="96 PNG logos for EndeavourOS",
        accent="#a78bfa",
        logo_only=True,
    ),
    CollectionSpec(
        id="nixos_logos",
        name="NixOS Profile Logos",
        repo="Botchi24/nixos-assets",
        url="https://github.com/Botchi24/nixos-assets.git",
        badge="31 Logos",
        description="31 PNG badges for NixOS and Linux",
        accent="#60a5fa",
        sparse_paths=("fastfetch-profiles",),
        logo_only=True,
    ),
    CollectionSpec(
        id="halo_logos",
        name="Halo & ASCII Art Pack",
        repo="Millennium-Robotics-Lab/blue-archive-halo-fastfetch-logos",
        url="https://github.com/Millennium-Robotics-Lab/blue-archive-halo-fastfetch-logos.git",
        badge="108 Logos",
        description="108 halo emblems as images, ASCII and block art",
        accent="#22d3ee",
        logo_only=True,
    ),
    CollectionSpec(
        id="sofijacom",
        name="Sofija Arch & Linux Logos",
        repo="sofijacom/dotfiles-fastfetch",
        url="https://github.com/sofijacom/dotfiles-fastfetch.git",
        badge="46 Stars",
        description="A setup with 11 distro logos and 4 ASCII artworks",
        accent="#34d399",
    ),
    CollectionSpec(
        id="fluent_3d",
        name="Fluent 3D Cartoons",
        repo="microsoft/fluentui-emoji",
        url="https://github.com/microsoft/fluentui-emoji.git",
        badge="107 Logos",
        description="107 glossy 3D cartoon animals, robots, rockets and gadgets",
        accent="#f9a8d4",
        sparse_paths=tuple(f"assets/{name}/3D" for name in FLUENT_3D_ICONS),
        logo_only=True,
    ),
    CollectionSpec(
        id="clay_3d",
        name="3D Clay Icons",
        repo="hancontam/3d-icon-lib",
        url="https://github.com/hancontam/3d-icon-lib.git",
        badge="60 Logos",
        description="60 soft 3D clay icons by TamCon (CC BY 4.0)",
        accent="#93c5fd",
        sparse_paths=("assets/clay-transparent",),
        logo_only=True,
    ),
    CollectionSpec(
        id="anistix",
        name="Anime Characters",
        repo="holyarsenic/AniStix",
        url="https://github.com/holyarsenic/AniStix.git",
        badge="53 Logos",
        description="53 anime stickers: samurai, knights, demons and coders",
        accent="#ff6b81",
        sparse_paths=("packages/anistix/src/assets",),
        logo_only=True,
    ),
]

COLLECTIONS_BY_ID = {c.id: c for c in COLLECTIONS}

IGNORED_DIRS = {".git", ".github", ".vscode", "node_modules", "__pycache__", "screenshots", "preview", "previews"}
IGNORED_FILENAMES = {"package.json", "package-lock.json", "tsconfig.json", "manifest.json", "composer.json"}


def get_collection_root(col_id: str) -> Path | None:
    spec = COLLECTIONS_BY_ID.get(col_id)
    if not spec:
        return None
    if col_id == "anime_cutouts":
        return BUILTIN_LOGOS_DIR / "images"
    if spec.builtin:
        for candidate in get_system_preset_candidates():
            if candidate.is_dir():
                return candidate
        return None
    path = REPOS_DIR / col_id
    return path if path.is_dir() else None


def _natural_sort_key(text: str) -> list[Any]:
    return [int(tok) if tok.isdigit() else tok.lower() for tok in re.split(r"(\d+)", text)]


def _pretty_name(rel_path: Path, col_id: str) -> str:
    stem = rel_path.stem
    parent = rel_path.parent.name
    if col_id == "official":
        if parent == "examples" and stem.isdigit():
            return f"Example {stem}"
        return stem.replace("-", " ").replace("_", " ").title()
    if stem.lower() in ("config", "fastfetch"):
        skip = {"", ".", "fastfetch", "presets", "configs", "config", ".config", "themes"}
        for ancestor in rel_path.parents:
            aname = ancestor.name
            if aname and aname.lower() not in skip:
                label = aname.replace("-", " ").replace("_", " ")
                # Include Small/Large prefix when a repo has both Small-Themes and Large-Themes
                if ancestor.parent and ancestor.parent.name.lower().startswith(("small", "large")):
                    size_tag = ancestor.parent.name.split("-")[0].title()
                    return f"{label} ({size_tag})"
                return label.title() if label.islower() else label
    label = stem.replace("-", " ").replace("_", " ")
    if len(label) <= 3:
        return label.upper()
    return label.title()


def discover_presets(col_id: str) -> list[dict[str, Any]]:
    """Scan a collection directory for valid Fastfetch .jsonc/.json presets."""
    root = get_collection_root(col_id)
    if not root or not root.is_dir():
        return []

    presets: list[dict[str, Any]] = []
    seen_rel: set[str] = set()

    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in IGNORED_DIRS and not d.startswith(".git")]
        for fname in filenames:
            lower = fname.lower()
            if not (lower.endswith(".jsonc") or lower.endswith(".json")):
                continue
            if lower in IGNORED_FILENAMES or "schema" in lower:
                continue

            full = Path(dirpath) / fname
            rel = full.relative_to(root)
            rel_str = rel.as_posix()
            if rel_str in seen_rel:
                continue

            try:
                raw_text = full.read_text(encoding="utf-8", errors="replace")
                parsed = parse_jsonc(raw_text)
            except Exception:
                # Some fastfetch presets may have unconventional comments; keep .jsonc if it mentions modules/logo
                if lower.endswith(".jsonc") and ("modules" in raw_text or "logo" in raw_text):
                    parsed = {}
                else:
                    continue

            if parsed and not is_fastfetch_config(parsed):
                continue

            seen_rel.add(rel_str)
            meta = analyze_preset(raw_text, parsed if isinstance(parsed, dict) else None)
            preset_id = f"{col_id}:{rel_str}"

            presets.append(
                {
                    "id": preset_id,
                    "collection": col_id,
                    "name": _pretty_name(rel, col_id),
                    "relPath": rel_str,
                    "filePath": str(full),
                    "filename": fname,
                    "group": rel.parent.as_posix() if rel.parent.as_posix() != "." else "Root",
                    **meta,
                }
            )

    presets.sort(key=lambda p: (0 if p["group"] == "Root" else 1, _natural_sort_key(p["relPath"])))
    return presets


_lfs_locks_guard = threading.Lock()
_lfs_locks: dict[str, threading.Lock] = {}


def is_git_lfs_pointer(path: Path) -> bool:
    """Return True if path is a Git LFS pointer text stub."""
    try:
        st = path.stat()
        if st.st_size == 0 or st.st_size > 1024:
            return False
        with path.open("rb") as f:
            head = f.read(64)
        return head.startswith(b"version https://git-lfs.github.com/spec/v1")
    except OSError:
        return False


def _repo_branch(repo_root: Path) -> str:
    head_file = repo_root / ".git" / "HEAD"
    try:
        txt = head_file.read_text(encoding="utf-8", errors="replace").strip()
        if txt.startswith("ref: refs/heads/"):
            return txt[len("ref: refs/heads/") :].strip() or "main"
    except OSError:
        pass
    return "main"


def ensure_lfs_hydrated(path: Path) -> bool:
    """Transparently download a Git LFS image blob from GitHub on first access (zero git-lfs needed)."""
    try:
        resolved = path.resolve()
    except OSError:
        return False

    if not is_git_lfs_pointer(resolved):
        return resolved.is_file()

    key = str(resolved)
    with _lfs_locks_guard:
        lock = _lfs_locks.setdefault(key, threading.Lock())

    with lock:
        if not is_git_lfs_pointer(resolved):
            return resolved.is_file()

        try:
            rel_to_repos = resolved.relative_to(REPOS_DIR.resolve())
        except ValueError:
            return False

        parts = rel_to_repos.parts
        if len(parts) < 2:
            return False

        col_id = parts[0]
        spec = COLLECTIONS_BY_ID.get(col_id)
        if not spec or not spec.repo:
            return False

        import urllib.parse
        import urllib.request

        repo_root = REPOS_DIR.resolve() / col_id
        branch = _repo_branch(repo_root)
        rel_posix = "/".join(urllib.parse.quote(p) for p in parts[1:])
        media_url = f"https://media.githubusercontent.com/media/{spec.repo}/{branch}/{rel_posix}"

        try:
            req = urllib.request.Request(
                media_url,
                headers={"User-Agent": "FastfetchStudio/1.0"},
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = resp.read(12 * 1024 * 1024)
            if not data or data.startswith(b"version https://git-lfs.github.com/spec/v1"):
                return False
            # Verify downloaded bytes are a real image
            tmp = resolved.with_suffix(resolved.suffix + ".lfs.tmp")
            tmp.write_bytes(data)
            if not sniff_image_mime(tmp):
                tmp.unlink(missing_ok=True)
                return False
            tmp.replace(resolved)
            return True
        except Exception:
            return False


def sniff_image_mime(path: Path) -> str | None:
    """Inspect file magic bytes to verify a real browser-renderable image and return its true MIME type."""
    try:
        with path.open("rb") as f:
            head = f.read(512)
    except OSError:
        return None
    if not head:
        return None
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    if head.startswith(b"BM"):
        return "image/bmp"
    # Check SVG text header (ignore UTF-8 BOM / whitespace / XML prolog)
    lower_txt = head.lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    if lower_txt.startswith(b"<svg") or (lower_txt.startswith(b"<?xml") and b"<svg" in lower_txt):
        return "image/svg+xml"
    return None


_ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)")


def _ascii_preview(path: Path, max_lines: int = 9, max_cols: int = 34) -> str:
    """Return a clean dedented miniature text snippet for an ASCII/ANSI art file."""
    try:
        raw = path.read_bytes()[:8192].decode("utf-8", errors="replace")
    except OSError:
        return ""
    cleaned = _ANSI_RE.sub("", raw).replace("\r\n", "\n").replace("\r", "\n")
    # Strip Fastfetch $1..$9 color placeholders
    cleaned = re.sub(r"\$[0-9]", "", cleaned)
    lines = [ln.rstrip() for ln in cleaned.split("\n")]
    non_empty = [ln for ln in lines if ln.strip()]
    if not non_empty:
        return ""
    min_indent = min(len(ln) - len(ln.lstrip(" ")) for ln in non_empty)
    snippet = [ln[min_indent:][:max_cols] for ln in non_empty[:max_lines]]
    return "\n".join(snippet)


def _has_logos_in(root: Path) -> bool:
    """Quick check whether a synced repo directory already contains image or ASCII logo files."""
    if not root.is_dir():
        return False
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in {".git", ".github", "node_modules", "__pycache__"}]
        for fname in filenames:
            lower = fname.lower()
            if any(lower.endswith(ext) for ext in IMAGE_EXTENSIONS) or lower.endswith((".ascii", ".ans")):
                return True
    return False


def discover_logos() -> list[dict[str, Any]]:
    """Discover user-uploaded logos, built-in Studio logos, plus image stickers and ASCII art across synced collections."""
    logos: list[dict[str, Any]] = []

    # 1. User-uploaded photos / PNGs / SVGs first
    if UPLOADS_DIR.is_dir():
        uploaded_files = sorted(
            UPLOADS_DIR.iterdir(),
            key=lambda p: p.stat().st_mtime if p.is_file() else 0,
            reverse=True,
        )
        for full in uploaded_files:
            if not full.is_file():
                continue
            lower = full.name.lower()
            if not any(lower.endswith(ext) for ext in IMAGE_EXTENSIONS):
                continue
            # Hide original .svg if we already generated its rasterized .png counterpart
            if lower.endswith(".svg") and full.with_suffix(".png").is_file():
                continue
            if not sniff_image_mime(full):
                continue
            logos.append(
                {
                    "id": f"uploads:{full.name}",
                    "kind": "image",
                    "collection": "uploads",
                    "collectionName": "My Uploads",
                    "name": full.stem.replace("-", " ").replace("_", " "),
                    "category": "Uploaded",
                    "relPath": full.name,
                    "filePath": str(full.resolve()),
                    "deletable": True,
                }
            )

    # 2. Built-in offline Studio Logo Pack (images + custom ASCII art)
    builtin_img_dir = BUILTIN_LOGOS_DIR / "images"
    if builtin_img_dir.is_dir():
        for full in sorted(builtin_img_dir.iterdir(), key=lambda p: _natural_sort_key(p.name)):
            if not full.is_file():
                continue
            lower = full.name.lower()
            if not any(lower.endswith(ext) for ext in IMAGE_EXTENSIONS):
                continue
            if not sniff_image_mime(full):
                continue
            is_cutout = lower.startswith(ANIME_CUTOUT_PREFIXES)
            logos.append(
                {
                    "id": f"studio:images/{full.name}",
                    "kind": "image",
                    "collection": "anime_cutouts" if is_cutout else "studio",
                    "collectionName": "Anime Cutouts" if is_cutout else "Studio Built-in",
                    "name": full.stem.replace("-", " ").replace("_", " ").title(),
                    "category": "Studio Pack",
                    "relPath": f"images/{full.name}",
                    "filePath": str(full.resolve()),
                }
            )

    builtin_ascii_dir = BUILTIN_LOGOS_DIR / "ascii"
    if builtin_ascii_dir.is_dir():
        for full in sorted(builtin_ascii_dir.iterdir(), key=lambda p: _natural_sort_key(p.name)):
            if not full.is_file() or not full.name.lower().endswith((".txt", ".ascii", ".ans")):
                continue
            logos.append(
                {
                    "id": f"studio:ascii/{full.name}",
                    "kind": "ascii",
                    "collection": "studio",
                    "collectionName": "Studio Built-in",
                    "name": full.stem.replace("-", " ").replace("_", " ").title(),
                    "category": "Studio ASCII",
                    "relPath": f"ascii/{full.name}",
                    "filePath": str(full.resolve()),
                    "preview": _ascii_preview(full),
                }
            )

    # 3. Synced community collections
    ascii_dir_hints = ("ascii", "art", "logo", "banner", "halo", "block", "braille", "chafa", "txt", "text")
    for spec in COLLECTIONS:
        if spec.builtin:
            continue
        root = get_collection_root(spec.id)
        if not root or not root.is_dir():
            continue

        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [
                d
                for d in dirnames
                if d not in {".git", ".github", "node_modules", "__pycache__"}
            ]
            rel_dir = Path(dirpath).relative_to(root).as_posix().lower()
            # Skip README preview/screenshot folders unless inside logo/asset/sticker/image dirs
            is_screenshot_dir = any(
                part in ("screenshots", "screenshot", "previews", "preview", "docs", "demo")
                for part in Path(rel_dir).parts
            )

            for fname in filenames:
                lower = fname.lower()
                full = Path(dirpath) / fname
                rel = full.relative_to(root)

                if any(lower.endswith(ext) for ext in IMAGE_EXTENSIONS):
                    if is_screenshot_dir:
                        continue
                    # Skip huge banner/screenshot files (> 4MB) or obvious README banners
                    if any(w in lower for w in ("banner", "screenshot", "preview", "demo")):
                        continue
                    try:
                        size = full.stat().st_size
                    except OSError:
                        continue
                    if size == 0 or size > 4 * 1024 * 1024:
                        continue
                    if not sniff_image_mime(full) and not is_git_lfs_pointer(full):
                        continue
                    category = rel.parent.name if rel.parent.name else spec.name
                    logos.append(
                        {
                            "id": f"{spec.id}:{rel.as_posix()}",
                            "kind": "image",
                            "collection": spec.id,
                            "collectionName": spec.name,
                            "name": rel.stem.replace("-", " ").replace("_", " ").title(),
                            "category": category.replace("-", " ").replace("_", " ").title(),
                            "relPath": rel.as_posix(),
                            "filePath": str(full.resolve()),
                        }
                    )
                elif lower.endswith((".txt", ".ascii", ".ans")) or (
                    "." not in fname and any(k in rel_dir for k in ("ascii", "art", "logo"))
                ):
                    if any(w in lower for w in ("readme", "license", "changelog", "todo", "requirements", "credit", "note", "install", "copying")):
                        continue
                    has_sibling_config = (
                        (Path(dirpath) / "config.jsonc").is_file()
                        or any(f.lower().endswith(".jsonc") for f in filenames)
                    )
                    if (
                        not has_sibling_config
                        and not any(k in rel_dir for k in ascii_dir_hints)
                        and not lower.endswith((".ascii", ".ans"))
                    ):
                        continue
                    try:
                        size = full.stat().st_size
                    except OSError:
                        continue
                    if size == 0 or size > 128 * 1024:
                        continue
                    logos.append(
                        {
                            "id": f"{spec.id}:{rel.as_posix()}",
                            "kind": "ascii",
                            "collection": spec.id,
                            "collectionName": spec.name,
                            "name": rel.stem.replace("-", " ").replace("_", " ").title(),
                            "category": (rel.parent.name or "ASCII").title(),
                            "relPath": rel.as_posix(),
                            "filePath": str(full.resolve()),
                            "preview": _ascii_preview(full),
                        }
                    )

    def _pack_rank(col_id: str) -> int:
        if col_id == "uploads":
            return 0
        if col_id == "anime_cutouts":
            return 1
        if col_id == "studio":
            return 2
        return 3

    logos.sort(
        key=lambda x: (
            _pack_rank(x["collection"]),
            x["kind"] != "image",
            x["collection"],
            _natural_sort_key(x["relPath"]),
        )
    )
    return logos


POPULAR_DISTROS: list[tuple[str, str]] = [
    ("arch", "#1793d1"),
    ("arch_small", "#1793d1"),
    ("arch2", "#1793d1"),
    ("arch3", "#1793d1"),
    ("cachyos", "#00aa84"),
    ("cachyos_small", "#00aa84"),
    ("endeavouros", "#7f7fff"),
    ("manjaro", "#35bf5c"),
    ("garuda", "#f38ba8"),
    ("archcraft", "#38bdf8"),
    ("omarchy", "#ff5c35"),
    ("fedora", "#51a2da"),
    ("fedora_small", "#51a2da"),
    ("ubuntu", "#e95420"),
    ("ubuntu_small", "#e95420"),
    ("debian", "#d70a53"),
    ("nixos", "#5277c3"),
    ("nixos_small", "#5277c3"),
    ("linuxmint", "#87cf3e"),
    ("pop", "#48b9c7"),
    ("kali", "#557c94"),
    ("gentoo", "#9370db"),
    ("void", "#478061"),
    ("opensuse", "#73ba25"),
    ("alpine", "#0d597f"),
    ("nobara", "#f97316"),
    ("steamos", "#66c0f4"),
    ("zorin", "#15a6f0"),
    ("freebsd", "#ab2b28"),
    ("macos", "#e5e7eb"),
    ("apple", "#e5e7eb"),
    ("windows 11", "#00a4ef"),
    ("linux", "#fbbf24"),
]

_POPULAR_RANK = {name.lower(): idx for idx, (name, _) in enumerate(POPULAR_DISTROS)}
_POPULAR_COLOR = {name.lower(): color for name, color in POPULAR_DISTROS}
_DISTRO_CACHE: list[dict[str, Any]] | None = None


def discover_distro_logos() -> list[dict[str, Any]]:
    """Query `fastfetch --list-logos` and return all built-in distro logos (popular first)."""
    global _DISTRO_CACHE
    if _DISTRO_CACHE is not None:
        return _DISTRO_CACHE

    ff_bin = find_fastfetch_bin()
    if not ff_bin:
        return []

    try:
        res = subprocess.run(
            [ff_bin, "--list-logos"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=6,
            **subprocess_kwargs(),
        )
        lines = res.stdout.splitlines()
    except Exception:
        return []

    items: list[dict[str, Any]] = []
    seen: set[str] = set()
    for line in lines:
        matches = re.findall(r'"([^"]+)"', line)
        if not matches:
            continue
        primary = matches[0].strip()
        key = primary.lower()
        if not primary or key in seen:
            continue
        seen.add(key)
        aliases = [m.strip() for m in matches[1:] if m.strip()]
        is_small = key.endswith("_small") or "small" in key
        rank = _POPULAR_RANK.get(key)
        accent = _POPULAR_COLOR.get(key)
        if accent is None:
            for al in aliases:
                if al.lower() in _POPULAR_COLOR:
                    accent = _POPULAR_COLOR[al.lower()]
                    if rank is None:
                        rank = _POPULAR_RANK[al.lower()]
                    break

        display = primary.replace("_small", " (Small)").replace("_old", " (Old)").replace("_", " ")
        if display.islower():
            display = display.title()

        items.append(
            {
                "id": primary,
                "name": display,
                "aliases": aliases,
                "isSmall": is_small,
                "popular": rank is not None,
                "rank": rank if rank is not None else 9999,
                "accent": accent or "#94a3b8",
            }
        )

    items.sort(key=lambda x: (x["rank"], x["name"].lower()))
    _DISTRO_CACHE = items
    return items


@dataclass
class SyncState:
    status: str = "idle"  # idle | running | done | error
    message: str = ""
    updated_at: float = field(default_factory=time.time)


class SyncManager:
    """Thread-safe async Git cloner/updater for community Fastfetch collections."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._states: dict[str, SyncState] = {}

    def get_statuses(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            return {
                cid: {
                    "status": st.status,
                    "message": st.message,
                    "updatedAt": st.updated_at,
                }
                for cid, st in self._states.items()
            }

    def start_sync(self, target: str) -> dict[str, Any]:
        targets = (
            [c.id for c in COLLECTIONS if not c.builtin]
            if target == "all"
            else [target]
        )
        started: list[str] = []
        for cid in targets:
            spec = COLLECTIONS_BY_ID.get(cid)
            if not spec or spec.builtin:
                continue
            with self._lock:
                cur = self._states.get(cid)
                if cur and cur.status == "running":
                    continue
                self._states[cid] = SyncState(status="running", message=f"Downloading {spec.repo}...")
            started.append(cid)
            t = threading.Thread(target=self._run_sync, args=(spec,), daemon=True)
            t.start()
        return {"started": started, "statuses": self.get_statuses()}

    def _set(self, cid: str, status: str, message: str) -> None:
        with self._lock:
            self._states[cid] = SyncState(status=status, message=message, updated_at=time.time())

    def _run_sync(self, spec: CollectionSpec) -> None:
        REPOS_DIR.mkdir(parents=True, exist_ok=True)
        dest = REPOS_DIR / spec.id
        git_bin = shutil.which("git")
        if not git_bin and IS_MACOS:
            for cand in ("/opt/homebrew/bin/git", "/usr/local/bin/git", "/usr/bin/git"):
                if os.path.isfile(cand) and os.access(cand, os.X_OK):
                    git_bin = cand
                    break
        if not git_bin:
            self._set(spec.id, "error", "git is not installed on this system.")
            return

        env = os.environ.copy()
        env["GIT_TERMINAL_PROMPT"] = "0"

        try:
            sub_kw = subprocess_kwargs()
            if (dest / ".git").is_dir():
                self._set(spec.id, "running", f"Updating {spec.repo}...")
                res = subprocess.run(
                    [git_bin, "-C", str(dest), "pull", "--ff-only"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=120,
                    env=env,
                    **sub_kw,
                )
                if res.returncode != 0:
                    # Fallback: fetch + reset --hard FETCH_HEAD
                    subprocess.run(
                        [git_bin, "-C", str(dest), "fetch", "--depth", "1", "origin"],
                        capture_output=True,
                        text=True,
                        encoding="utf-8",
                        errors="replace",
                        timeout=120,
                        env=env,
                        check=True,
                        **sub_kw,
                    )
                    subprocess.run(
                        [git_bin, "-C", str(dest), "reset", "--hard", "FETCH_HEAD"],
                        capture_output=True,
                        text=True,
                        encoding="utf-8",
                        errors="replace",
                        timeout=60,
                        env=env,
                        check=True,
                        **sub_kw,
                    )
            else:
                if dest.exists():
                    shutil.rmtree(dest, ignore_errors=True)

                if spec.sparse_paths:
                    self._set(spec.id, "running", f"Sparse-cloning fastfetch files from {spec.repo}...")
                    subprocess.run(
                        [
                            git_bin,
                            "clone",
                            "--depth",
                            "1",
                            "--filter=blob:none",
                            "--sparse",
                            spec.url,
                            str(dest),
                        ],
                        capture_output=True,
                        text=True,
                        encoding="utf-8",
                        errors="replace",
                        timeout=180,
                        env=env,
                        check=True,
                        **sub_kw,
                    )
                    subprocess.run(
                        [git_bin, "-C", str(dest), "sparse-checkout", "set", *spec.sparse_paths],
                        capture_output=True,
                        text=True,
                        encoding="utf-8",
                        errors="replace",
                        timeout=120,
                        env=env,
                        check=True,
                        **sub_kw,
                    )
                    # If sparse paths yielded neither presets nor logos, broaden to any *fastfetch* path
                    if not discover_presets(spec.id) and not _has_logos_in(dest):
                        subprocess.run(
                            [git_bin, "-C", str(dest), "sparse-checkout", "set", "--no-cone", "*fastfetch*"],
                            capture_output=True,
                            text=True,
                            encoding="utf-8",
                            errors="replace",
                            timeout=120,
                            env=env,
                            check=True,
                            **sub_kw,
                        )
                else:
                    self._set(spec.id, "running", f"Cloning {spec.repo}...")
                    subprocess.run(
                        [git_bin, "clone", "--depth", "1", spec.url, str(dest)],
                        capture_output=True,
                        text=True,
                        encoding="utf-8",
                        errors="replace",
                        timeout=180,
                        env=env,
                        check=True,
                        **sub_kw,
                    )

            preset_count = len(discover_presets(spec.id))
            logo_count = sum(1 for item in discover_logos() if item["collection"] == spec.id)
            if preset_count > 0 and logo_count > 0:
                msg = f"Synced {preset_count} preset{'s' if preset_count != 1 else ''} & {logo_count} logos from {spec.repo}"
            elif logo_count > 0:
                msg = f"Synced {logo_count} logo{'s' if logo_count != 1 else ''} from {spec.repo}"
            else:
                msg = f"Synced {preset_count} preset{'s' if preset_count != 1 else ''} from {spec.repo}"
            self._set(spec.id, "done", msg)
        except subprocess.CalledProcessError as exc:
            err = (exc.stderr or exc.stdout or str(exc)).strip().splitlines()
            short_err = err[-1] if err else str(exc)
            self._set(spec.id, "error", f"Git error: {short_err}")
        except subprocess.TimeoutExpired:
            self._set(spec.id, "error", f"Timed out while syncing {spec.repo}")
        except Exception as exc:
            self._set(spec.id, "error", str(exc))
