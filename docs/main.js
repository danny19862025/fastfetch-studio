/* Fastfetch Studio — Better Stack-inspired animation, reveal & tab controller */
(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (id) => document.getElementById(id);

  /* ---- 1. Better Stack Scroll Reveals ([data-reveal] & .stagger) ---- */
  document.querySelectorAll(".stagger").forEach((group) => {
    Array.from(group.children).forEach((el, i) => el.style.setProperty("--i", i));
  });

  const revealTargets = document.querySelectorAll("[data-reveal]");
  const staggerTargets = document.querySelectorAll(".stagger");

  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealTargets.forEach((el) => el.setAttribute("data-reveal", "in"));
    staggerTargets.forEach((el) => el.classList.add("is-in"));
  } else {
    revealTargets.forEach((el) => el.setAttribute("data-reveal", "pending"));
    const revealIO = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          if (entry.target.hasAttribute("data-reveal")) {
            entry.target.setAttribute("data-reveal", "in");
          } else {
            entry.target.classList.add("is-in");
          }
          revealIO.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
    );
    revealTargets.forEach((el) => revealIO.observe(el));
    staggerTargets.forEach((el) => revealIO.observe(el));
  }

  /* ---- 2. Offscreen Animation Pausing (Better Stack restOffScreen) ---- */
  if ("IntersectionObserver" in window) {
    const restIO = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          entry.target.toggleAttribute("data-offscreen", !entry.isIntersecting);
        });
      },
      { rootMargin: "120px 0px" }
    );
    document.querySelectorAll("[data-rests]").forEach((el) => restIO.observe(el));
  }

  /* ---- 3. Hero Interactive "*" Footnote Glyph-Scramble (Better Stack agentsNote) ---- */
  const heroTop = $("heroTop");
  const agentsTrigger = $("agentsTrigger");
  const agentsNote = $("agentsNote");
  if (heroTop && agentsTrigger && agentsNote) {
    const targetText = "* 158+ presets · 1,330+ logos · zero bloat";
    const glyphs = "01<>/\\{}[]=+*_#%$";
    let rafId = 0;

    const startScramble = () => {
      heroTop.classList.add("is-agents-active");
      agentsNote.setAttribute("aria-hidden", "false");
      if (reduceMotion) {
        agentsNote.innerHTML = `${targetText}<span class="agents-caret" aria-hidden="true"></span>`;
        return;
      }
      cancelAnimationFrame(rafId);
      const start = performance.now();
      const charStagger = 28;
      const scrambleDur = 140;

      const step = (now) => {
        const elapsed = now - start;
        let out = "";
        let done = true;
        for (let i = 0; i < targetText.length; i++) {
          const t = elapsed - i * charStagger;
          if (t < 0) {
            done = false;
            break;
          } else if (t < scrambleDur && targetText[i] !== " ") {
            done = false;
            out += glyphs[Math.floor((t / 24 + i * 7) % glyphs.length)];
          } else {
            out += targetText[i];
          }
        }
        agentsNote.innerHTML = `${out}<span class="agents-caret" aria-hidden="true"></span>`;
        if (!done) rafId = requestAnimationFrame(step);
      };
      rafId = requestAnimationFrame(step);
    };

    const stopScramble = () => {
      cancelAnimationFrame(rafId);
      heroTop.classList.remove("is-agents-active");
      agentsNote.setAttribute("aria-hidden", "true");
    };

    agentsTrigger.addEventListener("mouseenter", startScramble);
    agentsTrigger.addEventListener("mouseleave", stopScramble);
    agentsTrigger.addEventListener("focus", startScramble);
    agentsTrigger.addEventListener("blur", stopScramble);
  }

  /* ---- 4. Theme-Adaptive Sticky Header & Dark/Light Theme Switcher ---- */
  const nav = $("nav");
  const darkSections = Array.from(document.querySelectorAll("[data-dark-section]"));

  function updateHeaderTheme() {
    if (!nav) return;
    if (document.documentElement.getAttribute("data-theme") !== "light") {
      nav.setAttribute("data-header-dark", "");
      return;
    }
    const navBottom = nav.getBoundingClientRect().bottom;
    const overDark = darkSections.some((sec) => {
      const r = sec.getBoundingClientRect();
      return r.top <= navBottom && r.bottom > navBottom;
    });
    nav.toggleAttribute("data-header-dark", overDark);
  }
  window.addEventListener("scroll", updateHeaderTheme, { passive: true });
  window.addEventListener("resize", updateHeaderTheme, { passive: true });

  const themeButtons = document.querySelectorAll("[data-theme-set]");
  function applyTheme(mode) {
    document.documentElement.setAttribute("data-theme", mode);
    themeButtons.forEach((b) => b.classList.toggle("is-active", b.dataset.themeSet === mode));
    try { localStorage.setItem("ff-studio-theme", mode); } catch {}
    updateHeaderTheme();
  }
  try {
    const saved = localStorage.getItem("ff-studio-theme");
    if (saved === "light" || saved === "dark") applyTheme(saved);
  } catch {}
  themeButtons.forEach((btn) => btn.addEventListener("click", () => applyTheme(btn.dataset.themeSet)));
  updateHeaderTheme();

  /* ---- 5. Install Guides: Separate Linux & Windows Primary Tabs + Distro Logos ---- */
  const clone = "git clone https://github.com/danny19862025/fastfetch-studio.git\ncd fastfetch-studio";
  const guides = {
    arch: {
      title: "Arch · bash",
      code: `sudo pacman -S --needed fastfetch git python python-gobject gtk4 libadwaita webkitgtk-6.0 librsvg ttf-jetbrains-mono-nerd\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("Works on Arch Linux, EndeavourOS, CachyOS and Manjaro. Includes a native Wayland GTK4 window, SVG rasterization and a Nerd Font."),
    },
    fedora: {
      title: "Fedora · bash",
      code: `sudo dnf install -y fastfetch git python3 python3-gobject gtk4 libadwaita webkitgtk6.0 librsvg2-tools\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("Works on Fedora, Nobara and RHEL-based distros. Install JetBrainsMono Nerd Font if preset icons appear as boxes."),
    },
    ubuntu: {
      title: "Ubuntu / Debian · bash",
      code: `sudo apt update\nsudo apt install -y fastfetch git python3 python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-webkit-6.0 librsvg2-bin\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("Ubuntu 24.04+ / Debian 13+. On Ubuntu 22.04 or Debian 12, install fastfetch from its GitHub releases or PPA, or run ./launch.sh --browser."),
    },
    opensuse: {
      title: "openSUSE · bash",
      code: `sudo zypper install fastfetch git python3 python3-gobject python3-gobject-Gdk gtk4 typelib-1_0-Adw-1 typelib-1_0-WebKit-6_0 rsvg-convert\n${clone}\n./launch.sh`,
      note: tr("Tested on openSUSE Tumbleweed and Slowroll."),
    },
    gentoo: {
      title: "Gentoo · bash",
      code: `sudo emerge --ask --noreplace app-misc/fastfetch dev-vcs/git dev-python/pygobject gui-libs/gtk:4 gui-libs/libadwaita net-libs/webkit-gtk:6 gnome-base/librsvg\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("WebKitGTK can take hours to compile. To skip it, leave it out and run ./launch.sh --browser. Install JetBrainsMono Nerd Font if preset icons appear as boxes."),
    },
    void: {
      title: "Void Linux · bash",
      code: `sudo xbps-install -S fastfetch git python3 python3-gobject gtk4 libadwaita webkit2gtk60 librsvg-utils\n${clone}\n./launch.sh`,
      note: tr("Native GTK4 + WebKit6 setup on Void Linux."),
    },
    nixos: {
      title: "NixOS · nix-shell",
      code: `${clone}\nnix-shell -p fastfetch git python3 python3Packages.pygobject3 gtk4 libadwaita webkitgtk_6_0 gobject-introspection librsvg --run "./launch.sh"`,
      note: tr("Runs in an isolated nix-shell that provides all the GTK4, WebKit6 and SVG tools."),
    },
    macos: {
      title: "macOS · zsh",
      pill: "macOS · Homebrew",
      code: `brew install fastfetch git python3\n${clone}\n./launch-macos.command\n./install-macos.sh  # optional: install Fastfetch Studio.app to Applications`,
      note: tr("Apple Silicon & Intel macOS (12+). Opens in a dedicated Chrome/Brave/Edge app window (or Safari), supports Kitty, Ghostty, WezTerm, iTerm2 & Terminal, and writes ~/.config/fastfetch/config.jsonc. Tip: brew install --cask font-jetbrains-mono-nerd-font for icons."),
    },
    windows: {
      title: "Windows 10/11 · PowerShell / CMD",
      pill: "Windows 10/11",
      code: `winget install Fastfetch-cli.Fastfetch Git.Git Python.Python.3.12\n${clone}\n.\\launch.bat\n.\\install-windows.bat  # optional: add Start Menu shortcut`,
      note: tr("Windows 10 & 11, in PowerShell, Command Prompt, or by double-clicking launch.bat (no ExecutionPolicy changes needed). Opens in a native Edge/Chrome app window and writes %USERPROFILE%\\.config\\fastfetch\\config.jsonc."),
    },
    browser: {
      title: "Browser only · Python 3",
      pill: tr("Browser only"),
      code: `${clone}\n./launch.sh --browser`,
      note: tr("No GTK4 or WebKit needed: only python3, fastfetch and git. Use --server --port 8765 for headless mode."),
    },
  };

  const cmdText = $("cmdText");
  const cmdNote = $("cmdNote");
  const cmdBarLogo = $("cmdBarLogo");
  const cmdBarTitle = $("cmdBarTitle");
  const distroPanel = $("distroPanel");
  const platformPill = $("platformPill");
  const platformPillIcon = $("platformPillIcon");
  const platformPillText = $("platformPillText");
  const platformTabs = document.querySelectorAll("[data-platform]");
  const distroTabs = document.querySelectorAll("[data-os]");

  let activePlatform = "linux";
  let activeDistro = "arch";
  let current = "arch";

  const escapeHtml = (s) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function getLogoSvgFor(key) {
    const btn =
      document.querySelector(`[data-os="${key}"] svg`) ||
      document.querySelector(`[data-platform="${key}"] svg`);
    return btn ? btn.outerHTML : "";
  }

  function animateStaggerNodes(nodes) {
    if (reduceMotion || typeof Element.prototype.animate !== "function") return;
    nodes.forEach((node, idx) => {
      node.animate(
        [
          { opacity: 0, transform: "translateY(6px) scale(0.95)", filter: "blur(3px)" },
          { opacity: 1, transform: "none", filter: "blur(0px)" },
        ],
        {
          duration: 380,
          delay: idx * 28,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          fill: "backwards",
        }
      );
    });
  }

  function renderGuide() {
    const g = guides[current];
    cmdText.innerHTML = g.code
      .split("\n")
      .map((line) => {
        const [, cmd, comment] = line.match(/^(.*?)(\s+#.*)?$/);
        return `<span class="ln">${escapeHtml(cmd)}${comment ? `<span class="cm">${escapeHtml(comment)}</span>` : ""}</span>`;
      })
      .join("");
    cmdNote.textContent = g.note;
    cmdText.dataset.os = current;
    if (cmdBarTitle) cmdBarTitle.textContent = g.title;
    if (cmdBarLogo) cmdBarLogo.innerHTML = getLogoSvgFor(current);
  }

  function swapGuide(nextKey) {
    current = nextKey;
    if (reduceMotion) return renderGuide();
    cmdText.classList.add("is-swapping");
    cmdNote.classList.add("is-swapping");
    setTimeout(() => {
      renderGuide();
      cmdText.classList.remove("is-swapping");
      cmdNote.classList.remove("is-swapping");
    }, 170);
  }

  function selectPlatform(platform) {
    activePlatform = platform;
    platformTabs.forEach((t) => {
      const on = t.dataset.platform === platform;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", String(on));
    });

    if (platform === "linux") {
      distroPanel.hidden = false;
      platformPill.hidden = true;
      animateStaggerNodes(Array.from(distroTabs));
      swapGuide(activeDistro);
    } else {
      distroPanel.hidden = true;
      platformPill.hidden = false;
      platformPillIcon.innerHTML = getLogoSvgFor(platform);
      platformPillText.textContent = guides[platform].pill || platform;
      animateStaggerNodes([platformPill]);
      swapGuide(platform);
    }
  }

  platformTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.platform === activePlatform) return;
      selectPlatform(tab.dataset.platform);
    });
  });

  distroTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      activeDistro = tab.dataset.os;
      distroTabs.forEach((t) => {
        const on = t === tab;
        t.classList.toggle("is-active", on);
        t.setAttribute("aria-selected", String(on));
      });
      swapGuide(activeDistro);
    });
  });

  renderGuide();

  const copyBtn = $("copyBtn");
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(guides[current].code);
      copyBtn.textContent = tr("Copied");
    } catch {
      copyBtn.textContent = tr("Press Ctrl+C");
    }
    setTimeout(() => (copyBtn.textContent = tr("Copy")), 1600);
  });

  /* ---- 6. Preset Playground (with Play-in-View replay) ---- */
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
<span class="c-dim">│</span>  <span class="c-key">  Kernel</span>    Linux 6.x                     <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">  Desktop</span>   Hyprland / KDE (Wayland)      <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">  Terminal</span>  kitty + JetBrainsMono NF      <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">󰍛  CPU</span>       Intel Core Ultra 5            <span class="c-dim">│</span>
<span class="c-dim">│</span>  <span class="c-key">󰾆  Memory</span>    7.12 GiB / 15.31 GiB          <span class="c-dim">│</span>
<span class="c-dim">└─────────────────────────────────────────────┘</span>`,
    },
  };

  const pgOut = $("pgOut");
  const pgCmd = $("pgCmd");
  const pgTerm = $("pgTerm");
  let activePreset = "official";

  function setPreset(key) {
    const p = pgPresets[key];
    if (!p) return;
    activePreset = key;
    pgCmd.textContent = p.cmd;
    pgOut.innerHTML = p.html
      .split("\n")
      .map((line, n) => `<span class="ln" style="--n:${n}">${line || " "}</span>`)
      .join("");
  }

  function radioGroup(selector, onPick) {
    const items = document.querySelectorAll(selector);
    items.forEach((btn) => {
      btn.addEventListener("click", () => {
        items.forEach((b) => {
          const on = b === btn;
          b.classList.toggle("is-active", on);
          if (b.hasAttribute("aria-checked")) b.setAttribute("aria-checked", String(on));
        });
        onPick(btn);
      });
    });
  }

  radioGroup("[data-pg-preset]", (btn) => setPreset(btn.dataset.pgPreset));
  radioGroup("[data-pg-theme]", (btn) => (pgTerm.dataset.theme = btn.dataset.pgTheme));
  setPreset("official");

  if (!reduceMotion && "IntersectionObserver" in window) {
    const playTarget = document.querySelector("[data-play-in-view]");
    if (playTarget) {
      let played = false;
      const playIO = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting && !played) {
              played = true;
              setPreset(activePreset);
              playIO.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.4 }
      );
      playIO.observe(playTarget);
    }
  }

  /* ---- 7. Custom Logo Resize Demo ---- */
  const demo = { w: 28, pad: 1, proto: "auto" };

  function renderDemo() {
    $("demoWidthVal").textContent = tr("{n} cols").replace("{n}", demo.w);
    $("demoPadVal").textContent = (demo.pad === 1 ? tr("{n} row") : tr("{n} rows")).replace("{n}", demo.pad);
    $("demoWidth").value = String(demo.w);
    $("demoLogo").style.width = `${Math.round(demo.w * 4.8)}px`;
    $("demoLogoBox").style.paddingTop = `${demo.pad * 7}px`;
    document.querySelectorAll("[data-demo-w]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.demoW) === demo.w));
    $("demoJson").textContent = JSON.stringify(
      {
        logo: {
          type: demo.proto,
          source: "~/.config/fastfetch/studio-assets/custom.png",
          width: demo.w,
          preserveAspectRatio: true,
          padding: { top: demo.pad, left: 1, right: 2 },
        },
      },
      null,
      2
    );
  }

  $("demoWidth").addEventListener("input", (e) => { demo.w = Number(e.target.value); renderDemo(); });
  $("demoPad").addEventListener("input", (e) => { demo.pad = Number(e.target.value); renderDemo(); });
  document.querySelectorAll("[data-demo-w]").forEach((b) =>
    b.addEventListener("click", () => { demo.w = Number(b.dataset.demoW); renderDemo(); })
  );
  radioGroup("[data-demo-proto]", (btn) => { demo.proto = btn.dataset.demoProto; renderDemo(); });
  renderDemo();
})();
