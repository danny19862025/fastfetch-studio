/* Fastfetch Studio — Client Application with Intro Sequence & Tactile Audio */

const audio = window.StudioAudio;

const state = {
  appState: null,
  presets: [],
  filteredPresets: [],
  logos: [],
  distros: [],
  distroScope: "popular", // 'popular' | 'all' | 'small'
  distroColor: "auto",
  view: "all",
  tagFilter: "all",
  searchQuery: "",
  selectedPresetId: null,
  logoOverride: null,
  customJsonc: null,
  originalJsonc: "",
  logoKindFilter: "all",
  logoPackFilter: "all",
  logoSearchQuery: "",
  logoDisplayLimit: 96,
  distroDisplayLimit: 180,
  logoSizing: {
    width: 28,
    height: 0, // 0 = auto
    preserveAspectRatio: true,
    paddingTop: 1,
    paddingLeft: 1,
    paddingRight: 2,
    protocol: "auto",
  },
  fontSize: 13.5,
  syncPollTimer: null,
  previewSeq: 0,
  introTimer: null,
  resizeDebounceTimer: null,
};

const $ = (id) => document.getElementById(id);

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json();
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showToast(message, type = "info") {
  const container = $("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  const dotColor =
    type === "success" ? "var(--green)" : type === "error" ? "var(--red)" : "var(--signal)";
  el.innerHTML = `<span style="width:7px;height:7px;border-radius:50%;background:${dotColor};flex-shrink:0"></span><span>${escapeHtml(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(6px)";
    el.style.transition = "all 0.2s";
    setTimeout(() => el.remove(), 220);
  }, 3400);
}

function getCollection(colId) {
  return state.appState?.collections?.find((c) => c.id === colId) || null;
}

function displayConfigPath() {
  const sys = state.appState?.system;
  if (sys?.isWindows) {
    return "%USERPROFILE%\\.config\\fastfetch\\config.jsonc";
  }
  return "~/.config/fastfetch/config.jsonc";
}

/* ================= INTRO LOGO ANIMATION ================= */

function playIntroSequence(durationMs = 1650) {
  const splash = $("intro-splash");
  if (!splash) return;

  if (state.introTimer) {
    clearTimeout(state.introTimer);
    state.introTimer = null;
  }

  // Re-trigger CSS animations cleanly when replayed
  splash.classList.remove("hidden", "leaving");
  document.body.classList.add("intro-active");
  const clone = splash.cloneNode(true);
  splash.parentNode.replaceChild(clone, splash);

  audio?.intro();

  const dismiss = () => {
    if (state.introTimer) {
      clearTimeout(state.introTimer);
      state.introTimer = null;
    }
    const el = $("intro-splash");
    if (!el || el.classList.contains("leaving")) return;
    el.classList.add("leaving");
    document.body.classList.remove("intro-active");
    setTimeout(() => el.classList.add("hidden"), 430);
    window.removeEventListener("keydown", onSkipKey);
  };

  const onSkipKey = () => {
    audio?.click();
    dismiss();
  };

  clone.addEventListener("click", () => {
    audio?.click();
    dismiss();
  });
  window.addEventListener("keydown", onSkipKey, { once: true });

  state.introTimer = setTimeout(dismiss, durationMs);
}

function updateSoundToggleUI() {
  const btn = $("btn-sound-toggle");
  if (!btn || !audio) return;
  const on = audio.isEnabled();
  btn.classList.toggle("sound-on", on);
  btn.classList.toggle("sound-off", !on);
  btn.querySelector(".sound-icon-on").classList.toggle("hidden", !on);
  btn.querySelector(".sound-icon-off").classList.toggle("hidden", on);
  btn.querySelector(".sound-label").textContent = on ? "SFX" : "MUTE";
}

/* ================= STATE & DATA LOADING ================= */

async function refreshAll(preserveSelection = true) {
  const [appState, presetData, logoData, distroData] = await Promise.all([
    api("/api/state"),
    api("/api/presets?collection=all"),
    api("/api/logos"),
    api("/api/distros"),
  ]);

  state.appState = appState;
  state.presets = presetData.presets || [];
  state.logos = logoData.logos || [];
  state.distros = distroData.distros || [];

  renderSidebar();
  renderPresetList();
  renderLogoGrid();
  updateLogoDrawerHeader();

  if (!preserveSelection || !state.selectedPresetId) {
    if (state.filteredPresets.length > 0) {
      selectPreset(state.filteredPresets[0].id, false);
    } else if (state.presets.length > 0) {
      selectPreset(state.presets[0].id, false);
    }
  } else {
    updateActivePill();
  }
}

/* ================= SIDEBAR RENDERING ================= */

function renderSidebar() {
  const s = state.appState;
  if (!s) return;

  $("ff-version").textContent = s.system.fastfetchVersion || "fastfetch";
  $("count-all").textContent = s.totalPresets;
  $("count-favorites").textContent = (s.favorites || []).length;
  $("count-backups").textContent = (s.backups || []).length;

  const badge = $("badge-active-dot");
  badge.textContent = s.system.hasActiveConfig ? "Active" : "Default";

  const activeBox = $("active-config-status");
  if (s.activePresetName) {
    activeBox.innerHTML = `<span class="muted">APPLIED</span> <code>${escapeHtml(s.activePresetName)}</code>`;
  } else {
    activeBox.innerHTML = `<span class="muted">TARGET</span> <code>${escapeHtml(displayConfigPath())}</code>`;
  }

  const openTermBtn = $("btn-open-terminal");
  if (openTermBtn && s.system?.isWindows) {
    openTermBtn.title = "Preview natively in Windows Terminal / PowerShell / Alacritty";
  } else if (openTermBtn && s.system?.isMacOS) {
    openTermBtn.title = "Preview natively in Kitty / Ghostty / WezTerm / iTerm2 / Terminal";
  }

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === state.view);
  });

  const list = $("collections-list");
  list.innerHTML = "";
  let anySyncing = false;

  for (const col of s.collections) {
    const isRunning = col.syncStatus === "running";
    if (isRunning) anySyncing = true;

    const card = document.createElement("div");
    card.className = `col-card ${state.view === col.id ? "active" : ""}`;
    card.style.setProperty("--col-accent", col.accent);

    let syncBtnHtml = "";
    if (col.builtin) {
      syncBtnHtml = `<span class="nav-count">${col.presetCount}</span>`;
    } else if (isRunning) {
      syncBtnHtml = `<button class="col-sync-btn running" data-sync="${col.id}">SYNC…</button>`;
    } else if (col.synced) {
      const badgeNum = col.logoOnly && col.presetCount === 0 ? col.logoCount || 0 : col.presetCount;
      syncBtnHtml = `<button class="col-sync-btn synced" data-sync="${col.id}" title="Update from GitHub">${badgeNum} ↻</button>`;
    } else {
      syncBtnHtml = `<button class="col-sync-btn" data-sync="${col.id}" title="Download from GitHub">GET</button>`;
    }

    card.innerHTML = `
      <div class="col-card-top">
        <span class="nav-dot" style="background:${col.accent}"></span>
        <span class="col-card-name">${escapeHtml(col.name)}</span>
        <span class="col-badge">${escapeHtml(col.badge)}</span>
      </div>
      <div class="col-card-bottom">
        <span class="col-repo-slug">${escapeHtml(col.repo)}</span>
        ${syncBtnHtml}
      </div>
    `;

    card.addEventListener("click", (e) => {
      const syncBtn = e.target.closest("[data-sync]");
      if (syncBtn) {
        e.stopPropagation();
        triggerSync(syncBtn.dataset.sync);
        return;
      }
      setView(col.id);
    });

    list.appendChild(card);
  }

  const remoteCount = s.collections.filter((c) => !c.builtin).length;
  const colLabel = $("collections-nav-label");
  if (colLabel) {
    colLabel.textContent = `COLLECTIONS · ${String(s.collections.length).padStart(2, "0")}`;
  }

  const syncAllBtn = $("btn-sync-all");
  syncAllBtn.classList.toggle("syncing", anySyncing);
  syncAllBtn.querySelector(".btn-label").textContent = anySyncing
    ? "Syncing GitHub Packs…"
    : `Sync ${remoteCount} GitHub Packs`;
}

function setView(view) {
  state.view = view;
  renderSidebar();

  if (view === "current") {
    renderPresetList();
    selectCurrentConfig();
    return;
  }

  renderPresetList();
  if (state.filteredPresets.length > 0) {
    const alreadyInView = state.filteredPresets.some((p) => p.id === state.selectedPresetId);
    if (!alreadyInView) {
      selectPreset(state.filteredPresets[0].id, false);
    }
  }
}

/* ================= PRESET BROWSER ================= */

function renderPresetList() {
  const titleEl = $("browser-title");
  const descEl = $("browser-desc");
  const linkEl = $("browser-repo-link");
  const listEl = $("preset-list");

  const favSet = new Set(state.appState?.favorites || []);
  let items = state.presets;

  if (state.view === "all") {
    titleEl.textContent = "All Presets";
    descEl.textContent = "Select a preset for instant PTY preview, or press Use to write config.jsonc in one click.";
    linkEl.classList.add("hidden");
  } else if (state.view === "favorites") {
    titleEl.textContent = "Favorites";
    descEl.textContent = "Starred presets ready for instant switching.";
    linkEl.classList.add("hidden");
    items = items.filter((p) => favSet.has(p.id));
  } else if (state.view === "current") {
    titleEl.textContent = "Active Config";
    descEl.textContent = `Currently active configuration at ${displayConfigPath()}`;
    linkEl.classList.add("hidden");
    items = [];
  } else {
    const col = getCollection(state.view);
    if (col) {
      titleEl.textContent = col.name;
      descEl.textContent = col.description;
      linkEl.href = col.url;
      linkEl.classList.remove("hidden");
      items = items.filter((p) => p.collection === col.id);
    }
  }

  if (state.tagFilter !== "all") {
    items = items.filter((p) => (p.tags || []).includes(state.tagFilter));
  }

  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    items = items.filter((p) => {
      const hay = `${p.name} ${p.relPath} ${p.collection} ${(p.tags || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }

  state.filteredPresets = items;
  listEl.innerHTML = "";

  if (state.view === "current") {
    const card = document.createElement("div");
    card.className = "preset-card selected is-active-config";
    card.innerHTML = `
      <div class="preset-card-top">
        <span class="status-led"></span>
        <span class="preset-name">config.jsonc</span>
      </div>
      <div class="preset-meta-row">
        <span>${escapeHtml(displayConfigPath())}</span>
      </div>
    `;
    card.addEventListener("click", () => {
      audio?.select();
      selectCurrentConfig();
    });
    listEl.appendChild(card);
    return;
  }

  const viewingCol = getCollection(state.view);
  if (viewingCol && !viewingCol.builtin && !viewingCol.synced) {
    const isSyncing = viewingCol.syncStatus === "running";
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = `
      <div class="empty-state-svg">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
      </div>
      <h3>${escapeHtml(viewingCol.name)} not synced</h3>
      <p>${escapeHtml(viewingCol.description)}</p>
      ${
        viewingCol.syncStatus === "error"
          ? `<p style="color:var(--red)">${escapeHtml(viewingCol.syncMessage)}</p>`
          : ""
      }
      <button class="btn-primary" id="btn-empty-sync" ${isSyncing ? "disabled" : ""}>
        ${isSyncing ? "Syncing repository…" : `Download ${escapeHtml(viewingCol.repo)}`}
      </button>
    `;
    listEl.appendChild(empty);
    const btn = empty.querySelector("#btn-empty-sync");
    if (btn) btn.addEventListener("click", () => triggerSync(viewingCol.id));
    return;
  }

  if (viewingCol && viewingCol.synced && viewingCol.logoOnly && items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const count = viewingCol.logoCount || 0;
    empty.innerHTML = `
      <div class="empty-state-svg">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <circle cx="8.5" cy="8.5" r="1.5"/>
          <path d="M21 15l-5-5L5 21"/>
        </svg>
      </div>
      <h3>${count} Logos Ready to Use</h3>
      <p>This collection is a dedicated logo pack. Open the Logo Bank filtered to ${escapeHtml(viewingCol.name)} to pair any logo with your current preset.</p>
      <button class="btn-primary" id="btn-open-pack-logos" type="button">
        Browse ${count} Logos in Logo Bank
      </button>
    `;
    listEl.appendChild(empty);
    const btn = empty.querySelector("#btn-open-pack-logos");
    if (btn) {
      btn.addEventListener("click", () => {
        openLogoBankForPack(viewingCol.id);
      });
    }
    return;
  }

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-svg">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="11" cy="11" r="7"/>
            <path d="M20 20l-3.5-3.5"/>
          </svg>
        </div>
        <h3>No matching presets</h3>
        <p>Adjust your filter or download more collections from the left rail.</p>
      </div>
    `;
    return;
  }

  for (const preset of items) {
    const col = getCollection(preset.collection);
    const isSelected = preset.id === state.selectedPresetId;
    const isActive = preset.id === state.appState?.activePresetId;
    const isFav = favSet.has(preset.id);

    const card = document.createElement("div");
    card.className = `preset-card ${isSelected ? "selected" : ""} ${isActive ? "is-active-config" : ""}`;
    card.dataset.presetId = preset.id;

    const tagsHtml = (preset.tags || [])
      .map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`)
      .join("");

    card.innerHTML = `
      <div class="preset-card-top">
        <span class="nav-dot" style="background:${col?.accent || "var(--signal)"}"></span>
        <span class="preset-name" title="${escapeHtml(preset.relPath)}">${escapeHtml(preset.name)}</span>
        <div class="preset-card-actions">
          <button class="star-btn ${isFav ? "starred" : ""}" title="Toggle favorite">${isFav ? "★" : "☆"}</button>
          <button class="quick-use-btn" title="Apply immediately in one click">USE</button>
        </div>
      </div>
      <div class="preset-meta-row">
        <span>${escapeHtml(preset.filename)}</span>
        <span>${preset.moduleCount || 0} MOD</span>
      </div>
      ${tagsHtml ? `<div class="preset-tags">${tagsHtml}</div>` : ""}
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest(".star-btn")) {
        e.stopPropagation();
        toggleFavorite(preset.id, !isFav);
        return;
      }
      if (e.target.closest(".quick-use-btn")) {
        e.stopPropagation();
        selectPreset(preset.id, false).then(() => applyCurrentSelection(preset.id, card));
        return;
      }
      selectPreset(preset.id, true);
    });

    card.addEventListener("dblclick", () => {
      applyCurrentSelection(preset.id, card);
    });

    listEl.appendChild(card);
  }
}

/* ================= LIVE PREVIEW ================= */

async function selectPreset(presetId, playSound = true) {
  if (playSound) audio?.select();
  state.selectedPresetId = presetId;
  state.customJsonc = null;

  const preset = state.presets.find((p) => p.id === presetId);
  const col = preset ? getCollection(preset.collection) : null;

  document.querySelectorAll(".preset-card").forEach((el) => {
    el.classList.toggle("selected", el.dataset.presetId === presetId);
  });

  $("preview-title").textContent = preset ? preset.name : presetId;
  $("preview-subtitle").textContent = preset ? preset.relPath : "";
  const colBadge = $("preview-collection-badge");
  if (col) {
    colBadge.textContent = col.name;
    colBadge.style.color = col.accent;
    colBadge.classList.remove("hidden");
  } else {
    colBadge.classList.add("hidden");
  }
  $("terminal-cmd").textContent = `fastfetch --config ${preset ? preset.filename : "config.jsonc"}`;
  $("btn-apply").disabled = false;
  updateActivePill();

  await runLivePreview();
}

async function selectCurrentConfig() {
  state.selectedPresetId = "__current__";
  state.customJsonc = null;
  $("preview-title").textContent = "Active Fastfetch Config";
  $("preview-subtitle").textContent = displayConfigPath();
  $("preview-collection-badge").classList.add("hidden");
  $("terminal-cmd").textContent = "fastfetch";
  $("btn-apply").disabled = false;
  updateActivePill();

  await runLivePreview();
}

function updateActivePill() {
  const pill = $("preview-active-pill");
  const isActive =
    state.selectedPresetId === "__current__" ||
    (state.selectedPresetId && state.selectedPresetId === state.appState?.activePresetId);
  pill.classList.toggle("hidden", !isActive);
}

async function runLivePreview() {
  if (!state.selectedPresetId) return;
  const seq = ++state.previewSeq;
  $("preview-loading").classList.remove("hidden");

  try {
    const payload = {
      presetId: state.selectedPresetId,
      logoOverride: state.logoOverride,
    };
    if (state.customJsonc !== null) {
      payload.customJsonc = state.customJsonc;
    }

    const res = await api("/api/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (seq !== state.previewSeq) return;

    if (!res.ok) {
      $("terminal-output").textContent = `Error: ${res.error || "Preview failed"}`;
      return;
    }

    state.originalJsonc = res.rawJsonc || "";
    if (state.customJsonc === null) {
      $("jsonc-editor").value = state.originalJsonc;
    }

    const stage = $("terminal-stage");
    stage.classList.remove("snap-in");
    void stage.offsetWidth;
    $("terminal-output").innerHTML = res.html || `<span style="color:var(--text-2)">(No output)</span>`;
    stage.classList.add("snap-in");

    const logoSlot = $("terminal-logo-slot");
    const logoImg = $("terminal-logo-img");
    if (res.logoImagePath) {
      logoImg.onerror = () => {
        logoSlot.classList.add("hidden");
      };
      logoImg.src = `/api/asset?path=${encodeURIComponent(res.logoImagePath)}`;
      logoSlot.classList.remove("hidden");
      applyLiveLogoPreviewSizing();
    } else {
      logoSlot.classList.add("hidden");
      logoImg.removeAttribute("src");
    }

    const noticeBar = $("preview-notice");
    if (res.logoNotice) {
      $("preview-notice-text").textContent = res.logoNotice;
      noticeBar.classList.remove("hidden");
    } else {
      noticeBar.classList.add("hidden");
    }
  } catch (err) {
    if (seq === state.previewSeq) {
      $("terminal-output").textContent = `Preview failed: ${err.message}`;
    }
  } finally {
    if (seq === state.previewSeq) {
      $("preview-loading").classList.add("hidden");
    }
  }
}

/* ================= APPLY, SYNC, FAVORITES, BACKUPS ================= */

async function applyCurrentSelection(overridePresetId = null, sourceCard = null) {
  const targetId = overridePresetId || state.selectedPresetId;
  if (!targetId) return;

  const btn = $("btn-apply");
  const label = btn.querySelector("span");
  const prevText = label.textContent;
  btn.disabled = true;
  label.textContent = "Applying…";

  try {
    const payload = {
      presetId: targetId,
      logoOverride: state.logoOverride,
    };
    if (state.customJsonc !== null) {
      payload.customJsonc = state.customJsonc;
    }

    const res = await api("/api/apply", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      audio?.error();
      showToast(res.error || "Failed to apply config", "error");
      return;
    }

    // Tactile lock-in audio + emerald LED pulse
    audio?.apply();
    const termWin = $("terminal-window");
    termWin.classList.remove("apply-flash");
    void termWin.offsetWidth;
    termWin.classList.add("apply-flash");
    setTimeout(() => termWin.classList.remove("apply-flash"), 700);

    if (sourceCard) {
      sourceCard.classList.add("apply-pulse");
      setTimeout(() => sourceCard.classList.remove("apply-pulse"), 600);
    }

    const backupMsg = res.backupFile ? " · backup saved" : "";
    showToast(`Applied "${res.presetName}"${backupMsg}`, "success");
    await refreshAll(true);
  } catch (err) {
    audio?.error();
    showToast(`Apply failed: ${err.message}`, "error");
  } finally {
    btn.disabled = false;
    label.textContent = prevText;
  }
}

async function triggerSync(collectionId) {
  audio?.sync();
  try {
    await api("/api/sync", {
      method: "POST",
      body: JSON.stringify({ collection: collectionId }),
    });
    const remoteCount = (state.appState?.collections || []).filter((c) => !c.builtin).length;
    showToast(
      collectionId === "all"
        ? `Syncing all ${remoteCount} GitHub config packs…`
        : `Syncing ${getCollection(collectionId)?.name || collectionId}…`,
      "info"
    );
    await refreshAll(true);
    startSyncPolling();
  } catch (err) {
    audio?.error();
    showToast(`Sync failed: ${err.message}`, "error");
  }
}

function startSyncPolling() {
  if (state.syncPollTimer) return;
  const seenDone = new Set();

  state.syncPollTimer = setInterval(async () => {
    try {
      const { statuses } = await api("/api/sync/status");
      let anyRunning = false;

      for (const [cid, st] of Object.entries(statuses || {})) {
        if (st.status === "running") {
          anyRunning = true;
        } else if ((st.status === "done" || st.status === "error") && !seenDone.has(`${cid}:${st.updatedAt}`)) {
          seenDone.add(`${cid}:${st.updatedAt}`);
          if (st.status === "done") audio?.toggle(true);
          else audio?.error();
          showToast(st.message, st.status === "done" ? "success" : "error");
        }
      }

      await refreshAll(true);

      if (!anyRunning) {
        clearInterval(state.syncPollTimer);
        state.syncPollTimer = null;
      }
    } catch {
      clearInterval(state.syncPollTimer);
      state.syncPollTimer = null;
    }
  }, 1500);
}

async function toggleFavorite(presetId, willStar) {
  audio?.toggle(willStar);
  try {
    const res = await api("/api/favorite", {
      method: "POST",
      body: JSON.stringify({ presetId }),
    });
    if (state.appState) {
      state.appState.favorites = res.favorites || [];
      renderSidebar();
      renderPresetList();
    }
  } catch (err) {
    audio?.error();
    showToast(err.message, "error");
  }
}

async function openBackupsModal() {
  audio?.drawer(true);
  await refreshAll(true);
  const backups = state.appState?.backups || [];
  const list = $("backups-list");
  list.innerHTML = "";

  if (backups.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-svg">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
        </div>
        <h3>No snapshots yet</h3>
        <p>Your previous config.jsonc is automatically backed up before every Apply.</p>
      </div>
    `;
  } else {
    for (const b of backups) {
      const row = document.createElement("div");
      row.className = "backup-row";
      row.innerHTML = `
        <div class="backup-info">
          <span class="backup-name">${escapeHtml(b.filename)}</span>
          <span class="backup-meta">${escapeHtml(b.createdAt)} · ${(b.size / 1024).toFixed(1)} KB</span>
        </div>
        <button class="btn-secondary-sm">Restore</button>
      `;
      row.querySelector("button").addEventListener("click", async () => {
        const res = await api("/api/backup/restore", {
          method: "POST",
          body: JSON.stringify({ filename: b.filename }),
        });
        if (res.ok) {
          audio?.apply();
          showToast(`Restored ${b.filename}`, "success");
          $("backups-modal").classList.add("hidden");
          await refreshAll(true);
          if (state.selectedPresetId === "__current__") runLivePreview();
        } else {
          audio?.error();
          showToast(res.error || "Restore failed", "error");
        }
      });
      list.appendChild(row);
    }
  }

  $("backups-modal").classList.remove("hidden");
}

/* ================= LOGO & STICKER PICKER + UPLOAD + RESIZE ================= */

function openLogoBankForPack(packId) {
  state.logoKindFilter = "all";
  state.logoPackFilter = packId;
  state.logoSearchQuery = "";
  state.logoDisplayLimit = 96;
  $("logo-search-input").value = "";
  document.querySelectorAll(".logo-kind-tabs .pill").forEach((p) => {
    p.classList.toggle("active", p.dataset.logoKind === "all");
  });
  const packSel = $("logo-pack-filter");
  if (packSel) packSel.value = packId;

  const logoDrawer = $("logo-drawer");
  if (logoDrawer.classList.contains("hidden")) {
    logoDrawer.classList.remove("hidden");
    $("editor-drawer").classList.add("hidden");
    $("btn-toggle-logos").classList.add("active");
    $("btn-toggle-editor").classList.remove("active");
    audio?.drawer(true);
  } else {
    audio?.select();
  }
  renderLogoGrid();
}

function updateLogoDrawerHeader() {
  const uploadCount = state.logos.filter((l) => l.collection === "uploads").length;
  const imgCount = state.logos.filter((l) => l.kind === "image" && l.collection !== "uploads").length;
  const asciiCount = state.logos.filter((l) => l.kind === "ascii").length;
  const distroCount = state.distros.length;
  const parts = [];
  if (distroCount) parts.push(`${distroCount} distros`);
  if (uploadCount) parts.push(`${uploadCount} uploaded`);
  if (imgCount) parts.push(`${imgCount} logos`);
  if (asciiCount) parts.push(`${asciiCount} ASCII`);
  $("logo-drawer-sub").textContent = parts.length ? parts.join(" · ") : "Upload PNG/SVG or pick a distro logo";

  // Populate pack filter dropdown dynamically
  const packSel = $("logo-pack-filter");
  if (packSel) {
    const counts = new Map();
    const names = new Map();
    for (const l of state.logos) {
      counts.set(l.collection, (counts.get(l.collection) || 0) + 1);
      if (!names.has(l.collection)) names.set(l.collection, l.collectionName || l.collection);
    }

    const ordered = [];
    if (counts.has("uploads")) ordered.push(["uploads", `My Uploads (${counts.get("uploads")})`]);
    if (counts.has("studio")) ordered.push(["studio", `Studio Built-in (${counts.get("studio")})`]);
    for (const col of state.appState?.collections || []) {
      if (counts.has(col.id)) {
        ordered.push([col.id, `${col.name} (${counts.get(col.id)})`]);
      }
    }
    for (const [cid, cnt] of counts.entries()) {
      if (cid !== "uploads" && cid !== "studio" && !ordered.some(([id]) => id === cid)) {
        ordered.push([cid, `${names.get(cid)} (${cnt})`]);
      }
    }

    const prevVal = state.logoPackFilter;
    packSel.innerHTML = `<option value="all">All Packs (${state.logos.length})</option>` +
      ordered.map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join("");
    if (prevVal !== "all" && !counts.has(prevVal)) {
      state.logoPackFilter = "all";
    }
    packSel.value = state.logoPackFilter;
  }

  // Update "All Distros" pill count dynamically
  const allDistrosPill = document.querySelector('[data-distro-scope="all"]');
  if (allDistrosPill && distroCount) {
    allDistrosPill.textContent = `All ${distroCount}`;
  }
}

function applyLiveLogoPreviewSizing() {
  const s = state.logoSizing;
  const slot = $("terminal-logo-slot");
  if (!slot) return;

  // Approximate character-cell scaling (1 terminal col ≈ 8.2px, 1 row ≈ 17.5px)
  const pxW = Math.round(s.width * 8.2);
  document.documentElement.style.setProperty("--logo-preview-w", `${pxW}px`);
  if (s.height && s.height > 0) {
    const pxH = Math.round(s.height * 17.5);
    document.documentElement.style.setProperty("--logo-preview-h", `${pxH}px`);
    document.documentElement.style.setProperty(
      "--logo-preview-fit",
      s.preserveAspectRatio ? "contain" : "fill"
    );
  } else {
    document.documentElement.style.setProperty("--logo-preview-h", "auto");
    document.documentElement.style.setProperty("--logo-preview-fit", "contain");
  }
  slot.style.paddingTop = `${Math.max(0, s.paddingTop) * 8}px`;
}

function syncResizePanelUI() {
  const panel = $("logo-resize-panel");
  const isImageOverride = state.logoOverride?.mode === "image";
  panel.classList.toggle("hidden", !isImageOverride);

  const s = state.logoSizing;
  $("logo-width-slider").value = String(s.width);
  $("logo-width-val").textContent = `${s.width} cols`;
  $("logo-height-slider").value = String(s.height);
  $("logo-height-val").textContent = s.height > 0 ? `${s.height} rows` : "Auto";
  $("logo-pad-top").value = String(s.paddingTop);
  $("logo-protocol").value = s.protocol;

  const lockBtn = $("btn-aspect-lock");
  lockBtn.classList.toggle("active", s.preserveAspectRatio);
  lockBtn.textContent = s.preserveAspectRatio ? "Ratio: Lock" : "Ratio: Free";

  document.querySelectorAll(".size-preset-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.sizeW) === s.width && s.height === 0);
  });
}

function updateImageOverrideSizing(triggerBackendRefresh = true) {
  if (state.logoOverride?.mode === "image") {
    state.logoOverride = {
      ...state.logoOverride,
      ...state.logoSizing,
    };
  }
  syncResizePanelUI();
  applyLiveLogoPreviewSizing();

  if (triggerBackendRefresh && state.logoOverride?.mode === "image") {
    clearTimeout(state.resizeDebounceTimer);
    state.resizeDebounceTimer = setTimeout(() => {
      runLivePreview();
    }, 180);
  }
}

function setLogoOverride(override) {
  if (override && override.mode === "image") {
    state.logoOverride = {
      ...override,
      ...state.logoSizing,
    };
  } else {
    state.logoOverride = override && override.mode !== "preset" ? override : null;
  }

  document.querySelectorAll(".mode-chip").forEach((chip) => {
    const mode = state.logoOverride ? state.logoOverride.mode : "preset";
    chip.classList.toggle("active", chip.dataset.logoMode === mode);
  });

  const bar = $("logo-override-bar");
  if (state.logoOverride) {
    const sizeTxt =
      state.logoOverride.mode === "image"
        ? ` · ${state.logoSizing.width}w${state.logoSizing.height ? "×" + state.logoSizing.height + "h" : ""}`
        : "";
    $("logo-override-text").textContent = `LOGO · ${state.logoOverride.label || state.logoOverride.mode}${sizeTxt}`;
    bar.classList.remove("hidden");
  } else {
    bar.classList.add("hidden");
  }

  syncResizePanelUI();
  renderLogoGrid();
  runLivePreview();
}

async function handleLogoFileUpload(file) {
  if (!file) return;
  const allowed = /\.(png|svg|jpe?g|webp|gif)$/i;
  if (!allowed.test(file.name)) {
    audio?.error();
    showToast("Please upload a PNG, SVG, JPG, WEBP, or GIF file.", "error");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    audio?.error();
    showToast("File is too large (max 10 MB).", "error");
    return;
  }

  const dropzone = $("logo-upload-zone");
  const titleEl = dropzone.querySelector(".upload-title");
  const prevTitle = titleEl.textContent;
  titleEl.textContent = "Uploading…";

  try {
    const dataBase64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read file"));
      reader.readAsDataURL(file);
    });

    const res = await api("/api/logos/upload", {
      method: "POST",
      body: JSON.stringify({ filename: file.name, dataBase64 }),
    });

    if (!res.ok) {
      audio?.error();
      showToast(res.error || "Upload failed", "error");
      return;
    }

    audio?.apply();
    const note = res.convertedFromSvg ? " (SVG rasterized to crisp PNG for Fastfetch)" : "";
    showToast(`Uploaded "${res.logo.name}"${note}`, "success");

    await refreshAll(true);

    // Ensure Logo drawer is visible so user sees resize sliders right away
    const logoDrawer = $("logo-drawer");
    if (logoDrawer.classList.contains("hidden")) {
      logoDrawer.classList.remove("hidden");
      $("editor-drawer").classList.add("hidden");
      $("btn-toggle-logos").classList.add("active");
      $("btn-toggle-editor").classList.remove("active");
    }

    setLogoOverride({
      mode: "image",
      path: res.logo.filePath,
      label: `${res.logo.name} (Uploaded)`,
    });
  } catch (err) {
    audio?.error();
    showToast(`Upload failed: ${err.message}`, "error");
  } finally {
    titleEl.textContent = prevTitle;
    $("logo-file-input").value = "";
  }
}

function renderLogoGrid() {
  const grid = $("logo-grid");
  const loadMoreBox = $("logo-load-more");
  const distroControls = $("distro-controls");
  const packSel = $("logo-pack-filter");
  const isDistroTab = state.logoKindFilter === "distros";
  distroControls.classList.toggle("hidden", !isDistroTab);
  if (packSel) packSel.classList.toggle("hidden", isDistroTab);
  grid.classList.toggle("distro-mode", isDistroTab);
  grid.innerHTML = "";
  if (loadMoreBox) {
    loadMoreBox.innerHTML = "";
    loadMoreBox.classList.add("hidden");
  }

  if (isDistroTab) {
    let distros = state.distros;
    const q = state.logoSearchQuery.trim().toLowerCase();
    if (q) {
      distros = distros.filter((d) =>
        `${d.name} ${d.id} ${(d.aliases || []).join(" ")}`.toLowerCase().includes(q)
      );
    } else if (state.distroScope === "popular") {
      distros = distros.filter((d) => d.popular);
    } else if (state.distroScope === "small") {
      distros = distros.filter((d) => d.isSmall);
    }

    if (distros.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1">
          <h3>No matching distro logos</h3>
          <p>Try searching for Arch, Fedora, Ubuntu, NixOS, CachyOS, Mint, Kali, Gentoo, or macOS.</p>
        </div>
      `;
      return;
    }

    const visibleDistros = distros.slice(0, state.distroDisplayLimit);
    for (const d of visibleDistros) {
      const isSel = state.logoOverride?.mode === "distro" && state.logoOverride?.distro === d.id;
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = `distro-tile ${isSel ? "selected" : ""}`;
      tile.title = `Use built-in ${d.name} logo (${d.id})`;
      const subLabel = d.isSmall ? "small" : d.aliases?.length ? d.aliases[0] : "builtin";
      tile.innerHTML = `
        <span class="distro-dot" style="background:${d.accent}"></span>
        <div class="distro-info">
          <span class="distro-name">${escapeHtml(d.name)}</span>
          <span class="distro-sub">${escapeHtml(subLabel)}</span>
        </div>
      `;
      tile.addEventListener("click", () => {
        audio?.select();
        setLogoOverride({
          mode: "distro",
          distro: d.id,
          color: state.distroColor,
          label: `${d.name}${state.distroColor !== "auto" ? " · " + state.distroColor : ""}`,
        });
      });
      grid.appendChild(tile);
    }

    if (loadMoreBox && distros.length > visibleDistros.length) {
      const remaining = distros.length - visibleDistros.length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "load-more-logos-btn";
      btn.textContent = `Load More Distros (+180 · ${remaining} remaining)`;
      btn.addEventListener("click", () => {
        audio?.click();
        state.distroDisplayLimit += 180;
        renderLogoGrid();
      });
      loadMoreBox.appendChild(btn);
      loadMoreBox.classList.remove("hidden");
    }
    return;
  }

  let items = state.logos;
  if (state.logoPackFilter !== "all") {
    items = items.filter((l) => l.collection === state.logoPackFilter);
  }
  if (state.logoKindFilter === "uploads") {
    items = items.filter((l) => l.collection === "uploads");
  } else if (state.logoKindFilter === "image") {
    items = items.filter((l) => l.kind === "image" && l.collection !== "uploads");
  } else if (state.logoKindFilter === "ascii") {
    items = items.filter((l) => l.kind === "ascii");
  }

  const q = state.logoSearchQuery.trim().toLowerCase();
  if (q) {
    items = items.filter((l) => `${l.name} ${l.category} ${l.collectionName}`.toLowerCase().includes(q));
  }

  if (items.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1">
        <div class="empty-state-svg">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
            <circle cx="8.5" cy="8.5" r="1.5"/>
            <path d="M21 15l-5-5L5 21"/>
          </svg>
        </div>
        <h3>No logos match this filter</h3>
        <p>Upload your own PNG/SVG above, switch packs, or sync all GitHub packs for 700+ logos.</p>
      </div>
    `;
    return;
  }

  const slice = items.slice(0, state.logoDisplayLimit);
  for (const logo of slice) {
    const isSel = state.logoOverride?.path === logo.filePath;
    const tile = document.createElement("div");
    tile.className = `logo-tile ${isSel ? "selected" : ""}`;
    tile.title = `${logo.name} (${logo.collectionName})`;

    const deleteBtnHtml = logo.deletable
      ? `<button type="button" class="logo-delete-btn" title="Delete uploaded logo">×</button>`
      : "";

    if (logo.kind === "image") {
      tile.innerHTML = `
        ${deleteBtnHtml}
        <div class="logo-thumb-box">
          <img loading="lazy" src="/api/asset?path=${encodeURIComponent(logo.filePath)}" alt="${escapeHtml(logo.name)}" />
        </div>
        <div class="logo-tile-name">${escapeHtml(logo.name)}</div>
      `;
    } else {
      const thumbInner = logo.preview
        ? `<pre class="logo-ascii-preview">${escapeHtml(logo.preview)}</pre>`
        : `<span class="logo-ascii-badge">ASCII<br/>${escapeHtml(logo.category)}</span>`;
      tile.innerHTML = `
        <div class="logo-thumb-box">${thumbInner}</div>
        <div class="logo-tile-name">${escapeHtml(logo.name)}</div>
      `;
    }

    tile.addEventListener("click", async (e) => {
      if (e.target.closest(".logo-delete-btn")) {
        e.stopPropagation();
        audio?.click();
        try {
          const res = await api("/api/logos/delete", {
            method: "POST",
            body: JSON.stringify({ relPath: logo.relPath }),
          });
          if (res.ok) {
            if (state.logoOverride?.path === logo.filePath) {
              setLogoOverride(null);
            }
            showToast(`Removed "${logo.name}"`, "info");
            await refreshAll(true);
          }
        } catch (err) {
          audio?.error();
          showToast(err.message, "error");
        }
        return;
      }

      audio?.select();
      setLogoOverride({
        mode: logo.kind,
        path: logo.filePath,
        label: `${logo.name} (${logo.collectionName})`,
      });
    });
    grid.appendChild(tile);
  }

  if (loadMoreBox && items.length > slice.length) {
    const remaining = items.length - slice.length;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "load-more-logos-btn";
    btn.textContent = `Load More Logos (+96 · ${remaining} remaining)`;
    btn.addEventListener("click", () => {
      audio?.click();
      state.logoDisplayLimit += 96;
      renderLogoGrid();
    });
    loadMoreBox.appendChild(btn);
    loadMoreBox.classList.remove("hidden");
  }
}

/* ================= EVENT BINDINGS ================= */

function bindEvents() {
  if (window.attachGlobalTactileFX && audio) {
    window.attachGlobalTactileFX(audio);
  }

  updateSoundToggleUI();
  $("btn-sound-toggle").addEventListener("click", () => {
    audio?.setEnabled(!audio.isEnabled());
    updateSoundToggleUI();
  });

  $("btn-replay-intro").addEventListener("click", () => playIntroSequence(1650));
  $("btn-sync-all").addEventListener("click", () => triggerSync("all"));

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  $("search-input").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderPresetList();
  });

  $("filter-pills").addEventListener("click", (e) => {
    const pill = e.target.closest(".pill");
    if (!pill) return;
    state.tagFilter = pill.dataset.tag;
    document.querySelectorAll("#filter-pills .pill").forEach((p) => p.classList.toggle("active", p === pill));
    renderPresetList();
  });

  $("btn-apply").addEventListener("click", () => applyCurrentSelection());

  $("btn-open-terminal").addEventListener("click", async () => {
    if (!state.selectedPresetId) return;
    try {
      const res = await api("/api/open-terminal", {
        method: "POST",
        body: JSON.stringify({
          presetId: state.selectedPresetId,
          customJsonc: state.customJsonc,
          logoOverride: state.logoOverride,
        }),
      });
      if (res.ok) {
        audio?.sync();
        showToast(`Opened live preview in ${res.terminal}`, "success");
      } else {
        audio?.error();
        showToast(res.error || "Could not launch terminal", "error");
      }
    } catch (err) {
      audio?.error();
      showToast(err.message, "error");
    }
  });

  const toggleDrawer = (which) => {
    const logoDrawer = $("logo-drawer");
    const editorDrawer = $("editor-drawer");
    const logoBtn = $("btn-toggle-logos");
    const editorBtn = $("btn-toggle-editor");

    if (which === "logos") {
      const opening = logoDrawer.classList.contains("hidden");
      logoDrawer.classList.toggle("hidden", !opening);
      editorDrawer.classList.add("hidden");
      logoBtn.classList.toggle("active", opening);
      editorBtn.classList.remove("active");
      audio?.drawer(opening);
    } else if (which === "editor") {
      const opening = editorDrawer.classList.contains("hidden");
      editorDrawer.classList.toggle("hidden", !opening);
      logoDrawer.classList.add("hidden");
      editorBtn.classList.toggle("active", opening);
      logoBtn.classList.remove("active");
      audio?.drawer(opening);
    }
  };

  $("btn-toggle-logos").addEventListener("click", () => toggleDrawer("logos"));
  $("btn-close-logos").addEventListener("click", () => toggleDrawer("logos"));
  $("btn-notice-pick-logo").addEventListener("click", () => {
    if ($("logo-drawer").classList.contains("hidden")) toggleDrawer("logos");
  });

  $("btn-toggle-editor").addEventListener("click", () => toggleDrawer("editor"));
  $("btn-close-editor").addEventListener("click", () => toggleDrawer("editor"));

  $("btn-editor-preview").addEventListener("click", () => {
    state.customJsonc = $("jsonc-editor").value;
    runLivePreview();
  });

  $("btn-editor-reset").addEventListener("click", () => {
    state.customJsonc = null;
    $("jsonc-editor").value = state.originalJsonc;
    runLivePreview();
  });

  document.querySelectorAll(".mode-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      setLogoOverride({ mode: chip.dataset.logoMode, label: chip.textContent });
    });
  });

  $("btn-clear-logo-override").addEventListener("click", () => setLogoOverride(null));

  // Upload Photo / PNG / SVG (click + drag-and-drop)
  const uploadZone = $("logo-upload-zone");
  const fileInput = $("logo-file-input");
  uploadZone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleLogoFileUpload(file);
  });

  const wireDropTarget = (el) => {
    el.addEventListener("dragover", (e) => {
      e.preventDefault();
      el.classList.add("drag-over");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drag-over"));
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("drag-over");
      const file = e.dataTransfer?.files?.[0];
      if (file) handleLogoFileUpload(file);
    });
  };
  wireDropTarget(uploadZone);
  wireDropTarget($("terminal-window"));

  // Live Logo Resize Controls
  const updateOverrideBannerText = () => {
    if (state.logoOverride?.mode === "image") {
      const s = state.logoSizing;
      const sizeTxt = ` · ${s.width}w${s.height ? "×" + s.height + "h" : ""}`;
      $("logo-override-text").textContent = `LOGO · ${state.logoOverride.label || "Custom"}${sizeTxt}`;
    }
  };

  $("logo-width-slider").addEventListener("input", (e) => {
    state.logoSizing.width = Number(e.target.value);
    updateOverrideBannerText();
    updateImageOverrideSizing(true);
  });

  $("logo-height-slider").addEventListener("input", (e) => {
    state.logoSizing.height = Number(e.target.value);
    updateOverrideBannerText();
    updateImageOverrideSizing(true);
  });

  document.querySelectorAll(".size-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      audio?.select();
      state.logoSizing.width = Number(btn.dataset.sizeW);
      state.logoSizing.height = 0;
      updateOverrideBannerText();
      updateImageOverrideSizing(true);
    });
  });

  $("logo-pad-top").addEventListener("input", (e) => {
    state.logoSizing.paddingTop = Math.max(0, Math.min(10, Number(e.target.value) || 0));
    updateImageOverrideSizing(true);
  });

  $("logo-protocol").addEventListener("change", (e) => {
    audio?.click();
    state.logoSizing.protocol = e.target.value;
    updateImageOverrideSizing(true);
  });

  $("btn-aspect-lock").addEventListener("click", () => {
    state.logoSizing.preserveAspectRatio = !state.logoSizing.preserveAspectRatio;
    audio?.toggle(state.logoSizing.preserveAspectRatio);
    updateImageOverrideSizing(true);
  });

  $("logo-search-input").addEventListener("input", (e) => {
    state.logoSearchQuery = e.target.value;
    state.logoDisplayLimit = 96;
    state.distroDisplayLimit = 180;
    renderLogoGrid();
  });

  $("logo-pack-filter")?.addEventListener("change", (e) => {
    audio?.click();
    state.logoPackFilter = e.target.value;
    state.logoDisplayLimit = 96;
    renderLogoGrid();
  });

  document.querySelectorAll(".logo-kind-tabs .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.logoKindFilter = pill.dataset.logoKind;
      state.logoDisplayLimit = 96;
      state.distroDisplayLimit = 180;
      document.querySelectorAll(".logo-kind-tabs .pill").forEach((p) => p.classList.toggle("active", p === pill));
      renderLogoGrid();
    });
  });

  // Built-in Distro scope pills & accent color swatches
  document.querySelectorAll("[data-distro-scope]").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.distroScope = pill.dataset.distroScope;
      state.distroDisplayLimit = 180;
      document.querySelectorAll("[data-distro-scope]").forEach((p) => p.classList.toggle("active", p === pill));
      renderLogoGrid();
    });
  });

  $("distro-swatches").addEventListener("click", (e) => {
    const sw = e.target.closest("[data-distro-color]");
    if (!sw) return;
    state.distroColor = sw.dataset.distroColor;
    document.querySelectorAll("[data-distro-color]").forEach((b) => b.classList.toggle("active", b === sw));
    if (state.logoOverride?.mode === "distro") {
      const baseName = state.distros.find((d) => d.id === state.logoOverride.distro)?.name || state.logoOverride.distro;
      setLogoOverride({
        mode: "distro",
        distro: state.logoOverride.distro,
        color: state.distroColor,
        label: `${baseName}${state.distroColor !== "auto" ? " · " + state.distroColor : ""}`,
      });
    }
  });

  $("theme-switcher").addEventListener("click", (e) => {
    const dot = e.target.closest(".theme-dot");
    if (!dot) return;
    document.body.dataset.termTheme = dot.dataset.theme;
    document.querySelectorAll(".theme-dot").forEach((d) => d.classList.toggle("active", d === dot));
  });

  $("btn-font-dec").addEventListener("click", () => {
    state.fontSize = Math.max(9.5, state.fontSize - 1);
    document.documentElement.style.setProperty("--term-font-size", `${state.fontSize}px`);
  });

  $("btn-font-inc").addEventListener("click", () => {
    state.fontSize = Math.min(20, state.fontSize + 1);
    document.documentElement.style.setProperty("--term-font-size", `${state.fontSize}px`);
  });

  $("btn-refresh-preview").addEventListener("click", () => runLivePreview());

  $("btn-backups").addEventListener("click", openBackupsModal);
  const closeBackups = () => {
    if (!$("backups-modal").classList.contains("hidden")) {
      audio?.drawer(false);
      $("backups-modal").classList.add("hidden");
    }
  };
  $("btn-close-backups").addEventListener("click", closeBackups);
  $("backups-modal").addEventListener("click", (e) => {
    if (e.target === $("backups-modal")) closeBackups();
  });

  // About Modal (with replayable animated Fastfetch Studio logo)
  const replayAboutLogo = () => {
    const box = $("about-animated-logo");
    if (!box) return;
    const svg = box.querySelector("svg");
    if (!svg) return;
    const clone = svg.cloneNode(true);
    svg.parentNode.replaceChild(clone, svg);
  };
  const openAbout = () => {
    audio?.drawer(true);
    $("about-modal").classList.remove("hidden");
    replayAboutLogo();
  };
  const closeAbout = () => {
    if (!$("about-modal").classList.contains("hidden")) {
      audio?.drawer(false);
      $("about-modal").classList.add("hidden");
    }
  };
  $("btn-about").addEventListener("click", openAbout);
  $("about-animated-logo").addEventListener("click", () => {
    audio?.intro();
    replayAboutLogo();
  });
  $("btn-close-about").addEventListener("click", closeAbout);
  $("btn-close-about-x").addEventListener("click", closeAbout);
  $("about-modal").addEventListener("click", (e) => {
    if (e.target === $("about-modal")) closeAbout();
  });

  $("btn-check-updates").addEventListener("click", async () => {
    const statusEl = $("about-update-status");
    const btn = $("btn-check-updates");
    btn.disabled = true;
    statusEl.textContent = "Checking GitHub releases…";
    try {
      const res = await api("/api/check-updates");
      if (res.ok) {
        if (res.updateAvailable) {
          audio?.sync();
          statusEl.innerHTML = `<a href="${escapeHtml(res.url)}" target="_blank" rel="noopener" style="color:var(--green);text-decoration:underline">${escapeHtml(res.message)}</a>`;
        } else {
          audio?.toggle(true);
          statusEl.textContent = res.message;
        }
      } else {
        audio?.error();
        statusEl.textContent = res.error || "Update check failed";
      }
    } catch (err) {
      audio?.error();
      statusEl.textContent = `Update check failed: ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA";

    if (e.key === "/" && !typing) {
      e.preventDefault();
      audio?.click();
      $("search-input").focus();
      return;
    }
    if (e.key === "Escape") {
      closeBackups();
      closeAbout();
      if (typing) document.activeElement.blur();
      return;
    }
    if (typing) return;

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (state.filteredPresets.length === 0) return;
      e.preventDefault();
      const idx = state.filteredPresets.findIndex((p) => p.id === state.selectedPresetId);
      const nextIdx =
        e.key === "ArrowDown"
          ? (idx + 1) % state.filteredPresets.length
          : (idx - 1 + state.filteredPresets.length) % state.filteredPresets.length;
      const next = state.filteredPresets[nextIdx];
      selectPreset(next.id, true);
      const card = document.querySelector(`.preset-card[data-preset-id="${CSS.escape(next.id)}"]`);
      card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } else if (e.key === "Enter" && state.selectedPresetId) {
      e.preventDefault();
      applyCurrentSelection();
    }
  });
}

/* ================= INIT ================= */

bindEvents();
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("no_intro") !== "1") {
  playIntroSequence(1550);
}
refreshAll(false).catch((err) => {
  showToast(`Startup error: ${err.message}`, "error");
});
