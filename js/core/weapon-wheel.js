/* ════════════════════════════════════════════════════════════════
   weapon-wheel.js — the circular SWITCH modal.

   Opened by the SWITCH button (or G). Eight guns sit on a ring, the centre hub holsters (fists).
     • TAP a gun        -> equips it (seamless swap) and closes
     • PRESS + SLIDE    -> hold SWITCH, slide toward a gun, release to equip (one-thumb quick switch)
     • centre hub       -> holster
     • tap outside / ✕ / Esc closes
   Works with touch, mouse and keyboard; sized from the screen so it fits phones in landscape.

   WeaponWheel.open({ weapons, pointerId?, startX?, startY?, onPick? })
   WeaponWheel.close()  WeaponWheel.isOpen()  WeaponWheel.toggle(opts)
   ════════════════════════════════════════════════════════════════ */

/* clockwise from the top */
const RING = [
  ["pistol",  "PISTOL",  "pistol"],
  ["smg",     "SMG",     "smg"],
  ["rifle",   "RIFLE",   "rifle"],
  ["shotgun", "SHOTGUN", "shotgun"],
  ["lmg",     "LMG",     "lmg"],
  ["sniper",  "SNIPER",  "sniper"],
  ["bazooka", "BAZOOKA", "bazooka"],
  ["knife",   "KNIFE",   "knife"],
];
const HUB = ["fists", "HOLSTER", "fists"];

let W = null;          /* open wheel state */

const css = (el, o) => { Object.assign(el.style, o); return el; };
const mk = (tag, o, text) => { const e = document.createElement(tag); if (o) css(e, o); if (text != null) e.textContent = text; return e; };

function currentId(weapons) {
  try { return (weapons._swapping && weapons._pendingName) || weapons.current || "fists"; } catch (e) { return "fists"; }
}

export const WeaponWheel = {
  isOpen() { return !!W; },

  toggle(opts) { if (W) this.close(); else this.open(opts); },

  close() {
    if (!W) return;
    const w = W; W = null;
    window.removeEventListener("pointermove", w.onMove, true);
    window.removeEventListener("pointerup", w.onUp, true);
    window.removeEventListener("pointercancel", w.onUp, true);
    window.removeEventListener("keydown", w.onKey, true);
    w.root.style.opacity = "0";
    w.ring.style.transform = "scale(.86)";
    setTimeout(() => { try { w.root.remove(); } catch (e) {} }, 170);
  },

  open(opts) {
    if (W) this.close();
    opts = opts || {};
    const weapons = opts.weapons; if (!weapons) return;

    /* ── sizes ── */
    const vmin = Math.min(window.innerWidth, window.innerHeight);
    const D = Math.max(250, Math.min(440, Math.round(vmin * 0.9)));         /* ring diameter */
    const btn = Math.max(52, Math.min(80, Math.round(D * 0.215)));          /* gun button */
    const R = D / 2 - btn / 2 - 4;                                          /* ring radius */
    const hub = Math.round(btn * 1.3);

    const root = mk("div", {
      position: "fixed", inset: "0", zIndex: "175", display: "flex", alignItems: "center", justifyContent: "center",
      background: "radial-gradient(circle at 50% 50%, rgba(10,24,42,.80) 0%, rgba(2,6,12,.92) 72%)",
      backdropFilter: "blur(8px)", webkitBackdropFilter: "blur(8px)", touchAction: "none", userSelect: "none", webkitUserSelect: "none",
      opacity: "0", transition: "opacity .16s ease", fontFamily: "Inter,system-ui,sans-serif",
    });
    root.id = "ph3d-weapon-wheel";

    const ring = mk("div", {
      position: "relative", width: D + "px", height: D + "px", borderRadius: "50%", flex: "none",
      border: "2px solid rgba(94,224,255,.28)", boxShadow: "0 0 40px rgba(94,224,255,.16), inset 0 0 40px rgba(94,224,255,.07)",
      transform: "scale(.86)", transition: "transform .18s cubic-bezier(.2,.9,.3,1.2)",
    });
    ring.appendChild(mk("div", { position: "absolute", inset: Math.round(btn * 0.62) + "px", borderRadius: "50%", border: "1px dashed rgba(255,255,255,.12)", pointerEvents: "none" }));

    const cur = currentId(weapons);
    const items = [];
    const place = (def, x, y, size, isHub) => {
      const [id, label, icon] = def;
      const b = mk("button", {
        position: "absolute", left: (D / 2 + x) + "px", top: (D / 2 + y) + "px", width: size + "px", height: size + "px",
        transform: "translate(-50%,-50%) scale(1)", borderRadius: "50%", cursor: "pointer", padding: "0",
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "3px",
        background: "rgba(10,20,34,.94)", color: "#eaf6ff", border: "2px solid rgba(255,255,255,.18)",
        boxShadow: "0 8px 22px rgba(0,0,0,.5)", transition: "transform .12s, border-color .12s, box-shadow .12s, background .12s",
        touchAction: "manipulation", font: "800 " + Math.round(size * 0.15) + "px Inter,system-ui,sans-serif", letterSpacing: ".08em",
      });
      b.type = "button"; b.dataset.id = id;
      const ico = mk("span", {
        width: Math.round(size * (isHub ? 0.38 : 0.42)) + "px",
        height: Math.round(size * (isHub ? 0.38 : 0.42)) + "px",
        backgroundColor: "currentColor",
        webkitMask: "var(--i-" + icon + ") center / contain no-repeat",
        mask: "var(--i-" + icon + ") center / contain no-repeat",
      });
      b.appendChild(ico);
      b.appendChild(mk("span", { fontSize: Math.max(8, Math.round(size * 0.145)) + "px", opacity: ".92" }, label));
      b.addEventListener("pointerdown", (e) => { e.stopPropagation(); });
      b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); pick(id); });
      ring.appendChild(b);
      items.push({ id, el: b, x, y, hub: !!isHub });
      return b;
    };
    RING.forEach((def, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / RING.length;
      place(def, Math.cos(a) * R, Math.sin(a) * R, btn, false);
    });
    place(HUB, 0, 0, hub, true);

    const close = mk("button", {
      position: "absolute", top: "calc(env(safe-area-inset-top) + 14px)", right: "16px", width: "42px", height: "42px", borderRadius: "50%",
      background: "rgba(10,20,34,.9)", color: "#fff", border: "1px solid rgba(255,255,255,.25)", fontSize: "18px", cursor: "pointer", touchAction: "manipulation",
    }, "\u2715");
    close.type = "button"; close.setAttribute("aria-label", "Close");
    close.addEventListener("click", (e) => { e.stopPropagation(); WeaponWheel.close(); });
    root.appendChild(close);
    root.appendChild(ring);
    root.addEventListener("pointerdown", (e) => { if (e.target === root) { e.preventDefault(); WeaponWheel.close(); } });
    document.body.appendChild(root);
    requestAnimationFrame(() => { root.style.opacity = "1"; ring.style.transform = "scale(1)"; });

    /* ── state + helpers ── */
    let hot = null;
    const mark = () => {
      for (const it of items) {
        const isCur = it.id === cur, isHot = it.id === hot;
        it.el.style.borderColor = isHot ? "#ffc62b" : isCur ? "#5ee0ff" : "rgba(255,255,255,.18)";
        it.el.style.boxShadow = isHot ? "0 0 0 3px rgba(255,198,43,.35), 0 8px 22px rgba(0,0,0,.5)"
          : isCur ? "0 0 0 3px rgba(94,224,255,.35), 0 8px 22px rgba(0,0,0,.5)" : "0 8px 22px rgba(0,0,0,.5)";
        it.el.style.background = isCur ? "rgba(14,52,72,.96)" : "rgba(10,20,34,.94)";
        it.el.style.transform = "translate(-50%,-50%) scale(" + (isHot ? 1.14 : 1) + ")";
      }
    };
    mark();

    const pick = (id) => {
      const wp = opts.weapons;
      try {
        if (opts.onPick) opts.onPick(id);
        else if (wp.switchTo) wp.switchTo(id);
        else wp.select(id);
      } catch (e) { console.warn("[weapon-wheel]", e); }
      WeaponWheel.close();
    };

    /* slide-select: the finger that pressed SWITCH keeps going; sector under it is highlighted, release equips it */
    const startX = opts.startX, startY = opts.startY;
    let moved = false;
    const onMove = (e) => {
      if (opts.pointerId == null || e.pointerId !== opts.pointerId) return;
      if (!moved && startX != null && Math.hypot(e.clientX - startX, e.clientY - startY) > 22) moved = true;
      if (!moved) return;
      const rc = ring.getBoundingClientRect(), cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2;
      const dx = e.clientX - cx, dy = e.clientY - cy, dist = Math.hypot(dx, dy);
      let best = null;
      if (dist < hub * 0.7) best = items.find((i) => i.hub);
      else {
        let bd = 1e9;
        for (const it of items) { if (it.hub) continue; const d = Math.hypot(dx - it.x, dy - it.y); if (d < bd) { bd = d; best = it; } }
        if (bd > btn * 1.25 && dist > R + btn) best = null;
      }
      const id = best ? best.id : null;
      if (id !== hot) { hot = id; mark(); }
    };
    const onUp = (e) => {
      if (opts.pointerId == null || e.pointerId !== opts.pointerId) return;
      if (moved && hot) { e.preventDefault && e.preventDefault(); pick(hot); }
      /* a plain tap (no slide) leaves the wheel open for a second tap on a gun */
    };
    const onKey = (e) => { if (e.code === "Escape") { e.preventDefault(); e.stopPropagation(); WeaponWheel.close(); } };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    window.addEventListener("keydown", onKey, true);

    W = { root, ring, items, onMove, onUp, onKey };
  },
};

if (typeof window !== "undefined") window.__ph3d_weaponWheel = WeaponWheel;
