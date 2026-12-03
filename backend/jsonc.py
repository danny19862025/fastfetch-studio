"""String-aware JSONC parser and Fastfetch preset metadata analyzer."""

from __future__ import annotations

import json
import re
from typing import Any


def strip_jsonc(text: str) -> str:
    """Strip // and /* */ comments and trailing commas without touching strings."""
    out: list[str] = []
    i = 0
    n = len(text)
    in_string = False
    escape = False

    while i < n:
        ch = text[i]
        if in_string:
            out.append(ch)
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            i += 1
            continue

        if ch == '"':
            in_string = True
            out.append(ch)
            i += 1
            continue

        # Single-line comment
        if ch == "/" and i + 1 < n and text[i + 1] == "/":
            i += 2
            while i < n and text[i] not in ("\n", "\r"):
                i += 1
            continue

        # Multi-line comment
        if ch == "/" and i + 1 < n and text[i + 1] == "*":
            i += 2
            while i + 1 < n and not (text[i] == "*" and text[i + 1] == "/"):
                if text[i] == "\n":
                    out.append("\n")
                i += 1
            i += 2
            continue

        out.append(ch)
        i += 1

    cleaned = "".join(out)

    # Remove trailing commas before } or ] (outside strings)
    result: list[str] = []
    i = 0
    n = len(cleaned)
    in_string = False
    escape = False
    while i < n:
        ch = cleaned[i]
        if in_string:
            result.append(ch)
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            i += 1
            continue

        if ch == '"':
            in_string = True
            result.append(ch)
            i += 1
            continue

        if ch == ",":
            j = i + 1
            while j < n and cleaned[j] in " \t\r\n":
                j += 1
            if j < n and cleaned[j] in ("}", "]"):
                i += 1
                continue

        result.append(ch)
        i += 1

    return "".join(result)


def parse_jsonc(text: str) -> Any:
    """Parse JSONC text into Python objects."""
    return json.loads(strip_jsonc(text))


def is_fastfetch_config(data: Any) -> bool:
    """Return True if parsed JSON object looks like a Fastfetch config."""
    if not isinstance(data, dict):
        return False
    schema = str(data.get("$schema", "")).lower()
    if "fastfetch" in schema:
        return True
    known_keys = {"modules", "logo", "display", "general"}
    return bool(known_keys.intersection(data.keys()))


IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".ico")
IMAGE_LOGO_TYPES = {
    "kitty",
    "kitty-direct",
    "kitty-icat",
    "sixel",
    "iterm",
    "chafa",
    "raw",
    "auto",
}


def analyze_preset(text: str, data: dict[str, Any] | None = None) -> dict[str, Any]:
    """Extract tags and summary metadata from a Fastfetch preset."""
    if data is None:
        try:
            parsed = parse_jsonc(text)
            data = parsed if isinstance(parsed, dict) else {}
        except Exception:
            data = {}

    modules = data.get("modules", [])
    module_count = len(modules) if isinstance(modules, list) else 0

    logo = data.get("logo")
    logo_type = "default"
    logo_source = ""
    has_image_logo = False

    if isinstance(logo, str):
        logo_source = logo
        if logo.lower() == "none":
            logo_type = "none"
        elif logo.lower() == "small":
            logo_type = "small"
        else:
            logo_type = "custom"
    elif isinstance(logo, dict):
        logo_type = str(logo.get("type", "auto" if logo.get("source") else "default")).lower()
        logo_source = str(logo.get("source", ""))
        if logo_type in IMAGE_LOGO_TYPES and (
            any(logo_source.lower().endswith(ext) for ext in IMAGE_EXTENSIONS)
            or logo_type in {"kitty", "kitty-direct", "kitty-icat", "sixel", "iterm", "chafa"}
        ):
            has_image_logo = True
        elif any(logo_source.lower().endswith(ext) for ext in IMAGE_EXTENSIONS):
            has_image_logo = True
    elif logo is None:
        logo_type = "none" if "logo" in data else "default"

    tags: list[str] = []
    if has_image_logo:
        tags.append("Image Logo")
    elif logo_type in ("file", "file-raw", "data", "data-raw"):
        tags.append("Custom ASCII")
    elif logo_type == "none":
        tags.append("No Logo")
    elif logo_type == "small":
        tags.append("Compact Logo")

    if any(ch in text for ch in ("╭", "╰", "╮", "╯")):
        tags.append("Rounded")
    elif any(ch in text for ch in ("┌", "└", "╔", "╚", "┏", "┗")):
        tags.append("Boxed")

    # Detect Nerd Font Private Use Area glyphs
    if any(0xE000 <= ord(c) <= 0xF8FF or 0xF0000 <= ord(c) <= 0xFFFFD for c in text):
        tags.append("Nerd Fonts")

    if re.search(r"\"type\"\s*:\s*\"colors\"", text):
        tags.append("Palette")

    return {
        "moduleCount": module_count,
        "logoType": logo_type,
        "logoSource": logo_source,
        "hasImageLogo": has_image_logo,
        "tags": tags[:4],
    }
