/* lp-costumes.js — costume props (colourable: P = main, S = accent).
   Clothing changes come from wardrobe.js COSTUME_INFO.outfit; this adds hats,
   capes, masks, wings, tails and so on. */
import * as THREE from "three";
import { COSTUME_STYLES } from "../core/wardrobe.js";
import { mk, sphere, box, cyl, torus, cone, lam, glow } from "./lp-parts.js";

export const COSTUMES = COSTUME_STYLES;

export function buildCostume(cfg, M, head, spine, hips, B) {
  const info = cfg._costume; if (!info) return;
  const { name, P, S } = info;
  const mat = (c, o) => lam(c, o), p = mat(P), s = mat(S);
  const DS = { side: THREE.DoubleSide };
  const m = (geo, mt, x, y, z, a, b, c) => typeof a === "number" ? mk(geo, mt, head, x, y, z, a, b, c) : mk(geo, mt, a || head, x, y, z);
  const SP = sphere, CY = cyl, CO = cone, BX = box;
  const back = (B ? B.szT * 0.19 : 0.135) + 0.02;
  const front = (B ? B.szT * 0.20 : 0.14) + 0.02;
  const cape = (w, h, mt, y = 0.10, rx = 0.10) => { const c = m(BX(w, h, 0.025), mt, 0, y, -back, spine); c.rotation.x = rx; return c; };
  /* flowing cape (used by the original hero suits; main's hero_* capes use flow() below): narrow at the shoulders, wide at the hem, with a gentle outward flare (double-sided plane) */
  const drape = (wTop, wBot, h, mt, y = 0.40, flare = 0.10, tilt = 0.06) => {
    const g = new THREE.PlaneGeometry(1, 1, 2, 6), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i), v = pos.getY(i), tt = 0.5 - v;                     /* tt: 0 at the shoulders -> 1 at the hem */
      pos.setXYZ(i, u * (wTop + (wBot - wTop) * tt), v * h, -flare * tt * tt + Math.sin(u * 5.5 + tt * 3) * 0.012 * tt);
    }
    g.computeVertexNormals();
    const c = m(g, mt, 0, y - h / 2, -back - 0.015, spine); c.rotation.x = tilt; c.material.side = THREE.DoubleSide; return c;
  };
  const eyes = (c, y = 0.095, z = 0.108, x = 0.05, r = 0.03) => { for (const sx of [-x, x]) { const e = m(SP(r, 8, 6), glow(c), sx, y, z); e.scale.set(1, 1.2, 0.5); } };

  /* tapered, gently waving cape (topW -> botW wide, h long); torn = jagged hem */
  const flow = (topW, botW, h, mt, y = 0.4, wave = 0.04, torn = false) => {
    const g = new THREE.PlaneGeometry(1, 1, 4, 10), ps = g.attributes.position;
    for (let i = 0; i < ps.count; i++) {
      const px = ps.getX(i), t = 0.5 - ps.getY(i), w = topW + (botW - topW) * t;
      ps.setX(i, px * w); ps.setY(i, -t * h + (torn && t > 0.95 ? Math.sin(px * 14) * 0.06 : 0));
      ps.setZ(i, -(t * 0.1 + Math.sin(t * 5 + px * 3) * wave * t));
    }
    g.computeVertexNormals();
    const c = new THREE.Mesh(g, mt.side === THREE.DoubleSide ? mt : (mt.clone ? Object.assign(mt.clone(), { side: THREE.DoubleSide }) : mt));
    c.position.set(0, y, -back); c.castShadow = true; spine.add(c); return c;
  };
  const trim = (botW, h, mt, y = 0.4) => { const t = m(BX(botW * 1.02, 0.03, 0.02), mt, 0, y - h, -back - 0.11, spine); return t; };
  /* face-fitted mask pieces: a patch of sphere shell around the skull (front = +Z) */
  const SKR = 0.125, SKY = 0.055, FR = Math.PI / 2;
  const dbl = (mt) => { mt.side = THREE.DoubleSide; return mt; };
  const patch = (mt, phiC, phiW, t0, t1, r = SKR) => m(new THREE.SphereGeometry(r, 22, 12, phiC - phiW, phiW * 2, t0, t1 - t0), dbl(mt), 0, SKY, 0);
  const slit = (x, y, c, w = 0.05, h = 0.013, rot = 0) => { const z = Math.sqrt(Math.max(0.0001, 0.13 * 0.13 - x * x - (y - SKY) * (y - SKY))); const e = m(BX(w, h, 0.006), glow(c), x, y, z); e.rotation.z = rot; return e; };
  const hood = (mt, t1 = 2.2, open = 1.5) => m(new THREE.SphereGeometry(0.142, 22, 14, FR + open / 2, Math.PI * 2 - open, 0, t1), dbl(mt), 0, SKY + 0.015, -0.005);
  switch (name) {
    case "pumpkin": {
      const b = m(SP(0.17, 14, 10), p, 0, 0.085, 0); b.scale.set(1.1, 0.95, 1.05);
      for (const x of [-0.07, 0.07]) m(SP(0.12, 10, 8), p, x, 0.085, 0).scale.set(0.55, 0.95, 1);
      m(CY(0.018, 0.026, 0.07, 6), s, 0, 0.27, 0);
      const g = glow(0xffc23a);
      for (const x of [-0.065, 0.065]) m(CO(0.035, 0.06, 3), g, x, 0.13, 0.165).rotation.set(Math.PI / 2, 0, Math.PI);
      m(BX(0.14, 0.035, 0.02), g, 0, 0.035, 0.168);
      break;
    }
    case "witch": {
      m(CY(0.20, 0.20, 0.012, 20), p, 0, 0.09, 0);
      m(CO(0.12, 0.34, 14), p, 0.01, 0.27, 0).rotation.z = -0.15;
      m(CY(0.122, 0.122, 0.04, 14, true), s, 0, 0.12, 0).material = lam(S, DS);
      m(BX(0.04, 0.04, 0.012), mat("#e0b020"), 0, 0.12, 0.123);
      cape(0.40, 0.62, mat(S), 0.10); break;
    }
    case "vampire": {
      cape(0.46, 0.78, p, 0.02); m(BX(0.44, 0.76, 0.01), s, 0, 0.02, -back + 0.014, spine).rotation.x = 0.10;
      for (const x of [-0.13, 0.13]) { const c = m(BX(0.14, 0.20, 0.03), p, x, 0.46, -0.08, spine); c.rotation.z = x > 0 ? -0.35 : 0.35; }
      for (const x of [-0.016, 0.016]) m(CO(0.009, 0.03, 6), mat("#fff"), x, 0.0085, 0.095).rotation.x = Math.PI;
      m(new THREE.SphereGeometry(0.12, 10, 6, 0, 6.283, 0, 1.5), p, 0, 0.085, -0.01).scale.set(1.02, 0.9, 1.02); break;
    }
    case "devil": {
      for (const x of [-1, 1]) m(CO(0.028, 0.14, 8), p, x * 0.065, 0.20, 0).rotation.z = -x * 0.35;
      const t = new THREE.Group(); t.position.set(0, -0.02, -0.10); hips.add(t);
      m(CY(0.011, 0.011, 0.34, 6), p, 0, -0.10, -0.12, t).rotation.x = 0.9;
      m(CO(0.045, 0.09, 3), p, 0, -0.26, -0.28, t).rotation.x = -2.3;
      cape(0.34, 0.45, s, 0.12); break;
    }
    case "ghost": {
      const w = mat(P, { transparent: true, opacity: 0.94, side: THREE.DoubleSide });
      m(CY(0.20, 0.34, 0.95, 16, 1, true), w, 0, -0.12, 0, spine);
      m(new THREE.SphereGeometry(0.2, 14, 8, 0, 6.283, 0, 1.57), w, 0, 0.35, 0, spine).scale.set(1, 0.8, 1);
      m(SP(0.165, 14, 10), w, 0, 0.085, 0); eyes(S, 0.10, 0.152, 0.055, 0.025);
      m(SP(0.03, 8, 6), glow(S), 0, 0.03, 0.155).scale.set(1, 1.4, 0.5); break;
    }
    case "skeleton": {
      const sk = m(SP(0.128, 14, 10), p, 0, 0.075, 0.005); sk.scale.set(0.95, 1.05, 1);
      eyes(S, 0.095, 0.108, 0.05, 0.034);
      for (let i = -2; i <= 2; i++) m(BX(0.012, 0.03, 0.01), glow(S), i * 0.025, -0.01, 0.12);
      for (let i = 0; i < 5; i++) m(BX(0.30 - i * 0.03, 0.022, 0.01), p, 0, 0.30 - i * 0.065, front, spine);
      m(BX(0.026, 0.36, 0.01), p, 0, 0.17, front, spine); break;
    }
    case "mummy": {
      for (let i = 0; i < 4; i++) { const r = m(CY(0.12, 0.12, 0.035, 14, true), lam(i % 2 ? S : P, DS), 0, i * 0.045, 0); r.rotation.z = (i - 1.5) * 0.08; }
      m(BX(0.12, 0.035, 0.01), glow(0x0a0a0a), 0, 0.075, 0.12);
      for (let i = 0; i < 7; i++) { const b = m(CY(0.19, 0.19, 0.035, 14, true), lam(i % 2 ? S : P, DS), 0, 0.02 + i * 0.058, 0, spine); b.rotation.z = (i % 3 - 1) * 0.07; b.scale.set(1.0, 1.0, 0.72); }
      break;
    }
    case "zombie": {
      m(BX(0.06, 0.035, 0.01), s, 0.05, 0.09, 0.10).rotation.z = 0.5; m(BX(0.05, 0.03, 0.01), s, -0.04, 0.03, 0.10);
      eyes(0xd8e46a, 0.095, 0.1, 0.05, 0.03);
      m(BX(0.26, 0.10, 0.012), p, 0, 0.12, front, spine).rotation.z = 0.2; m(BX(0.10, 0.08, 0.012), s, -0.06, 0.28, front, spine); break;
    }
    case "superhero": {
      cape(0.36, 0.7, s, 0.05, 0.12);
      m(BX(0.12, 0.07, 0.012), s, 0, 0.22, front + 0.002, spine);
      const mk2 = m(new THREE.SphereGeometry(0.108, 12, 8, 0, 6.283, 0.95, 0.5), s, 0, 0.055, 0.004); mk2.scale.set(1.01, 1.1, 1.05);
      for (const x of [-0.04, 0.04]) m(SP(0.02, 6, 5), mat("#fff"), x, 0.07, 0.105).scale.set(1.3, 0.7, 0.4);
      m(BX(0.30, 0.02, 0.01), s, 0, 0.03, front, spine); break;
    }
    case "ninja": {
      m(new THREE.SphereGeometry(0.113, 12, 9, 0, 6.283, 0, 1.45), p, 0, 0.065, 0).scale.set(1.02, 1.1, 1.06);
      const wrap = m(new THREE.SphereGeometry(0.109, 12, 8, 0, 6.283, 1.55, 1.1), p, 0, 0.055, 0.004); wrap.scale.set(1.02, 1.1, 1.06);
      m(torus(0.11, 0.01, 4, 14), s, 0, 0.085, 0, Math.PI / 2, 0, 0).scale.set(1, 1.05, 1);
      m(BX(0.03, 0.02, 0.12), s, -0.03, 0.08, -0.14, 0, 0, 0.2); break;
    }
    case "pirate": {
      m(new THREE.SphereGeometry(0.114, 12, 8, 0, 6.283, 0, 1.2), s, 0, 0.08, 0).scale.set(1.04, 0.8, 1.06);
      const h = m(CO(0.2, 0.09, 3), p, 0, 0.17, 0); h.scale.set(1.4, 1, 0.6); h.rotation.set(0, Math.PI / 2, 0);
      m(SP(0.015, 6, 5), mat("#eee"), 0, 0.17, 0.065);
      m(SP(0.03, 8, 6), mat("#111"), 0.04, 0.07, 0.105).scale.set(1, 1, 0.4); m(BX(0.01, 0.01, 0.22), mat("#111"), 0, 0.09, 0.0).rotation.z = 0.3;
      m(BX(0.34, 0.03, 0.18), s, 0, 0.06, 0, spine).visible = false; break;
    }
    case "clown": {
      m(SP(0.028, 8, 6), p, 0, 0.04, 0.118);
      for (const x of [-1, 1]) m(SP(0.075, 8, 6), mat(x > 0 ? S : "#facc15"), x * 0.11, 0.12, -0.0).scale.set(1, 1, 1);
      m(BX(0.16, 0.02, 0.006), p, 0, 0.018, 0.1).rotation.z = 0;
      m(torus(0.035, 0.008, 4, 8, Math.PI), p, 0, 0.02, 0.1, 0, 0, Math.PI);
      ring2(m, spine, S, 0.43); break;
    }
    case "astronaut": {
      const hm = m(SP(0.17, 16, 12), lam("#fff", { transparent: true, opacity: 0.28, depthWrite: false }), 0, 0.06, 0.0);
      m(torus(0.14, 0.03, 8, 16), p, 0, -0.04, 0, Math.PI / 2, 0, 0);
      m(BX(0.26, 0.34, 0.12), p, 0, 0.22, -back - 0.03, spine); m(BX(0.1, 0.1, 0.02), s, 0, 0.14, front, spine); break;
    }
    case "knight": {
      const hl = m(new THREE.SphereGeometry(0.125, 14, 10, 0, 6.283, 0, 2.0), p, 0, 0.06, 0); hl.scale.set(1.0, 1.1, 1.05);
      m(BX(0.15, 0.012, 0.02), glow(0x0a0a0c), 0, 0.075, 0.12);
      m(BX(0.02, 0.1, 0.02), s, 0, 0.21, 0).scale.set(1, 1, 3);
      for (const x of [-1, 1]) m(SP(0.085, 10, 8), p, x * (B ? B.shoulderX : 0.185), 0.40, 0, spine).scale.set(1, 0.7, 1);
      m(BX(0.34, 0.4, 0.02), p, 0, 0.2, front, spine).visible = false;
      m(BX(0.28, 0.3, 0.012), mat(S), 0, 0.2, front + 0.004, spine); cape(0.34, 0.6, s, 0.0, 0.1); break;
    }
    case "king": {
      const cr = lam(S);
      m(CY(0.10, 0.10, 0.07, 14, true), lam(S, DS), 0, 0.15, 0);
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; m(CO(0.02, 0.055, 4), cr, Math.cos(a) * 0.1, 0.205, Math.sin(a) * 0.1); m(SP(0.01, 5, 4), mat("#d62839"), Math.cos(a) * 0.1, 0.15, Math.sin(a) * 0.1); }
      m(BX(0.40, 0.06, 0.03), mat("#f3f3f3"), 0, 0.45, -0.02, spine).rotation.x = 0.05; break;
    }
    case "angel": {
      for (const x of [-1, 1]) { const w = m(SP(0.16, 10, 8), mat(P, { transparent: true, opacity: 0.95 }), x * 0.2, 0.28, -back - 0.04, spine); w.scale.set(0.5, 2.0, 0.18); w.rotation.z = -x * 0.4; }
      m(torus(0.085, 0.012, 6, 18), mat(S), 0, 0.27, 0, Math.PI / 2, 0, 0); break;
    }
    case "robot": {
      m(BX(0.20, 0.17, 0.19), p, 0, 0.07, 0).visible = true;
      eyes(S, 0.08, 0.097, 0.045, 0.026); m(BX(0.10, 0.015, 0.01), glow(S), 0, 0.01, 0.097);
      m(CY(0.006, 0.006, 0.08, 5), p, 0, 0.21, 0); m(SP(0.016, 6, 5), glow(S), 0, 0.26, 0);
      m(BX(0.1, 0.08, 0.01), glow(S), 0, 0.2, front, spine).scale.set(1, 1, 1); break;
    }
    case "bunny": case "cat": {
      for (const x of [-1, 1]) { const e = m(SP(0.05, 8, 6), p, x * 0.05, 0.25, -0.01); e.scale.set(0.45, 2.4, 0.35); e.rotation.z = -x * 0.15; m(SP(0.03, 6, 5), s, x * 0.05, 0.25, 0.005).scale.set(0.35, 1.9, 0.2); }
      m(SP(0.05, 8, 6), p, 0, -0.02, -0.17, hips).visible = true; break;
    }
    case "police": {
      m(CY(0.11, 0.12, 0.06, 16), p, 0, 0.14, 0); m(CY(0.12, 0.12, 0.012, 16), p, 0, 0.115, 0.03).scale.set(1, 1, 1.3);
      m(SP(0.016, 6, 5), mat(S), 0, 0.14, 0.12); m(BX(0.04, 0.04, 0.012), mat(S), -0.09, 0.26, front, spine); break;
    }

    /* ── original hero costumes ── */
    case "hero_sentinel": {   /* full-face helm: dome, glowing visor band, lower face plate, side fins, shoulder guards, emblem, cape */
      m(new THREE.SphereGeometry(0.138, 22, 14, 0, 6.283, 0, 1.28), p, 0, SKY + 0.01, -0.005);
      patch(mat(P), FR, 1.25, 1.55, 2.15);   /* cheek / chin plate */
      patch(glow("#5fd0ff"), FR, 1.25, 1.27, 1.55, 0.128);   /* visor band */
      m(BX(0.02, 0.1, 0.12), s, 0, 0.2, -0.01);
      for (const x of [-1, 1]) { const f = m(BX(0.02, 0.09, 0.1), s, x * 0.135, 0.1, -0.02); f.rotation.z = x * 0.25; }
      for (const x of [-1, 1]) m(SP(0.09, 10, 8), s, x * (B ? B.shoulderX : 0.185), 0.41, 0, spine).scale.set(1.05, 0.7, 1.05);
      m(torus(0.07, 0.014, 6, 16), s, 0, 0.2, front, spine); const d = m(BX(0.09, 0.09, 0.02), glow(S), 0, 0.2, front + 0.004, spine); d.rotation.z = Math.PI / 4;
      m(BX(0.34, 0.04, 0.2), s, 0, -0.04, 0, spine); m(BX(0.07, 0.05, 0.02), glow(S), 0, -0.04, front - 0.01, spine);
      flow(0.24, 0.46, 0.8, p, 0.40, 0.035); trim(0.46, 0.8, s, 0.40); break;
    }
    case "hero_storm": {      /* feathered winged circlet, spiked pauldrons, big glowing bolt, long cape with glowing hem */
      m(torus(0.118, 0.012, 5, 18), s, 0, 0.125, 0, Math.PI / 2, 0, 0);
      for (const x of [-1, 1]) for (let i = 0; i < 3; i++) { const w = m(BX(0.15 - i * 0.025, 0.018, 0.014), glow(S), x * (0.15 + i * 0.015), 0.15 + i * 0.035, -0.01); w.rotation.z = x * (0.35 + i * 0.28); }
      for (const x of [-1, 1]) { m(CO(0.04, 0.16, 5), s, x * (B ? B.shoulderX + 0.02 : 0.2), 0.47, 0, spine).rotation.z = -x * 0.5; m(SP(0.085, 8, 6), p, x * (B ? B.shoulderX : 0.185), 0.40, 0, spine).scale.set(1.1, 0.7, 1.1); }
      const g = glow(S); m(BX(0.045, 0.2, 0.02), g, 0.02, 0.24, front, spine).rotation.z = 0.4; m(BX(0.045, 0.14, 0.02), g, -0.025, 0.12, front, spine).rotation.z = -0.4;
      m(BX(0.34, 0.04, 0.2), s, 0, -0.04, 0, spine);
      flow(0.28, 0.6, 1.05, mat("#26384f"), 0.40, 0.045); trim(0.6, 1.05, glow(S), 0.40); break;
    }
    case "hero_regent": {     /* crown helm + mirrored faceplate with violet slit eyes, flared collar, spiked pauldrons, regal cape */
      m(new THREE.SphereGeometry(0.138, 22, 14, 0, 6.283, 0, 1.3), s, 0, SKY + 0.01, -0.005);
      patch(mat(S), FR, 1.15, 1.3, 2.1);
      slit(-0.045, 0.075, "#c084fc", 0.055, 0.014, 0.25); slit(0.045, 0.075, "#c084fc", 0.055, 0.014, -0.25);
      for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.42, h = 0.1 - Math.abs(i - 3) * 0.016; m(CO(0.02, h, 4), s, Math.sin(a) * 0.125, 0.18 + h / 2 - 0.02, Math.cos(a) * 0.04 - 0.02); }
      m(CY(0.13, 0.19, 0.12, 14, true), lam(S, DS), 0, 0.41, -0.01, spine);
      for (const x of [-1, 1]) { m(SP(0.09, 8, 6), p, x * (B ? B.shoulderX : 0.185), 0.40, 0, spine).scale.set(1.15, 0.75, 1.1); for (let k = 0; k < 2; k++) m(CO(0.025, 0.12, 4), s, x * (B ? B.shoulderX + 0.03 + k * 0.05 : 0.22 + k * 0.05), 0.46 - k * 0.03, 0, spine).rotation.z = -x * (0.7 + k * 0.3); }
      m(torus(0.055, 0.014, 6, 14), s, 0, 0.22, front, spine); m(SP(0.035, 8, 6), glow("#c084fc"), 0, 0.22, front + 0.005, spine);
      m(BX(0.34, 0.05, 0.2), s, 0, -0.04, 0, spine);
      flow(0.3, 0.7, 1.2, mat("#5b21b6"), 0.42, 0.05); trim(0.7, 1.2, s, 0.42); break;
    }
    case "hero_titan": {      /* whole-body giant: bare muscle (pecs, shoulders, traps) and shorts, no armour */
      const sk = mat(P);
      for (const x of [-1, 1]) {
        m(SP(0.11, 12, 9), sk, x * (B ? B.shoulderX : 0.185), 0.395, 0, spine).scale.set(1.1, 0.9, 1.05);        /* deltoid */
        m(SP(0.085, 10, 8), sk, x * 0.085, 0.27, front - 0.045, spine).scale.set(1.1, 0.8, 0.7);                    /* pec */
        m(SP(0.07, 8, 6), sk, x * 0.075, 0.455, -0.01, spine).scale.set(1.2, 0.8, 1);                               /* trapezius */
      }
      for (let i = 0; i < 3; i++) for (const x of [-1, 1]) m(SP(0.04, 8, 6), sk, x * 0.04, 0.17 - i * 0.07, front - 0.03, spine).scale.set(1.05, 0.85, 0.5);   /* abs */
      m(BX(0.38, 0.045, 0.21), mat("#161a2b"), 0, -0.05, 0, spine);   /* waistband */
      break;
    }
    case "hero_shadow": {     /* open hood, white half-mask over nose and mouth with red slit eyes, scarf, cross straps, tattered cape */
      hood(p, 2.2, 1.5);
      patch(mat(S), FR, 0.62, 1.38, 2.05);          /* mask: nose and mouth */
      patch(mat("#14151c"), FR, 0.62, 1.1, 1.38);   /* dark eye band */
      slit(-0.04, 0.078, "#ff3030", 0.045, 0.012, 0.3); slit(0.04, 0.078, "#ff3030", 0.045, 0.012, -0.3);
      m(CO(0.025, 0.12, 3), p, 0, 0.21, -0.1).rotation.x = -0.5;
      m(torus(0.085, 0.03, 6, 14), mat("#d11f2e"), 0, -0.115, 0, Math.PI / 2, 0, 0);
      m(BX(0.1, 0.22, 0.02), mat("#d11f2e"), 0.07, -0.2, -0.06).rotation.z = 0.15;
      for (const sx of [-1, 1]) { const st = m(BX(0.045, 0.5, 0.016), s, 0, 0.18, front, spine); st.rotation.z = sx * 0.6; }
      m(SP(0.04, 8, 6), mat("#d11f2e"), 0, 0.18, front + 0.012, spine);
      flow(0.26, 0.6, 0.95, p, 0.40, 0.06, true); break;
    }
    case "hero_ace": {        /* leather cap + glowing goggles, scarf, harness, large swept jet-wings */
      m(new THREE.SphereGeometry(0.128, 14, 10, 0, 6.283, 0, 1.7), s, 0, 0.075, -0.005).scale.set(1.02, 1.0, 1.06);
      m(torus(0.125, 0.014, 5, 18), p, 0, 0.1, 0, Math.PI / 2, 0, 0);
      for (const x of [-0.05, 0.05]) { m(CY(0.036, 0.036, 0.02, 12), glow("#7fd4ff"), x, 0.1, 0.128).rotation.x = Math.PI / 2; m(torus(0.036, 0.008, 5, 12), p, x, 0.1, 0.132); }
      m(torus(0.085, 0.028, 6, 14), p, 0, -0.115, 0, Math.PI / 2, 0, 0);
      for (const sx of [-1, 1]) { const st = m(BX(0.045, 0.46, 0.016), p, 0, 0.17, front, spine); st.rotation.z = sx * 0.28; }
      for (const x of [-1, 1]) for (let i = 0; i < 4; i++) { const w = m(BX(0.62 - i * 0.1, 0.045, 0.024), i % 2 ? s : p, x * (0.3 - i * 0.025), 0.37 - i * 0.075, -back - 0.04, spine); w.rotation.z = -x * (0.3 + i * 0.13); }
      m(BX(0.2, 0.2, 0.06), s, 0, 0.2, -back - 0.02, spine); break;
    }
    case "hero_ranger": {     /* open hood, wrap mask band with round yellow lenses, chest emblem, bandolier, glowing gadget */
      hood(p, 2.15, 1.45);
      patch(mat("#10181c"), FR, 0.7, 1.12, 1.62);   /* mask band across the eyes */
      for (const x of [-0.047, 0.047]) { const z = Math.sqrt(0.13 * 0.13 - x * x - 0.02 * 0.02 * 0 - (0.078 - SKY) * (0.078 - SKY)); const l = m(SP(0.03, 12, 8), glow(S), x, 0.078, z); l.scale.set(1, 1, 0.35); }
      m(torus(0.062, 0.014, 6, 16), s, 0, 0.2, front, spine); m(BX(0.1, 0.022, 0.02), s, 0, 0.2, front + 0.004, spine);
      const bl = m(BX(0.06, 0.52, 0.018), mat("#1d2a2e"), 0, 0.17, front - 0.004, spine); bl.rotation.z = -0.62;
      for (let i = 0; i < 3; i++) m(BX(0.03, 0.05, 0.03), s, -0.12 + i * 0.07, 0.14 + i * 0.07, front + 0.012, spine).rotation.z = -0.62;
      m(BX(0.16, 0.18, 0.09), mat("#1d2a2e"), 0, 0.17, -back - 0.04, spine); m(CY(0.03, 0.03, 0.02, 10), glow(S), 0, 0.17, -back - 0.095, spine).rotation.x = Math.PI / 2;
      m(BX(0.36, 0.045, 0.2), s, 0, -0.04, 0, spine); for (const x of [-1, 1]) m(BX(0.06, 0.07, 0.05), p, x * 0.14, -0.06, front - 0.02, spine);
      flow(0.2, 0.34, 0.55, p, 0.34, 0.03); break;
    }
    case "hero_jester": {     /* split harlequin half-mask (gold / dark), belled crests, ruff collar, diamond chest, gold cape */
      for (const x of [-1, 1]) { const c = m(CY(0.01, 0.035, 0.24, 6), p, x * 0.085, 0.2, 0); c.rotation.z = -x * 0.85; const t2 = m(CY(0.008, 0.012, 0.16, 6), p, x * 0.22, 0.31, 0); t2.rotation.z = x * 0.7; m(SP(0.03, 8, 6), s, x * 0.27, 0.37, 0); }
      m(new THREE.SphereGeometry(0.135, 22, 14, 0, 6.283, 0, 1.3), p, 0, SKY + 0.01, -0.005);
      patch(glow(S), FR - 0.62, 0.62, 1.12, 1.95);          /* gold half (viewer's right) */
      patch(mat("#1c1230"), FR + 0.62, 0.62, 1.12, 1.95);   /* dark half */
      slit(0.045, 0.078, "#ffffff", 0.04, 0.012); slit(-0.045, 0.078, "#c4a8ff", 0.04, 0.012);
      m(torus(0.1, 0.036, 6, 16), s, 0, -0.115, 0, Math.PI / 2, 0, 0);
      const dm = m(BX(0.11, 0.11, 0.02), s, 0, 0.2, front, spine); dm.rotation.z = Math.PI / 4;
      m(BX(0.34, 0.045, 0.2), s, 0, -0.04, 0, spine);
      flow(0.26, 0.5, 0.8, s, 0.40, 0.04); trim(0.5, 0.8, p, 0.40); break;
    }
    case "doctor": {
      m(BX(0.16, 0.012, 0.02), mat(S), 0.1, 0.12, 0.09, spine).visible = false;
      m(torus(0.09, 0.008, 5, 16, Math.PI * 1.4), mat("#222"), 0, 0.33, front - 0.02, spine, ).rotation.x = Math.PI / 2;
      m(SP(0.016, 6, 5), mat(S), 0.05, 0.12, front, spine);
      m(BX(0.07, 0.07, 0.01), lam("#fff"), 0, 0.02, 0.1).visible = false; break;
    }
    /* ════════ ORIGINAL HERO SUITS (head / spine / hips props; arm props are in buildCostumeArms) ════════ */
    case "skyswing": {                       /* teal + charcoal web-runner: goggled cowl, node emblem, wrist launchers */
      const cowl = m(new THREE.SphereGeometry(0.113, 14, 10, 0, 6.283, 0, 1.95), p, 0, 0.07, 0.002); cowl.scale.set(1.0, 1.08, 1.06);
      for (const sx of [-1, 1]) {
        const e = m(SP(0.036, 8, 6), glow(0xf8fafc), sx * 0.048, 0.092, 0.101); e.scale.set(1.55, 0.78, 0.4); e.rotation.z = -sx * 0.4;
        m(torus(0.03, 0.008, 4, 10), s, sx * 0.048, 0.092, 0.099).scale.set(1.5, 0.8, 1);
      }
      m(BX(0.12, 0.012, 0.012), s, 0, 0.115, 0.104);                              /* brow line */
      const nodes = [[0, 0.30], [-0.045, 0.23], [0.045, 0.23]];
      for (const [x, y] of nodes) m(SP(0.02, 8, 6), glow(S), x, y, front + 0.004, spine);
      for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
        const [x1, y1] = nodes[a], [x2, y2] = nodes[b];
        const bar = m(BX(Math.hypot(x2 - x1, y2 - y1), 0.01, 0.008), glow(S), (x1 + x2) / 2, (y1 + y2) / 2, front + 0.004, spine);
        bar.rotation.z = Math.atan2(y2 - y1, x2 - x1);
      }
      for (const sx of [-1, 1]) m(BX(0.03, 0.34, 0.012), s, sx * 0.105, 0.16, front, spine);   /* side stripes */
      break;
    }
    case "stormcaller": {                    /* silver armour, royal-blue cape, circlet with fins, storm maul on the back */
      const silver = mat("#c9d1da"), steel = mat("#6b7280");
      m(torus(0.106, 0.011, 5, 16), mat(S), 0, 0.128, 0, Math.PI / 2, 0, 0);
      m(SP(0.017, 6, 5), glow(0x7dd3fc), 0, 0.128, 0.106);
      for (const sx of [-1, 1]) { const f = m(CO(0.03, 0.10, 4), silver, sx * 0.112, 0.16, 0); f.rotation.z = -sx * 0.8; }
      drape(0.30, 0.56, 0.86, mat(S, DS), 0.42, 0.12);
      for (const sx of [-1, 1]) {
        m(SP(0.088, 10, 8), silver, sx * (B ? B.shoulderX : 0.185), 0.395, 0, spine).scale.set(1, 0.7, 1.05);
        m(SP(0.02, 6, 5), mat("#fff"), sx * 0.13, 0.40, -0.075, spine);
      }
      for (const [x, y] of [[0, 0.30], [-0.062, 0.235], [0.062, 0.235]]) m(CY(0.03, 0.03, 0.012, 14), mat(S), x, y, front + 0.004, spine).rotation.x = Math.PI / 2;
      m(BX(0.31, 0.04, 0.03), steel, 0, 0.0, front - 0.01, spine);               /* belt */
      const g = new THREE.Group(); g.position.set(0.03, 0.17, -back - 0.07); g.rotation.z = -0.75; spine.add(g);
      m(CY(0.013, 0.013, 0.62, 6), mat("#4a3b2a"), 0, 0, 0, g);                   /* maul: haft */
      m(BX(0.17, 0.11, 0.11), steel, 0, 0.33, 0, g); m(BX(0.18, 0.02, 0.12), mat(S), 0, 0.33, 0, g);
      m(CY(0.016, 0.016, 0.04, 6), mat("#222"), 0, -0.30, 0, g);
      break;
    }
    case "despot": {                         /* hooded green cloak, steel faceplate with glowing eye slits, armoured shoulders */
      const hood = m(new THREE.SphereGeometry(0.136, 14, 10, 2.3, 4.7, 0, 2.15), p, 0, 0.072, -0.012); hood.scale.set(1.0, 1.06, 1.08);
      m(BX(0.168, 0.205, 0.028), mat(S), 0, 0.065, 0.118);                        /* faceplate */
      m(BX(0.03, 0.12, 0.02), mat("#838b96"), 0, 0.06, 0.138);                    /* nose ridge */
      for (const sx of [-1, 1]) m(BX(0.05, 0.014, 0.01), glow(0xff8a00), sx * 0.042, 0.092, 0.134).rotation.z = -sx * 0.18;
      m(BX(0.07, 0.012, 0.01), mat("#2b2f36"), 0, 0.012, 0.134);                  /* mouth slit */
      drape(0.34, 0.62, 0.96, mat(P, DS), 0.42, 0.14);
      m(CY(0.135, 0.17, 0.09, 12, true), lam(P, DS), 0, 0.42, 0, spine);          /* cloak collar */
      for (const sx of [-1, 1]) m(SP(0.098, 10, 8), mat(S), sx * (B ? B.shoulderX : 0.185), 0.385, 0, spine).scale.set(1.05, 0.72, 1.05);
      m(BX(0.27, 0.23, 0.022), mat(S), 0, 0.24, front + 0.004, spine);            /* chest plate */
      m(CY(0.035, 0.035, 0.012, 14), glow(0x22c55e), 0, 0.25, front + 0.016, spine).rotation.x = Math.PI / 2;
      m(BX(0.31, 0.045, 0.03), mat("#3b4452"), 0, 0.0, front - 0.01, spine);
      break;
    }
    case "trickster": {                      /* emerald + gold: crescent horns, circlet, green cape, chest straps */
      const gold = mat(S);
      m(CY(0.107, 0.107, 0.04, 14, true), lam(S, DS), 0, 0.12, 0);
      for (const sx of [-1, 1]) {                                                  /* curved horn built from tapering segments */
        const segs = 6, pts = [];
        for (let k = 0; k <= segs; k++) { const t = k / segs; pts.push([sx * (0.082 + 0.085 * (1 - Math.cos(t * 1.25))), 0.14 + 0.135 * Math.sin(t * 1.3)]); }
        for (let k = 0; k < segs; k++) {
          const [x1, y1] = pts[k], [x2, y2] = pts[k + 1], len = Math.hypot(x2 - x1, y2 - y1), t = k / segs;
          const seg = m(CY(0.011 * (1 - (k + 1) / (segs + 0.5)) + 0.003, 0.019 * (1 - t) + 0.006, len * 1.08, 6), gold, (x1 + x2) / 2, (y1 + y2) / 2, 0);
          seg.rotation.z = -Math.atan2(x2 - x1, y2 - y1);
        }
      }
      m(SP(0.016, 6, 5), glow(0x34d399), 0, 0.125, 0.106);
      drape(0.30, 0.52, 0.80, mat(P, DS), 0.42, 0.12); m(BX(0.52, 0.035, 0.01), gold, 0, -0.38, -back - 0.05, spine);
      for (const sx of [-1, 1]) { const st = m(BX(0.03, 0.40, 0.012), gold, sx * 0.06, 0.20, front + 0.004, spine); st.rotation.z = sx * 0.55; }
      m(CY(0.034, 0.034, 0.012, 14), gold, 0, 0.30, front + 0.008, spine).rotation.x = Math.PI / 2;
      m(BX(0.31, 0.04, 0.03), gold, 0, 0.0, front - 0.01, spine);
      break;
    }
    case "chromefist": {                     /* black tactical suit, goggles + mouth guard, strap harness, shoulder plate (metal arm is in arms) */
      m(BX(0.15, 0.062, 0.04), mat("#0a0c10"), 0, 0.012, 0.102);
      for (let i = -2; i <= 2; i++) m(BX(0.01, 0.034, 0.012), mat("#4b5563"), i * 0.025, 0.012, 0.124);
      m(BX(0.205, 0.034, 0.02), mat("#0a0c10"), 0, 0.092, 0.098);                  /* goggle band */
      for (const sx of [-1, 1]) { m(torus(0.03, 0.009, 4, 10), mat("#9aa3ad"), sx * 0.047, 0.092, 0.112); m(SP(0.028, 8, 6), glow(0x67e8f9), sx * 0.047, 0.092, 0.108).scale.set(1, 1, 0.35); }
      for (const sx of [-1, 1]) { const st = m(BX(0.03, 0.46, 0.012), mat("#0a0c10"), sx * 0.07, 0.19, front + 0.004, spine); st.rotation.z = sx * 0.5; }
      m(BX(0.05, 0.05, 0.02), mat("#9aa3ad"), 0, 0.27, front + 0.012, spine);
      m(BX(0.32, 0.05, 0.03), mat("#1f2937"), 0, 0.0, front - 0.01, spine);
      for (const sx of [-1, 1]) m(BX(0.07, 0.09, 0.05), mat("#1f2937"), sx * 0.15, -0.05, front - 0.02, spine);   /* pouches */
      break;
    }
    case "sentinel": {                       /* navy suit with white chevrons, cowl, hex shield on the back */
      const cowl = m(new THREE.SphereGeometry(0.13, 14, 10, 2.45, 4.4, 0, 1.95), p, 0, 0.07, -0.004); cowl.scale.set(1.0, 1.08, 1.06);
      m(torus(0.108, 0.01, 4, 14, Math.PI * 1.3), s, 0, 0.115, -0.005, Math.PI / 2, 0, 0.0).rotation.z = 0.0;
      for (const sx of [-1, 1]) { const f = m(BX(0.012, 0.075, 0.05), s, sx * 0.118, 0.09, -0.01); f.rotation.z = -sx * 0.15; }
      for (const y of [0.31, 0.245]) for (const sx of [-1, 1]) { const v = m(BX(0.105, 0.026, 0.012), s, sx * 0.047, y, front + 0.004, spine); v.rotation.z = sx * 0.5; }
      m(BX(0.32, 0.045, 0.03), mat("#f8fafc"), 0, 0.0, front - 0.01, spine);
      m(BX(0.30, 0.022, 0.012), s, 0, 0.385, front - 0.03, spine);                /* collar trim */
      const sh = new THREE.Group(); sh.position.set(0, 0.17, -back - 0.05); spine.add(sh);
      const disc = (r, c, z) => { const d = m(CY(r, r, 0.03, 6), c, 0, 0, z, sh); d.rotation.x = Math.PI / 2; d.rotation.y = Math.PI / 6; return d; };
      disc(0.215, mat(S), 0); disc(0.17, mat(P), -0.012); disc(0.12, mat(S), -0.02);
      const bolt = m(BX(0.03, 0.17, 0.012), mat("#dc2626"), 0, 0, -0.04, sh); bolt.rotation.z = 0.35;
      m(BX(0.03, 0.10, 0.012), mat("#dc2626"), 0.03, -0.09, -0.04, sh).rotation.z = 0.35;
      break;
    }
    case "aerowing": {                       /* orange goggles + a pair of articulated tech wings */
      m(BX(0.205, 0.042, 0.024), mat("#1f2937"), 0, 0.092, 0.099);
      for (const sx of [-1, 1]) m(SP(0.03, 8, 6), glow(0xfb923c), sx * 0.047, 0.092, 0.108).scale.set(1.15, 0.85, 0.35);
      m(BX(0.30, 0.07, 0.02), mat("#1f2937"), 0, 0.36, front - 0.02, spine);     /* chest harness */
      m(BX(0.05, 0.05, 0.012), mat(P), 0, 0.28, front + 0.004, spine);
      for (const sx of [-1, 1]) {
        const w = new THREE.Group(); w.position.set(sx * 0.075, 0.32, -back - 0.03); w.rotation.y = -sx * 0.5; spine.add(w);
        const n = 6;
        for (let i = 0; i < n; i++) {
          const a = 0.12 + i * 0.2, len = 0.30 + Math.sin(i * 0.5) * 0.06 + i * 0.032;
          const dir = new THREE.Vector3(Math.sin(a) * sx, Math.cos(a), 0);
          const f = new THREE.Group(); f.position.copy(dir.clone().multiplyScalar(len / 2)); f.rotation.z = -sx * a; w.add(f);
          m(BX(0.062, len, 0.012), s, 0, 0, 0, f);
          m(BX(0.062, 0.03, 0.014), mat(P), 0, len / 2 - 0.015, 0, f);              /* coloured feather tip */
        }
        m(SP(0.026, 8, 6), mat("#9ca3af"), 0, 0, 0, w);
      }
      break;
    }
    case "titan": {                          /* huge green brute: heavy brow + jaw, broad traps and pecs (body is scaled up by the costume) */
      m(BX(0.175, 0.038, 0.06), lam("#3d7d2e"), 0, 0.118, 0.086).rotation.x = 0.28;
      m(BX(0.13, 0.055, 0.07), M.skin, 0, 0.0, 0.07);
      for (const sx of [-1, 1]) m(SP(0.018, 6, 5), glow(0xffffff), sx * 0.045, 0.084, 0.104).scale.set(1.3, 0.8, 0.4);
      for (const sx of [-1, 1]) {
        m(SP(0.095, 10, 8), M.skin, sx * 0.165, 0.405, -0.015, spine).scale.set(1.15, 0.8, 1.05);                     /* traps */
        m(SP(0.078, 10, 8), M.skin, sx * 0.075, 0.275, front - 0.025, spine).scale.set(1.15, 0.85, 0.75);               /* pecs */
      }
      for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) m(SP(0.04, 8, 6), M.skin, sx * 0.04, 0.17 - i * 0.065, front - 0.015, spine).scale.set(1.1, 0.8, 0.6);
      for (let i = 0; i < 4; i++) m(BX(0.045, 0.1, 0.01), lam(S), -0.17 + i * 0.113, -0.05, front - 0.01, spine).rotation.z = 0.12;   /* ragged waistband */
      break;
    }
    case "shadowclaw": {                     /* full black cowl with cat ears + glowing slit eyes, neon-trimmed suit, claws on the gloves */
      const cowl = m(new THREE.SphereGeometry(0.114, 14, 10), p, 0, 0.072, 0.003); cowl.scale.set(1.0, 1.1, 1.07);
      for (const sx of [-1, 1]) {
        const ear = m(CO(0.04, 0.11, 4), p, sx * 0.072, 0.195, -0.012); ear.rotation.z = -sx * 0.28; ear.rotation.x = -0.12;
        const inner = m(CO(0.022, 0.07, 4), glow(S), sx * 0.074, 0.19, 0.002); inner.rotation.z = -sx * 0.28; inner.rotation.x = -0.12;
        const e = m(BX(0.05, 0.016, 0.012), glow(0xf8fafc), sx * 0.046, 0.086, 0.11); e.rotation.z = -sx * 0.3;
      }
      m(BX(0.045, 0.012, 0.012), mat("#1a2330"), 0, 0.03, 0.112);                  /* muzzle seam */
      for (const sx of [-1, 1]) { const l = m(BX(0.012, 0.36, 0.008), glow(S), sx * 0.075, 0.20, front + 0.004, spine); l.rotation.z = sx * 0.28; }
      m(BX(0.33, 0.014, 0.012), glow(S), 0, 0.0, front + 0.002, spine);
      m(BX(0.012, 0.12, 0.012), glow(S), 0, 0.33, front + 0.004, spine);
      for (const sx of [-1, 1]) m(BX(0.012, 0.5, 0.008), glow(S), sx * 0.075, -0.18, front - 0.04, hips);
      break;
    }
  }
}
/* Arm pieces for the hero suits (bracers, metal arm, fists, claws, launchers). The arms are built AFTER the
   head/spine props, so this is a second pass that attaches to rig.armL / rig.armR (+1 = the character's left). */
export function buildCostumeArms(cfg, M, rig, B) {
  const info = cfg._costume; if (!info || !rig || !rig.armL || !rig.armR) return;
  const { name, P, S } = info;
  const mat = (c, o) => lam(c, o), p = mat(P), s = mat(S);
  const m = (geo, mt, parent, x, y, z) => mk(geo, mt, parent, x, y, z);
  const SP = sphere, CY = cyl, CO = cone, BX = box;
  const bracer = (arm, c, y = -0.165, r = 0.058) => { m(CY(r, r * 0.92, 0.10, 10), c, arm.elbow, 0, y, 0); };
  for (const side of [1, -1]) {
    const arm = side > 0 ? rig.armL : rig.armR;
    switch (name) {
      case "skyswing": {
        bracer(arm, s, -0.16, 0.054);
        m(BX(0.05, 0.075, 0.045), mat("#0f172a"), arm.elbow, 0, -0.14, 0.05);
        m(SP(0.014, 6, 5), glow(S), arm.elbow, 0, -0.14, 0.076);
        break;
      }
      case "stormcaller": bracer(arm, mat("#e5e7eb")); m(torus(0.058, 0.008, 4, 12), s, arm.elbow, 0, -0.115, 0).rotation.x = Math.PI / 2; break;
      case "despot":      bracer(arm, s, -0.16, 0.062); m(SP(0.02, 6, 5), glow(0x22c55e), arm.elbow, 0, -0.16, 0.058); break;
      case "trickster":   bracer(arm, s); m(torus(0.056, 0.007, 4, 12), mat("#fff3b0"), arm.elbow, 0, -0.115, 0).rotation.x = Math.PI / 2; break;
      case "sentinel":    bracer(arm, s, -0.15, 0.06); m(BX(0.04, 0.06, 0.012), mat("#dc2626"), arm.elbow, 0, -0.15, 0.062); break;
      case "aerowing":    bracer(arm, mat("#1f2937")); m(SP(0.014, 6, 5), glow(0xfb923c), arm.elbow, 0, -0.165, 0.058); break;
      case "chromefist": {
        if (side > 0) {                                    /* the left arm is metal */
          const chrome = mat("#cfd6de"), dark = mat("#7b8591");
          m(CY(0.07, 0.062, 0.26, 10), chrome, arm.shoulder, 0, -0.135, 0);
          m(SP(0.095, 10, 8), chrome, arm.shoulder, 0.015, 0.02, 0).scale.set(1.05, 0.75, 1.05);
          for (const y of [-0.06, -0.16]) m(torus(0.07, 0.007, 4, 12), dark, arm.shoulder, 0, y, 0).rotation.x = Math.PI / 2;
          m(CY(0.06, 0.052, 0.25, 10), chrome, arm.elbow, 0, -0.125, 0);
          m(SP(0.062, 8, 6), dark, arm.elbow, 0, 0, 0);
          for (const y of [-0.07, -0.18]) m(torus(0.06, 0.007, 4, 12), dark, arm.elbow, 0, y, 0).rotation.x = Math.PI / 2;
          m(BX(0.075, 0.12, 0.055), chrome, arm.wrist, 0, -0.055, 0);
          for (let i = 0; i < 4; i++) m(BX(0.016, 0.05, 0.012), dark, arm.wrist, (i - 1.5) * 0.02, -0.12, 0.028);
        } else { bracer(arm, mat("#1f2937"), -0.165, 0.058); }
        break;
      }
      case "titan": {
        m(CY(0.092, 0.078, 0.30, 10), M.skin, arm.shoulder, 0, -0.135, 0);                  /* upper arm */
        m(SP(0.088, 10, 8), M.skin, arm.shoulder, 0, -0.075, 0.012).scale.set(1, 1.1, 1.05);   /* bicep bulge */
        m(CY(0.094, 0.066, 0.27, 10), M.skin, arm.elbow, 0, -0.125, 0);                     /* forearm (thick at the elbow) */
        m(SP(0.082, 10, 8), M.skin, arm.wrist, 0, -0.07, 0.005);                            /* fist */
        break;
      }
      case "shadowclaw": {
        m(CY(0.058, 0.052, 0.11, 10), mat("#0b0f14"), arm.elbow, 0, -0.165, 0);
        m(torus(0.057, 0.006, 4, 12), glow(S), arm.elbow, 0, -0.118, 0).rotation.x = Math.PI / 2;
        for (let i = -1; i <= 1; i++) {                    /* three claws, pointing forward from the knuckles */
          const c = m(CO(0.011, 0.17, 5), mat("#e2e8f0"), arm.wrist, i * 0.026, -0.10, 0.07);
          c.rotation.x = Math.PI / 2 + 0.12;
        }
        m(BX(0.08, 0.04, 0.05), mat("#0b0f14"), arm.wrist, 0, -0.095, 0.03);
        break;
      }
    }
  }
}
function ring2(m, spine, c, y) { mk(torus(0.09, 0.025, 5, 12), lam(c), spine, 0, y, 0, Math.PI / 2, 0, 0); }
