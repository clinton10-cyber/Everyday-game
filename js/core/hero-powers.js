/* hero-powers.js — every hero costume (wardrobe.js hero_*) comes with one special power.
   Tap the POWER button (or press V) while wearing the costume; each power has a cooldown.
     Skyline Sentinel  Aegis Shield     8 s of damage immunity inside a glowing bubble
     Stormcaller       Thunder Strike   lightning hits everyone within 14 m
     Obsidian Regent   Dark Pulse       shockwave ring hurts and scares everyone within 16 m
     Ironclad Titan    Titan Slam       huge leap; the landing shakes the ground and hurts everyone near
     Shadow Talon      Shadow Sprint    6 s of 2.4x speed while almost invisible
     Wing Ace          Sky Flight       25 s of free flight (hold JUMP to climb)
     Rooftop Ranger    Super Leap       big jump + 1.6x speed for 10 s
     Mirage Jester     Mirage Dash      a burst of speed while fading into a mirage                   */
import * as THREE from "three";

export const POWERS = {
  hero_sentinel: { name: "Aegis Shield",   icon: "🛡️", cd: 20, color: 0x5fd0ff },
  hero_storm:    { name: "Thunder Strike", icon: "⚡", cd: 12, color: 0x46c6ff },
  hero_regent:   { name: "Dark Pulse",     icon: "🌀", cd: 10, color: 0xa855f7 },
  hero_titan:    { name: "Titan Slam",     icon: "💥", cd: 8,  color: 0xffb347 },
  hero_shadow:   { name: "Shadow Sprint",  icon: "🌑", cd: 14, color: 0x888899 },
  hero_ace:      { name: "Sky Flight",     icon: "🛩️", cd: 15, color: 0xffd23f },
  hero_ranger:   { name: "Super Leap",     icon: "🦘", cd: 10, color: 0x17a58b },
  hero_jester:   { name: "Mirage Dash",    icon: "🎭", cd: 8,  color: 0xe8b923 },
};

const fx = [];            /* short-lived visuals: { obj, t, dur, update(k) } */
let cd = 0, active = null, activeT = 0, slam = false, ghosted = null;
export const HeroPowers = {
  speedMul: 1,
  powerFor(costume) { return POWERS[costume] || null; },
  cooldown() { return cd; },
  activeName() { return active; },

  trigger(costume, ctx) {
    const P = POWERS[costume]; if (!P || cd > 0 || !ctx || !ctx.walker || ctx.walker.ragdoll || ctx.walker.sitting) return false;
    const w = ctx.walker, near = (r) => ctx.NPCs.list.filter((n) => n && !n.dead && n.ctl && Math.hypot(n.ctl.pos.x - w.x, n.ctl.pos.z - w.z) < r);
    const ring = (r, dur, color = P.color) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.9, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(w.x, w.y + 0.08, w.z); ctx.scene.add(m);
      fx.push({ obj: m, t: 0, dur, update(k) { m.scale.setScalar(1 + k * r); m.material.opacity = 0.9 * (1 - k); } });
    };
    const bolt = (x, z) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 40, 6), new THREE.MeshBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 1 }));
      m.position.set(x, w.y + 20, z); ctx.scene.add(m);
      fx.push({ obj: m, t: 0, dur: 0.45, update(k) { m.material.opacity = 1 - k; m.scale.x = m.scale.z = 1 + k; } });
    };
    /* damage is a share of the victim's own health (NPCs have ~220 hp now), and they are blown AWAY from the hero (ragdoll death uses the direction) */
    const hit = (n, frac, type) => {
      try {
        const dx = n.ctl.pos.x - w.x, dz = n.ctl.pos.z - w.z, d = Math.hypot(dx, dz) || 1;
        const mh = n.maxHp || 100;
        ctx.NPCs._onHit(n, Math.max(1, mh * frac), type, { by: "player", part: "torso",
          info: { dir: { x: dx / d, y: 0.25, z: dz / d }, point: { x: n.ctl.pos.x, y: (n.ctl.pos.y || 0) + 1.2, z: n.ctl.pos.z } } });
      } catch (e) {}
    };
    switch (costume) {
      case "hero_sentinel": {
        const b = new THREE.Mesh(new THREE.SphereGeometry(1.35, 20, 14), new THREE.MeshBasicMaterial({ color: P.color, transparent: true, opacity: 0.22, depthWrite: false }));
        ctx.scene.add(b); fx.push({ obj: b, t: 0, dur: 8, follow: true, update(k) { b.material.opacity = 0.18 + 0.06 * Math.sin(k * 60); } });
        try { ctx.Combat.godUntil = performance.now() + 8000; } catch (e) {}
        active = "shield"; activeT = 8; break;
      }
      case "hero_storm": { for (const n of near(14)) { bolt(n.ctl.pos.x, n.ctl.pos.z); hit(n, 1.0, "lightning"); } bolt(w.x, w.z + 1.5); try { ctx.CrashFX.shake(0.9, 0.6); ctx.CrashFX.flash("#bfeaff", 0.5, 0.3); } catch (e) {} break; }
      case "hero_regent": { ring(16, 0.7); for (const n of near(16)) hit(n, 0.42, "pulse"); try { ctx.CrashFX.shake(0.7, 0.5); } catch (e) {} break; }
      case "hero_titan": { w.vy = 22; w.onGround = false; w.y += 0.05; slam = true; active = "slam"; activeT = 6; break; }
      case "hero_shadow": { this.speedMul = 2.4; active = "sprint"; activeT = 6; ghost(ctx.character, 0.28); break; }
      case "hero_ace": { try { ctx.setFlight(true); } catch (e) {} active = "flight"; activeT = 25; break; }
      case "hero_ranger": { w.vy = 16; w.onGround = false; w.y += 0.05; this.speedMul = 1.6; active = "leap"; activeT = 10; break; }
      case "hero_jester": { this.speedMul = 4.5; active = "dash"; activeT = 0.55; ghost(ctx.character, 0.3); ghostT = 3; break; }
    }
    cd = P.cd; try { ctx.toast && ctx.toast(P.icon + " " + P.name + "!"); } catch (e) {}
    return true;
  },

  update(dt, ctx) {
    if (cd > 0) cd = Math.max(0, cd - dt);
    if (ghostT > 0) { ghostT -= dt; if (ghostT <= 0) unghost(); }
    if (active) {
      activeT -= dt;
      if (active === "slam" && slam && ctx.walker.onGround && ctx.walker.vy <= 0 && activeT < 5.6) {   /* landed */
        slam = false; const w = ctx.walker;
        const m = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
        m.rotation.x = -Math.PI / 2; m.position.set(w.x, w.y + 0.08, w.z); ctx.scene.add(m);
        fx.push({ obj: m, t: 0, dur: 0.7, update(k) { m.scale.setScalar(1 + k * 12); m.material.opacity = 0.9 * (1 - k); } });
        for (const n of ctx.NPCs.list) if (n && !n.dead && n.ctl && Math.hypot(n.ctl.pos.x - w.x, n.ctl.pos.z - w.z) < 12) { try { { const dx = n.ctl.pos.x - w.x, dz = n.ctl.pos.z - w.z, d = Math.hypot(dx, dz) || 1, mh = n.maxHp || 100;
            ctx.NPCs._onHit(n, mh * 0.9, "slam", { by: "player", part: "torso", info: { dir: { x: dx / d, y: 0.3, z: dz / d }, point: { x: n.ctl.pos.x, y: (n.ctl.pos.y || 0) + 1.2, z: n.ctl.pos.z } } }); } } catch (e) {} }
        try { ctx.CrashFX.shake(1.4, 0.8); } catch (e) {}
        active = null; activeT = 0;
      }
      if (activeT <= 0 && active) {
        if (active === "flight") { try { ctx.setFlight(false); } catch (e) {} }
        if (active === "sprint") unghost();
        this.speedMul = 1; active = null; slam = false;
      }
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt; const k = Math.min(1, f.t / f.dur);
      if (f.follow && ctx.walker) f.obj.position.set(ctx.walker.x, ctx.walker.y + 1.0, ctx.walker.z);
      f.update(k);
      if (f.t >= f.dur) { f.obj.parent && f.obj.parent.remove(f.obj); f.obj.geometry && f.obj.geometry.dispose(); f.obj.material && f.obj.material.dispose(); fx.splice(i, 1); }
    }
  },
  /* called every frame while no hero power applies (suit removed / driving): clear anything still running */
  clearIfIdle() { if (this.speedMul !== 1 || active || ghosted || ghostT > 0 || fx.length) { this.reset(); ghostT = 0; try { const g = window.__ph3d_combat; if (g) g.godUntil = 0; } catch (e) {} } },
  reset() { cd = 0; active = null; slam = false; this.speedMul = 1; unghost(); for (const f of fx) f.obj.parent && f.obj.parent.remove(f.obj); fx.length = 0; },
};

let ghostT = 0;
function ghost(obj, op) {
  if (!obj || ghosted) return; ghosted = [];
  obj.traverse((o) => { if (o.isMesh && o.material && !o.userData.heroKeep) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { ghosted.push([m, m.transparent, m.opacity]); m.transparent = true; m.opacity = op; } } });
}
function unghost() { if (!ghosted) return; for (const [m, t, o] of ghosted) { m.transparent = t; m.opacity = o; } ghosted = null; }
