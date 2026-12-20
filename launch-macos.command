#!/usr/bin/env bash
# Fastfetch Studio — macOS Launcher (double-click in Finder or run from Terminal)
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:$PATH"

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

PYTHON_BIN="$(find_python || true)"
if [[ -z "$PYTHON_BIN" ]]; then
  echo "Error: Python 3.10+ is required to run Fastfetch Studio." >&2
  echo "Install it with Homebrew:  brew install python3" >&2
  exit 1
fi

if ! command -v fastfetch >/dev/null 2>&1; then
  echo "Note: 'fastfetch' was not found on PATH." >&2
  echo "Install it with Homebrew:  brew install fastfetch" >&2
fi

exec "$PYTHON_BIN" "$DIR/desktop_app.py" "$@"
