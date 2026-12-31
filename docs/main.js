/* Fastfetch Studio — one-page reveal controller (no frameworks) */
(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---- 1. Split the hero headline into words (keeps <em> etc.) ---- */
  function splitWords(root) {
    let i = 0;
    const walk = (node) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) {
          const parts = child.textContent.split(/(\s+)/);
          const frag = document.createDocumentFragment();
          parts.forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) {
              frag.appendChild(document.createTextNode(" "));
            } else {
              const span = document.createElement("span");
              span.className = "word";
              span.style.setProperty("--i", i++);
              span.textContent = part;
              frag.appendChild(span);
            }
          });
          child.replaceWith(frag);
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child);
        }
      });
    };
    root.setAttribute("aria-label", root.textContent.trim().replace(/\s+/g, " "));
    walk(root);
    root.querySelectorAll(".word").forEach((w) => w.setAttribute("aria-hidden", "true"));
  }
  document.querySelectorAll("[data-split]").forEach(splitWords);

  /* ---- 3. Give staggered children their index ---- */
  document.querySelectorAll(".stagger").forEach((group) => {
    Array.from(group.children).forEach((el, i) => el.style.setProperty("--i", i));
  });

  /* ---- Trigger the hero on load ---- */
  const hero = document.querySelector(".hero");
  requestAnimationFrame(() => requestAnimationFrame(() => hero.classList.add("is-loaded")));

  /* ---- 2 & 4. Scroll reveals via IntersectionObserver ---- */
  const targets = document.querySelectorAll(".reveal, .stagger, .wipe");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    targets.forEach((el) => el.classList.add("is-in"));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-in");
          io.unobserve(entry.target); // reveal once
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    targets.forEach((el) => io.observe(el));
  }

  /* ---- Pinned hero: scrolling zooms out from the sidebar to the whole window ---- */
  const track = document.querySelector(".hero-track");
  const caption = document.querySelector(".stage figcaption");
  // style.css fades the screenshot tabs in from this point of the zoom.
  const TABS_VISIBLE_AT = 0.64;
  const zoomRun = () => track.offsetHeight - hero.offsetHeight;
  const updateZoom = () => {
    const run = zoomRun();
    // No spare height means the hero is not pinned (phones, reduced motion).
    const zoom = run > 1 ? Math.min(Math.max(-track.getBoundingClientRect().top / run, 0), 1) : 1;
    hero.style.setProperty("--z", zoom.toFixed(4));
    caption.style.pointerEvents = zoom < TABS_VISIBLE_AT ? "none" : "";
  };
  let zoomQueued = false;
  const queueZoom = () => {
    if (zoomQueued) return;
    zoomQueued = true;
    requestAnimationFrame(() => {
      zoomQueued = false;
      updateZoom();
    });
  };
  window.addEventListener("scroll", queueZoom, { passive: true });
  window.addEventListener("resize", queueZoom);
  updateZoom();
  // Keyboard focus can reach the tabs before scrolling has revealed them.
  caption.addEventListener("focusin", () => {
    if (window.scrollY < zoomRun()) window.scrollTo({ top: zoomRun() });
  });

  /* ---- Hero screenshot tabs ---- */
  const shotTabs = Array.from(document.querySelectorAll(".shot-tab"));
  const showShot = (tab) => {
    shotTabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).classList.toggle("is-shown", on);
    });
  };
  shotTabs.forEach((tab, i) => {
    tab.addEventListener("click", () => showShot(tab));
    tab.addEventListener("keydown", (e) => {
      const forward = document.documentElement.dir === "rtl" ? -1 : 1;
      const step = { ArrowRight: forward, ArrowLeft: -forward }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = shotTabs[(i + step + shotTabs.length) % shotTabs.length];
      next.focus();
      showShot(next);
    });
  });

  /* ---- Install guides: tabs, notes + copy ---- */
  const clone = "git clone https://github.com/danny19862025/fastfetch-studio.git\ncd fastfetch-studio";
  const guides = {
    arch: {
      code: `sudo pacman -S --needed fastfetch git python python-gobject gtk4 libadwaita webkitgtk-6.0 librsvg ttf-jetbrains-mono-nerd\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("Works on Arch Linux, EndeavourOS, CachyOS and Manjaro. Includes a native Wayland GTK4 window, SVG rasterization and a Nerd Font."),
    },
    fedora: {
      code: `sudo dnf install -y fastfetch git python3 python3-gobject gtk4 libadwaita webkitgtk6.0 librsvg2-tools\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("Works on Fedora, Nobara and RHEL-based distros. Install JetBrainsMono Nerd Font if preset icons appear as boxes."),
    },
    ubuntu: {
      code: `sudo apt update\nsudo apt install -y fastfetch git python3 python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-webkit-6.0 librsvg2-bin\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("Ubuntu 24.04+ / Debian 13+. On Ubuntu 22.04 or Debian 12, install fastfetch from its GitHub releases or PPA, or run ./launch.sh --browser."),
    },
    opensuse: {
      code: `sudo zypper install fastfetch git python3 python3-gobject python3-gobject-Gdk gtk4 typelib-1_0-Adw-1 typelib-1_0-WebKit-6_0 rsvg-convert\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("Tested on openSUSE Tumbleweed and Slowroll."),
    },
    gentoo: {
      code: `echo 'app-misc/fastfetch imagemagick' | sudo tee -a /etc/portage/package.use/fastfetch\nsudo emerge --ask --noreplace --changed-use app-misc/fastfetch dev-vcs/git dev-python/pygobject gui-libs/gtk:4 gui-libs/libadwaita net-libs/webkit-gtk:6 gnome-base/librsvg\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("PNG and photo logos need fastfetch built with the imagemagick USE flag, which the first command turns on. WebKitGTK can take hours to compile. To skip it, leave it out and run ./launch.sh --browser. Install JetBrainsMono Nerd Font if preset icons appear as boxes."),
    },
    void: {
      code: `sudo xbps-install -S fastfetch git python3 python3-gobject gtk4 libadwaita webkit2gtk60 librsvg-utils\n${clone}\n./launch.sh\n./install-desktop.sh  # optional: add to application menu`,
      note: tr("Native GTK4 + WebKit6 setup on Void Linux."),
    },
    nixos: {
      code: `${clone}\nnix-shell -p fastfetch git python3 python3Packages.pygobject3 gtk4 libadwaita webkitgtk_6_0 gobject-introspection librsvg --run "./launch.sh"`,
      note: tr("Runs in an isolated nix-shell that provides all the GTK4, WebKit6 and SVG tools."),
    },
    macos: {
      code: `brew install fastfetch git python3\n${clone}\n./launch-macos.command\n./install-macos.sh  # optional: install Fastfetch Studio.app to Applications`,
      note: tr("Apple Silicon & Intel macOS (12+). Opens in a dedicated Chrome/Brave/Edge app window (or Safari), supports Kitty, Ghostty, WezTerm, iTerm2 & Terminal, and writes ~/.config/fastfetch/config.jsonc. Tip: brew install --cask font-jetbrains-mono-nerd-font for icons."),
    },
    windows: {
      code: `winget install Fastfetch-cli.Fastfetch Git.Git Python.Python.3.12\n${clone}\n.\\launch.bat\n.\\install-windows.bat  # optional: add Start Menu shortcut`,
      note: tr("Windows 10 & 11, in PowerShell, Command Prompt, or by double-clicking launch.bat (no ExecutionPolicy changes needed). Opens in a native Edge/Chrome app window and writes %USERPROFILE%\\.config\\fastfetch\\config.jsonc."),
    },
    browser: {
      code: `${clone}\n./launch.sh --browser`,
      note: tr("No GTK4 or WebKit needed: only python3, fastfetch and git. Use --server --port 8765 for headless mode."),
    },
  };

  const cmdText = document.getElementById("cmdText");
  const cmdNote = document.getElementById("cmdNote");
  const distros = document.getElementById("distros");
  let distro = "arch";
  let current = distro;

  const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function renderGuide() {
    const g = guides[current];
    // One span per line so each gets its own "$ " prompt; comments are dimmed
    cmdText.innerHTML = g.code
      .split("\n")
      .map((line) => {
        const [, cmd, comment] = line.match(/^(.*?)(\s+#.*)?$/);
        return `<span class="ln">${escapeHtml(cmd)}${comment ? `<span class="cm">${escapeHtml(comment)}</span>` : ""}</span>`;
      })
      .join("");
    cmdNote.textContent = g.note;
    cmdText.dataset.os = current;
  }
  renderGuide();

  function showGuide(key) {
    current = key;
    if (reduceMotion) return renderGuide();
    cmdText.classList.add("is-swapping");
    cmdNote.classList.add("is-swapping");
    setTimeout(() => {
      renderGuide();
      cmdText.classList.remove("is-swapping");
      cmdNote.classList.remove("is-swapping");
    }, 200);
  }

  function tabGroup(selector, onPick) {
    const tabs = document.querySelectorAll(selector);
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        tabs.forEach((t) => {
          t.classList.toggle("is-active", t === tab);
          t.setAttribute("aria-selected", String(t === tab));
        });
        onPick(tab);
      });
    });
  }

  tabGroup("[data-platform]", (tab) => {
    const { platform } = tab.dataset;
    distros.hidden = platform !== "linux";
    showGuide(platform === "linux" ? distro : platform);
  });
  tabGroup("[data-os]", (tab) => {
    distro = tab.dataset.os;
    showGuide(distro);
  });

  const copyBtn = document.getElementById("copyBtn");
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(guides[current].code);
      copyBtn.textContent = tr("Copied");
    } catch {
      copyBtn.textContent = tr("Press Ctrl+C");
    }
    setTimeout(() => (copyBtn.textContent = tr("Copy")), 1600);
  });

  /* ---- Preset playground ---- */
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


  const pgOut = document.getElementById("pgOut");
  const pgCmd = document.getElementById("pgCmd");
  const pgTerm = document.getElementById("pgTerm");

  function setPreset(key) {
    const p = pgPresets[key];
    if (!p) return;
    pgCmd.textContent = p.cmd;
    // Wrap each output line so it can slide in, staggered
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

  /* ---- Custom logo resize demo ---- */
  const demo = { w: 28, pad: 1, proto: "auto" };
  const $ = (id) => document.getElementById(id);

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

  // The player loads on click, so YouTube sets nothing for visitors who only read the page.
  document.querySelector(".video-link").addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const link = e.currentTarget;
    const player = document.createElement("iframe");
    player.src = `https://www.youtube-nocookie.com/embed/${link.dataset.video}?autoplay=1&rel=0`;
    player.title = link.getAttribute("aria-label");
    player.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    player.allowFullscreen = true;
    player.referrerPolicy = "strict-origin-when-cross-origin";
    link.replaceWith(player);
    player.focus();
  });

})();
