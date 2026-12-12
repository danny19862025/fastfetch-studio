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

  /* ---- Nav background on scroll ---- */
  const nav = document.getElementById("nav");
  const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 24);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---- Install command tabs + copy ---- */
  const repo = "https://github.com/danny19862025/fastfetch-studio.git";
  const cmds = {
    arch: `sudo pacman -S --needed fastfetch git python python-gobject gtk4 libadwaita webkitgtk-6.0 librsvg && git clone ${repo} && cd fastfetch-studio && ./launch.sh`,
    fedora: `sudo dnf install -y fastfetch git python3 python3-gobject gtk4 libadwaita webkitgtk6.0 librsvg2-tools && git clone ${repo} && cd fastfetch-studio && ./launch.sh`,
    ubuntu: `sudo apt update && sudo apt install -y fastfetch git python3 python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-webkit-6.0 librsvg2-bin && git clone ${repo} && cd fastfetch-studio && ./launch.sh`,
    windows: `winget install Fastfetch-cli.Fastfetch Git.Git Python.Python.3.12; git clone ${repo}; cd fastfetch-studio; .\\launch.bat`,
  };
  const cmdText = document.getElementById("cmdText");
  const tabs = document.querySelectorAll(".tab");
  let current = "arch";
  cmdText.textContent = cmds[current];

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      current = tab.dataset.os;
      tabs.forEach((t) => {
        const on = t === tab;
        t.classList.toggle("is-active", on);
        t.setAttribute("aria-selected", String(on));
      });
      if (reduceMotion) {
        cmdText.textContent = cmds[current];
        return;
      }
      cmdText.classList.add("is-swapping");
      setTimeout(() => {
        cmdText.textContent = cmds[current];
        cmdText.classList.remove("is-swapping");
      }, 200);
    });
  });

  const copyBtn = document.getElementById("copyBtn");
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(cmds[current]);
      copyBtn.textContent = "Copied";
    } catch {
      copyBtn.textContent = "Press Ctrl+C";
    }
    setTimeout(() => (copyBtn.textContent = "Copy"), 1600);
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
    $("demoWidthVal").textContent = `${demo.w} cols`;
    $("demoPadVal").textContent = `${demo.pad} row${demo.pad === 1 ? "" : "s"}`;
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
