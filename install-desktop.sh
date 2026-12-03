#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"

mkdir -p "$APP_DIR" "$ICON_DIR"
cp "$DIR/assets/icon.svg" "$ICON_DIR/fastfetch-studio.svg"

cat > "$APP_DIR/fastfetch-studio.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Fastfetch Studio
Comment=One-click Fastfetch config previewer and switcher
Exec=$DIR/launch.sh
Icon=$ICON_DIR/fastfetch-studio.svg
Terminal=false
Categories=System;Utility;TerminalEmulator;
Keywords=fastfetch;neofetch;terminal;rice;config;theme;
StartupNotify=true
EOF

chmod +x "$DIR/launch.sh" "$DIR/desktop_app.py"
echo "✓ Installed Fastfetch Studio to $APP_DIR/fastfetch-studio.desktop"
echo "  You can now launch 'Fastfetch Studio' directly from your KDE Application Launcher!"
