/* Fastfetch Studio — Procedural Tactile Audio & Visual Micro-FX Engine
 * Pure Web Audio API synthesis: zero external audio files, zero latency.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = localStorage.getItem("ff-studio-sound") !== "off";
    this.lastHoverAt = 0;
    this.unlocked = false;

    this._bindUnlock();
  }

  _bindUnlock() {
    const unlock = () => {
      this._ensureContext();
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
  }

  _ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      // Pre-generate 0.3s white noise buffer for tactile switch & slide transients
      const len = Math.floor(this.ctx.sampleRate * 0.3);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    localStorage.setItem("ff-studio-sound", this.enabled ? "on" : "off");
    if (this.enabled) {
      this.toggle(true);
    }
  }

  isEnabled() {
    return this.enabled;
  }

  _noiseBurst(now, duration, freq, q, gainVal, filterType = "bandpass", endFreq = null) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.003, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    src.start(now);
    src.stop(now + duration + 0.01);
  }

  _tone(now, { type = "sine", f0, f1 = null, duration = 0.06, gain = 0.12, attack = 0.002, lpFreq = 5000 }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    if (f1 !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + duration);
    }

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(lpFreq, now);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(lp);
    lp.connect(amp);
    amp.connect(this.master);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /* Whisper-quiet mechanical rotary detent tick on hover */
  hover() {
    const perfNow = performance.now();
    if (perfNow - this.lastHoverAt < 46) return;
    this.lastHoverAt = perfNow;

    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== "running") return;

    const t = ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;

    this._noiseBurst(t, 0.011, 3800 * jitter, 3.8, 0.055, "bandpass");
    this._tone(t, {
      type: "sine",
      f0: 1240 * jitter,
      f1: 860 * jitter,
      duration: 0.018,
      gain: 0.032,
      attack: 0.001,
      lpFreq: 3200,
    });
  }

  /* Crisp two-stage mechanical switch tap */
  click() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const jitter = 0.97 + Math.random() * 0.06;

    // Top switch transient
    this._noiseBurst(t, 0.012, 2600 * jitter, 2.2, 0.14, "highpass");
    // Warm keycap body thock
    this._tone(t, {
      type: "triangle",
      f0: 310 * jitter,
      f1: 118 * jitter,
      duration: 0.042,
      gain: 0.19,
      attack: 0.0015,
      lpFreq: 1400,
    });
  }

  /* Subtle precision select tick for switching presets */
  select() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const jitter = 0.98 + Math.random() * 0.04;

    this._noiseBurst(t, 0.01, 3100 * jitter, 2.8, 0.11, "bandpass");
    this._tone(t, {
      type: "triangle",
      f0: 420 * jitter,
      f1: 210 * jitter,
      duration: 0.036,
      gain: 0.13,
      attack: 0.0015,
      lpFreq: 1800,
    });
    this._tone(t + 0.008, {
      type: "sine",
      f0: 980 * jitter,
      f1: 980 * jitter,
      duration: 0.045,
      gain: 0.038,
      attack: 0.002,
      lpFreq: 2600,
    });
  }

  /* Signature tactile lock-in confirmation chord for One-Click Apply */
  apply() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Mechanical latch snap
    this._noiseBurst(t, 0.014, 2400, 1.8, 0.16, "bandpass");
    this._tone(t, {
      type: "triangle",
      f0: 260,
      f1: 120,
      duration: 0.045,
      gain: 0.18,
      attack: 0.001,
      lpFreq: 1200,
    });

    // Clean rising studio fifth (D5 -> A5)
    this._tone(t + 0.025, {
      type: "triangle",
      f0: 587.33,
      duration: 0.22,
      gain: 0.12,
      attack: 0.004,
      lpFreq: 2600,
    });
    this._tone(t + 0.095, {
      type: "sine",
      f0: 880.0,
      duration: 0.34,
      gain: 0.13,
      attack: 0.006,
      lpFreq: 3200,
    });
    this._tone(t + 0.095, {
      type: "triangle",
      f0: 440.0,
      duration: 0.3,
      gain: 0.06,
      attack: 0.006,
      lpFreq: 1800,
    });
  }

  /* Toggle switch (star / filter / mute) */
  toggle(on = true) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    this._noiseBurst(t, 0.009, on ? 3400 : 2100, 2.5, 0.09, "bandpass");
    this._tone(t, {
      type: "sine",
      f0: on ? 620 : 520,
      f1: on ? 930 : 350,
      duration: 0.065,
      gain: 0.1,
      attack: 0.002,
      lpFreq: 2800,
    });
  }

  /* Airy mechanical slide for drawers / modals */
  drawer(open = true) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    this._noiseBurst(
      t,
      0.095,
      open ? 520 : 1750,
      1.6,
      0.065,
      "bandpass",
      open ? 1950 : 480
    );
    this._tone(t, {
      type: "sine",
      f0: open ? 240 : 360,
      f1: open ? 380 : 210,
      duration: 0.08,
      gain: 0.055,
      attack: 0.005,
      lpFreq: 1600,
    });
  }

  /* Telemetry sync double-pulse */
  sync() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    this._tone(t, { type: "sine", f0: 523.25, duration: 0.075, gain: 0.09, lpFreq: 2400 });
    this._tone(t + 0.085, { type: "sine", f0: 783.99, duration: 0.12, gain: 0.1, lpFreq: 2800 });
  }

  /* Soft muted error thud */
  error() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    this._tone(t, { type: "triangle", f0: 175, f1: 125, duration: 0.09, gain: 0.15, lpFreq: 700 });
    this._tone(t + 0.1, { type: "triangle", f0: 145, f1: 105, duration: 0.12, gain: 0.13, lpFreq: 600 });
  }

  /* Choreographed startup logo sequence sound */
  intro() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // 1. Subtle low warm hardware power-on swell
    this._tone(t, {
      type: "sine",
      f0: 110,
      f1: 146.83,
      duration: 0.62,
      gain: 0.07,
      attack: 0.18,
      lpFreq: 420,
    });

    // 2. Three delicate precision clock-draw micro-ticks synchronized to SVG stroke draw
    [0.18, 0.34, 0.5].forEach((offset, idx) => {
      const f = 2600 + idx * 550;
      this._noiseBurst(t + offset, 0.009, f, 4.0, 0.06, "bandpass");
      this._tone(t + offset, {
        type: "sine",
        f0: 880 + idx * 160,
        duration: 0.025,
        gain: 0.028,
        attack: 0.001,
        lpFreq: 3000,
      });
    });

    // 3. Precision LED lock-in open sus2 chord at 680ms
    const lock = t + 0.68;
    this._noiseBurst(lock, 0.015, 2900, 2.0, 0.12, "bandpass");
    this._tone(lock, { type: "triangle", f0: 293.66, duration: 0.65, gain: 0.085, attack: 0.008, lpFreq: 1600 });
    this._tone(lock + 0.02, { type: "sine", f0: 440.0, duration: 0.72, gain: 0.09, attack: 0.01, lpFreq: 2200 });
    this._tone(lock + 0.045, { type: "sine", f0: 659.25, duration: 0.78, gain: 0.075, attack: 0.014, lpFreq: 2800 });
  }
}

/* Tactile Visual Micro-FX (Click pulse + Cursor specular sheen) */
function spawnClickRipple(el, event) {
  if (!el || !event) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const ripple = document.createElement("span");
  ripple.className = "fx-ripple";
  const size = Math.max(rect.width, rect.height) * 0.9;
  const x = event.clientX ? event.clientX - rect.left - size / 2 : rect.width / 2 - size / 2;
  const y = event.clientY ? event.clientY - rect.top - size / 2 : rect.height / 2 - size / 2;

  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;

  if (getComputedStyle(el).position === "static") {
    el.style.position = "relative";
  }
  el.appendChild(ripple);
  setTimeout(() => ripple.remove(), 460);
}

function attachGlobalTactileFX(audio) {
  const INTERACTIVE_SEL =
    "button, .preset-card, .col-card, .logo-tile, .distro-tile, .theme-dot, .repo-link, .brand-emblem, .about-link-btn, .about-app-chip";

  let lastHoverTarget = null;

  // Hover sound + cursor specular highlight tracking
  document.addEventListener(
    "pointerover",
    (e) => {
      const target = e.target.closest(INTERACTIVE_SEL);
      if (target && target !== lastHoverTarget && !target.disabled) {
        lastHoverTarget = target;
        audio.hover();
      } else if (!target) {
        lastHoverTarget = null;
      }
    },
    { passive: true }
  );

  // Subtle mouse-tracking light sheen on cards
  document.addEventListener(
    "pointermove",
    (e) => {
      const card = e.target.closest(".preset-card, .col-card, .logo-tile");
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      card.style.setProperty("--mx", `${mx}px`);
      card.style.setProperty("--my", `${my}px`);
    },
    { passive: true }
  );

  // Tactile click ripple + generic button click sound
  document.addEventListener("pointerdown", (e) => {
    const target = e.target.closest(INTERACTIVE_SEL);
    if (!target || target.disabled) return;

    spawnClickRipple(target, e);

    // Specific controls trigger their own signature sound in app.js
    if (
      target.id === "btn-apply" ||
      target.classList.contains("quick-use-btn") ||
      target.classList.contains("star-btn") ||
      target.classList.contains("preset-card") ||
      target.id === "btn-sound-toggle"
    ) {
      return;
    }
    audio.click();
  });
}

window.StudioAudio = new SoundEngine();
window.attachGlobalTactileFX = attachGlobalTactileFX;
