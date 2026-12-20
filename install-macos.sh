#!/usr/bin/env bash
# Fastfetch Studio — macOS App Bundle & Dependency Installer
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:$PATH"

INSTALL_DEPS=0
UNINSTALL=0
APPS_DIR=""

usage() {
  cat <<'EOF'
Usage: ./install-macos.sh [options]

Options:
  --install-deps            Install missing fastfetch, git, python3, and librsvg via Homebrew
  --applications-dir <dir>  Install Fastfetch Studio.app into a custom Applications directory
  --uninstall               Remove Fastfetch Studio.app from /Applications and ~/Applications
  -h, --help                Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --install-deps)
      INSTALL_DEPS=1
      shift
      ;;
    --uninstall)
      UNINSTALL=1
      shift
      ;;
    --applications-dir)
      APPS_DIR="${2:-}"
      if [[ -z "$APPS_DIR" ]]; then
        echo "Error: --applications-dir requires a directory path." >&2
        exit 1
      fi
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ "$UNINSTALL" -eq 1 ]]; then
  removed=0
  for target in "/Applications/Fastfetch Studio.app" "$HOME/Applications/Fastfetch Studio.app"; do
    if [[ -d "$target" ]]; then
      rm -rf "$target"
      echo "Removed: $target"
      removed=1
    fi
  done
  if [[ -n "$APPS_DIR" && -d "$APPS_DIR/Fastfetch Studio.app" ]]; then
    rm -rf "$APPS_DIR/Fastfetch Studio.app"
    echo "Removed: $APPS_DIR/Fastfetch Studio.app"
    removed=1
  fi
  if [[ "$removed" -eq 0 ]]; then
    echo "No installed Fastfetch Studio.app bundle found."
  else
    echo "Fastfetch Studio uninstalled."
  fi
  exit 0
fi

find_python() {
  local cand
  for cand in \
    "$(command -v python3 2>/dev/null || true)" \
    /opt/homebrew/bin/python3 \
    /usr/local/bin/python3 \
    /Library/Frameworks/Python.framework/Versions/Current/bin/python3 \
    /usr/bin/python3; do
    if [[ -n "$cand" && -x "$cand" ]]; then
      if "$cand" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)' 2>/dev/null; then
        printf '%s\n' "$cand"
        return 0
      fi
    fi
  done
  return 1
}

missing=()
if ! command -v fastfetch >/dev/null 2>&1; then
  missing+=("fastfetch")
fi
if ! command -v git >/dev/null 2>&1; then
  missing+=("git")
fi
if ! find_python >/dev/null 2>&1; then
  missing+=("python3")
fi

if [[ "${#missing[@]}" -gt 0 ]]; then
  echo "Missing recommended prerequisites: ${missing[*]}"
  if [[ "$INSTALL_DEPS" -eq 1 ]]; then
    if ! command -v brew >/dev/null 2>&1; then
      echo "Error: Homebrew (brew) is not installed. Install it from https://brew.sh and re-run." >&2
      exit 1
    fi
    echo "Installing missing prerequisites via Homebrew: ${missing[*]}"
    brew install "${missing[@]}"
  else
    echo "Tip: Run with --install-deps to install automatically via Homebrew:"
    echo "  ./install-macos.sh --install-deps"
  fi
fi

if [[ -z "$APPS_DIR" ]]; then
  if [[ -w "/Applications" ]]; then
    APPS_DIR="/Applications"
  else
    APPS_DIR="$HOME/Applications"
  fi
fi

mkdir -p "$APPS_DIR"
APP_BUNDLE="$APPS_DIR/Fastfetch Studio.app"
CONTENTS_DIR="$APP_BUNDLE/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

rm -rf "$APP_BUNDLE"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"

# Copy prebuilt .icns icon (or build one from icon.svg on macOS if missing)
if [[ -f "$DIR/assets/icon.icns" ]]; then
  cp "$DIR/assets/icon.icns" "$RESOURCES_DIR/AppIcon.icns"
elif [[ -f "$DIR/assets/icon.svg" ]]; then
  cp "$DIR/assets/icon.svg" "$RESOURCES_DIR/icon.svg"
fi

cat > "$CONTENTS_DIR/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Fastfetch Studio</string>
  <key>CFBundleDisplayName</key>
  <string>Fastfetch Studio</string>
  <key>CFBundleIdentifier</key>
  <string>dev.fastfetch.Studio</string>
  <key>CFBundleVersion</key>
  <string>1.0.0</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleExecutable</key>
  <string>FastfetchStudio</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

cat > "$MACOS_DIR/FastfetchStudio" <<EOF
#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:\$PATH"
exec "$DIR/launch-macos.command" "\$@"
EOF

chmod +x "$MACOS_DIR/FastfetchStudio" "$DIR/launch-macos.command" "$DIR/launch.sh" "$DIR/desktop_app.py"

echo "✓ Installed Fastfetch Studio to $APP_BUNDLE"
echo "  You can now launch 'Fastfetch Studio' from Spotlight, Launchpad, or Applications!"
