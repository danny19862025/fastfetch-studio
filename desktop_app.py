#!/usr/bin/env python3
"""Fastfetch Studio — Native GTK4/WebKit6 Desktop App with Frameless Floating Logo Splash."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import webbrowser
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parent
if str(APP_ROOT) not in sys.path:
    sys.path.insert(0, str(APP_ROOT))

from backend.collections import DATA_DIR, IS_MACOS, IS_WINDOWS
from backend.server import start_server_in_thread


def find_macos_app_browser(app_roots: list[Path] | None = None) -> str | None:
    """Locate Chrome, Brave, Edge, Chromium, or Vivaldi on macOS for chromeless --app= window mode."""
    roots = app_roots if app_roots is not None else [
        Path("/Applications"),
        Path.home() / "Applications",
    ]
    app_bins = [
        ("Google Chrome.app", "Contents/MacOS/Google Chrome"),
        ("Brave Browser.app", "Contents/MacOS/Brave Browser"),
        ("Microsoft Edge.app", "Contents/MacOS/Microsoft Edge"),
        ("Chromium.app", "Contents/MacOS/Chromium"),
        ("Vivaldi.app", "Contents/MacOS/Vivaldi"),
    ]
    for root in roots:
        for app_name, rel_bin in app_bins:
            cand = root / app_name / rel_bin
            if cand.is_file() and os.access(cand, os.X_OK):
                return str(cand)
    return None


def launch_macos_app_window(url: str) -> bool:
    """Launch Fastfetch Studio in a dedicated chromeless Chromium-based app window on macOS."""
    browser = find_macos_app_browser()
    if not browser:
        return False

    profile_dir = DATA_DIR / "webview-profile"
    try:
        profile_dir.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass

    cmd = [
        browser,
        f"--app={url}",
        "--window-size=1380,860",
        f"--user-data-dir={profile_dir}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
    ]
    try:
        proc = subprocess.Popen(cmd)
        proc.wait()
        return True
    except KeyboardInterrupt:
        try:
            proc.terminate()
        except Exception:
            pass
        return True
    except Exception:
        return False


def find_windows_app_browser() -> str | None:
    """Locate Microsoft Edge or Google Chrome on Windows for chromeless --app= window mode."""
    prog_x86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
    prog = os.environ.get("ProgramFiles", r"C:\Program Files")
    local_app = os.environ.get("LOCALAPPDATA", "")

    candidates: list[str | Path | None] = [
        shutil.which("msedge"),
        Path(prog_x86) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(prog) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        shutil.which("chrome"),
        Path(prog) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(prog_x86) / "Google" / "Chrome" / "Application" / "chrome.exe",
    ]
    if local_app:
        candidates.append(Path(local_app) / "Google" / "Chrome" / "Application" / "chrome.exe")

    for cand in candidates:
        if cand and Path(cand).is_file():
            return str(cand)
    return None


def launch_windows_app_window(url: str) -> bool:
    """Launch Fastfetch Studio in a dedicated chromeless Edge/Chrome desktop window on Windows."""
    browser = find_windows_app_browser()
    if not browser:
        return False

    profile_dir = DATA_DIR / "webview-profile"
    try:
        profile_dir.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass

    cmd = [
        browser,
        f"--app={url}",
        "--window-size=1380,860",
        f"--user-data-dir={profile_dir}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-mode",
        "--disable-extensions",
    ]
    try:
        proc = subprocess.Popen(cmd)
        proc.wait()
        return True
    except KeyboardInterrupt:
        try:
            proc.terminate()
        except Exception:
            pass
        return True
    except Exception:
        return False


def launch_native_window(url: str) -> bool:
    """Open a native desktop window (Edge/Chrome app window on Windows/macOS, GTK4/WebKit6 splash + window on Linux)."""
    if IS_WINDOWS:
        return launch_windows_app_window(url)
    if IS_MACOS:
        return launch_macos_app_window(url)
    try:
        import gi

        gi.require_version("Gtk", "4.0")
        gi.require_version("Gdk", "4.0")
        gi.require_version("WebKit", "6.0")
        from gi.repository import Gdk, Gio, GLib, Gtk, WebKit

        try:
            gi.require_version("Adw", "1")
            from gi.repository import Adw

            has_adw = True
        except Exception:
            Adw = None
            has_adw = False
    except Exception:
        return False

    class StudioApp(Adw.Application if has_adw else Gtk.Application):
        def __init__(self) -> None:
            super().__init__(
                application_id="dev.fastfetch.Studio",
                flags=Gio.ApplicationFlags.NON_UNIQUE,
            )
            self._main_shown = False

        def do_activate(self) -> None:
            if has_adw:
                style_mgr = Adw.StyleManager.get_default()
                style_mgr.set_color_scheme(Adw.ColorScheme.FORCE_DARK)

            # Register transparent CSS for the frameless logo splash window
            css = Gtk.CssProvider()
            css.load_from_string(
                """
                window.splash-window,
                window.splash-window > *,
                window.splash-window box {
                    background: transparent;
                    background-color: transparent;
                    box-shadow: none;
                    border: none;
                }
                """
            )
            display = Gdk.Display.get_default()
            if display is not None:
                Gtk.StyleContext.add_provider_for_display(
                    display, css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
                )

            # 1. Pre-create and pre-load the main studio window in the background
            main_win = Gtk.ApplicationWindow(application=self)
            main_win.set_title("Fastfetch Studio")
            main_win.set_default_size(1380, 860)

            main_wv = WebKit.WebView()
            main_settings = main_wv.get_settings()
            main_settings.set_enable_developer_extras(False)
            main_settings.set_enable_smooth_scrolling(True)
            main_settings.set_enable_webaudio(True)
            main_settings.set_media_playback_requires_user_gesture(False)

            def on_main_policy(_wv, decision, decision_type):
                if decision_type == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION:
                    nav = decision.get_navigation_action()
                    uri = nav.get_request().get_uri()
                    if uri and not uri.startswith("http://127.0.0.1"):
                        webbrowser.open(uri)
                        decision.ignore()
                        return True
                return False

            main_wv.connect("decide-policy", on_main_policy)
            main_wv.load_uri(f"{url}/?no_intro=1")
            main_win.set_child(main_wv)

            # 2. Frameless, transparent, windowless floating logo splash
            splash_win = Gtk.ApplicationWindow(application=self)
            splash_win.add_css_class("splash-window")
            splash_win.set_title("Fastfetch Studio")
            splash_win.set_decorated(False)
            splash_win.set_resizable(False)
            splash_win.set_default_size(420, 230)

            splash_wv = WebKit.WebView()
            splash_settings = splash_wv.get_settings()
            splash_settings.set_enable_developer_extras(False)
            splash_settings.set_enable_webaudio(True)
            splash_settings.set_media_playback_requires_user_gesture(False)

            transparent = Gdk.RGBA()
            transparent.parse("rgba(0,0,0,0)")
            splash_wv.set_background_color(transparent)

            def reveal_main() -> bool:
                if self._main_shown:
                    return False
                self._main_shown = True
                main_win.present()
                splash_win.close()
                return False

            def on_splash_policy(_wv, decision, decision_type):
                if decision_type == WebKit.PolicyDecisionType.NAVIGATION_ACTION:
                    nav = decision.get_navigation_action()
                    uri = nav.get_request().get_uri()
                    if uri and uri.startswith("fastfetch://ready"):
                        decision.ignore()
                        GLib.idle_add(reveal_main)
                        return True
                return False

            splash_wv.connect("decide-policy", on_splash_policy)
            splash_wv.load_uri(f"{url}/splash.html")
            splash_win.set_child(splash_wv)
            splash_win.present()

            # Failsafe timer in case splash navigation doesn't fire
            GLib.timeout_add(2100, reveal_main)

    app = StudioApp()
    app.run([])
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Fastfetch Studio — One-Click Fastfetch Config Switcher")
    parser.add_argument("--browser", action="store_true", help="Open in default web browser instead of native window")
    parser.add_argument("--server", action="store_true", help="Run headless HTTP server only")
    parser.add_argument("--port", type=int, default=0, help="Port to bind (default: auto for desktop, 8765 for --server)")
    args = parser.parse_args()

    port = args.port if args.port else (8765 if args.server else 0)
    httpd, actual_port = start_server_in_thread(port=port)
    url = f"http://127.0.0.1:{actual_port}"

    if args.server:
        print(f"Fastfetch Studio server listening on {url}", flush=True)
        try:
            import time

            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            pass
        finally:
            httpd.shutdown()
            httpd.server_close()
        return

    if not args.browser:
        launched = launch_native_window(url)
        if launched:
            httpd.shutdown()
            httpd.server_close()
            return

    print(f"Opening Fastfetch Studio at {url}", flush=True)
    webbrowser.open(url)
    try:
        if sys.stdin is None or not sys.stdin.isatty():
            import time

            while True:
                time.sleep(3600)
        else:
            input("Fastfetch Studio is running in your browser. Press Enter or Ctrl+C to quit...\n")
    except (KeyboardInterrupt, EOFError, RuntimeError):
        pass
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    main()
