# Fastfetch Studio

<p>
  <strong><a href="https://danny19862025.github.io/fastfetch-studio/">🌐 Visit the Fastfetch Studio Website</a></strong>
  &nbsp;&middot;&nbsp;
  <a href="https://github.com/danny19862025/fastfetch-studio/archive/refs/heads/main.tar.gz">Download Source (.tar.gz)</a>
  &nbsp;&middot;&nbsp;
  <a href="#installation-by-linux-distro">Linux Install</a>
  &nbsp;&middot;&nbsp;
  <a href="#macos-apple-silicon--intel">macOS Install</a>
  &nbsp;&middot;&nbsp;
  <a href="#windows-10--11">Windows Install</a>
</p>

A sleek, zero-dependency Linux, macOS & Windows desktop app for **live-previewing, customizing, and applying Fastfetch configurations in one click** — with built-in sync for **17 curated Fastfetch collections** (158+ presets, 1,000+ custom logos/stickers & ASCII art, plus 544 built-in distro logos), an offline **Studio Built-in Logo Pack** (16 PNG badges, 64 anime character cutouts and 12 custom ASCII art files), custom photo/PNG/SVG logo upload & live resizing, and automatic config backups.

## Video

<a href="https://www.youtube.com/watch?v=1XDeeXcI-wo"><img src="docs/assets/fastfetch-studio-video.webp" alt="Plain fastfetch output beside a styled preset, with the text: Fastfetch in one click" width="100%" /></a>

[▶ Watch the video on YouTube](https://www.youtube.com/watch?v=1XDeeXcI-wo): pick a preset, change the logo and apply it, without typing any JSON.

---

## Features

- **17 Curated Collections + Offline Studio Logo Pack Built In**
  0. **Studio Built-in Logo Pack** *(Offline)* — 16 crisp 512×512 PNG badges (Arch Carbon/Vermilion, Hyprland, NixOS, CachyOS, Fedora, Ubuntu, Cyber Skull, Katana, Retro CRT, Minimal Cat, Circuit Core, Orbital Planet, Pixel Ghost, Tux) + 64 anime character cutouts, listed as **Anime Cutouts**: Arch-chan, Touhou characters such as Reimu, Marisa and Cirno, 12 chibi AIRI expressions, Eileen, Lucy and Sylvie from Ren'Py, visual novel characters from Nova and PrepPipe, and avatars from Inochi2D, Iki and Keshin2D (see [credits](assets/builtin-logos/CREDITS.md)) + 12 custom ASCII artworks ready offline out of the box.
  1. **[fastfetch-cli/fastfetch](https://github.com/fastfetch-cli/fastfetch/tree/dev/presets/examples)** *(Official Presets)* — Auto-discovered offline directly from `/usr/share/fastfetch/presets/`.
  2. **[LierB/fastfetch](https://github.com/LierB/fastfetch)** — Most starred community collection with rounded borders, Nerd Font icons, custom color accents, and optional image/ASCII logos.
  3. **[Maheswara660/fastfetch](https://github.com/Maheswara660/fastfetch)** — 14 curated layouts + 250+ aesthetic anime, gaming, and tech logos/stickers (with automatic on-demand Git LFS downloading).
  4. **[iamanuclearwarhead/fastfetch-configs](https://github.com/iamanuclearwarhead/fastfetch-configs)** — Minimalist, clean boxed layouts (Catppuccin, Nord, Gruvbox, Tokyo Night, server, minimal).
  5. **[HyDE-Project/HyDE](https://github.com/HyDE-Project/HyDE)** — Wayland / Hyprland modular `.jsonc` presets (uses fast Git sparse-checkout so only fastfetch files are downloaded).
  6. **[m3tozz/FastCat](https://github.com/m3tozz/FastCat)** — Massive 74-theme pack (Large & Small themes) with 48 custom ASCII artworks and logos.
  7. **[jan-rex/my-fastfetch-config](https://github.com/jan-rex/my-fastfetch-config)** — Bold double-box and colored-background configs with ANSI shadow & ASCII art headers.
  8. **[HANCORE-linux/fetch-logos](https://github.com/HANCORE-linux/fetch-logos)** — Opinionated presets and 24 crisp custom logos for Arch, CachyOS, NixOS, and Omarchy.
  9. **[decksters-lab/fastfetch](https://github.com/decksters-lab/fastfetch)** — Popular Linux Fastfetch layout bundled with 46 custom aesthetic stickers.
  10. **[CheikhNaro/ffthemes](https://github.com/CheikhNaro/ffthemes)** — Stylized themes (including Noctalia) plus 108 custom images and 14 ASCII art files.
  11. **[Noodly-EnOS/EndeavourOS-Fastfetch-Logos](https://github.com/Noodly-EnOS/EndeavourOS-Fastfetch-Logos)** — Dedicated bank of 96 custom PNG logos ready to pair with any preset.
  12. **[Botchi24/nixos-assets](https://github.com/Botchi24/nixos-assets)** — 31 crisp NixOS & Linux Fastfetch profile PNG badges (fast sparse-checkout, skips wallpapers).
  13. **[Millennium-Robotics-Lab/blue-archive-halo-fastfetch-logos](https://github.com/Millennium-Robotics-Lab/blue-archive-halo-fastfetch-logos)** — 108 custom halo emblems, PNG/SVG logos, and ASCII/block artworks.
  14. **[sofijacom/dotfiles-fastfetch](https://github.com/sofijacom/dotfiles-fastfetch)** — Popular 46-star Arch/Linux Fastfetch setup with 11 distro PNG logos and 4 custom ASCII artworks.
  15. **[microsoft/fluentui-emoji](https://github.com/microsoft/fluentui-emoji)** — 107 glossy 3D cartoon logos: animals, robots, rockets, and gadgets (MIT, fast sparse-checkout).
  16. **[hancontam/3d-icon-lib](https://github.com/hancontam/3d-icon-lib)** — 60 soft 3D clay icons with transparent backgrounds (artwork by TamCon, CC BY 4.0).
  17. **[holyarsenic/AniStix](https://github.com/holyarsenic/AniStix)** — 53 anime logos with transparent backgrounds: samurai, knights, demons, streetwear characters, and coders (MIT).
- **1,550+ Total Logos & Upgraded Logo Bank** — Switch between **544 built-in distro logos** (with 8 accent color overrides) and **1,000+ custom PNG/SVG logos, stickers, and ASCII art files** with Pack filtering, miniature live ASCII tile previews, instant search, and Load More browsing.
- **Real Live PTY Preview** — Executes your system's actual `fastfetch` binary inside a PTY with full 16 / 256 / TrueColor ANSI rendering, cursor alignment, Nerd Font icons, and 5 switchable terminal palettes (*Carbon*, *Catppuccin Mocha*, *Tokyo Night*, *Nord*, *Gruvbox*).
- **Custom Photo / PNG / SVG Logo Upload & Live Resize** — Drag-and-drop or upload any PNG, SVG, JPG, WEBP, or GIF to replace your distro logo. Uploaded `.svg` files are automatically rasterized to crisp 512px transparent PNGs for full terminal compatibility. Resize width, height, aspect ratio lock, top padding, and image protocol (`auto`, `kitty`, `kitty-direct`, `chafa`, `sixel`) live before applying.
- **One-Click Apply & Automatic Snapshots** — Writes `~/.config/fastfetch/config.jsonc`, copies any referenced repo/uploaded artwork to `~/.config/fastfetch/studio-assets/` so paths never break, and saves timestamped backups with one-click restore.
- **Live JSONC Editor & Native Terminal Tester** — Inspect or tweak raw `.jsonc` live, or test any preset natively inside **Kitty**, **Alacritty**, **Konsole**, **WezTerm**, **Ghostty**, **Foot** (Linux), **Kitty**, **Ghostty**, **WezTerm**, **iTerm2**, **Alacritty**, **Warp**, **Terminal.app** (macOS), or **Windows Terminal**, **PowerShell**, **WezTerm**, and **Alacritty** (Windows).
- **Zero pip / npm Build Dependencies** — Pure Python 3 standard library backend + vanilla HTML/CSS/JS frontend + native GTK4 / WebKit6 window on Linux (with frameless startup animation), dedicated Chrome/Brave/Edge app window (or Safari) + `.app` bundle on macOS, or native Edge / Chrome app window on Windows, plus tactile Web Audio SFX.

---

## Dependencies

| Dependency | Purpose | Required? |
|---|---|---|
| `python3` (3.10+) | Runs the local backend & desktop launcher | **Required** |
| `fastfetch` | Generates live previews and runs your applied config | **Required** |
| `git` | Clones/updates the 16 GitHub preset & logo collections | **Required** |
| `gtk4`, `webkitgtk-6.0`, `python-gobject` (`PyGObject`), `libadwaita` | Native desktop window + frameless startup splash *(Linux)* | Optional *(falls back to `--browser` mode if omitted)* |
| **Microsoft Edge**, **Google Chrome**, or **Brave** | Native chromeless desktop app window + SVG rasterization *(Windows & macOS)* | Optional *(falls back to default browser / Safari)* |
| `librsvg` (`rsvg-convert`) or `imagemagick` | Rasterizes uploaded `.svg` logos to crisp PNGs for Fastfetch | Recommended *(falls back to GdkPixbuf on Linux, QuickLook `qlmanage` on macOS, or Edge on Windows)* |
| **Nerd Font** (e.g. `JetBrainsMono Nerd Font`) | Renders icons & glyphs inside presets cleanly | Recommended |
| A terminal that can show images, or `chafa` | Displays PNG/photo logos — see [which terminals can show picture logos](#which-terminals-can-show-picture-logos) | Optional *(for image logos)* |

---

### Which terminals can show picture logos

| | Terminals | What to do |
| --- | --- | --- |
| ✅ **Shows pictures** | Kitty, Ghostty, WezTerm, Konsole, iTerm2, Warp | Leave **Renderer** on **Auto** |
| 🟡 **Shows pictures with Sixel** | Foot, Windows Terminal 1.22+ | Set **Renderer** to **Sixel** in the **Logo** drawer |
| ❌ **Can't show pictures** | Alacritty, GNOME Terminal, Ptyxis, Xfce Terminal, macOS Terminal | Use an ASCII logo, or set **Renderer** to **Chafa** to draw the picture with colored characters |

## Installation by Linux Distro

### <img src="https://cdn.simpleicons.org/archlinux/1793D1" width="16" height="16" alt="" valign="middle" /> Arch Linux / EndeavourOS / CachyOS / Manjaro

```bash
# 1. Install dependencies (native GTK4/WebKit6 desktop window + SVG support + Nerd Font)
sudo pacman -S --needed fastfetch git python python-gobject gtk4 libadwaita webkitgtk-6.0 librsvg ttf-jetbrains-mono-nerd

# 2. Clone and run
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh

# 3. (Optional) Add "Fastfetch Studio" to your desktop Application Launcher
./install-desktop.sh
```

---

### <img src="https://cdn.simpleicons.org/fedora/51A2DA" width="16" height="16" alt="" valign="middle" /> Fedora / Nobara / RHEL-based

```bash
# 1. Install dependencies
sudo dnf install fastfetch git python3 python3-gobject gtk4 libadwaita webkitgtk6.0 librsvg2-tools

# (Optional) Install JetBrainsMono Nerd Font if you don't have a Nerd Font yet
mkdir -p ~/.local/share/fonts && curl -fLo /tmp/JetBrainsMono.tar.xz \
  https://github.com/ryanoasis/nerd-fonts/releases/latest/download/JetBrainsMono.tar.xz && \
  tar -xf /tmp/JetBrainsMono.tar.xz -C ~/.local/share/fonts && fc-cache -fv

# 2. Clone and run
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh

# 3. (Optional) Add to Application Menu
./install-desktop.sh
```

---

### <img src="https://cdn.simpleicons.org/ubuntu/E95420" width="16" height="16" alt="" valign="middle" /> Ubuntu / Debian / Pop!_OS / Linux Mint

```bash
# 1. Install dependencies (Ubuntu 24.04+ / Debian 13+ Trixie)
sudo apt update
sudo apt install -y fastfetch git python3 python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-webkit-6.0 librsvg2-bin

# 2. Clone and run
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh

# 3. (Optional) Add to Application Menu
./install-desktop.sh
```

> **Note for Ubuntu 22.04 / Debian 12 (Bookworm):**
> - If `fastfetch` is not in your default apt repo, install the official `.deb` from [fastfetch-cli/fastfetch Releases](https://github.com/fastfetch-cli/fastfetch/releases) or use the PPA:
>   ```bash
>   sudo add-apt-repository ppa:zhangsongcui3371/fastfetch
>   sudo apt update && sudo apt install -y fastfetch
>   ```
> - If `gir1.2-webkit-6.0` isn't available on older releases, skip the GTK packages and run in browser mode: `./launch.sh --browser`.

---

### <img src="https://cdn.simpleicons.org/opensuse/73BA25" width="16" height="16" alt="" valign="middle" /> openSUSE Tumbleweed / Slowroll

```bash
# 1. Install dependencies
sudo zypper install fastfetch git python3 python3-gobject python3-gobject-Gdk gtk4 typelib-1_0-Adw-1 typelib-1_0-WebKit-6_0 rsvg-convert

# 2. Clone and run
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh

# 3. (Optional) Add to Application Menu
./install-desktop.sh
```

---

### <img src="https://cdn.simpleicons.org/gentoo/9F92E8" width="16" height="16" alt="" valign="middle" /> Gentoo

```bash
# 1. Turn on image logo support (PNG and photo logos)
echo 'app-misc/fastfetch imagemagick' | sudo tee -a /etc/portage/package.use/fastfetch

# 2. Install dependencies
sudo emerge --ask --noreplace --changed-use app-misc/fastfetch dev-vcs/git dev-python/pygobject gui-libs/gtk:4 gui-libs/libadwaita net-libs/webkit-gtk:6 gnome-base/librsvg

# 3. Clone and run
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh

# 4. (Optional) Add to Application Menu
./install-desktop.sh
```

If fastfetch is already installed without the `imagemagick` USE flag, `--changed-use` rebuilds it. Without that flag, PNG logos show up as stray `PNG` text instead of an image.

WebKitGTK can take hours to compile. To skip it, leave it out and run `./launch.sh --browser`.

---

### <img src="https://cdn.simpleicons.org/voidlinux/5CB88A" width="16" height="16" alt="" valign="middle" /> Void Linux

```bash
# 1. Install dependencies
sudo xbps-install -S fastfetch git python3 python3-gobject gtk4 libadwaita webkit2gtk60 librsvg-utils

# 2. Clone and run
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh

# 3. (Optional) Add to Application Menu
./install-desktop.sh
```

---

### <img src="https://cdn.simpleicons.org/nixos/7EBAE4" width="16" height="16" alt="" valign="middle" /> NixOS

Run directly in an isolated shell with all dependencies provided:

```bash
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio

nix-shell -p fastfetch git python3 python3Packages.pygobject3 gtk4 libadwaita webkitgtk_6_0 gobject-introspection librsvg --run "./launch.sh"
```

Or add those packages to `environment.systemPackages` in `/etc/nixos/configuration.nix` (and `wrapGAppsHook4` if packaging as a derivation).

---

### Minimal / Browser-Only Install (Any Linux Distro)

Don't want to install GTK4 or WebKit6? Fastfetch Studio runs cleanly in any browser with **only `python3`, `fastfetch`, and `git`**:

```bash
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh --browser
```

Or run as a headless local server on a fixed port:

```bash
./launch.sh --server --port 8765
# Open http://127.0.0.1:8765 in your browser
```

---

## macOS (Apple Silicon & Intel)

Fastfetch Studio runs natively on macOS 12+ with **zero `pip` or `npm` packages** — opening in a dedicated Chrome/Brave/Edge app window (or Safari with `--browser`), auto-discovering Homebrew & MacPorts Fastfetch presets, and installing a native `Fastfetch Studio.app` bundle to `/Applications`.

```bash
# 1. Install dependencies via Homebrew
brew install fastfetch git python3

# (Optional) Install JetBrainsMono Nerd Font for preset icons
brew install --cask font-jetbrains-mono-nerd-font

# 2. Clone and run
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch-macos.command
# (Or double-click launch-macos.command from Finder, or run ./launch.sh)

# 3. (Optional) Install "Fastfetch Studio.app" to /Applications (or ~/Applications)
./install-macos.sh
```

> **macOS Tips:**
> - **Automatic prerequisite install:** Run `./install-macos.sh --install-deps` to install missing `fastfetch`, `git`, or `python3` via Homebrew and create `Fastfetch Studio.app` in one step.
> - **Browser / Server modes:** Use `./launch-macos.command --browser` or `./launch-macos.command --server --port 8765`.
> - **Uninstall `.app` bundle:** Run `./install-macos.sh --uninstall`.
> - **Image logos on macOS:** **Kitty**, **Ghostty**, **WezTerm**, and **iTerm2** render PNG/photo logos natively. For Apple Terminal.app, switch **Renderer** to **`Chafa`** (after `brew install chafa`).

---

## Windows 10 / 11

Fastfetch Studio runs natively on Windows with **zero `pip` or `npm` packages** — opening in a clean chromeless Edge/Chrome desktop window (or your default browser with `--browser`).

```powershell
# 1. Install dependencies via Winget (restart your terminal afterward if newly installed)
winget install Fastfetch-cli.Fastfetch Git.Git Python.Python.3.12

# 2. Clone and run
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
.\launch.bat
# (Or double-click launch.bat from File Explorer)

# 3. (Optional) Add "Fastfetch Studio" to the Windows Start Menu (add -DesktopShortcut for a Desktop icon too)
.\install-windows.bat
```

> **Windows Tips:**
> - **Automatic prerequisite install:** Run `.\install-windows.bat -InstallDeps` to let the installer install missing `fastfetch`, `git`, or `Python 3.12` via Winget and create your Start Menu shortcut in one step.
> - **Browser / Server modes:** Use `.\launch.bat --browser` or `.\launch.bat --server --port 8765`.
> - **Remove shortcuts:** Run `.\install-windows.bat -Uninstall`.
> - **Nerd Fonts on Windows:** Install a Nerd Font such as `JetBrainsMono Nerd Font` (e.g. `winget install DEVCOM.JetBrainsMonoNerdFont`) and select it in Windows Terminal → Settings → Defaults → Appearance → Font face.

---

## Updating

Open a terminal in your `fastfetch-studio` folder, run this, then restart the app:

```bash
git pull
```

If you downloaded the source archive instead, download it again and replace the old folder. Your settings, uploads and backups are kept in a separate place (see [File Locations](#file-locations)).

---

## Usage & Shortcuts

| Action | How |
|---|---|
| **Sync community packs** | Click the refresh icon next to **Collections**, or the icon on any single collection |
| **Preview presets rapidly** | Click any row or press `↑` / `↓` arrow keys |
| **One-click apply** | Click **Apply**, double-click a row, or press `Enter` |
| **Search presets** | Press `/` to focus the search bar |
| **Upload & resize custom logo** | Click **Logo** → upload or drag & drop any PNG / SVG / JPG / WEBP (you can also drop an image directly onto the terminal preview) |
| **Toggle hover/click sound** | Click the speaker icon at the bottom of the sidebar |
| **Fit or zoom the preview** | Text fits the window by default; use `−` / `+` to zoom and **Fit** to go back |
| **Replay startup animation** | Click the top-left emblem in the sidebar |
| **Restore previous config** | Click **Backups** at the bottom-left |

---

## File Locations

**Linux:**
- **Applied Fastfetch Config:** `~/.config/fastfetch/config.jsonc`
- **Copied Active Logo Assets:** `~/.config/fastfetch/studio-assets/`
- **Synced GitHub Collections:** `~/.local/share/fastfetch-studio/repos/`
- **User Uploaded Logos:** `~/.local/share/fastfetch-studio/uploads/`
- **Automatic Config Backups:** `~/.local/share/fastfetch-studio/backups/`
- **App State & Favorites:** `~/.local/share/fastfetch-studio/state.json`

**macOS:**
- **Applied Fastfetch Config:** `~/.config/fastfetch/config.jsonc`
- **Copied Active Logo Assets:** `~/.config/fastfetch/studio-assets/`
- **Synced GitHub Collections:** `~/Library/Application Support/fastfetch-studio/repos/`
- **User Uploaded Logos:** `~/Library/Application Support/fastfetch-studio/uploads/`
- **Automatic Config Backups:** `~/Library/Application Support/fastfetch-studio/backups/`
- **App State & Favorites:** `~/Library/Application Support/fastfetch-studio/state.json`

**Windows:**
- **Applied Fastfetch Config:** `%USERPROFILE%\.config\fastfetch\config.jsonc`
- **Copied Active Logo Assets:** `%USERPROFILE%\.config\fastfetch\studio-assets\`
- **Synced GitHub Collections:** `%LOCALAPPDATA%\fastfetch-studio\repos\`
- **User Uploaded Logos:** `%LOCALAPPDATA%\fastfetch-studio\uploads\`
- **Automatic Config Backups:** `%LOCALAPPDATA%\fastfetch-studio\backups\`
- **App State & Favorites:** `%LOCALAPPDATA%\fastfetch-studio\state.json`

---

## Troubleshooting

- **Icons look like missing squares (`□`):** Install a Nerd Font (such as `JetBrainsMono Nerd Font`) and set it as your terminal's font (in Windows Terminal: *Settings → Profiles → Defaults → Appearance → Font face*).
- **Custom photo/PNG logo doesn't render:** Your terminal may not be able to show images. Check [which terminals can show picture logos](#which-terminals-can-show-picture-logos) and set **Renderer** in the **Logo** drawer to match.
- **Native window fails to open on a headless/minimal setup:** Run `./launch.sh --browser` (Linux), `./launch-macos.command --browser` (macOS), or `.\launch.bat --browser` (Windows) to use your web browser directly.
- **PowerShell script execution policy blocks `.ps1` scripts:** Use `.\launch.bat` and `.\install-windows.bat` (they work out of the box on default Windows PowerShell without changing ExecutionPolicy).

---

## About

Created by **Danny Rudd**

- **GitHub:** [danny19862025](https://github.com/danny19862025)
- **Support:** [Buy Me a Coffee](https://buymeacoffee.com/danny1986)
- **More Apps:** [ArchEasy](https://github.com/danny19862025/ArchEasy) · [Spotlight](https://github.com/danny19862025/spotlight) · [FileWheel](https://github.com/danny19862025/FileWheel) · [Easy File](https://github.com/danny19862025/easy-file) · [Easy Notch](https://github.com/danny19862025/easy-notch) · [Orbit File Manager](https://github.com/danny19862025/orbit-file-manager) · [Pulse](https://github.com/danny19862025/Pulse)

The app also includes an in-app **About** dialog (bottom-left sidebar) with version info, GitHub & Buy Me a Coffee links, and **Check for Updates**.

---

## License

[MIT](LICENSE)
