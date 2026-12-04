"""Zero-dependency HTTP API and static server for Fastfetch Studio."""

from __future__ import annotations

import json
import mimetypes
import os
import socket
import threading
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from .collections import (
    BUILTIN_LOGOS_DIR,
    COLLECTIONS,
    REPOS_DIR,
    UPLOADS_DIR,
    SyncManager,
    discover_distro_logos,
    discover_logos,
    discover_presets,
    ensure_lfs_hydrated,
    get_collection_root,
    is_git_lfs_pointer,
    sniff_image_mime,
)
from .fastfetch_runner import (
    FASTFETCH_CONFIG_DIR,
    FASTFETCH_CONFIG_FILE,
    STUDIO_ASSETS_DIR,
    apply_preset,
    delete_user_logo,
    get_system_info,
    list_backups,
    load_state,
    open_in_terminal,
    preview_preset,
    restore_backup,
    save_state,
    upload_user_logo,
)

APP_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = APP_ROOT / "frontend"
APP_VERSION = "1.0.0"
REPO_URL = "https://github.com/danny19862025/fastfetch-studio"
RELEASES_API_URL = "https://api.github.com/repos/danny19862025/fastfetch-studio/releases/latest"

sync_manager = SyncManager()


def check_for_updates() -> dict[str, Any]:
    """Check GitHub Releases for a newer version of Fastfetch Studio."""
    import urllib.error
    import urllib.request

    req = urllib.request.Request(
        RELEASES_API_URL,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": f"FastfetchStudio/{APP_VERSION}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        tag = str(data.get("tag_name", "")).lstrip("vV")
        html_url = str(data.get("html_url") or f"{REPO_URL}/releases")
        if not tag:
            return {
                "ok": True,
                "currentVersion": APP_VERSION,
                "latestVersion": APP_VERSION,
                "updateAvailable": False,
                "message": f"You are running v{APP_VERSION}.",
                "url": REPO_URL,
            }
        cur_tuple = tuple(int(x) for x in APP_VERSION.split(".") if x.isdigit())
        lat_tuple = tuple(int(x) for x in tag.split(".") if x.isdigit())
        newer = lat_tuple > cur_tuple
        return {
            "ok": True,
            "currentVersion": APP_VERSION,
            "latestVersion": tag,
            "updateAvailable": newer,
            "message": (
                f"Update available: v{tag} (installed: v{APP_VERSION})"
                if newer
                else f"Up to date (v{APP_VERSION})"
            ),
            "url": html_url,
        }
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return {
                "ok": True,
                "currentVersion": APP_VERSION,
                "latestVersion": APP_VERSION,
                "updateAvailable": False,
                "message": f"Up to date (v{APP_VERSION} · no tagged releases yet)",
                "url": REPO_URL,
            }
        return {"ok": False, "error": f"GitHub returned HTTP {exc.code}", "url": REPO_URL}
    except Exception as exc:
        return {"ok": False, "error": f"Could not reach GitHub: {exc}", "url": REPO_URL}


def _is_safe_asset(path: Path) -> bool:
    """Only allow serving image assets inside repos, uploads, built-in logos, studio assets, or fastfetch config dirs."""
    try:
        resolved = path.resolve()
    except OSError:
        return False
    allowed_roots = [
        REPOS_DIR.resolve(),
        UPLOADS_DIR.resolve(),
        BUILTIN_LOGOS_DIR.resolve(),
        STUDIO_ASSETS_DIR.resolve(),
        FASTFETCH_CONFIG_DIR.resolve(),
    ]
    for root in allowed_roots:
        try:
            resolved.relative_to(root)
            return resolved.is_file()
        except ValueError:
            continue
    return False


def build_state_payload() -> dict[str, Any]:
    state = load_state()
    sync_statuses = sync_manager.get_statuses()
    all_logos = discover_logos()
    logo_counts: dict[str, int] = {}
    for item in all_logos:
        cid = item.get("collection", "")
        logo_counts[cid] = logo_counts.get(cid, 0) + 1

    collections_info = []
    total_presets = 0
    for spec in COLLECTIONS:
        root = get_collection_root(spec.id)
        presets = discover_presets(spec.id) if root else []
        total_presets += len(presets)
        st = sync_statuses.get(spec.id, {"status": "idle", "message": ""})
        col_logos = logo_counts.get(spec.id, 0)
        collections_info.append(
            {
                "id": spec.id,
                "name": spec.name,
                "repo": spec.repo,
                "url": spec.url.removesuffix(".git"),
                "badge": spec.badge,
                "description": spec.description,
                "accent": spec.accent,
                "builtin": spec.builtin,
                "logoOnly": spec.logo_only,
                "synced": bool(root and (spec.builtin or (root / ".git").is_dir() or len(presets) > 0 or col_logos > 0)),
                "presetCount": len(presets),
                "logoCount": col_logos,
                "syncStatus": st["status"],
                "syncMessage": st["message"],
            }
        )

    return {
        "system": get_system_info(),
        "collections": collections_info,
        "totalPresets": total_presets,
        "totalLogos": len(all_logos),
        "activePresetId": state.get("activePresetId"),
        "activePresetName": state.get("activePresetName"),
        "appliedAt": state.get("appliedAt"),
        "favorites": state.get("favorites", []),
        "backups": list_backups(),
    }


class StudioHandler(BaseHTTPRequestHandler):
    server_version = "FastfetchStudio/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        if os.environ.get("FASTFETCH_STUDIO_DEBUG"):
            super().log_message(format, *args)

    def _send_json(self, payload: Any, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(min(length, 16 * 1024 * 1024))
        try:
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def _serve_file(self, path: Path) -> None:
        if not path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        mime = sniff_image_mime(path)
        if not mime:
            mime, _ = mimetypes.guess_type(str(path))
        data = path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/api/state":
            self._send_json(build_state_payload())
            return

        if path == "/api/check-updates":
            self._send_json(check_for_updates())
            return

        if path == "/api/presets":
            col = qs.get("collection", ["all"])[0]
            presets = []
            if col == "all":
                for spec in COLLECTIONS:
                    presets.extend(discover_presets(spec.id))
            else:
                presets = discover_presets(col)
            self._send_json({"presets": presets})
            return

        if path == "/api/logos":
            logos = discover_logos()
            self._send_json({"logos": logos, "count": len(logos)})
            return

        if path == "/api/distros":
            distros = discover_distro_logos()
            self._send_json({"distros": distros, "count": len(distros)})
            return

        if path == "/api/sync/status":
            self._send_json({"statuses": sync_manager.get_statuses()})
            return

        if path == "/api/asset":
            file_param = qs.get("path", [""])[0]
            asset_path = Path(file_param)
            if not _is_safe_asset(asset_path):
                self.send_error(HTTPStatus.FORBIDDEN, "Asset path not allowed")
                return
            if is_git_lfs_pointer(asset_path):
                if not ensure_lfs_hydrated(asset_path):
                    self.send_error(HTTPStatus.BAD_GATEWAY, "Could not fetch Git LFS image")
                    return
            self._serve_file(asset_path)
            return

        if path == "/api/config/current":
            if FASTFETCH_CONFIG_FILE.is_file():
                content = FASTFETCH_CONFIG_FILE.read_text(encoding="utf-8", errors="replace")
                self._send_json({"exists": True, "path": str(FASTFETCH_CONFIG_FILE), "content": content})
            else:
                self._send_json({"exists": False, "path": str(FASTFETCH_CONFIG_FILE), "content": ""})
            return

        # Serve static frontend files
        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        candidate = (FRONTEND_DIR / rel).resolve()
        try:
            candidate.relative_to(FRONTEND_DIR.resolve())
        except ValueError:
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        if not candidate.is_file():
            candidate = FRONTEND_DIR / "index.html"
        self._serve_file(candidate)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        body = self._read_json()

        if path == "/api/sync":
            target = str(body.get("collection", "all"))
            res = sync_manager.start_sync(target)
            self._send_json(res)
            return

        if path == "/api/preview":
            res = preview_preset(
                preset_id=body.get("presetId"),
                custom_jsonc=body.get("customJsonc"),
                logo_override=body.get("logoOverride"),
            )
            self._send_json(res)
            return

        if path == "/api/apply":
            res = apply_preset(
                preset_id=body.get("presetId"),
                custom_jsonc=body.get("customJsonc"),
                logo_override=body.get("logoOverride"),
            )
            self._send_json(res)
            return

        if path == "/api/backup/restore":
            filename = str(body.get("filename", ""))
            res = restore_backup(filename)
            self._send_json(res)
            return

        if path == "/api/favorite":
            preset_id = str(body.get("presetId", ""))
            state = load_state()
            favs: list[str] = list(state.get("favorites", []))
            if preset_id in favs:
                favs.remove(preset_id)
                is_fav = False
            else:
                favs.append(preset_id)
                is_fav = True
            state["favorites"] = favs
            save_state(state)
            self._send_json({"ok": True, "favorite": is_fav, "favorites": favs})
            return

        if path == "/api/open-terminal":
            res = open_in_terminal(
                preset_id=body.get("presetId"),
                custom_jsonc=body.get("customJsonc"),
                logo_override=body.get("logoOverride"),
                preferred_terminal=body.get("terminal"),
            )
            self._send_json(res)
            return

        if path == "/api/logos/upload":
            res = upload_user_logo(
                filename=str(body.get("filename", "logo.png")),
                data_b64=str(body.get("dataBase64", "")),
            )
            self._send_json(res, HTTPStatus.OK if res.get("ok") else HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/logos/delete":
            res = delete_user_logo(rel_name=str(body.get("relPath", "")))
            self._send_json(res, HTTPStatus.OK if res.get("ok") else HTTPStatus.BAD_REQUEST)
            return

        self.send_error(HTTPStatus.NOT_FOUND)


def find_free_port(preferred: int = 8765) -> int:
    for port in (preferred, 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                continue
    return 8765


def start_server_in_thread(port: int = 0) -> tuple[ThreadingHTTPServer, int]:
    actual_port = find_free_port(port) if port == 0 else port
    httpd = ThreadingHTTPServer(("127.0.0.1", actual_port), StudioHandler)
    actual_port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, actual_port


def main() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="Fastfetch Studio Backend Server")
    parser.add_argument("--port", type=int, default=8765, help="Port to bind on 127.0.0.1")
    args = parser.parse_args()

    httpd = ThreadingHTTPServer(("127.0.0.1", args.port), StudioHandler)
    port = httpd.server_address[1]
    print(f"Fastfetch Studio running at http://127.0.0.1:{port}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
