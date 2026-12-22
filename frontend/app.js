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
  fontSize: 13,
  autoFit: true,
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

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function plural(count, noun) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function showToast(message, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  $("toast-container").appendChild(el);
  setTimeout(() => {
    el.classList.add("leaving");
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
  btn.setAttribute("aria-pressed", String(on));
  btn.title = on ? "Turn sound off" : "Turn sound on";
  btn.querySelector(".sound-icon-on").classList.toggle("hidden", !on);
  btn.querySelector(".sound-icon-off").classList.toggle("hidden", on);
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
  updateLogoPackFilter();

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

  $("ff-version").textContent = (s.system.fastfetchVersion || "fastfetch").replace(/\s*\(.*\)$/, "");
  $("count-all").textContent = s.totalPresets;
  $("count-favorites").textContent = (s.favorites || []).length;
  $("count-backups").textContent = (s.backups || []).length;

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === state.view);
  });

  const list = $("collections-list");
  const scrollTop = list.scrollTop;
  list.innerHTML = "";

  for (const col of s.collections) {
    const isRunning = col.syncStatus === "running";
    const available = col.builtin || col.synced;
    const count = col.logoOnly && col.presetCount === 0 ? col.logoCount || 0 : col.presetCount;

    const row = document.createElement("div");
    row.className = `col-row ${available ? "" : "not-synced"} ${col.builtin ? "" : "has-sync"}`;
    row.innerHTML = `
      <button class="nav-item ${state.view === col.id ? "active" : ""}" title="${escapeHtml(col.repo)}">
        <span class="nav-title">${escapeHtml(col.name)}</span>
      </button>
      ${available && !isRunning ? `<span class="count">${count}</span>` : ""}
    `;
    row.querySelector(".nav-item").addEventListener("click", () => setView(col.id));

    if (!col.builtin) {
      const label = `${col.synced ? "Update" : "Download"} ${col.name}`;
      const btn = document.createElement("button");
      btn.className = `icon-btn ${isRunning ? "running" : ""}`;
      btn.disabled = isRunning;
      btn.title = isRunning ? "Downloading" : label;
      btn.setAttribute("aria-label", label);
      btn.innerHTML = icon(col.synced || isRunning ? "refresh" : "download");
      btn.addEventListener("click", () => triggerSync(col.id));
      row.appendChild(btn);
    }
    list.appendChild(row);
  }
  list.scrollTop = scrollTop;

  const anySyncing = s.collections.some((c) => c.syncStatus === "running");
  const syncAllBtn = $("btn-sync-all");
  syncAllBtn.classList.toggle("running", anySyncing);
  syncAllBtn.disabled = anySyncing;
}

function setView(view) {
  state.view = view;
  document.body.classList.remove("sidebar-open");
  renderSidebar();
  $("preset-list").scrollTop = 0;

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

function emptyState({ title, body = "", error = "", action = "", onAction = null, disabled = false }) {
  const el = document.createElement("div");
  el.className = "empty-state";
  el.innerHTML = `
    <h3>${escapeHtml(title)}</h3>
    ${body ? `<p>${escapeHtml(body)}</p>` : ""}
    ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
    ${action ? `<button type="button" class="btn btn-primary" ${disabled ? "disabled" : ""}>${escapeHtml(action)}</button>` : ""}
  `;
  if (onAction) el.querySelector("button")?.addEventListener("click", onAction);
  return el;
}

function presetsInView() {
  const favorites = new Set(state.appState?.favorites || []);
  let items = state.presets;
  if (state.view === "current") return [];
  if (state.view === "favorites") items = items.filter((p) => favorites.has(p.id));
  else if (state.view !== "all") items = items.filter((p) => p.collection === state.view);

  if (state.tagFilter !== "all") {
    items = items.filter((p) => (p.tags || []).includes(state.tagFilter));
  }
  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    items = items.filter((p) =>
      `${p.name} ${p.relPath} ${p.collection} ${(p.tags || []).join(" ")}`.toLowerCase().includes(q)
    );
  }
  return items;
}

function renderPresetHeader() {
  const col = getCollection(state.view);
  const titles = { all: "All presets", favorites: "Favorites", current: "Active config" };
  $("browser-title").textContent = titles[state.view] || col?.name || "";
  const desc = state.view === "current" ? displayConfigPath() : col?.description || "";
  $("browser-desc").textContent = desc;
  $("browser-desc").classList.toggle("hidden", !desc);
  $("browser-repo-link").classList.toggle("hidden", !col);
  if (col) $("browser-repo-link").href = col.url;
}

function renderPresetList() {
  const listEl = $("preset-list");
  const scrollTop = listEl.scrollTop;
  const items = presetsInView();
  state.filteredPresets = items;

  renderPresetHeader();
  $("result-count").textContent = plural(state.view === "current" ? 1 : items.length, state.view === "current" ? "config" : "preset");
  listEl.innerHTML = "";

  if (state.view === "current") {
    const card = document.createElement("div");
    card.className = "preset-card selected";
    card.setAttribute("role", "option");
    card.setAttribute("aria-selected", "true");
    const applied = state.appState?.activePresetName;
    card.innerHTML = `
      <div class="preset-text">
        <span class="preset-name">config.jsonc</span>
        <span class="preset-meta">${applied ? `From preset ${escapeHtml(applied)}` : "What fastfetch runs now"}</span>
      </div>
    `;
    card.addEventListener("click", () => {
      audio?.select();
      selectCurrentConfig();
    });
    listEl.appendChild(card);
    return;
  }

  const col = getCollection(state.view);
  if (col && !col.builtin && !col.synced) {
    const isSyncing = col.syncStatus === "running";
    listEl.appendChild(
      emptyState({
        title: "Not downloaded yet",
        body: `This collection comes from ${col.repo} on GitHub`,
        error: col.syncStatus === "error" ? col.syncMessage : "",
        action: isSyncing ? "Downloading…" : "Download",
        disabled: isSyncing,
        onAction: () => triggerSync(col.id),
      })
    );
    return;
  }

  const filtering = state.searchQuery.trim() || state.tagFilter !== "all";

  if (col?.logoOnly && items.length === 0 && !filtering) {
    listEl.appendChild(
      emptyState({
        title: `${col.logoCount || 0} logos, no presets`,
        body: "Pick a logo to use with the preset you have selected",
        action: "Browse logos",
        onAction: () => openLogoBankForPack(col.id),
      })
    );
    return;
  }

  if (items.length === 0) {
    listEl.appendChild(
      state.view === "favorites" && !filtering
        ? emptyState({ title: "No favorites yet", body: "Star a preset and it will show up here" })
        : emptyState({
            title: "No matching presets",
            body: filtering ? "Try another word or style" : "",
            action: filtering ? "Clear filters" : "",
            onAction: clearPresetFilters,
          })
    );
    return;
  }

  const favorites = new Set(state.appState?.favorites || []);
  const grouped = state.view === "all" || state.view === "favorites";
  let lastCollection = null;

  for (const preset of items) {
    if (grouped && preset.collection !== lastCollection) {
      lastCollection = preset.collection;
      const label = document.createElement("div");
      label.className = "group-label";
      label.setAttribute("role", "presentation");
      label.textContent = getCollection(preset.collection)?.name || preset.collection;
      listEl.appendChild(label);
    }
    listEl.appendChild(presetRow(preset, favorites.has(preset.id)));
  }

  const missing = (state.appState?.collections || []).filter((c) => !c.builtin && !c.synced);
  if (state.view === "all" && missing.length > 0 && !filtering) {
    const syncing = missing.some((c) => c.syncStatus === "running");
    const callout = document.createElement("div");
    callout.className = "list-callout";
    callout.innerHTML = `
      <p>${plural(missing.length, "more collection")} can be downloaded from GitHub</p>
      <button type="button" class="btn" ${syncing ? "disabled" : ""}>${syncing ? "Downloading…" : "Download all"}</button>
    `;
    callout.querySelector("button").addEventListener("click", () => triggerSync("all"));
    listEl.appendChild(callout);
  }
  listEl.scrollTop = scrollTop;
}

function clearPresetFilters() {
  state.searchQuery = "";
  state.tagFilter = "all";
  $("search-input").value = "";
  $("tag-filter").value = "all";
  renderPresetList();
}

function presetRow(preset, isFav) {
  const isSelected = preset.id === state.selectedPresetId;
  const isActive = preset.id === state.appState?.activePresetId;
  const card = document.createElement("div");
  card.className = `preset-card ${isSelected ? "selected" : ""}`;
  card.dataset.presetId = preset.id;
  card.title = preset.relPath;
  card.setAttribute("role", "option");
  card.setAttribute("aria-selected", String(isSelected));

  const meta = [plural(preset.moduleCount || 0, "module"), (preset.tags || []).join(", ")].filter(Boolean).join(" · ");
  card.innerHTML = `
    <div class="preset-text">
      <span class="preset-name">${escapeHtml(preset.name)}</span>
      <span class="preset-meta">${isActive ? `<span class="applied">Applied</span> · ` : ""}${escapeHtml(meta)}</span>
    </div>
    <div class="preset-card-actions">
      <button class="quick-use-btn" title="Apply this preset">Apply</button>
      <button class="icon-btn star-btn ${isFav ? "starred" : ""}" title="${isFav ? "Remove from favorites" : "Add to favorites"}" aria-label="Favorite" aria-pressed="${isFav}">${icon("star")}</button>
    </div>
  `;

  card.addEventListener("click", (e) => {
    if (e.target.closest(".star-btn")) {
      toggleFavorite(preset.id, !isFav);
    } else if (e.target.closest(".quick-use-btn")) {
      selectPreset(preset.id, false).then(() => applyCurrentSelection(preset.id));
    } else {
      selectPreset(preset.id, true);
    }
  });
  card.addEventListener("dblclick", (e) => {
    if (!e.target.closest("button")) applyCurrentSelection(preset.id);
  });
  return card;
}

/* ================= LIVE PREVIEW ================= */

async function selectPreset(presetId, playSound = true) {
  if (playSound) audio?.select();
  state.selectedPresetId = presetId;
  state.customJsonc = null;

  const preset = state.presets.find((p) => p.id === presetId);
  const col = preset ? getCollection(preset.collection) : null;

  document.querySelectorAll(".preset-card").forEach((el) => {
    const selected = el.dataset.presetId === presetId;
    el.classList.toggle("selected", selected);
    el.setAttribute("aria-selected", String(selected));
  });

  $("preview-title").textContent = preset ? preset.name : presetId;
  $("preview-subtitle").textContent = preset ? [col?.name, preset.relPath].filter(Boolean).join(" · ") : "";
  $("terminal-cmd").textContent = `fastfetch --config ${preset ? preset.filename : "config.jsonc"}`;
  $("btn-apply").disabled = false;
  updateActivePill();

  await runLivePreview();
}

async function selectCurrentConfig() {
  state.selectedPresetId = "__current__";
  state.customJsonc = null;
  $("preview-title").textContent = "Active config";
  $("preview-subtitle").textContent = displayConfigPath();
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
      $("terminal-output").textContent = res.error || "Preview failed";
      return;
    }

    state.originalJsonc = res.rawJsonc || "";
    if (state.customJsonc === null) {
      $("jsonc-editor").value = state.originalJsonc;
    }

    $("terminal-output").innerHTML = res.html || `<span class="muted">No output</span>`;

    const logoSlot = $("terminal-logo-slot");
    const logoImg = $("terminal-logo-img");
    if (res.logoImagePath) {
      logoImg.onerror = () => {
        logoSlot.classList.add("hidden");
        fitPreview();
      };
      logoImg.onload = fitPreview;
      logoImg.src = `/api/asset?path=${encodeURIComponent(res.logoImagePath)}`;
      logoSlot.classList.remove("hidden");
      applyLiveLogoPreviewSizing();
    } else {
      logoSlot.classList.add("hidden");
      logoImg.removeAttribute("src");
    }
    fitPreview();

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

const FIT_MIN = 8.5;
const FIT_MAX = 14;

/* Share of the widest line that nearly all lines stay within, so one very long line can't shrink the rest. */
function typicalLineRatio(text) {
  const lengths = text.split("\n").map((line) => line.trimEnd().length).filter(Boolean).sort((a, b) => a - b);
  if (lengths.length < 20) return 1;
  return lengths[Math.floor(lengths.length * 0.95) - 1] / lengths[lengths.length - 1];
}

/* Scale the text so the lines fit. Everything in the stage is sized in em. */
function fitPreview() {
  const root = document.documentElement.style;
  if (state.autoFit) {
    const body = $("terminal-body");
    const pad = parseFloat(getComputedStyle(body).paddingLeft) * 2;
    root.setProperty("--term-font-size", `${FIT_MAX}px`);
    const output = $("terminal-output");
    const overflow = output.getBoundingClientRect().width * (1 - typicalLineRatio(output.textContent));
    const natural = $("terminal-stage").getBoundingClientRect().width - overflow;
    const size = natural > 0 ? (FIT_MAX * (body.clientWidth - pad)) / natural : FIT_MAX;
    state.fontSize = Math.max(FIT_MIN, Math.min(FIT_MAX, Math.floor(size * 10) / 10));
  }
  root.setProperty("--term-font-size", `${state.fontSize}px`);
  $("btn-font-fit").classList.toggle("active", state.autoFit);
}

function setZoom(delta) {
  state.autoFit = false;
  state.fontSize = Math.max(8, Math.min(22, state.fontSize + delta));
  fitPreview();
}

function setTerminalTheme(theme) {
  const option = document.querySelector(`.theme-option[data-term-theme="${CSS.escape(theme)}"]`);
  if (!option) return;
  document.body.dataset.termTheme = theme;
  localStorage.setItem("ff-studio-term-theme", theme);
  $("theme-name").textContent = option.textContent.trim();
  document.querySelectorAll(".theme-option").forEach((o) => o.setAttribute("aria-checked", String(o === option)));
}

function toggleThemeMenu(open) {
  $("theme-popover").classList.toggle("hidden", !open);
  $("btn-theme").setAttribute("aria-expanded", String(open));
}

/* Open one side panel ("logos" or "editor"), or close both with null. */
function showPanel(which) {
  $("logo-drawer").classList.toggle("hidden", which !== "logos");
  $("editor-drawer").classList.toggle("hidden", which !== "editor");
  $("btn-toggle-logos").setAttribute("aria-expanded", String(which === "logos"));
  $("btn-toggle-editor").setAttribute("aria-expanded", String(which === "editor"));
}

function openPanel() {
  if (!$("logo-drawer").classList.contains("hidden")) return "logos";
  if (!$("editor-drawer").classList.contains("hidden")) return "editor";
  return null;
}

/* ================= APPLY, SYNC, FAVORITES, BACKUPS ================= */

async function applyCurrentSelection(overridePresetId = null) {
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

    audio?.apply();
    const termWin = $("terminal-window");
    termWin.classList.add("apply-flash");
    setTimeout(() => termWin.classList.remove("apply-flash"), 700);

    const backupMsg = res.backupFile ? ". Previous config backed up" : "";
    showToast(`Applied ${res.presetName}${backupMsg}`, "success");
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
        ? `Updating ${remoteCount} collections`
        : `Downloading ${getCollection(collectionId)?.name || collectionId}`,
      "info"
    );
    await refreshAll(true);
    startSyncPolling();
  } catch (err) {
    audio?.error();
    showToast(`Download failed: ${err.message}`, "error");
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
    list.appendChild(emptyState({ title: "No backups yet", body: "The first one is made when you apply a preset" }));
  } else {
    for (const b of backups) {
      const row = document.createElement("div");
      row.className = "backup-row";
      row.innerHTML = `
        <div class="backup-info">
          <span class="backup-name">${escapeHtml(b.createdAt)}</span>
          <span class="backup-meta">${escapeHtml(b.filename)} · ${(b.size / 1024).toFixed(1)} KB</span>
        </div>
        <button class="btn">Restore</button>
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
  document.querySelectorAll(".logo-kind-tabs .tab").forEach((p) => {
    p.classList.toggle("active", p.dataset.logoKind === "all");
  });
  const packSel = $("logo-pack-filter");
  if (packSel) packSel.value = packId;

  audio?.drawer(true);
  showPanel("logos");
  renderLogoGrid();
}

function updateLogoPackFilter() {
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
    if (counts.has("uploads")) ordered.push(["uploads", `Your uploads (${counts.get("uploads")})`]);
    if (counts.has("studio")) ordered.push(["studio", `Studio (${counts.get("studio")})`]);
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
    packSel.innerHTML = `<option value="all">All collections (${state.logos.length})</option>` +
      ordered.map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join("");
    if (prevVal !== "all" && !counts.has(prevVal)) {
      state.logoPackFilter = "all";
    }
    packSel.value = state.logoPackFilter;
  }
}

function applyLiveLogoPreviewSizing() {
  const { width, height, preserveAspectRatio, paddingTop } = state.logoSizing;
  const root = document.documentElement.style;
  root.setProperty("--logo-cols", width);
  root.setProperty("--logo-height", height > 0 ? `${height * 1.32}em` : "auto");
  root.setProperty("--logo-fit", height > 0 && !preserveAspectRatio ? "fill" : "contain");
  root.setProperty("--logo-pad", Math.max(0, paddingTop));
  fitPreview();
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
  lockBtn.setAttribute("aria-pressed", String(s.preserveAspectRatio));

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

function logoOverrideText() {
  const { label, mode } = state.logoOverride;
  const { width, height } = state.logoSizing;
  const size = mode === "image" ? `, ${width} columns${height ? ` by ${height} rows` : ""}` : "";
  return `Logo: ${label || mode}${size}`;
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
    $("logo-override-text").textContent = logoOverrideText();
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
    showToast("Use a PNG, SVG, JPG, WEBP or GIF file", "error");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    audio?.error();
    showToast("That file is over 10 MB", "error");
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
    const note = res.convertedFromSvg ? ", converted to PNG" : "";
    showToast(`Uploaded ${res.logo.name}${note}`, "success");

    await refreshAll(true);

    // Show the size controls right away
    showPanel("logos");

    setLogoOverride({
      mode: "image",
      path: res.logo.filePath,
      label: res.logo.name,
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
      grid.appendChild(emptyState({ title: "No matching distros", body: "Try arch, fedora, nixos or mint" }));
      return;
    }

    const visibleDistros = distros.slice(0, state.distroDisplayLimit);
    for (const d of visibleDistros) {
      const isSel = state.logoOverride?.mode === "distro" && state.logoOverride?.distro === d.id;
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = `distro-tile ${isSel ? "selected" : ""}`;
      tile.title = d.id;
      tile.innerHTML = `
        <span class="distro-name">${escapeHtml(d.name)}</span>
        ${d.isSmall ? `<span class="distro-sub">small</span>` : ""}
      `;
      tile.addEventListener("click", () => {
        audio?.select();
        setLogoOverride({
          mode: "distro",
          distro: d.id,
          color: state.distroColor,
          label: `${d.name}${state.distroColor !== "auto" ? ", " + state.distroColor : ""}`,
        });
      });
      grid.appendChild(tile);
    }

    if (loadMoreBox && distros.length > visibleDistros.length) {
      const remaining = distros.length - visibleDistros.length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn";
      btn.textContent = `Show ${Math.min(180, remaining)} more of ${remaining}`;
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
    grid.appendChild(
      state.logoKindFilter === "uploads" && !q
        ? emptyState({ title: "No uploads yet", body: "Images you upload are kept here" })
        : emptyState({ title: "No matching logos", body: "Try another word or collection" })
    );
    return;
  }

  const slice = items.slice(0, state.logoDisplayLimit);
  for (const logo of slice) {
    const isSel = state.logoOverride?.path === logo.filePath;
    const tile = document.createElement("div");
    tile.className = `logo-tile ${isSel ? "selected" : ""}`;
    tile.title = `${logo.name} (${logo.collectionName})`;

    const deleteBtnHtml = logo.deletable
      ? `<button type="button" class="logo-delete-btn" title="Delete this upload" aria-label="Delete this upload">${icon("close")}</button>`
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
        : `<span class="logo-tile-name">No preview</span>`;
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
            showToast(`Deleted ${logo.name}`, "info");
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
    btn.className = "btn";
    btn.textContent = `Show ${Math.min(96, remaining)} more of ${remaining}`;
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

  $("btn-replay-intro").addEventListener("click", () => {
    document.body.classList.remove("sidebar-open");
    playIntroSequence(1650);
  });
  $("btn-menu").addEventListener("click", () => document.body.classList.add("sidebar-open"));
  $("sidebar-scrim").addEventListener("click", () => document.body.classList.remove("sidebar-open"));
  $("btn-sync-all").addEventListener("click", () => triggerSync("all"));

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  $("search-input").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderPresetList();
  });

  $("tag-filter").addEventListener("change", (e) => {
    state.tagFilter = e.target.value;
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
        showToast(`Opened in ${res.terminal}`, "success");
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
    const opening = openPanel() !== which;
    showPanel(opening ? which : null);
    audio?.drawer(opening);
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
      $("logo-override-text").textContent = logoOverrideText();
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

  document.querySelectorAll(".logo-kind-tabs .tab").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.logoKindFilter = pill.dataset.logoKind;
      state.logoDisplayLimit = 96;
      state.distroDisplayLimit = 180;
      document.querySelectorAll(".logo-kind-tabs .tab").forEach((p) => p.classList.toggle("active", p === pill));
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
        label: `${baseName}${state.distroColor !== "auto" ? ", " + state.distroColor : ""}`,
      });
    }
  });

  $("btn-theme").addEventListener("click", () => toggleThemeMenu($("theme-popover").classList.contains("hidden")));
  $("theme-popover").addEventListener("click", (e) => {
    const option = e.target.closest(".theme-option");
    if (!option) return;
    setTerminalTheme(option.dataset.termTheme);
    toggleThemeMenu(false);
    $("btn-theme").focus({ focusVisible: false });
  });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#theme-switcher")) toggleThemeMenu(false);
  });

  $("btn-font-dec").addEventListener("click", () => setZoom(-1));
  $("btn-font-inc").addEventListener("click", () => setZoom(1));
  $("btn-font-fit").addEventListener("click", () => {
    state.autoFit = true;
    fitPreview();
  });
  new ResizeObserver(() => fitPreview()).observe($("terminal-window"));
  document.fonts?.ready.then(() => fitPreview());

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
  $("btn-close-about-x").addEventListener("click", closeAbout);
  $("about-modal").addEventListener("click", (e) => {
    if (e.target === $("about-modal")) closeAbout();
  });

  $("btn-check-updates").addEventListener("click", async () => {
    const statusEl = $("about-update-status");
    const btn = $("btn-check-updates");
    btn.disabled = true;
    statusEl.textContent = "Checking…";
    try {
      const res = await api("/api/check-updates");
      if (res.ok) {
        if (res.updateAvailable) {
          audio?.sync();
          statusEl.innerHTML = `<a href="${escapeHtml(res.url)}" target="_blank" rel="noopener">${escapeHtml(res.message)}</a>`;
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
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    const modalOpen = !$("backups-modal").classList.contains("hidden") || !$("about-modal").classList.contains("hidden");

    if (e.key === "/" && !typing && !modalOpen) {
      e.preventDefault();
      audio?.click();
      $("search-input").focus();
      return;
    }
    if (e.key === "Escape") {
      if (!$("theme-popover").classList.contains("hidden")) toggleThemeMenu(false);
      else if (modalOpen) {
        closeBackups();
        closeAbout();
      } else if (typing) document.activeElement.blur();
      else if (document.body.classList.contains("sidebar-open")) document.body.classList.remove("sidebar-open");
      else if (openPanel()) {
        showPanel(null);
        audio?.drawer(false);
      }
      return;
    }
    if (typing || modalOpen) return;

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
      card?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && state.selectedPresetId && !document.activeElement?.matches("button, a")) {
      e.preventDefault();
      applyCurrentSelection();
    }
  });
}

/* ================= INIT ================= */

bindEvents();
setTerminalTheme(localStorage.getItem("ff-studio-term-theme") || "carbon");
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("no_intro") !== "1") {
  playIntroSequence(1550);
}
refreshAll(false).catch((err) => {
  showToast(`Startup error: ${err.message}`, "error");
});
