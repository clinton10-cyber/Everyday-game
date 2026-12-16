/* ════════════════════════════════════════════════════════════════
   walk-actions.js — weapons + emotes for the open-world walker.

   Controls (on foot only):
     1 Fists · 2 Knife · 3 Pistol · 4 Sniper     select weapon
     R        holster                             F  attack
     Q        open the Actions menu (weapons, emotes, backflips)
   Touch:
     ACTIONS button (left)  → same menu
     FIRE / STAB / FIGHT button (right) — FIGHT opens the wrestling picker

   WalkActions.mount({ walker, weapons, getMode })
   WalkActions.tick(dt, horizSpeed)
   WalkActions.playEmote(name)
   WalkActions.unmount()
   ════════════════════════════════════════════════════════════════ */

import { HUD } from "../ui/hud.js";
import * as Animator from "../characters/animator.js";
import { NPCs } from "./npcs.js";
import { WrestlingModal } from "../ui/wrestling-modal.js";
import { Pursuit } from "./pursuit.js";
import { InteriorPoses } from "./interior-poses.js";
import { isEmoteUnlocked, openStyleAbilityShop } from "./style-ability-shop.js";
import { WeaponWheel } from "./weapon-wheel.js";

const BASIC_EMOTES = [
  ["wave", "Wave"], ["clap", "Clap"],
  ["flex", "Flex"], ["meditate", "Zen"],
  ["dance", "Dance"],
];

const WEAPONS = [
  ["fists", "Fists", "fists"], ["knife", "Knife", "knife"],
  ["pistol", "Pistol", "pistol"], ["sniper", "Sniper", "sniper"], ["bazooka", "Bazooka", "bazooka"],
];

let S = null;   // mounted state

function _btnCSS(extra) {
  return "position:fixed;z-index:30;font:900 11px Inter,system-ui,sans-serif;letter-spacing:.14em;" +
    "backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);cursor:pointer;pointer-events:auto;" +
    "touch-action:manipulation;display:none;box-shadow:0 10px 28px rgba(0,0,0,.5);" + extra;
}

function _isTyping(e) {
  const t = e.target;
  return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}

export const WalkActions = {
  mount(opts) {
    if (S) this.unmount();
    S = { ...opts };
    try { const dup = document.getElementById("ph3d-switch-btn"); if (dup) dup.remove(); } catch (e) {}   /* a stale second SWITCH from another scene */

    /* ── buttons ── */
    const menu = document.createElement("button");
    menu.id = "ph3d-walk-actions";
    menu.type = "button";
    menu.textContent = "ACTIONS";
    /* HUD (SPEC + hud.css) handles colour, position and size */
    menu.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
    document.body.appendChild(menu);

    const atk = document.createElement("button");
    atk.id = "ph3d-walk-attack";
    atk.type = "button";
    /* HUD handles colour/position via SPEC (h-pad h-fight) */
    atk.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:none;";
    document.body.appendChild(atk);

    /* ── gun ⇄ fists in one tap (the HUD places it with the other combat chips) ── */
    const wpn = document.createElement("button");
    wpn.id = "ph3d-wpn-btn";
    wpn.type = "button";
    wpn.textContent = "SWITCH";
    wpn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
    document.body.appendChild(wpn);
    wpn.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      window.__ph3d_lastHudTouch = performance.now();
      if (!this._canAct()) return;
      /* SWITCH opens the circular weapon wheel: tap a gun, or press + slide to one and release */
      if (WeaponWheel.isOpen()) { WeaponWheel.close(); return; }
      try { WeaponWheel.open({ weapons: S.weapons, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY }); } catch (err) { console.warn("[wheel]", err); }
    }, { passive: false });
    ["pointerup", "pointermove", "click"].forEach((k) => wpn.addEventListener(k, (e) => { e.preventDefault(); e.stopPropagation(); }));

    const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };

    /* ── AIM: hold to aim (a quick tap toggles it); dragging from the button ORBITS the camera while aimed.
          The FIRE button works with another finger at the same time, so you can aim, orbit and shoot together. ── */
    let aimBtn = null;
    if (S.aim) {
      const old = document.getElementById("ph3d-aim-btn"); if (old) old.remove();
      aimBtn = document.createElement("button");
      aimBtn.id = "ph3d-aim-btn"; aimBtn.type = "button"; aimBtn.textContent = "AIM";
      aimBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:none;";
      document.body.appendChild(aimBtn);
      let aimPid = null, ax = 0, ay = 0, t0 = 0, moved = 0, was = false;
      aimBtn.addEventListener("pointerdown", (e) => {
        swallow(e); window.__ph3d_lastHudTouch = performance.now();
        if (aimPid !== null) return;
        aimPid = e.pointerId; ax = e.clientX; ay = e.clientY; t0 = performance.now(); moved = 0;
        was = !!S.aim.get(); S.aim.set(true);
        try { aimBtn.setPointerCapture(e.pointerId); } catch (err) {}
      }, { passive: false });
      aimBtn.addEventListener("pointermove", (e) => {
        if (e.pointerId !== aimPid) return;
        swallow(e);
        const dx = e.clientX - ax, dy = e.clientY - ay; ax = e.clientX; ay = e.clientY;
        moved += Math.abs(dx) + Math.abs(dy);
        if (S.onLook) S.onLook(dx, dy);
      }, { passive: false });
      const aimEnd = (e) => {
        if (e.pointerId !== aimPid) return;
        aimPid = null;
        const held = performance.now() - t0;
        if (moved < 10 && held < 230) S.aim.set(!was);      /* tap = toggle */
        else S.aim.set(false);                               /* hold / drag = aim only while pressed */
      };
      ["pointerup", "pointercancel", "lostpointercapture"].forEach((k) => aimBtn.addEventListener(k, (e) => { if (k !== "lostpointercapture") swallow(e); aimEnd(e); }));
      aimBtn.addEventListener("click", swallow);
    }
    menu.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openMenu();
    });
    /* Armed: fire instantly on press. Unarmed: a plain TAP (on release)
       opens the wrestling picker, so the finger is already up and nothing
       in the picker needs a press-and-hold. */
    let firePid = null, fx = 0, fy = 0, fmoved = 0;
    atk.addEventListener("pointerdown", (e) => {
      swallow(e);
      /* this button ORBITS the camera wherever it is: on foot (armed or not) and in a car (where it is a pure LOOK pad) */
      firePid = e.pointerId; fx = e.clientX; fy = e.clientY; fmoved = 0;
      try { atk.setPointerCapture(e.pointerId); } catch (err) {}
      if (S.getMode() !== "walk") return;
      if (S.weapons && S.weapons.isArmed()) {
        this.attack();
        S.weapons.setTrigger(true);                      /* keep firing while the button is held */
        atk.style.transform = "scale(.92)";
        setTimeout(() => { atk.style.transform = ""; }, 120);
      }
    }, { passive: false });
    atk.addEventListener("pointermove", (e) => {
      if (e.pointerId !== firePid) return;
      swallow(e);
      const dx = e.clientX - fx, dy = e.clientY - fy; fx = e.clientX; fy = e.clientY; fmoved += Math.abs(dx) + Math.abs(dy);
      const shooting = S.getMode() === "walk" && S.weapons && S.weapons.isArmed();
      if (S.onLook && (shooting || fmoved > 6)) S.onLook(dx, dy);
    }, { passive: false });
    const releaseTrigger = () => { firePid = null; try { S.weapons && S.weapons.setTrigger(false); } catch (err) {} };
    ["pointerup", "pointercancel", "lostpointercapture", "pointerleave"].forEach((k) => atk.addEventListener(k, releaseTrigger));
    window.addEventListener("blur", releaseTrigger);
    atk.addEventListener("click", (e) => {
      swallow(e);
      if (S.getMode() !== "walk") return;
      if (fmoved > 6) { fmoved = 0; return; }                          /* it was a drag (orbit), not a tap */
      if (S.weapons && S.weapons.isArmed()) return;
      if (this._canAct()) WrestlingModal.toggle({ walker: S.walker, weapons: S.weapons, getMode: S.getMode });
    });

    /* ── keys ── */
    const onKey = (e) => {
      if (_isTyping(e) || e.repeat || !this._canAct()) return;
      const w = S.weapons;
      switch (e.code) {
        case "Digit1": w.select("fists");  break;
        case "Digit2": w.select("knife");  break;
        case "Digit3": w.select("pistol"); break;
        case "Digit4": w.select("sniper"); break;
        case "Digit5": w.select("bazooka"); break;
        case "KeyR":   w.swap();           break;     /* gun ⇄ fists */
        case "KeyF":
          if (w.isArmed()) this.attack();
          else WrestlingModal.toggle({ walker: S.walker, weapons: w, getMode: S.getMode });
          break;
        case "KeyQ":   this.openMenu();    break;
        case "KeyG":   WeaponWheel.toggle({ weapons: w }); break;      /* circular weapon wheel */
      }
    };
    window.addEventListener("keydown", onKey);

    S.menu = menu; S.atk = atk; S.wpn = wpn; S.aimBtn = aimBtn; S.onKey = onKey;
    return this;
  },

  _canAct() {
    return !!S && S.getMode() === "walk" && !S.walker.sitting && !S.walker.ragdoll;
  },

  /* Targets for weapons: every living NPC near the player */
  targets() {
    if (!S) return [];
    return NPCs.targets(S.walker.x, S.walker.z, 80).concat(Pursuit.targets(S.walker.x, S.walker.z, 80));
  },

  attack() {
    if (!this._canAct()) return false;
    const w = S.weapons;
    if (!w.isArmed()) return false;
    /* shooting cancels any emote */
    this.cancelEmote();
    return w.attack(this.targets());
  },

  /* for pursuit.js */
  info() { return S ? { walker: S.walker, mode: S.getMode() } : null; },

  /* the player reacts to being hit by a wrestling move (victim pose from the impact on) */
  react(move) {
    if (!S) return false;
    const wk = S.walker, nm = "vic_" + move, em = Animator.EMOTES[nm];
    if (!em || S.getMode() !== "walk" || wk.sitting || wk.ragdoll) return false;
    wk._emoteName = nm;
    wk._emotePhase = em.dur * 0.5;
    wk._emoteTimer = em.dur * 0.5;
    return true;
  },

  playEmote(name) {
    if (!this._canAct() || !Animator.EMOTES[name]) return false;
    if (!isEmoteUnlocked(name)) { openStyleAbilityShop(); try { window.__ph3d_phone?._toast("Unlock this dance in Emotes & Gear Shop"); } catch {} return false; }
    const wk = S.walker;
    if (!wk.onGround) return false;
    wk._emoteName = name;
    wk._emoteTimer = Animator.EMOTES[name].dur;
    wk._emotePhase = 0;
    /* show-off moves draw a crowd that rings you and claps */
    if (Animator.FLIP_EMOTES && Animator.FLIP_EMOTES[name]) {
      try { NPCs.audience(wk.x, wk.z, 22, 6 + Animator.EMOTES[name].dur / 1.4); } catch (e) {}
    }
    return true;
  },

  cancelEmote() {
    if (!S) return;
    const wk = S.walker;
    if (wk._emoteTimer > 0 && !(wk._swimming && String(wk._emoteName || "").startsWith("swim_"))) { wk._emoteTimer = 0; wk._emoteName = null; if (typeof wk._onEmoteEnd === "function") { const done = wk._onEmoteEnd; wk._onEmoteEnd = null; try { done(); } catch (e) {} } }
  },

  /* hug / handshake with the nearest NPC: they walk over, then both play the pose */
  _pair(name) {
    if (!this._canAct()) return;
    const wk = S.walker, self = this;
    const ok = InteriorPoses.withPlayer({
      pos: () => ({ x: wk.x, z: wk.z }),
      act: (n, nx, nz) => {
        if (nx != null) wk.yaw = Math.atan2(nx - wk.x, nz - wk.z);   /* turn to face them */
        self.playEmote(n);
      },
    }, name, NPCs);
    if (!ok) { try { window.__ph3d_phone && window.__ph3d_phone._toast("Nobody close enough"); } catch (e) {} }
  },

  openMenu() {
    if (!this._canAct()) return;
    const self = this;
    const w = S.weapons;

    const weapon = ([id, label, icon]) => ({
      icon, label, active: w.current === id, keep: true,
      onClick: () => {
        if (w.current === id && id !== "fists") self.attack();
        else w.select(id);
      },
    });

    const emote = ([id, label]) => ({
      label, onClick: () => self.playEmote(id),
    });

    const flips = Object.keys(Animator.FLIP_EMOTES || {}).map((id) => {
      const raw = Animator.EMOTES[id].label;
      const nice = raw.charAt(0) + raw.slice(1).toLowerCase();
      return { label: nice, onClick: () => self.playEmote(id) };
    });

    HUD.sheet({
      title: "Actions",
      sub: "1–5 weapons · F fight/fire · R gun⇄fists · Q this menu",
      sections: [
        { label: "Weapons", cols: 3, radio: true, items: WEAPONS.map(weapon) },
        { label: "Emotes", cols: 5, items: BASIC_EMOTES.map(emote) },
        { label: "Naija trend dances", cols: 3, items: [["azonto_step","Azonto"],["shaku_flow","Shaku"],["zanku_legwork","Zanku"],["buga_bounce","Buga"],["amapiano_log","Amapiano"],["stepper_glide","Steppers Glide"],["stepper_cross","Steppers Cross-Step"],["stepper_heeltoe","Steppers Heel-Toe"]].map(emote) },
        { label: "Everyday life", cols: 4, items: [
          emote(["pray", "Pray"]), emote(["eat", "Eat"]),
          { label: "Hug", onClick: () => self._pair("hug") },
          { label: "Shake hands", onClick: () => self._pair("handshake") },
        ] },
        ...(((window.__ph3d_family && window.__ph3d_family.menuItems()) || []).length
          ? [{ label: "Family", cols: 4, items: window.__ph3d_family.menuItems() }] : []),
        { label: "Backflips", cols: 4, items: flips },
        { label: "Fight moves", cols: 4, items: Object.entries(Animator.WRESTLING_MOVES || {}).filter(([id, m]) => !m.hidden).map(([id, m]) => ({ label: m.label, onClick: () => self.playEmote(id) })) },
      ],
    });
  },

  tick(dt, horizSpeed) {
    if (!S) return;
    const walking = S.getMode() === "walk";
    const can = this._canAct();

    /* fight mode ends when you draw a weapon, get in a car or sit down */
    if (WrestlingModal.isOpen() && (!walking || S.weapons.isArmed() || S.walker.sitting)) WrestlingModal.close();

    /* Never keep a weapon drawn inside a car */
    if (!walking && S.weapons.isArmed()) { try { S.weapons.holsterAll(); } catch (e) {} }

    S.menu.style.display = walking ? "block" : "none";
    if (S.wpn) {
      S.wpn.style.display = walking ? "block" : "none";
      if (S.wpn.textContent !== "SWITCH") S.wpn.textContent = "SWITCH";
      S.wpn.classList.toggle("is-on", S.weapons.isArmed());
    }

    /* the weapon wheel and the aim state never outlive the situation they were opened in */
    if (WeaponWheel.isOpen() && !can) WeaponWheel.close();
    if (S.aimBtn) {
      const canAim = walking && can && !!S.aim.can();
      S.aimBtn.style.display = canAim ? "" : "none";
      const on = !!S.aim.get();
      S.aimBtn.classList.toggle("is-on", on);
      const al = on ? "AIMING" : "AIM"; if (S.aimBtn.textContent !== al) S.aimBtn.textContent = al;
      if (on && !canAim) S.aim.set(false);
    }

    const driving = S.getMode() === "drive";
    const armed = walking;
    S.atk.style.display = (armed || driving) ? "block" : "none";
    if (driving) { if (S.atk.textContent !== "LOOK") S.atk.textContent = "LOOK"; }
    else if (armed) {
      const label = S.weapons.isArmed() ? (S.weapons.current === "knife" ? "STAB" : "FIRE") : (WrestlingModal.isOpen() ? "EXIT" : "FIGHT");
      if (S.atk.textContent !== label) S.atk.textContent = label;
    }

    /* Walking away ends a gesture; flips and dances in place are left alone */
    const wk = S.walker;
    /* swimming is state-driven (animator keeps swim_pool alive): never cancel it because you are moving */
    if (wk._emoteTimer > 0 && !String(wk._emoteName || "").startsWith("swim_")) {
      const flip = (Animator.FLIP_EMOTES && Animator.FLIP_EMOTES[wk._emoteName]) || String(wk._emoteName || "").startsWith("vic_");
      if (!can || (!flip && horizSpeed > 0.6 && !wk._fightLock)) this.cancelEmote();
    }
  },

  unmount() {
    if (!S) return;
    window.removeEventListener("keydown", S.onKey);
    try { WrestlingModal.close(); } catch (e) {}
    try { S.menu.remove(); } catch (e) {}
    try { S.atk.remove(); } catch (e) {}
    try { S.wpn && S.wpn.remove(); } catch (e) {}
    try { S.aimBtn && S.aimBtn.remove(); } catch (e) {}
    try { WeaponWheel.close(); } catch (e) {}
    try { HUD.closeSheet(); } catch (e) {}
    S = null;
  },
};

