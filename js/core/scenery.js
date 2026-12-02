/* ================================================================
   scenery.js  —  makes the world feel enormous (nothing here is interactive)
   ================================================================
   Ground : the grass frame around the city (700 → 1800 m) becomes rolling hills with dirt patches and rocky slopes.
            terrainHeight(x,z) is the single height function; drive.js uses it for walker, cars, everything.
   Props  : forests (broadleaf, pine, palm), grass tufts, rocks and boulders, billboards, farm paddocks with fences,
            gates, huts, hay bales and cows, estate gates, an electricity pylon line, wind turbines.
   Everything is instanced / merged: roughly 40 draw calls. Counts scale with the quality tier.
   ================================================================ */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/* ── noise ── */
function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const LAND_EDGE = 1800;
export const CITY_EDGE = 700;

/* the one height function: flat inside the city, rolling hills outside, flat again at the coast */
export function terrainHeight(x, z) {
  const d = Math.max(Math.abs(x), Math.abs(z));
  if (d < 740) return 0;
  const t = sstep((d - 740) / 160);
  const coast = 1 - sstep((d - 1600) / 150);
  const amp = 8 + 20 * sstep((d - 850) / 700);
  const n = vnoise(x / 260 + 11.3, z / 260 + 4.7) * 0.65 + vnoise(x / 110 + 3.1, z / 110 + 8.9) * 0.25 + vnoise(x / 45 + 7, z / 45 + 2) * 0.10;
  const h = (n - 0.38) * amp * 1.5;
  return Math.max(-1.2, h) * t * coast;
}

/* ================================================================ */
export const Scenery = {
  S: null,
  _ground: [],

  /* grass frame as real terrain (replaces the four flat planes) */
  buildGround(scene, o) {
    o = o || {};
    const cell = o.low ? 25 : 20;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const cGrass = new THREE.Color(0x587e38), cDry = new THREE.Color(0x7d8a45), cDirt = new THREE.Color(0x7b6244), cRock = new THREE.Color(0x7a766c), cDeep = new THREE.Color(0x44692d);
    const col = new THREE.Color();
    const rect = (x0, x1, z0, z1) => {
      const nx = Math.round((x1 - x0) / cell), nz = Math.round((z1 - z0) / cell);
      const pos = new Float32Array((nx + 1) * (nz + 1) * 3), cols = new Float32Array((nx + 1) * (nz + 1) * 3);
      let k = 0;
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = x0 + i * cell, z = z0 + j * cell, h = terrainHeight(x, z);
        pos[k] = x; pos[k + 1] = h - 0.02; pos[k + 2] = z;
        const e = 8, sl = Math.hypot(terrainHeight(x + e, z) - terrainHeight(x - e, z), terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
        col.copy(cGrass).lerp(cDeep, clamp(vnoise(x / 130 + 9, z / 130) * 1.4 - 0.5, 0, 1)).lerp(cDry, clamp(vnoise(x / 70, z / 70 + 3) * 1.6 - 0.7, 0, 1) * 0.8);
        col.lerp(cDirt, sstep((vnoise(x / 38 + 50, z / 38 + 20) - 0.66) / 0.12) * 0.95);        /* rough earth patches */
        col.lerp(cDirt, sstep((sl - 0.12) / 0.14) * 0.7);
        col.lerp(cRock, sstep((sl - 0.3) / 0.15) * 0.8 + sstep((h - 11) / 5) * 0.5);
        const sh = 0.92 + 0.16 * hash(Math.round(x / cell), Math.round(z / cell));
        cols[k] = col.r * sh; cols[k + 1] = col.g * sh; cols[k + 2] = col.b * sh;
        k += 3;
      }
      const idx = new Uint32Array(nx * nz * 6); let q = 0;
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        if ((i + j) & 1) { idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
        else { idx[q++] = a; idx[q++] = c; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(cols, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeVertexNormals(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.renderOrder = -2; m.frustumCulled = true;
      scene.add(m); this._ground.push(m);
    };
    const E = LAND_EDGE, I = CITY_EDGE;
    rect(-E, -I, -E, E); rect(I, E, -E, E); rect(-I, I, -E, -I); rect(-I, I, I, E);
    this._groundMat = mat;
    return true;
  },

  buildProps(ctx) {
    this.disposeProps();
    const S = this.S = { ctx, scene: ctx.scene, objs: [], geos: [], mats: [], texs: [], turbines: [], t: 0 };
    const tierK = ctx.tier === "low" ? 0.5 : (ctx.potato ? 0.3 : 1);
    const R = rng(20260817);
    const aabbs = ctx.aabbs, roads = ctx.roads || [], comps = ctx.compounds || [], zones = (ctx.exclude || []).map((z) => ({ x: z.x, z: z.z, r: 70 }));

    /* spatial hash of colliders */
    const CELL = 60, grid = new Map();
    for (const b of aabbs) {
      const i0 = Math.floor((b.x - b.hx) / CELL), i1 = Math.floor((b.x + b.hx) / CELL), j0 = Math.floor((b.z - b.hz) / CELL), j1 = Math.floor((b.z + b.hz) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i + "," + j; (grid.get(k) || grid.set(k, []).get(k)).push(b); }
    }
    const segs = [];
    for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) {
      const a = r.pts[i], b = r.pts[i + 1], hw = (r.w || 20) / 2;
      segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], hw, x0: Math.min(a[0], b[0]) - hw - 40, x1: Math.max(a[0], b[0]) + hw + 40, z0: Math.min(a[1], b[1]) - hw - 40, z1: Math.max(a[1], b[1]) + hw + 40 });
    }
    const dSeg = (px, pz, s) => { const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1e-9; const t = clamp(((px - s.ax) * dx + (pz - s.az) * dz) / l2, 0, 1); return Math.hypot(px - (s.ax + dx * t), pz - (s.az + dz * t)); };
    /* is there free ground of radius r at (x,z)?  roadPad = extra margin from road edges */
    const free = (x, z, r, roadPad) => {
      const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const l = grid.get(i + "," + j); if (!l) continue;
        for (const b of l) { const dx = Math.max(Math.abs(x - b.x) - b.hx, 0), dz = Math.max(Math.abs(z - b.z) - b.hz, 0); if (dx * dx + dz * dz < r * r) return false; }
      }
      for (const s of segs) { if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue; if (dSeg(x, z, s) < s.hw + r * 0.5 + roadPad) return false; }
      for (const c of comps) if (Math.hypot(c.x - x, c.z - z) < r + 45) return false;
      for (const zn of zones) if (Math.hypot(zn.x - x, zn.z - z) < zn.r + r) return false;
      return true;
    };
    S.free = free;
    const randPoint = (dMin, dMax) => {
      if (dMax > 1150 && R() < 0.7) dMax = Math.max(dMin + 50, 1150);          /* most props where the player will actually see them */
      for (let k = 0; k < 20; k++) {
        const x = (R() * 2 - 1) * dMax, z = (R() * 2 - 1) * dMax, d = Math.max(Math.abs(x), Math.abs(z));
        if (d >= dMin && d <= dMax) return [x, z];
      }
      return [dMax, 0];
    };

    /* ---------- shared materials ---------- */
    const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true }); S.mats.push(vcMat);
    const flatVc = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); S.mats.push(flatVc);
    const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); S.mats.push(grassMat);

    /* ---------- vertex-coloured part helpers ---------- */
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
    const part = (list, geo, x, y, z, rx, ry, rz, sx, sy, sz, hex) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      _e.set(rx, ry, rz, "YXZ"); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); g.applyMatrix4(_m);
      _c.setHex(hex); const n = g.attributes.position.count, cs = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { cs[i * 3] = _c.r; cs[i * 3 + 1] = _c.g; cs[i * 3 + 2] = _c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(cs, 3));
      if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      list.push(g);
    };
    const merge = (list) => { const g = mergeGeometries(list, false); list.forEach((x) => x.dispose()); S.geos.push(g); return g; };
    const plane1 = new THREE.PlaneGeometry(1, 1), cyl5 = new THREE.CylinderGeometry(1, 1, 1, 5), box1 = new THREE.BoxGeometry(1, 1, 1), cyl6 = new THREE.CylinderGeometry(1, 1, 1, 6), cone7 = new THREE.ConeGeometry(1, 1, 7), ico0 = new THREE.IcosahedronGeometry(1, 0), ico1 = new THREE.IcosahedronGeometry(1, 1);

    /* instanced objects, chunked into 900 m cells so far chunks are culled */
    const instance = (geo, mat, items, name) => {
      const chunks = new Map();
      for (const it of items) { const k = Math.floor((it.x + 1800) / 900) + "," + Math.floor((it.z + 1800) / 900); (chunks.get(k) || chunks.set(k, []).get(k)).push(it); }
      for (const list of chunks.values()) {
        const im = new THREE.InstancedMesh(geo, mat, list.length); im.name = name;
        list.forEach((it, i) => {
          _e.set(it.rx || 0, it.ry || 0, it.rz || 0, "YXZ"); _q.setFromEuler(_e);
          _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.sx || it.s, it.sy || it.s, it.sz || it.s)); im.setMatrixAt(i, _m);
          if (it.c !== undefined) { _c.setHex(it.c); im.setColorAt(i, _c); }
        });
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere && im.computeBoundingSphere();
        scene_add(im);
      }
    };
    const scene_add = (o) => { S.scene.add(o); S.objs.push(o); };

    /* ---------- tree models ---------- */
    const mkBroad = () => { const L = [];
      part(L, cyl6, 0, 1.6, 0, 0, 0, 0, 0.28, 3.2, 0.28, 0x6b4a32);
      part(L, ico0, 0, 4.4, 0, 0, 0.3, 0, 2.4, 2.0, 2.4, 0x3f7a33); part(L, ico0, 1.4, 3.7, 0.5, 0, 1, 0, 1.7, 1.4, 1.7, 0x4d8c3a); part(L, ico0, -1.2, 3.9, -0.7, 0, 2, 0, 1.8, 1.5, 1.8, 0x36702e); 
      return merge(L); };
    const mkPine = () => { const L = [];
      part(L, cyl6, 0, 1.0, 0, 0, 0, 0, 0.25, 2.0, 0.25, 0x5a3f2a);
      part(L, cone7, 0, 3.0, 0, 0, 0, 0, 2.3, 3.0, 2.3, 0x24562f); part(L, cone7, 0, 5.0, 0, 0, 0.4, 0, 1.8, 2.8, 1.8, 0x2b6535); part(L, cone7, 0, 6.9, 0, 0, 0.8, 0, 1.2, 2.5, 1.2, 0x347541);
      return merge(L); };
    const mkPalm = () => { const L = [];
      for (let i = 0; i < 3; i++) part(L, cyl5, 0.12 * i * i * 0.45, 1.2 + i * 2.2, 0, 0, 0, -0.06 * i, 0.2 - i * 0.02, 2.4, 0.2 - i * 0.02, 0x8a6b45);
      const top = [0.12 * 4 * 0.45 + 0.05, 7.7, 0];
      for (let i = 0; i < 7; i++) { const a = i * TAU / 7; for (const f of [0, Math.PI]) part(L, plane1, top[0] + Math.cos(a) * 1.25, top[1] - 0.35, Math.sin(a) * 1.25, -Math.PI / 2 + 0.55 + f * 0.0, -a + Math.PI / 2, f, 0.7, 2.7, 1, 0x3c8a3a); }
      part(L, ico0, top[0], top[1] - 0.1, 0, 0, 0, 0, 0.35, 0.3, 0.35, 0x5a4a2a);
      return merge(L); };
    const geoBroad = mkBroad(), geoPine = mkPine(), geoPalm = mkPalm();

    /* ---------- trees ---------- */
    const nTrees = Math.round(2500 * tierK), broad = [], pine = [], palm = [];
    let tries = 0;
    while (broad.length + pine.length + palm.length < nTrees && tries++ < nTrees * 6) {
      const [x, z] = randPoint(520, 1700);
      const forest = vnoise(x / 170 + 2.2, z / 170 - 6.1);
      if (forest < 0.5 && R() > 0.05) continue;
      if (!free(x, z, 4, 3)) continue;
      const h = terrainHeight(x, z), d = Math.max(Math.abs(x), Math.abs(z)), s = 0.7 + R() * 0.9;
      const tint = [0xffffff, 0xe8f2d8, 0xd8e8c0, 0xf0ffe8][Math.floor(R() * 4)];
      const it = { x, y: h - 0.05, z, ry: R() * TAU, s, c: tint };
      if (d > 1420 && R() < 0.6) palm.push(it);
      else if (h > 6 || (forest > 0.7 && R() < 0.4)) pine.push(it);
      else broad.push(it);
    }

    /* ---------- grass tufts ---------- */
    {
      const L = [];
      const blade = (rot) => { const g = new THREE.BufferGeometry();
        const v = new Float32Array([-0.45, 0, 0, 0.45, 0, 0, 0.1, 1.0, 0, -0.45, 0, 0, 0.1, 1.0, 0, -0.15, 0.7, 0]); g.setAttribute("position", new THREE.BufferAttribute(v, 3));
        g.rotateY(rot); g.computeVertexNormals(); return g; };
      for (const r of [0, Math.PI / 3, 2 * Math.PI / 3]) {
        const g = blade(r), n = g.attributes.position.count, cs = new Float32Array(n * 3), p = g.attributes.position;
        for (let i = 0; i < n; i++) { const t = p.getY(i); const c = new THREE.Color(0x3b6b25).lerp(new THREE.Color(0x9ec45a), t); cs[i * 3] = c.r; cs[i * 3 + 1] = c.g; cs[i * 3 + 2] = c.b; }
        g.setAttribute("color", new THREE.BufferAttribute(cs, 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2)); L.push(g);
      }
      const geoGrass = merge(L), items = [], n = Math.round(5000 * tierK);
      let t2 = 0;
      while (items.length < n && t2++ < n * 3) {
        const [x, z] = randPoint(560, 1400);
        if (vnoise(x / 60 + 5, z / 60) < 0.3 && R() > 0.25) continue;
        if (!free(x, z, 1, 2)) continue;
        items.push({ x, y: terrainHeight(x, z) - 0.03, z, ry: R() * TAU, s: 0.9 + R() * 1.1, sy: 0.8 + R() * 1.3, c: [0xffffff, 0xf3e8b0, 0xd0e8a0][Math.floor(R() * 3)] });
      }
      instance(geoGrass, grassMat, items, "grass");
    }

    /* ---------- rocks & boulders ---------- */
    {
      const L = []; const g = ico1.clone(); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.5 * hash(Math.round(p.getX(i) * 40), Math.round(p.getY(i) * 40 + p.getZ(i) * 17)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); }
      g.computeVertexNormals();
      part(L, g, 0, 0.2, 0, 0, 0, 0, 1, 1, 1, 0x8d8a82);
      const geoRock = merge(L), items = [], n = Math.round(650 * tierK);
      let t3 = 0;
      while (items.length < n && t3++ < n * 4) {
        const [x, z] = randPoint(520, 1700);
        const h = terrainHeight(x, z), cl = vnoise(x / 90 + 40, z / 90 + 12);
        if (cl < 0.55 && h < 6 && R() > 0.12) continue;
        if (!free(x, z, 2.5, 2)) continue;
        const big = R() < 0.12, sz = big ? 2 + R() * 2.5 : 0.35 + R() * 1.0;
        items.push({ x, y: h + sz * 0.1, z, ry: R() * TAU, rx: (R() - 0.5) * 0.4, sx: sz * (0.8 + R() * 0.6), sy: sz * (0.6 + R() * 0.5), sz: sz * (0.8 + R() * 0.6), c: [0xffffff, 0xd8cfc0, 0xb8b0a4, 0xe8e0d0][Math.floor(R() * 4)] });
      }
      instance(geoRock, flatVc, items, "rocks");
    }

    /* ---------- billboards ---------- */
    const ads = [
      ["MAMA PUT KITCHEN", "Jollof \u00B7 Suya \u00B7 Pepper soup", "#c8321e", "#ffd23f"],
      ["DANFO EXPRESS", "Move with the city", "#f2b705", "#1a1a1a"],
      ["NETBOOST 5G", "Full bars everywhere", "#1c4fd8", "#ffffff"],
      ["GREEN VALLEY ESTATE", "Plots now selling", "#1f7a3a", "#f5f0d0"],
      ["CLINTON TECH", "Websites \u00B7 Apps \u00B7 Games", "#111827", "#6ee7b7"],
      ["JAMB PREP HUB", "Score 300+ this year", "#7c2d92", "#ffffff"],
      ["PAYEASY", "Send money in seconds", "#0f9d58", "#ffffff"],
      ["NAIJA FRESH WATER", "Pure \u00B7 Cold \u00B7 Cheap", "#0ea5e9", "#ffffff"],
    ];
    const adMats = ads.map((a) => {
      const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d");
      const gr = g.createLinearGradient(0, 0, 512, 256); gr.addColorStop(0, a[2]); gr.addColorStop(1, "#000000"); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
      g.fillStyle = a[3]; g.globalAlpha = 0.15; g.beginPath(); g.arc(430, 70, 120, 0, TAU); g.fill(); g.beginPath(); g.arc(60, 240, 90, 0, TAU); g.fill(); g.globalAlpha = 1;
      g.textAlign = "center"; g.fillStyle = a[3]; g.font = "bold 46px sans-serif"; g.fillText(a[0], 256, 120, 480);
      g.font = "26px sans-serif"; g.fillStyle = "#ffffff"; g.fillText(a[1], 256, 170, 470);
      g.strokeStyle = a[3]; g.lineWidth = 8; g.strokeRect(10, 10, 492, 236);
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4; S.texs.push(t);
      const m = new THREE.MeshBasicMaterial({ map: t }); S.mats.push(m); return m;
    });
    const steelM = new THREE.MeshLambertMaterial({ color: 0x59606a }); S.mats.push(steelM);
    const boardGeo = new THREE.PlaneGeometry(12, 6), backGeo = new THREE.BoxGeometry(12.4, 6.4, 0.3), postGeo = new THREE.CylinderGeometry(0.22, 0.28, 9, 8);
    S.geos.push(boardGeo, backGeo, postGeo);
    const placeBoard = (x, z, yaw, k) => {
      const g = new THREE.Group(), h = terrainHeight(x, z); g.position.set(x, h, z); g.rotation.y = yaw;
      const back = new THREE.Mesh(backGeo, steelM); back.position.set(0, 8, -0.2); g.add(back);
      const f = new THREE.Mesh(boardGeo, adMats[k % adMats.length]); f.position.set(0, 8, 0); g.add(f);
      for (const sx of [-3.8, 3.8]) { const p = new THREE.Mesh(postGeo, steelM); p.position.set(sx, 4.5, -0.35); g.add(p); }
      scene_add(g);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const sx of [-3.8, 3.8]) ctx.aabbs.push({ x: x + c * sx + s * (-0.35), z: z - s * sx + c * (-0.35), hx: 0.4, hz: 0.4, y1: 9, label: "scenery" });
    };
    /* a billboard-friendly spot: beside a road (far enough out) or standing in the open facing the city */
    {
      const spots = [];
      for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i], b = r.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 50) continue;
        const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, nx = -dz, nz = dx, off = (r.w || 20) / 2 + 11;
        for (let s = 25; s < L - 25; s += 55) {
          const px = a[0] + dx * s, pz = a[1] + dz * s;
          for (const side of [-1, 1]) {
            const x = px + nx * off * side, z = pz + nz * off * side, d = Math.max(Math.abs(x), Math.abs(z));
            if (d < 330 || d > 1650) continue;
            spots.push({ x, z, yaw: Math.atan2(-nx * side, -nz * side) });          /* board faces the road */
          }
        }
      }
      let placed = 0; const used = [];
      for (let k = spots.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [spots[k], spots[j]] = [spots[j], spots[k]]; }
      const want = Math.round(16 * Math.max(0.5, tierK));
      for (const sp of spots) {
        if (placed >= Math.min(10, want)) break;
        if (used.some((u) => Math.hypot(u.x - sp.x, u.z - sp.z) < 120)) continue;
        if (!free(sp.x, sp.z, 8, 0)) continue;
        placeBoard(sp.x, sp.z, sp.yaw, placed + 1); used.push(sp); placed++;
      }
      let t4 = 0;
      while (placed < want && t4++ < 400) {
        const [x, z] = randPoint(730, 1250);
        if (used.some((u) => Math.hypot(u.x - x, u.z - z) < 140) || !free(x, z, 9, 0)) continue;
        if (Math.abs(terrainHeight(x + 6, z) - terrainHeight(x - 6, z)) > 1.6) continue;
        placeBoard(x, z, Math.atan2(-x, -z) + (R() - 0.5) * 0.5, placed + 3); used.push({ x, z }); placed++;
      }
    }

    /* ---------- farm paddocks with fences, gates, huts, hay, cows ---------- */
    const fenceL = [], woodHex = 0x7a5a3a, darkWood = 0x4f3a26, zinc = 0xa9b2b8, hayHex = 0xd9b84a;
    const fencePost = (x, z, hgt) => { const h = terrainHeight(x, z); part(fenceL, box1, x, h + hgt / 2, z, 0, 0, 0, 0.18, hgt, 0.18, woodHex); return h; };
    const fenceRail = (x0, z0, x1, z1) => {
      const h0 = terrainHeight(x0, z0), h1 = terrainHeight(x1, z1), len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
      for (const yy of [0.55, 1.05]) part(fenceL, box1, (x0 + x1) / 2, (h0 + h1) / 2 + yy, (z0 + z1) / 2, -Math.atan2(h1 - h0, len), ang, 0, 0.07, 0.1, len, darkWood);
    };
    const buildGateLeaf = (x, y, z, ang, w) => {
      /* a gate leaf hinged at (x,z), swung by ang */
      const c = Math.cos(ang), s = Math.sin(ang);
      for (const yy of [0.35, 0.8, 1.25]) part(fenceL, box1, x + c * w / 2, y + yy, z + s * w / 2, 0, -ang, 0, w, 0.1, 0.08, zinc);
      for (let i = 0; i <= 4; i++) part(fenceL, box1, x + c * (w * i / 4), y + 0.8, z + s * (w * i / 4), 0, 0, 0, 0.08, 1.0, 0.08, zinc);
      part(fenceL, box1, x + c * w / 2, y + 0.8, z + s * w / 2, 0, -ang, Math.PI * 0.18, w * 1.05, 0.06, 0.06, zinc);
    };
    const buildingL = [];
    const farms = []; const nFarms = Math.round(7 * Math.max(0.5, tierK));
    let t5 = 0;
    while (farms.length < nFarms && t5++ < 600) {
      const [cx, cz] = randPoint(720, 1350);
      if (farms.some((f) => Math.hypot(f.x - cx, f.z - cz) < 160)) continue;
      let flat = true; for (const [ox, oz] of [[-38, -30], [38, -30], [-38, 30], [38, 30], [0, 0]]) if (Math.abs(terrainHeight(cx + ox, cz + oz) - terrainHeight(cx, cz)) > 1.4) flat = false;
      if (!flat || !free(cx, cz, 52, 6)) continue;
      farms.push({ x: cx, z: cz });
      const hw = 34, hd = 25, gate = 3.2, step = 4.2;
      const edge = (x0, z0, x1, z1, gap) => {      /* gap: [t0,t1] of the side left open for the gate */
        const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / step));
        let prev = null;
        for (let i = 0; i <= n; i++) {
          const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
          const inGap = gap && t > gap[0] + 1e-6 && t < gap[1] - 1e-6;
          if (!inGap) { fencePost(x, z, 1.3); if (prev) fenceRail(prev[0], prev[1], x, z); prev = [x, z]; } else prev = null;
        }
        /* colliders: solid except the gate gap */
        const horiz = Math.abs(z1 - z0) < 1e-6;
        const seg = (ta, tb) => { const xa = x0 + (x1 - x0) * ta, za = z0 + (z1 - z0) * ta, xb = x0 + (x1 - x0) * tb, zb = z0 + (z1 - z0) * tb;
          ctx.aabbs.push({ x: (xa + xb) / 2, z: (za + zb) / 2, hx: horiz ? Math.abs(xb - xa) / 2 : 0.22, hz: horiz ? 0.22 : Math.abs(zb - za) / 2, y1: 1.3, label: "scenery" }); };
        if (!gap) seg(0, 1); else { if (gap[0] > 0.01) seg(0, gap[0]); if (gap[1] < 0.99) seg(gap[1], 1); }
      };
      const gx = (gate / 2) / (hw * 2);
      edge(cx - hw, cz + hd, cx + hw, cz + hd, [0.5 - gx, 0.5 + gx]);        /* south side has the gate */
      edge(cx + hw, cz + hd, cx + hw, cz - hd); edge(cx + hw, cz - hd, cx - hw, cz - hd); edge(cx - hw, cz - hd, cx - hw, cz + hd);
      /* gate posts (taller) + one leaf open, one closed */
      const gy = terrainHeight(cx, cz + hd);
      for (const sx of [-gate / 2 - 0.15, gate / 2 + 0.15]) part(fenceL, box1, cx + sx, gy + 0.95, cz + hd, 0, 0, 0, 0.3, 1.9, 0.3, 0x5b4128);
      buildGateLeaf(cx - gate / 2, gy, cz + hd, 0, gate / 2 - 0.02);
      buildGateLeaf(cx + gate / 2, gy, cz + hd, -Math.PI * 0.62 + Math.PI, gate / 2 - 0.02);
      /* hut */
      const hx = cx - hw + 9, hz = cz - hd + 8, hy = terrainHeight(hx, hz);
      part(buildingL, box1, hx, hy + 1.3, hz, 0, 0, 0, 5.4, 2.6, 4.2, 0xcdbf9c);
      part(buildingL, box1, hx, hy + 2.9, hz, 0.0, 0, 0.0, 6.2, 0.18, 4.8, zinc);
      part(buildingL, box1, hx, hy + 3.2, hz, 0, 0, 0, 6.0, 0.18, 4.6, zinc);
      part(buildingL, box1, hx, hy + 1.0, hz + 2.11, 0, 0, 0, 1.0, 2.0, 0.08, 0x4a3320);
      part(buildingL, box1, hx + 1.8, hy + 1.5, hz + 2.11, 0, 0, 0, 0.9, 0.8, 0.08, 0x23323f);
      ctx.aabbs.push({ x: hx, z: hz, hx: 2.8, hz: 2.2, y1: 3.2, label: "scenery" });
      /* hay bales + trough */
      for (let i = 0; i < 6; i++) { const bx = cx + hw - 8 + (i % 3) * 1.9, bz = cz - hd + 4 + Math.floor(i / 3) * 1.9, by = terrainHeight(bx, bz); part(buildingL, cyl6, bx, by + 0.55, bz, 0, 0, Math.PI / 2, 0.55, 1.4, 0.55, hayHex); }
      part(buildingL, box1, cx + 6, terrainHeight(cx + 6, cz - 8) + 0.3, cz - 8, 0, 0.3, 0, 2.6, 0.5, 0.7, 0x6d7a82);
      /* cows */
      for (let i = 0; i < 5; i++) {
        const ox = cx + (R() - 0.5) * 36, oz = cz + (R() - 0.5) * 20, oy = terrainHeight(ox, oz), ry = R() * TAU, pat = R() < 0.5 ? 0xf1ece4 : 0x5a3a26, sp = R() < 0.5 ? 0x2a2a2a : 0xe6dccb;
        const c = Math.cos(ry), s = Math.sin(ry);
        part(buildingL, box1, ox, oy + 1.0, oz, 0, ry, 0, 0.7, 0.75, 1.5, pat);
        part(buildingL, box1, ox + s * 0.4, oy + 1.0, oz + c * 0.4, 0, ry, 0, 0.72, 0.55, 0.5, sp);
        part(buildingL, box1, ox + s * 0.9, oy + 1.25, oz + c * 0.9, 0, ry, 0, 0.36, 0.38, 0.5, pat);
        for (const [lx, lz] of [[-0.25, 0.55], [0.25, 0.55], [-0.25, -0.55], [0.25, -0.55]]) part(buildingL, box1, ox + c * lx + s * lz, oy + 0.35, oz - s * lx + c * lz, 0, ry, 0, 0.12, 0.7, 0.12, darkWood);
      }
      /* a couple of shade trees inside */
      for (const [tx, tz] of [[cx + 12, cz + 2], [cx - 14, cz + 6]]) broad.push({ x: tx, y: terrainHeight(tx, tz), z: tz, ry: R() * TAU, s: 1.1, c: 0xffffff });
    }
    /* estate gates beside roads */
    {
      const sites = [];
      for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i], b = r.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 80) continue;
        const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, nx = -dz, nz = dx, off = (r.w || 20) / 2 + 16;
        for (let s = 40; s < L - 40; s += 90) for (const side of [-1, 1]) {
          const x = a[0] + dx * s + nx * off * side, z = a[1] + dz * s + nz * off * side, d = Math.max(Math.abs(x), Math.abs(z));
          if (d > 380 && d < 1500) sites.push({ x, z, yaw: Math.atan2(-nx * side, -nz * side) });
        }
      }
      for (let k = sites.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [sites[k], sites[j]] = [sites[j], sites[k]]; }
      let n = 0; const used = [];
      for (const st of sites) {
        if (n >= 3) break;
        if (used.some((u) => Math.hypot(u.x - st.x, u.z - st.z) < 200) || !free(st.x, st.z, 14, 0)) continue;
        used.push(st); n++;
        const c = Math.cos(st.yaw), s = Math.sin(st.yaw), y0 = terrainHeight(st.x, st.z);
        const P = (lx, ly, lz, w, h, d, hex) => part(buildingL, box1, st.x + c * lx + s * lz, y0 + ly, st.z - s * lx + c * lz, 0, st.yaw, 0, w, h, d, hex);
        for (const sx of [-5, 5]) { P(sx, 2.6, 0, 1.4, 5.2, 1.4, 0xb9b09c); P(sx, 5.4, 0, 1.8, 0.4, 1.8, 0x8d8573); }
        P(0, 5.2, 0, 10.6, 0.8, 1.0, 0xb9b09c);
        for (let i = -4; i <= 4; i++) P(i * 0.5 + (i < 0 ? -2.6 : 2.6), 1.7, 0.1, 0.08, 3.4, 0.08, 0x23272b);       /* open iron gate leaves, folded back */
        P(-7.2, 0.9, 0, 4.4, 1.8, 0.5, 0xb9b09c); P(7.2, 0.9, 0, 4.4, 1.8, 0.5, 0xb9b09c);
        for (const sg of [-1, 1]) { const px = st.x + c * sg * 7.2, pz = st.z - s * sg * 7.2; ctx.aabbs.push({ x: px, z: pz, hx: Math.abs(c) * 2.2 + Math.abs(s) * 0.4, hz: Math.abs(s) * 2.2 + Math.abs(c) * 0.4, y1: 2, label: "scenery" });
          const qx = st.x + c * sg * 5, qz = st.z - s * sg * 5; ctx.aabbs.push({ x: qx, z: qz, hx: 0.8, hz: 0.8, y1: 5.6, label: "scenery" }); }
        const t = document.createElement("canvas"); t.width = 512; t.height = 96; const g = t.getContext("2d");
        g.fillStyle = "#143d22"; g.fillRect(0, 0, 512, 96); g.strokeStyle = "#d7c27a"; g.lineWidth = 5; g.strokeRect(6, 6, 500, 84);
        g.fillStyle = "#f3e6b0"; g.font = "bold 40px serif"; g.textAlign = "center"; g.fillText(["GREEN VALLEY ESTATE", "SUNRISE GARDENS", "ROYAL HEIGHTS"][n - 1], 256, 62, 470);
        const tex = new THREE.CanvasTexture(t); S.texs.push(tex);
        const sm = new THREE.MeshBasicMaterial({ map: tex }); S.mats.push(sm);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7), sm); S.geos.push(sign.geometry);
        sign.position.set(st.x + s * 0.55, y0 + 5.2, st.z + c * 0.55); sign.rotation.y = st.yaw; scene_add(sign);
      }
    }
    instance(geoBroad, vcMat, broad, "trees-broad"); instance(geoPine, vcMat, pine, "trees-pine"); instance(geoPalm, vcMat, palm, "trees-palm");
    if (fenceL.length) { const g = merge(fenceL); const m = new THREE.Mesh(g, vcMat); m.frustumCulled = false; scene_add(m); }
    if (buildingL.length) { const g = merge(buildingL); const m = new THREE.Mesh(g, vcMat); m.frustumCulled = false; scene_add(m); }

    /* ---------- pylon line ---------- */
    {
      const L = [], wires = [], PZ = -1080, pl = [];
      const ang4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const strutPart = (a, b, r, hex) => { const dv = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = dv.length(); if (len < 1e-4) return; dv.multiplyScalar(1 / len);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv), e = new THREE.Euler().setFromQuaternion(q, "YXZ");
        part(L, box1, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e.x, e.y, e.z, r * 2, len, r * 2, hex); };
      const step = 140;
      for (let x = -1500; x <= 1500; x += step) {
        const z = PZ + Math.sin(x / 400) * 30, y0 = terrainHeight(x, z);
        if (Math.abs(x) < 10) continue;
        const half = (y) => 3.0 - 2.0 * (y / 36);
        for (let y = 0; y < 36; y += 6) {
          const y2 = y + 6;
          for (let i = 0; i < 4; i++) { const [ax, az] = ang4[i], [bx, bz] = ang4[(i + 1) % 4];
            strutPart([x + ax * half(y), y0 + y, z + az * half(y)], [x + ax * half(y2), y0 + y2, z + az * half(y2)], 0.1, 0x9aa3ab);
            strutPart([x + ax * half(y2), y0 + y2, z + az * half(y2)], [x + bx * half(y2), y0 + y2, z + bz * half(y2)], 0.05, 0x9aa3ab);
            strutPart([x + ax * half(y), y0 + y, z + az * half(y)], [x + bx * half(y2), y0 + y2, z + bz * half(y2)], 0.05, 0x9aa3ab); }
        }
        for (const [ay, aw] of [[30, 6.5], [34, 5]]) strutPart([x - aw, y0 + ay, z], [x + aw, y0 + ay, z], 0.1, 0x9aa3ab);
        pl.push({ x, z, y0, arms: [[x - 6.5, y0 + 30, z], [x + 6.5, y0 + 30, z], [x - 5, y0 + 34, z], [x + 5, y0 + 34, z]] });
        if (R() < 0.0) ctx.aabbs.push({ x, z, hx: 3, hz: 3, y1: 36, label: "scenery" });
        ctx.aabbs.push({ x, z, hx: 2.6, hz: 2.6, y1: 36, label: "scenery" });
      }
      const wv = (a, b) => { const n = 8; let p = a; for (let i = 1; i <= n; i++) { const t = i / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * 3.2, a[2] + (b[2] - a[2]) * t]; wires.push(p[0], p[1], p[2], q[0], q[1], q[2]); p = q; } };
      for (let i = 0; i + 1 < pl.length; i++) { if (Math.abs(pl[i + 1].x - pl[i].x) > step * 1.2) continue; for (let k = 0; k < 4; k++) wv(pl[i].arms[k], pl[i + 1].arms[k]); }
      const g = merge(L); const m = new THREE.Mesh(g, vcMat); m.frustumCulled = false; scene_add(m);
      const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(wires), 3)); S.geos.push(lg);
      const lm = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x20242a })); S.mats.push(lm.material); lm.frustumCulled = false; scene_add(lm);
    }

    /* ---------- wind turbines on the high ground ---------- */
    {
      const nT = Math.round(7 * Math.max(0.5, tierK)), TL = [];
      part(TL, cone7, 0, 20, 0, 0, 0, 0, 1.5, 40, 1.5, 0xe9edf0); part(TL, box1, 0, 40.5, 0.6, 0, 0, 0, 1.8, 1.8, 4.2, 0xdfe4e8);
      const turbG = merge(TL);
      /* blades are built around the hub: each rotated by 120 degrees */
      const bladeL = [];
      for (let i = 0; i < 3; i++) { const a = i * TAU / 3; part(bladeL, box1, -Math.sin(a) * 11, Math.cos(a) * 11, 0, 0, 0, a, 0.5, 22, 0.12, 0xf6f8fa); }
      part(bladeL, ico0, 0, 0, 0, 0, 0, 0, 0.9, 0.9, 1.1, 0xe3e7ea);
      const bladeG = merge(bladeL);
      let n = 0, t6 = 0; const used = [];
      while (n < nT && t6++ < 500) {
        const [x, z] = randPoint(900, 1550), h = terrainHeight(x, z);
        if (h < 5 || used.some((u) => Math.hypot(u.x - x, u.z - z) < 150) || !free(x, z, 6, 0)) continue;
        used.push({ x, z }); n++;
        const yaw = R() * TAU, grp = new THREE.Group(); grp.position.set(x, h - 0.1, z); grp.rotation.y = yaw;
        const tw = new THREE.Mesh(turbG, vcMat); grp.add(tw);
        const rotor = new THREE.Mesh(bladeG, vcMat); rotor.position.set(0, 40.5, 3.0); grp.add(rotor);
        scene_add(grp); S.turbines.push({ rotor, sp: 0.5 + R() * 0.7, ph: R() * TAU });
        ctx.aabbs.push({ x, z, hx: 1.8, hz: 1.8, y1: 40, label: "scenery" });
      }
    }
    S.farms = farms; S.boards = [];
    console.log("[scenery] trees", broad.length + pine.length + palm.length, "farms", farms.length, "turbines", S.turbines.length, "draw objects", S.objs.length);
    return true;
  },

  update(dt) {
    const S = this.S; if (!S || !S.turbines.length) return;
    S.t += dt;
    for (const t of S.turbines) t.rotor.rotation.z = t.ph + S.t * t.sp;
  },

  disposeProps() {
    const S = this.S; if (!S) return;
    for (const o of S.objs) { try { if (o.parent) o.parent.remove(o); if (o.dispose) o.dispose(); } catch (e) {} }
    S.geos.forEach((g) => { try { g.dispose(); } catch (e) {} });
    S.mats.forEach((m) => { try { m.dispose(); } catch (e) {} });
    S.texs.forEach((t) => { try { t.dispose(); } catch (e) {} });
    this.S = null;
  },

  dispose() {
    this.disposeProps();
    for (const m of this._ground) { try { if (m.parent) m.parent.remove(m); m.geometry.dispose(); } catch (e) {} }
    this._ground = [];
    try { if (this._groundMat) this._groundMat.dispose(); } catch (e) {}
    this._groundMat = null;
  },
};
