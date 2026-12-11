/* js/ui/settings.js
   Instant-apply settings sheet.
   Settings.set(key, value) → writes localStorage + applies live + fires event.
   SettingsUI.open()        → opens the HUD sheet.
   confirmDanger(msg)       → returns Promise<bool> — HUD-styled confirm modal. */

import { PerfHud } from "../core/perf-hud.js";
import { DayNight } from "../core/daynight.js";

const KEY = "ph3d.settings.v1";

const DEFAULTS = {
  musicVolume:          0.3,
  sfxVolume:            0.4,
  voiceEnabled:         false,
  npcVoice:             true,
  quality:              "auto",
  shadows:              true,
  reduceMotion:         false,
  bigText:              false,
  highContrast:         false,
  joystickSide:         "left",
  autoRun:              false,
  haptics:              true,
  showFps:              false,
  notifications:        false,   /* on-screen notification pop-ups / toasts (default OFF) */
  randomEvents:         false,   /* random street events: crash / fight / fire / lost wallet / medical (default OFF) */
  hideOnScreenHints:    false,
  theme:                "dark",
  timeOfDay:            "day",   /* "day" (default) | "night" | "auto" (follows the real clock) */
  hudOpacity:           0.85,
  hudScale:             1.0,
  confirmDangerActions: true,
  moveSpeed:            1.0,
  lookSens:             1.0,
  fov:                  90,      /* horizontal degrees, CoD style */
  adultConsent:         false,   /* player confirmed they are 18+ and opt in to mature content (default OFF) */
  adultConsentAt:       0,       /* timestamp of that confirmation */
  orientation:          "landscape", /* "landscape" | "portrait" | "auto" — screen lock preference */
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch (e) { return { ...DEFAULTS }; }
}

function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
}

export const Settings = {
  data: load(),

  get(key)       { return this.data[key]; },

  /* True only when the player has explicitly confirmed they are 18+ and opted in.
     Mature features must call this and must never apply to child, teen or student characters. */
  adultAllowed() { return this.data.adultConsent === true && this.data.adultConsentAt > 0; },

  setAdultConsent(on) {
    this.set("adultConsentAt", on ? Date.now() : 0);
    this.set("adultConsent", !!on);
  },

  set(key, value) {
    this.data[key] = value;
    save(this.data);
    this.apply(key, value);
    try {
      window.dispatchEvent(new CustomEvent("ph3d:settings-changed", {
        detail: { key, value, all: { ...this.data } },
      }));
    } catch (e) {}
  },

  apply(key, value) {
    try {
      switch (key) {
        case "musicVolume":
          if (window.__ph3d_audio && window.__ph3d_audio.setMusicVolume)
            window.__ph3d_audio.setMusicVolume(value);
          break;
        case "sfxVolume":
          window.__ph3d_sfxVolume = value;
          break;
        case "moveSpeed":
          window.__ph3d_moveSpeed = Math.max(0.4, Math.min(2.5, +value || 1));
          break;
        case "fov":
          window.__ph3d_fovH = Math.max(60, Math.min(120, +value || 90));
          if (window.__ph3d_fov) window.__ph3d_fov.set(value);
          break;
        case "lookSens":
          window.__ph3d_lookSens = Math.max(0.3, Math.min(3, +value || 1));
          break;
        case "quality":
          this._applyQuality(value);
          break;
        case "shadows":
          if (window.__ph3d_router && window.__ph3d_router.renderer)
            window.__ph3d_router.renderer.shadowMap.enabled = !!value;
          break;
        case "reduceMotion":
          document.documentElement.classList.toggle("ph3d-reduce-motion", !!value);
          break;
        case "bigText":
          document.documentElement.classList.toggle("ph3d-big-text", !!value);
          break;
        case "highContrast":
          document.documentElement.classList.toggle("ph3d-high-contrast", !!value);
          break;
        case "joystickSide":
          document.documentElement.classList.toggle("ph3d-joy-right", value === "right");
          break;
        case "theme":
          this._applyTheme(value);
          break;
        case "timeOfDay":
          DayNight.setMode(value);
          break;
        case "hudOpacity":
          document.documentElement.style.setProperty("--ph3d-hud-opacity", String(value));
          break;
        case "hudScale":
          document.documentElement.style.setProperty("--ph3d-hud-scale", String(value));
          break;
        case "showFps":
          /* one overlay now: fps, frame time, draw calls, triangles, shader programs, lights (core/perf-hud.js) */
          this._applyFps(false);
          PerfHud.setEnabled(!!value);
          break;
        case "adultConsent":
          window.__ph3d_adultAllowed = () => Settings.adultAllowed();
          break;
        case "hideOnScreenHints":
          document.documentElement.classList.toggle("ph3d-hide-hints", !!value);
          break;
        case "orientation":
          this._applyOrientation(value);
          break;
        default: break;
      }
    } catch (e) {}
  },

  applyAll() {
    for (const k of Object.keys(this.data)) this.apply(k, this.data[k]);
  },

  reset() {
    this.data = { ...DEFAULTS };
    save(this.data);
    this.applyAll();
    try {
      window.dispatchEvent(new CustomEvent("ph3d:settings-changed", {
        detail: { key: "*", value: null, all: { ...this.data } },
      }));
    } catch (e) {}
  },

  _applyQuality(q) {
    const Q = window.__ph3d_quality;
    if (!Q) return;
    Q.detect(q === "auto" ? "auto" : q);
    const r = window.__ph3d_router && window.__ph3d_router.renderer;
    if (r) {
      try {
        r.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.current.pixelRatio));
        r.shadowMap.enabled = !!Q.current.shadows && Settings.get("shadows");
      } catch (e) {}
    }
  },

  _applyTheme(t) {
    const r = document.documentElement;
    r.classList.remove("ph3d-theme-dark", "ph3d-theme-sunset", "ph3d-theme-forest");
    r.classList.add("ph3d-theme-" + t);
  },

  /* Screen orientation preference (landscape / portrait / auto).
     Uses screen.orientation.lock when the browser allows it (usually after a user gesture
     on installed PWAs). Updates the rotate-hint and body classes for layout. */
  _applyOrientation(mode) {
    const m = (mode === "portrait" || mode === "auto") ? mode : "landscape";
    const r = document.documentElement;
    r.classList.remove("ph3d-orient-landscape", "ph3d-orient-portrait", "ph3d-orient-auto");
    r.classList.add("ph3d-orient-" + m);
    window.__ph3d_orientPref = m;

    const hint = document.getElementById("rotate-hint");
    if (hint) {
      if (m === "auto") {
        hint.style.display = "none";
      } else if (m === "portrait") {
        hint.querySelector("div") && (hint.querySelector("div").innerHTML = "ROTATE YOUR PHONE<br>TO PORTRAIT");
        /* hide when already portrait; show only if device is landscape while user prefers portrait */
        const isPortrait = window.matchMedia && window.matchMedia("(orientation: portrait)").matches;
        hint.style.display = isPortrait ? "none" : "";
      } else {
        hint.querySelector("div") && (hint.querySelector("div").innerHTML = "ROTATE YOUR PHONE<br>TO LANDSCAPE");
        const isLandscape = window.matchMedia && window.matchMedia("(orientation: landscape)").matches;
        hint.style.display = isLandscape ? "none" : "";
      }
    }

    const lockTo = m === "auto" ? null : m;
    const tryLock = () => {
      if (window.__ph3d_phoneOpen) return;
      try {
        const so = screen.orientation;
        if (!so) return;
        if (!lockTo) {
          if (so.unlock) so.unlock();
          return;
        }
        if (so.lock) so.lock(lockTo).catch(() => {});
      } catch (e) {}
    };
    tryLock();
    /* browsers often only allow lock after a gesture */
    if (!window.__ph3d_orientGestureBound) {
      window.__ph3d_orientGestureBound = true;
      document.addEventListener("pointerdown", tryLock, { once: false, passive: true });
      document.addEventListener("visibilitychange", () => { if (!document.hidden) tryLock(); });
      try {
        const mq = window.matchMedia("(orientation: portrait)");
        const onChange = () => this._applyOrientation(Settings.get("orientation") || "landscape");
        if (mq.addEventListener) mq.addEventListener("change", onChange);
        else if (mq.addListener) mq.addListener(onChange);
      } catch (e) {}
    }
  },

  _applyFps(on) {
    let el = document.getElementById("ph3d-fps");
    if (!on) { if (el) el.remove(); return; }
    if (el) return;
    el = document.createElement("div");
    el.id = "ph3d-fps";
    Object.assign(el.style, {
      position: "fixed", left: "50%",
      top: "calc(env(safe-area-inset-top, 0px) + 4px)",
      transform: "translateX(-50%)", zIndex: "9996",
      padding: "4px 10px", borderRadius: "8px",
      background: "rgba(0,0,0,.6)", color: "#7dff9b",
      font: "700 11px ui-monospace, Menlo, monospace",
      letterSpacing: ".04em", pointerEvents: "none",
    });
    document.body.appendChild(el);
    let frames = 0, last = performance.now();
    const tick = () => {
      if (!document.getElementById("ph3d-fps")) return;
      frames++;
      const now = performance.now();
      if (now - last >= 500) {
        el.textContent = Math.round(frames * 1000 / (now - last)) + " fps";
        frames = 0; last = now;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
};

/* ── Confirm-danger modal ──────────────────────────────────── */
export function confirmDanger(message) {
  if (!Settings.get("confirmDangerActions")) return Promise.resolve(true);
  return new Promise((resolve) => {
    const scrim = document.createElement("div");
    scrim.style.cssText =
      "position:fixed;inset:0;z-index:9990;display:flex;align-items:center;" +
      "justify-content:center;background:rgba(0,0,0,.6);backdrop-filter:blur(4px)";
    scrim.innerHTML = `
      <div style="background:rgba(30,10,10,.97);border:1px solid rgba(255,80,80,.4);
                  border-radius:22px;padding:28px 24px;max-width:320px;width:92%;
                  font-family:var(--h-font,Inter,system-ui,sans-serif);color:#fff5f5;text-align:center;
                  box-shadow:0 20px 50px rgba(0,0,0,.7)">
        <div style="font-size:10px;letter-spacing:.28em;color:#ffb0b0;
                    text-transform:uppercase;margin-bottom:10px">Are you sure?</div>
        <div style="font-size:14px;font-weight:700;margin-bottom:20px;line-height:1.4">${message}</div>
        <div style="display:flex;gap:10px">
          <button id="ph3d-cd-no"
            style="flex:1;padding:14px;border-radius:14px;
                   border:1px solid rgba(255,255,255,.2);background:transparent;
                   color:#fff5f5;font:900 11px var(--h-font,Inter,system-ui,sans-serif);
                   letter-spacing:.14em;cursor:pointer">CANCEL</button>
          <button id="ph3d-cd-yes"
            style="flex:1;padding:14px;border-radius:14px;border:none;
                   background:linear-gradient(135deg,#ff4444,#c70000);color:#fff;
                   font:900 11px var(--h-font,Inter,system-ui,sans-serif);
                   letter-spacing:.14em;cursor:pointer">CONFIRM</button>
        </div>
      </div>`;
    document.body.appendChild(scrim);
    const done = (yes) => { scrim.remove(); resolve(yes); };
    scrim.querySelector("#ph3d-cd-no").onclick  = () => done(false);
    scrim.querySelector("#ph3d-cd-yes").onclick = () => done(true);
    scrim.addEventListener("pointerdown", (e) => { if (e.target === scrim) done(false); });
  });
}

/* ── Settings sheet UI ────────────────────────────────────── */
try { Settings.apply("moveSpeed", Settings.get("moveSpeed")); Settings.apply("lookSens", Settings.get("lookSens")); } catch (e) {}

export const SettingsUI = {
  open() {
    const HUD = window.__ph3d_hud;
    if (!HUD || !HUD.sheet) { console.warn("[settings] HUD not ready"); return; }
    const S = Settings;

    HUD.sheet({
      title: "Settings",
      sub: "Everything here applies instantly",
      sections: [
        {
          label: "Audio",
          cols: 1,
          items: [
            this._sliderItem({ key: "musicVolume",  label: "Music volume",  icon: "sound", min: 0, max: 1,    step: 0.05 }),
            this._sliderItem({ key: "sfxVolume",    label: "Sound effects", icon: "aim",   min: 0, max: 1,    step: 0.05 }),
            this._toggle("npcVoice", "NPC & player voices", "talk"),
            this._toggle("voiceEnabled", "Voice chat (mic)",  "talk"),
          ],
        },
        {
          label: "Visual",
          cols: 2,
          items: [
            {
              icon: "aim", label: "Quality",
              sub: this._qualityLabel(S.get("quality")), keep: true,
              onClick: (ev, tile) => this._cycleQuality(tile),
            },
            {
              icon: "sun", label: "Time of day",
              sub: this._timeLabel(S.get("timeOfDay")), keep: true,
              onClick: (ev, tile) => this._cycleTime(tile),
            },
            this._toggle("shadows",      "Shadows",       "sun"),
            this._toggle("reduceMotion", "Reduce motion", "run"),
            this._toggle("bigText",      "Big text",      "menu"),
            this._toggle("highContrast", "High contrast", "heart"),
            {
              icon: "leaf", label: "Theme",
              sub: this._themeLabel(S.get("theme")), keep: true,
              onClick: (ev, tile) => this._cycleTheme(tile),
            },
          ],
        },
        {
          label: "Controls",
          cols: 2,
          items: [
            {
              icon: "hand", label: "How to play", sub: "Keys · joystick · phone",
              onClick: () => { import("./how-to-play.js").then((m) => setTimeout(() => m.HowToPlay.open(), 120)).catch(() => {}); },
            },
            {
              icon: "walk", label: "Joystick",
              sub: S.get("joystickSide") === "left" ? "Left" : "Right", keep: true,
              onClick: (ev, tile) => {
                const next = S.get("joystickSide") === "left" ? "right" : "left";
                S.set("joystickSide", next);
                tile.querySelector(".h-tile-s").textContent = next === "left" ? "Left" : "Right";
              },
            },
            {
              icon: "phone", label: "Orientation",
              sub: this._orientLabel(S.get("orientation")), keep: true,
              onClick: (ev, tile) => this._cycleOrient(tile),
            },
            this._toggle("autoRun",              "Auto-run",       "run"),
            this._toggle("haptics",              "Haptics",        "phone"),
            this._toggle("confirmDangerActions", "Confirm danger", "lock"),
          ],
        },
        {
          label: "Movement & camera",
          cols: 1,
          items: [
            this._sliderItem({ key: "moveSpeed", label: "Walk / run speed",   icon: "run",  min: 0.5, max: 2.0, step: 0.05 }),
            this._sliderItem({ key: "lookSens",  label: "Look sensitivity",   icon: "aim",  min: 0.4, max: 2.5, step: 0.05 }),
            this._sliderItem({ key: "fov",       label: "Field of view",      icon: "aim",  min: 60,  max: 120, step: 1 }),
          ],
        },
        {
          label: "Interface",
          cols: 1,
          items: [
            this._sliderItem({ key: "hudOpacity", label: "HUD opacity", icon: "menu", min: 0.4,  max: 1,    step: 0.05 }),
            this._sliderItem({ key: "hudScale",   label: "HUD size",    icon: "aim",  min: 0.85, max: 1.15, step: 0.05 }),
            {
              icon: "menu", label: "Edit controls", sub: "Drag & resize",
              onClick: () => { import("./hud-edit.js").then((m) => setTimeout(() => m.HudEdit.start(), 120)).catch(() => {}); },
            },
            {
              icon: "reload", label: "Reset layout", sub: "Controls back to default",
              onClick: () => { import("./hud-edit.js").then((m) => m.HudEdit.resetAll()).catch(() => {}); },
            },
            this._toggle("showFps",           "FPS & draw calls", "phone"),
            this._toggle("hideOnScreenHints", "Hide hints", "talk"),
            this._toggle("notifications",     "Notification pop-ups", "phone"),
            this._toggle("randomEvents",      "Random street events", "heart"),
          ],
        },
        {
          label: "Restore",
          cols: 1,
          items: [
            {
              icon: "reload", label: "Reset all settings", sub: "Back to defaults",
              tone: "flare",
              onClick: () => { Settings.reset(); setTimeout(() => this.open(), 260); },
            },
          ],
        },
      ],
    });

    setTimeout(() => this._wireSliders(), 30);
  },

  /* ── Helpers ──────────────────────────────────────────── */
  _toggle(key, label, icon) {
    const S = Settings;
    return {
      icon, label,
      sub: S.get(key) ? "On" : "Off",
      active: !!S.get(key),
      keep: true,
      onClick: (ev, tile) => {
        const next = !S.get(key);
        S.set(key, next);
        tile.classList.toggle("is-on", next);
        tile.querySelector(".h-tile-s").textContent = next ? "On" : "Off";
        /* Haptics: buzz on enable */
        if (key === "haptics" && next) {
          try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
        }
        /* Hide hints: also flip the class immediately */
        if (key === "hideOnScreenHints")
          document.documentElement.classList.toggle("ph3d-hide-hints", next);
      },
    };
  },

  _sliderItem({ key, label, icon, min, max, step }) {
    return {
      icon, label,
      sub: key === "fov" ? Math.round(Settings.get(key)) + "°" : (key === "moveSpeed" || key === "lookSens") ? (+Settings.get(key)).toFixed(2).replace(/0$/, "") + "x" : this._fmtPct(Settings.get(key)),
      keep: true,
      isSlider: true, sliderKey: key,
      sliderMin: min, sliderMax: max, sliderStep: step,
      onClick: () => {},
    };
  },

  _wireSliders() {
    const S = Settings;
    const MAP = {
      "Music volume":  { key: "musicVolume",  min: 0,    max: 1,    step: 0.05 },
      "Sound effects": { key: "sfxVolume",    min: 0,    max: 1,    step: 0.05 },
      "HUD opacity":   { key: "hudOpacity",   min: 0.4,  max: 1,    step: 0.05 },
      "HUD size":      { key: "hudScale",     min: 0.85, max: 1.15, step: 0.05 },
      "Walk / run speed": { key: "moveSpeed", min: 0.5, max: 2.0, step: 0.05, mult: true },
      "Look sensitivity": { key: "lookSens",  min: 0.4, max: 2.5, step: 0.05, mult: true },
      "Field of view":    { key: "fov",       min: 60,  max: 120, step: 1, deg: true },
    };
    document.querySelectorAll(".h-tile").forEach((tile) => {
      const lbl = tile.querySelector(".h-tile-l");
      if (!lbl) return;
      const def = MAP[lbl.textContent.trim()];
      if (!def) return;

      const wrap = document.createElement("div");
      wrap.style.cssText =
        "width:100%;display:flex;align-items:center;gap:8px;margin-top:6px";
      const input = document.createElement("input");
      input.type = "range";
      input.min = def.min; input.max = def.max; input.step = def.step;
      input.value = S.get(def.key);
      Object.assign(input.style, {
        flex: "1", accentColor: "#ffc62b",
        background: "transparent", height: "20px",
      });
      const num = document.createElement("span");
      const fmt = (v) => def.deg ? Math.round(v) + "°" : def.mult ? (+v).toFixed(2).replace(/0$/, "") + "x" : this._fmtPct(v);
      num.textContent = fmt(S.get(def.key));
      Object.assign(num.style, {
        font: "800 11px var(--h-font,Inter,system-ui,sans-serif)",
        color: "var(--h-danfo,#ffc62b)", minWidth: "36px", textAlign: "right",
      });
      input.addEventListener("input", () => {
        const v = parseFloat(input.value);
        S.set(def.key, v);
        num.textContent = fmt(v);
        const sub = tile.querySelector(".h-tile-s");
        if (sub) sub.textContent = fmt(v);
      });
      wrap.appendChild(input); wrap.appendChild(num);
      tile.appendChild(wrap);
      tile.style.cursor = "default";
      tile.addEventListener("click", (e) => e.stopPropagation(), true);
    });
  },

  _fmtPct(v)         { return Math.round(v * 100) + "%"; },
  _qualityLabel(q)   { return q === "auto" ? "Auto" : q === "high" ? "High" : q === "medium" ? "Med" : q === "potato" ? "Minimum" : "Low"; },
  _timeLabel(t)      { return t === "night" ? "Night" : t === "auto" ? "Auto (real clock)" : "Day"; },
  _themeLabel(t)     { return t === "sunset" ? "Sunset" : t === "forest" ? "Forest" : "Dark"; },
  _orientLabel(o)    { return o === "portrait" ? "Portrait" : o === "auto" ? "Auto (free rotate)" : "Landscape"; },

  _cycleQuality(tile) {
    const order = ["auto", "potato", "low", "medium", "high"];
    const next  = order[(order.indexOf(Settings.get("quality")) + 1) % order.length];
    Settings.set("quality", next);
    tile.querySelector(".h-tile-s").textContent = this._qualityLabel(next);
  },

  _cycleTime(tile) {
    const order = ["day", "night", "auto"];
    const next  = order[(order.indexOf(Settings.get("timeOfDay")) + 1) % order.length];
    Settings.set("timeOfDay", next);
    tile.querySelector(".h-tile-s").textContent = this._timeLabel(next);
  },

  _cycleTheme(tile) {
    const order = ["dark", "sunset", "forest"];
    const next  = order[(order.indexOf(Settings.get("theme")) + 1) % order.length];
    Settings.set("theme", next);
    tile.querySelector(".h-tile-s").textContent = this._themeLabel(next);
  },

  _cycleOrient(tile) {
    const order = ["landscape", "portrait", "auto"];
    const cur = Settings.get("orientation") || "landscape";
    const next = order[(order.indexOf(cur) + 1) % order.length];
    Settings.set("orientation", next);
    tile.querySelector(".h-tile-s").textContent = this._orientLabel(next);
  },
};

