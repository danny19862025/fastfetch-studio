/* Fastfetch Studio — Reveal Showcase Deck Controller */

(() => {
  const slides = Array.from(document.querySelectorAll(".slide"));
  const dotsWrap = document.getElementById("slideDots");
  const topLabel = document.getElementById("topbarSlideLabel");
  const autoFill = document.getElementById("autoSlideFill");
  const autoBtn = document.getElementById("autoPlayToggleBtn");
  const autoLabel = document.getElementById("autoPlayLabel");
  const speedBtn = document.getElementById("speedCycleBtn");
  const speedLabel = document.getElementById("speedLabel");
  const overviewModal = document.getElementById("overviewModal");
  const overviewGrid = document.getElementById("overviewGrid");

  const speeds = [8000, 12000, 5000];
  let speedIdx = 0;
  let current = 0;
  let autoPlay = true;
  let elapsed = 0;
  let lastTick = performance.now();
  let soundOn = true;
  let audioCtx = null;

  function tickSound(freq = 360, dur = 0.032) {
    if (!soundOn) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + dur);
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch {}
  }

  function renderDots() {
    dotsWrap.innerHTML = "";
    overviewGrid.innerHTML = "";
    slides.forEach((s, i) => {
      const title = s.dataset.title || `Slide ${i + 1}`;
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = `slide-dot ${i === current ? "active" : ""}`;
      dot.title = `${i + 1}. ${title}`;
      dot.addEventListener("click", () => goTo(i));
      dotsWrap.appendChild(dot);

      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = `overview-tile ${i === current ? "active" : ""}`;
      tile.innerHTML = `<span>0${i + 1}</span><strong>${title}</strong>`;
      tile.addEventListener("click", () => {
        overviewModal.hidden = true;
        goTo(i);
      });
      overviewGrid.appendChild(tile);
    });
  }

  function goTo(index, silent = false) {
    const next = (index + slides.length) % slides.length;
    if (!silent) tickSound(420, 0.03);
    current = next;
    elapsed = 0;
    slides.forEach((s, i) => s.classList.toggle("active", i === current));
    const num = String(current + 1).padStart(2, "0");
    const tot = String(slides.length).padStart(2, "0");
    topLabel.textContent = `${num} / ${tot} · ${slides[current].dataset.title || ""}`;
    renderDots();
  }

  function loop(now) {
    const dt = now - lastTick;
    lastTick = now;
    const dur = speeds[speedIdx];
    if (autoPlay && overviewModal.hidden) {
      elapsed += dt;
      autoFill.style.width = `${Math.min(100, (elapsed / dur) * 100)}%`;
      if (elapsed >= dur) {
        goTo(current + 1, true);
      }
    }
    requestAnimationFrame(loop);
  }

  /* Quick Install CLI Switcher (Slide 1) */
  const quickCmds = {
    arch: {
      cmd: 'sudo pacman -S --needed fastfetch git python python-gobject gtk4 libadwaita webkitgtk-6.0 librsvg ttf-jetbrains-mono-nerd && git clone https://github.com/danny19862025/fastfetch-studio.git && cd fastfetch-studio && ./launch.sh',
      hint: "Installs native GTK4 + WebKit6 dependencies, clones Fastfetch Studio, and launches immediately.",
    },
    fedora: {
      cmd: 'sudo dnf install -y fastfetch git python3 python3-gobject gtk4 libadwaita webkitgtk6.0 librsvg2-tools && git clone https://github.com/danny19862025/fastfetch-studio.git && cd fastfetch-studio && ./launch.sh',
      hint: "Fedora / Nobara native GTK4 + WebKit6 install with SVG rasterization.",
    },
    ubuntu: {
      cmd: 'sudo apt update && sudo apt install -y fastfetch git python3 python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-webkit-6.0 librsvg2-bin && git clone https://github.com/danny19862025/fastfetch-studio.git && cd fastfetch-studio && ./launch.sh',
      hint: "Ubuntu 24.04+ / Debian 13+ native desktop window install.",
    },
    windows: {
      cmd: 'winget install Fastfetch-cli.Fastfetch Git.Git Python.Python.3.12; git clone https://github.com/danny19862025/fastfetch-studio.git; cd fastfetch-studio; .\\launch.bat',
      hint: "Windows 10/11 install — works in PowerShell or Command Prompt and opens in a native Edge/Chrome app window.",
    },
    browser: {
      cmd: 'git clone https://github.com/danny19862025/fastfetch-studio.git && cd fastfetch-studio && ./launch.sh --browser',
      hint: "Zero GTK/WebKit needed — only python3, fastfetch, and git.",
    },
  };

  document.querySelectorAll("[data-quick-install]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tickSound(520, 0.025);
      autoPlay = false;
      updateAutoUI();
      document.querySelectorAll("[data-quick-install]").forEach((b) => b.classList.toggle("active", b === btn));
      const item = quickCmds[btn.dataset.quickInstall];
      document.getElementById("heroInstallCode").innerHTML = `<code>${item.cmd.replaceAll("&", "&amp;")}</code>`;
      document.getElementById("heroInstallHint").textContent = item.hint;
    });
  });

  function wireCopy(btnId, getText) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener("click", async () => {
      tickSound(640, 0.04);
      const prev = btn.textContent;
      try {
        await navigator.clipboard.writeText(getText());
        btn.textContent = "Copied!";
      } catch {
        btn.textContent = "Copy";
      }
      setTimeout(() => (btn.textContent = prev), 1400);
    });
  }

  wireCopy("heroCopyBtn", () => document.getElementById("heroInstallCode").textContent.trim());

  /* Interactive Fastfetch Preset Playground (Slide 3) */
  const pgPresets = {
    official: {
      cmd: "fastfetch --config examples/10.jsonc",
      html: `<span class="c-key">                  -\`</span>              <span class="c-dim">┌────────────────────●────────────────────┐</span>
<span class="c-key">                 .o+\`</span>             <span class="c-acc">danny</span>@<span class="c-acc">arch-linux</span>
<span class="c-key">                \`ooo/</span>             <span class="c-dim">└────────────────────●────────────────────┘</span>
<span class="c-key">               \`+oooo:</span>            <span class="c-key">OS</span>     -> Arch Linux x86_64
<span class="c-key">              \`+oooooo:</span>           <span class="c-dim">│ ├</span><span class="c-grn">Kernel</span> -> Linux 6.x-arch1
<span class="c-key">              -+oooooo+:</span>          <span class="c-dim">│ ├</span><span class="c-grn">Pkgs</span>   -> 1421 (pacman), 26 (flatpak)
<span class="c-key">            \`/:-:++oooo+:</span>         <span class="c-dim">│ └</span><span class="c-grn">Shell</span>  -> zsh 5.9
<span class="c-key">           \`/++++/+++++++:</span>        <span class="c-mag">DE/WM</span>  -> KDE Plasma (Wayland)
<span class="c-key">          \`/++++++++++++++:</span>       <span class="c-key">CPU</span>    -> Intel Core Ultra 5 @ 4.5 GHz
<span class="c-key">         \`/+++ooooooooooooo/\`</span>     <span class="c-key">Memory</span> -> 7.12 GiB / 15.31 GiB (47%)
<span class="c-key">        ./ooosssso++osssssso+\`</span>    <span class="c-dim">└────────────────────●────────────────────┘</span>`,
    },
    lierb: {
      cmd: "fastfetch --config presets/groups.jsonc",
      html: `<span class="c-mag">╭─────────────── System ───────────────╮</span>
<span class="c-mag">│</span> <span class="c-key">OS</span>       Arch Linux x86_64           <span class="c-mag">│</span>
<span class="c-mag">│</span> <span class="c-key">Kernel</span>   6.x-arch1-2                 <span class="c-mag">│</span>
<span class="c-mag">│</span> <span class="c-key">WM</span>       Hyprland / KDE Wayland      <span class="c-mag">│</span>
<span class="c-mag">│</span> <span class="c-key">Font</span>     JetBrainsMono Nerd Font     <span class="c-mag">│</span>
<span class="c-mag">╰──────────────────────────────────────╯</span>
<span class="c-acc">╭────────────── Hardware ──────────────╮</span>
<span class="c-acc">│</span> <span class="c-grn">CPU</span>      Intel Core Ultra 5          <span class="c-acc">│</span>
<span class="c-acc">│</span> <span class="c-grn">GPU</span>      Intel Integrated Graphics   <span class="c-acc">│</span>
<span class="c-acc">│</span> <span class="c-grn">RAM</span>      7.1 GiB / 15.3 GiB          <span class="c-acc">│</span>
<span class="c-acc">╰──────────────────────────────────────╯</span>`,
    },
    minimal: {
      cmd: "fastfetch --config catppuccin.jsonc",
      html: `   <span class="c-acc">danny</span><span class="c-dim">@</span><span class="c-grn">workstation</span>
   <span class="c-dim">────────────────────────────</span>
   <span class="c-key">os</span>      Arch Linux
   <span class="c-key">kernel</span>  6.x-arch1
   <span class="c-key">uptime</span>  2 hours, 14 mins
   <span class="c-key">wm</span>      Wayland
   <span class="c-key">term</span>    kitty
   <span class="c-key">memory</span>  7.12 GiB / 15.31 GiB

   <span class="c-acc">●</span> <span class="c-grn">●</span> <span class="c-key">●</span> <span class="c-mag">●</span> <span class="c-dim">●</span>`,
    },
    hyde: {
      cmd: "fastfetch --config hyde/config.jsonc",
      html: `<span class="c-dim">┌─────────────────────────────────────────────┐</span>
<span class="c-dim">│</span>  <span class="c-acc">HYDE // WAYLAND RICE PRESET</span>                <span class="c-dim">│</span>
<span class="c-dim">├─────────────────────────────────────────────┤</span>
<span class="c-dim">│</span>  <span class="c-key">󰣇  OS</span>        Arch Linux x86_64             <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">  Kernel</span>    Linux 6.x                     <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">  Desktop</span>   Hyprland / KDE (Wayland)      <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">  Terminal</span>  kitty + JetBrainsMono NF      <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">󰍛  CPU</span>       Intel Core Ultra 5            <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">󰾆  Memory</span>    7.12 GiB / 15.31 GiB          <span class="c-dim">│</span>
<span class="c-dim">└─────────────────────────────────────────────┘</span>`,
    },
  };

  function setPlayground(key) {
    const p = pgPresets[key];
    if (!p) return;
    document.getElementById("pgTermCmd").textContent = p.cmd;
    document.getElementById("pgTermBody").innerHTML = p.html;
    const badge = document.getElementById("pgApplyFeedback");
    badge.textContent = "LIVE PREVIEW";
  }

  document.querySelectorAll("[data-pg-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tickSound(460, 0.03);
      autoPlay = false;
      updateAutoUI();
      document.querySelectorAll("[data-pg-preset]").forEach((b) => b.classList.toggle("active", b === btn));
      setPlayground(btn.dataset.pgPreset);
    });
  });

  document.querySelectorAll("[data-pg-theme]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tickSound(540, 0.025);
      document.querySelectorAll("[data-pg-theme]").forEach((b) => b.classList.toggle("active", b === btn));
      document.getElementById("pgTerminal").dataset.pgTheme = btn.dataset.pgTheme;
    });
  });

  setPlayground("official");

  /* Interactive Logo Resize Demo (Slide 4) */
  let demoW = 28;
  let demoPad = 1;
  let demoProto = "auto";

  function updateResizeDemo() {
    document.getElementById("demoWidthVal").textContent = `${demoW} cols`;
    document.getElementById("demoPadVal").textContent = `${demoPad} row${demoPad === 1 ? "" : "s"}`;
    document.getElementById("demoWidthSlider").value = String(demoW);
    document.getElementById("demoLogoImg").style.width = `${Math.round(demoW * 4.8)}px`;
    document.getElementById("demoLogoBox").style.paddingTop = `${demoPad * 7}px`;
    document.getElementById("demoJsonOut").textContent = JSON.stringify(
      {
        logo: {
          type: demoProto,
          source: "~/.config/fastfetch/studio-assets/custom.png",
          width: demoW,
          preserveAspectRatio: true,
          padding: { top: demoPad, left: 1, right: 2 },
        },
      },
      null,
      2
    );
  }

  document.getElementById("demoWidthSlider").addEventListener("input", (e) => {
    autoPlay = false;
    updateAutoUI();
    demoW = Number(e.target.value);
    document.querySelectorAll("[data-demo-w]").forEach((b) => b.classList.toggle("active", Number(b.dataset.demoW) === demoW));
    updateResizeDemo();
  });

  document.getElementById("demoPadSlider").addEventListener("input", (e) => {
    autoPlay = false;
    updateAutoUI();
    demoPad = Number(e.target.value);
    updateResizeDemo();
  });

  document.querySelectorAll("[data-demo-w]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tickSound(500, 0.025);
      autoPlay = false;
      updateAutoUI();
      demoW = Number(btn.dataset.demoW);
      document.querySelectorAll("[data-demo-w]").forEach((b) => b.classList.toggle("active", b === btn));
      updateResizeDemo();
    });
  });

  document.querySelectorAll("[data-demo-proto]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tickSound(520, 0.025);
      autoPlay = false;
      updateAutoUI();
      demoProto = btn.dataset.demoProto;
      document.querySelectorAll("[data-demo-proto]").forEach((b) => b.classList.toggle("active", b === btn));
      updateResizeDemo();
    });
  });

  updateResizeDemo();

  /* Multi-Distro Install Tabs (Slide 6) */
  const distros = {
    arch: {
      code: `sudo pacman -S --needed fastfetch git python python-gobject gtk4 libadwaita webkitgtk-6.0 librsvg ttf-jetbrains-mono-nerd
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh
./install-desktop.sh  # optional: add to application menu`,
      note: "Works on Arch Linux, EndeavourOS, CachyOS, and Manjaro. Includes native Wayland GTK4 window, SVG rasterization, and Nerd Font.",
    },
    fedora: {
      code: `sudo dnf install -y fastfetch git python3 python3-gobject gtk4 libadwaita webkitgtk6.0 librsvg2-tools
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh
./install-desktop.sh`,
      note: "Works on Fedora, Nobara, and RHEL-based distros. Install JetBrainsMono Nerd Font if preset icons appear as boxes.",
    },
    ubuntu: {
      code: `sudo apt update
sudo apt install -y fastfetch git python3 python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-webkit-6.0 librsvg2-bin
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh
./install-desktop.sh`,
      note: "Ubuntu 24.04+ / Debian 13+. On Ubuntu 22.04 / Debian 12, install fastfetch from its GitHub releases or PPA, or run ./launch.sh --browser.",
    },
    opensuse: {
      code: `sudo zypper install fastfetch git python3 python3-gobject python3-gobject-Gdk gtk4 typelib-1_0-Adw-1 typelib-1_0-WebKit-6_0 rsvg-convert
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh`,
      note: "Tested for openSUSE Tumbleweed and Slowroll.",
    },
    void: {
      code: `sudo xbps-install -S fastfetch git python3 python3-gobject gtk4 libadwaita webkit2gtk60 librsvg-utils
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh`,
      note: "Native GTK4 + WebKit6 setup on Void Linux.",
    },
    nixos: {
      code: `git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
nix-shell -p fastfetch git python3 python3Packages.pygobject3 gtk4 libadwaita webkitgtk_6_0 gobject-introspection librsvg --run "./launch.sh"`,
      note: "Runs in an isolated nix-shell with all GTK4/WebKit6 & SVG tools provided.",
    },
    windows: {
      code: `winget install Fastfetch-cli.Fastfetch Git.Git Python.Python.3.12
git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
.\\launch.bat
.\\install-windows.bat  # optional: add Start Menu shortcut`,
      note: "Works on Windows 10 & 11 in PowerShell, Command Prompt, or by double-clicking launch.bat (no ExecutionPolicy changes needed). Opens in a native Edge/Chrome app window and writes %USERPROFILE%\\.config\\fastfetch\\config.jsonc.",
    },
    browser: {
      code: `git clone https://github.com/danny19862025/fastfetch-studio.git
cd fastfetch-studio
./launch.sh --browser`,
      note: "Zero GTK4/WebKit dependencies required — only python3, fastfetch, and git. Use --server --port 8765 for headless mode.",
    },
  };

  function setDistro(key) {
    const d = distros[key];
    if (!d) return;
    document.getElementById("distroCode").textContent = d.code;
    document.getElementById("distroNote").textContent = d.note;
  }

  document.querySelectorAll("[data-distro]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tickSound(480, 0.025);
      autoPlay = false;
      updateAutoUI();
      document.querySelectorAll("[data-distro]").forEach((b) => b.classList.toggle("active", b === btn));
      setDistro(btn.dataset.distro);
    });
  });

  wireCopy("distroCopyBtn", () => document.getElementById("distroCode").textContent.trim());
  setDistro("arch");

  /* Navigation, Dock, Theme, Overview, Sound */
  function updateAutoUI() {
    autoBtn.setAttribute("aria-pressed", String(autoPlay));
    autoLabel.textContent = autoPlay ? "Auto" : "Paused";
  }

  document.getElementById("brandHomeBtn").addEventListener("click", () => goTo(0));
  document.getElementById("prevSlideBtn").addEventListener("click", () => goTo(current - 1));
  document.getElementById("nextSlideBtn").addEventListener("click", () => goTo(current + 1));
  document.getElementById("topbarInstallBtn").addEventListener("click", () => goTo(5));
  document.getElementById("dockInstallBtn").addEventListener("click", () => goTo(5));

  document.querySelectorAll("[data-goto-slide]").forEach((btn) => {
    btn.addEventListener("click", () => goTo(Number(btn.dataset.gotoSlide)));
  });

  autoBtn.addEventListener("click", () => {
    tickSound(400, 0.025);
    autoPlay = !autoPlay;
    updateAutoUI();
  });

  speedBtn.addEventListener("click", () => {
    tickSound(500, 0.025);
    speedIdx = (speedIdx + 1) % speeds.length;
    speedLabel.textContent = `${speeds[speedIdx] / 1000}s`;
    elapsed = 0;
  });

  const soundBtn = document.getElementById("soundToggleBtn");
  soundBtn.addEventListener("click", () => {
    soundOn = !soundOn;
    soundBtn.setAttribute("aria-pressed", String(soundOn));
    if (soundOn) tickSound(600, 0.03);
  });

  document.getElementById("themeToggle").addEventListener("click", () => {
    tickSound(460, 0.03);
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    document.documentElement.setAttribute("data-theme", cur === "dark" ? "light" : "dark");
  });

  document.getElementById("fullscreenBtn").addEventListener("click", () => {
    tickSound(460, 0.03);
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  });

  const toggleOverview = () => {
    tickSound(420, 0.03);
    overviewModal.hidden = !overviewModal.hidden;
  };
  document.getElementById("overviewToggleBtn").addEventListener("click", toggleOverview);
  document.getElementById("overviewCloseBtn").addEventListener("click", () => (overviewModal.hidden = true));
  document.getElementById("overviewBackdrop").addEventListener("click", () => (overviewModal.hidden = true));

  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (e.key === "ArrowRight") goTo(current + 1);
    else if (e.key === "ArrowLeft") goTo(current - 1);
    else if (e.key === " ") {
      e.preventDefault();
      autoPlay = !autoPlay;
      updateAutoUI();
    } else if (e.key.toLowerCase() === "o") toggleOverview();
    else if (e.key.toLowerCase() === "i") goTo(5);
    else if (e.key.toLowerCase() === "t") document.getElementById("themeToggle").click();
    else if (e.key.toLowerCase() === "f") document.getElementById("fullscreenBtn").click();
    else if (e.key === "Escape") overviewModal.hidden = true;
    else if (/^[1-7]$/.test(e.key)) goTo(Number(e.key) - 1);
  });

  goTo(0, true);
  requestAnimationFrame(loop);
})();
