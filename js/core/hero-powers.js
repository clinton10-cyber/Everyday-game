/* hero-powers.js — every costume in the wardrobe comes with its own special power (see POWERS below).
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

/* Every other costume gets its own power too. They are data-driven: each "x" block may combine
     nova {r, frac, type, dir}  damage ring (dir -1 pulls victims in)   bolts {r, frac}  lightning on everyone near
     jump  upward launch        speed [mul, secs]   ghost [opacity, secs]   shield secs   heal hp   stamina true
     glide secs  slow fall      flight secs  free flight                   shake n                              */
const X = (name, icon, cd, color, x) => ({ name, icon, cd, color, x });
Object.assign(POWERS, {
  /* Halloween / fantasy */
  pumpkin:   X("Pumpkin Smash",   "🎃", 9,  0xf07a12, { nova: { r: 8,  frac: 0.5,  type: "smash" }, jump: 8, shake: 0.8 }),
  witch:     X("Broomstick Flight","🧙", 22, 0xa855f7, { flight: 12 }),
  vampire:   X("Blood Drain",     "🧛", 12, 0x9b111e, { nova: { r: 6,  frac: 0.25, type: "drain" }, heal: 35 }),
  devil:     X("Hellfire",        "😈", 11, 0xff3b1f, { nova: { r: 10, frac: 0.6,  type: "fire" }, shake: 0.6 }),
  ghost:     X("Phase Out",       "👻", 16, 0xdde7ff, { ghost: [0.2, 7], speed: [1.5, 7], shield: 4 }),
  skeleton:  X("Bone Rattle",     "💀", 10, 0xece6d0, { nova: { r: 12, frac: 0.15, type: "pulse" }, shake: 1.0 }),
  mummy:     X("Linen Wrap",      "🩹", 18, 0xd9ceb0, { shield: 6, heal: 25 }),
  zombie:    X("Undying Rage",    "🧟", 18, 0x86a878, { heal: 50, speed: [1.4, 8] }),
  /* character costumes */
  superhero: X("Super Flight",    "🦸", 18, 0xd62839, { flight: 20 }),
  ninja:     X("Smoke Step",      "🥷", 12, 0x555566, { speed: [3, 4], ghost: [0.3, 4] }),
  pirate:    X("Cannon Blast",    "🏴‍☠️", 11, 0xffa94d, { nova: { r: 13, frac: 0.7, type: "cannon" }, shake: 1.2 }),
  clown:     X("Honk Panic",      "🤡", 9,  0xe11d48, { nova: { r: 14, frac: 0.05, type: "pulse" }, shake: 0.5 }),
  astronaut: X("Moon Leap",       "🧑‍🚀", 12, 0x9ad0ff, { jump: 30, glide: 8 }),
  knight:    X("Shield Wall",     "🛡️", 20, 0xaab4c0, { shield: 10 }),
  king:      X("Royal Decree",    "👑", 14, 0xd4af37, { nova: { r: 18, frac: 0.3, type: "pulse" }, shake: 0.6 }),
  angel:     X("Halo of Mercy",   "😇", 25, 0xf5c542, { heal: 100, flight: 10, glide: 6 }),
  robot:     X("Overclock",       "🤖", 14, 0x38bdf8, { speed: [2, 8], bolts: { r: 10, frac: 0.5 } }),
  cat:       X("Nine Lives",      "🐱", 18, 0xf9a8d4, { shield: 8, jump: 14, glide: 4 }),
  bunny:     X("Super Hop",       "🐰", 8,  0xf9a8d4, { jump: 24, speed: [1.8, 8] }),
  police:    X("Siren Stun",      "👮", 12, 0x3b82f6, { nova: { r: 16, frac: 0.08, type: "stun" }, shake: 0.4 }),
  doctor:    X("Medic Burst",     "🧑‍⚕️", 20, 0x0ea5e9, { heal: 100, stamina: true }),
  /* the original hero suits */
  skyswing:    X("Web Swing",       "🕸️", 10, 0x14b8a6, { jump: 28, glide: 6 }),
  stormcaller: X("Static Surge",    "⚡", 12, 0x46c6ff, { bolts: { r: 12, frac: 0.8 }, shake: 0.8 }),
  despot:      X("Tyrant's Wrath",  "🦹", 13, 0x9ca3af, { nova: { r: 14, frac: 0.6, type: "pulse" }, shake: 1.2 }),
  trickster:   X("Illusion",        "🎭", 13, 0xd4af37, { ghost: [0.25, 6], speed: [2.2, 6] }),
  chromefist:  X("Iron Fist Quake", "🦾", 10, 0xcfd6de, { nova: { r: 8, frac: 1.0, type: "slam" }, shake: 1.5 }),
  sentinel:    X("Bulwark",         "🛡️", 20, 0x5fd0ff, { shield: 10 }),
  aerowing:    X("Wing Burst",      "🪽", 16, 0xfb923c, { flight: 20 }),
  titan:       X("Hulk Smash",      "💪", 9,  0x4d9a3a, { jump: 22, slam: true }),
  shadowclaw:  X("Claw Frenzy",     "🐾", 11, 0x22d3ee, { nova: { r: 5, frac: 1.0, type: "claw" }, speed: [2, 5] }),
});

const fx = [];            /* short-lived visuals: { obj, t, dur, update(k) } */
let cd = 0, active = null, activeT = 0, slam = false, ghosted = null, glideT = 0, flightOn = false;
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
    const hit = (n, frac, type, dirSign = 1) => {
      try {
        const dx = n.ctl.pos.x - w.x, dz = n.ctl.pos.z - w.z, d = Math.hypot(dx, dz) || 1;
        const mh = n.maxHp || 100;
        ctx.NPCs._onHit(n, Math.max(1, mh * frac), type, { by: "player", part: "torso",
          info: { dir: { x: dirSign * dx / d, y: 0.25, z: dirSign * dz / d }, point: { x: n.ctl.pos.x, y: (n.ctl.pos.y || 0) + 1.2, z: n.ctl.pos.z } } });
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
    if (P.x) {
      const x = P.x; let dur = 0;
      if (x.jump) { w.vy = x.jump; w.onGround = false; w.y += 0.05; }
      if (x.slam) { slam = true; active = "slam"; activeT = 6; }
      if (x.nova) { ring(x.nova.r, 0.7); for (const n of near(x.nova.r)) hit(n, x.nova.frac, x.nova.type, x.nova.dir); }
      if (x.bolts) { for (const n of near(x.bolts.r)) { bolt(n.ctl.pos.x, n.ctl.pos.z); hit(n, x.bolts.frac, "lightning"); } bolt(w.x, w.z + 1.5); }
      if (x.shake) { try { ctx.CrashFX.shake(x.shake, 0.6); } catch (e) {} }
      if (x.heal) { try { ctx.Combat.heal(x.heal); } catch (e) {} }
      if (x.stamina) { try { ctx.Combat.stamina = ctx.Combat.maxStamina; } catch (e) {} }
      if (x.shield) { try { ctx.Combat.godUntil = performance.now() + x.shield * 1000; } catch (e) {}
        const b = new THREE.Mesh(new THREE.SphereGeometry(1.2, 18, 12), new THREE.MeshBasicMaterial({ color: P.color, transparent: true, opacity: 0.2, depthWrite: false }));
        ctx.scene.add(b); fx.push({ obj: b, t: 0, dur: x.shield, follow: true, update(k) { b.material.opacity = 0.16 + 0.06 * Math.sin(k * 60); } }); }
      if (x.speed) { this.speedMul = x.speed[0]; dur = Math.max(dur, x.speed[1]); }
      if (x.ghost) { ghost(ctx.character, x.ghost[0]); ghostT = x.ghost[1]; }
      if (x.glide) { glideT = x.glide; dur = Math.max(dur, x.glide); }
      if (x.flight) { try { ctx.setFlight(true); } catch (e) {} flightOn = true; dur = Math.max(dur, x.flight); }
      if (!x.nova && !x.slam && !x.bolts) ring(2.5, 0.5);
      if (dur > 0 && !x.slam) { active = "combo"; activeT = dur; }
    }
    cd = P.cd; try { ctx.toast && ctx.toast(P.icon + " " + P.name + "!"); } catch (e) {}
    return true;
  },

  update(dt, ctx) {
    if (cd > 0) cd = Math.max(0, cd - dt);
    if (ghostT > 0) { ghostT -= dt; if (ghostT <= 0) unghost(); }
    if (glideT > 0) { glideT -= dt; const w = ctx.walker; if (w && !w.onGround && w.vy < -2.5) w.vy = -2.5; }   /* slow fall */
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
        if (flightOn) { try { ctx.setFlight(false); } catch (e) {} flightOn = false; }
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
  clearIfIdle(ctx) { if (flightOn && ctx) { try { ctx.setFlight(false); } catch (e) {} } if (this.speedMul !== 1 || active || ghosted || ghostT > 0 || glideT > 0 || flightOn || fx.length) { this.reset(); ghostT = 0; try { const g = window.__ph3d_combat; if (g) g.godUntil = 0; } catch (e) {} } },
  reset() { if (flightOn) { flightOn = false; } glideT = 0; cd = 0; active = null; slam = false; this.speedMul = 1; unghost(); for (const f of fx) f.obj.parent && f.obj.parent.remove(f.obj); fx.length = 0; },
};

let ghostT = 0;
function ghost(obj, op) {
  if (!obj || ghosted) return; ghosted = [];
  obj.traverse((o) => { if (o.isMesh && o.material && !o.userData.heroKeep) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { ghosted.push([m, m.transparent, m.opacity]); m.transparent = true; m.opacity = op; } } });
}
function unghost() { if (!ghosted) return; for (const [m, t, o] of ghosted) { m.transparent = t; m.opacity = o; } ghosted = null; }
