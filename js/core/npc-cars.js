/* ════════════════════════════════════════════════════════════════
   npc-cars.js — path-following AI traffic.

   Fixes in this version:
   • Only real models from /vehicles (via vehicles/traffic.js), nose-first.
   • _aabbs guard: never spawn and never advance into a building.
   • Cars drive on the REAL road network (opts.roads from phworld.js), keep
     right, and pick a road at each junction — no hardcoded loops.
   • Player-car-vs-NPC-car collisions now raise the crime alert.

   Exports: NPC_Cars
   ════════════════════════════════════════════════════════════════ */

import { buildTrafficCar } from "../vehicles/traffic.js";
import * as THREE from "three";
import { addCarLights } from "./car-lights.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* mergeGeometries() throws if some geometries are indexed and others are not,
   or if their attribute sets differ. Normalise first. */
function safeMerge(geos) {
  const anyIdx = geos.some(g => g.index), allIdx = geos.every(g => g.index);
  const list = (anyIdx && !allIdx) ? geos.map(g => g.index ? g.toNonIndexed() : g) : geos;
  const keep = ["position", "normal", "uv"];
  list.forEach(g => { for (const n of Object.keys(g.attributes)) if (!keep.includes(n)) g.deleteAttribute(n); });
  list.forEach(g => { if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (!g.attributes.normal) g.computeVertexNormals(); });
  return mergeGeometries(list, false);
}
import { disposeObject3D } from "./disposer.js";
import { Blood } from "./blood.js";
import { CrashFX } from "./crash-fx.js";
import { CarDent } from "./car-dent.js";

const _rnd = (a, b) => a + Math.random() * (b - a);
const _clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const CAR_TYPES = [
  { model: "taxi",       mass: 1200 },
  { model: "scrappy",    mass: 800  },
  { model: "mercedes",   mass: 2000 },
  { model: "bmw",        mass: 1800 },
  { model: "gwagon",     mass: 2500 },
  { model: "rangerover", mass: 2500 },
  { model: "cybertruck", mass: 3000 },
  { model: "hilux",      mass: 2200 },
];

const CAR_COLORS = [
  "#1b1f24", "#f2f4f7", "#d8c8a8", "#c0392b", "#1f3a93",
  "#1e8449", "#d4a017", "#37474f", "#c4c9d2", "#b9c3cd",
  "#f2c31a", "#6a6e74",
];

/* Orientation is handled inside vehicles/traffic.js: every car it returns
   has its nose on local +Z, so heading = atan2(dirX, dirZ) with no
   per-model correction. */

const CAR_RADIUS = 2.9;
const CAR_HALF_W = 1.05, CAR_HALF_L = 2.6;      /* real footprint of an NPC car (used for hit tests) */

/* distance outside a car's rectangle (0 = touching / inside). yaw: car forward = (sin, cos). */
function outsideBox(cx, cz, yaw, hw, hl, px, pz) {
  const dx = px - cx, dz = pz - cz, s = Math.sin(yaw), c = Math.cos(yaw);
  const lx = Math.abs(dx * c - dz * s) - hw, lz = Math.abs(dx * s + dz * c) - hl;
  return Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
}
/* two car rectangles overlapping (separating-axis test) */
function boxesOverlap(ax, az, ay, ahw, ahl, bx, bz, by, bhw, bhl) {
  const axes = [[Math.cos(ay), -Math.sin(ay)], [Math.sin(ay), Math.cos(ay)], [Math.cos(by), -Math.sin(by)], [Math.sin(by), Math.cos(by)]];
  const dx = bx - ax, dz = bz - az;
  for (const [ux, uz] of axes) {
    const ra = ahw * Math.abs(ux * Math.cos(ay) - uz * Math.sin(ay)) + ahl * Math.abs(ux * Math.sin(ay) + uz * Math.cos(ay));
    const rb = bhw * Math.abs(ux * Math.cos(by) - uz * Math.sin(by)) + bhl * Math.abs(ux * Math.sin(by) + uz * Math.cos(by));
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
  }
  return true;
}

/* ── road graph ────────────────────────────────────────────────────
   Built from the REAL road centre-lines that phworld.js draws (passed in
   as opts.roads), so cars can only ever drive where there is asphalt.
   Each road is an edge between two junction nodes; at a junction a car
   picks one of the other roads that meets there. Cars keep to the RIGHT
   lane of whichever road they are on (Nigerian right-hand traffic). */
let _edges = [];
let _nodes = new Map();

function nodeKey(p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }

function buildGraph(roads) {
  _edges = []; _nodes = new Map();
  for (const r of (roads || [])) {
    const pts = r.pts;
    if (!pts || pts.length < 2) continue;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const len = cum[cum.length - 1];
    if (len < 8) continue;
    const e = { pts, cum, len, w: r.w || 9, ka: nodeKey(pts[0]), kb: nodeKey(pts[pts.length - 1]) };
    e.id = _edges.length;
    _edges.push(e);
    for (const [k, end] of [[e.ka, 0], [e.kb, 1]]) {
      if (!_nodes.has(k)) _nodes.set(k, []);
      _nodes.get(k).push({ edge: e, end });
    }
  }
}

/* centre-line point + unit tangent at distance s (0..len) along edge.pts order */
const _pt = { x: 0, z: 0, tx: 0, tz: 1 };
function edgePoint(e, s) {
  if (s < 0) s = 0; else if (s > e.len) s = e.len;
  const cum = e.cum;
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const a = e.pts[lo], b = e.pts[hi];
  const sl = cum[hi] - cum[lo] || 1;
  const f = (s - cum[lo]) / sl;
  _pt.x = a[0] + (b[0] - a[0]) * f;
  _pt.z = a[1] + (b[1] - a[1]) * f;
  const dx = b[0] - a[0], dz = b[1] - a[1], dl = Math.hypot(dx, dz) || 1;
  _pt.tx = dx / dl; _pt.tz = dz / dl;
  return _pt;
}

/* world position + heading of a car on its edge, in its own right-hand lane.
   car.s is distance travelled from the car's start end of the edge. */
const _out = { x: 0, z: 0, tx: 0, tz: 1 };
function carPose(car, lat) {
  const e = car.edge;
  const s = car.fwd ? car.s : e.len - car.s;
  const p = edgePoint(e, s);
  const sg = car.fwd ? 1 : -1;
  /* heading = direction between two points a few metres either side, not the raw segment tangent: kinks at road
     vertices (and the sideways lane offset that hangs off them) become gentle bends instead of jolts */
  const px_ = p.x, pz_ = p.z; let stx = p.tx, stz = p.tz;
  const aS = Math.max(0, s - 3), bS = Math.min(e.len, s + 3);
  if (bS - aS > 1.5) {
    const a = edgePoint(e, aS), ax = a.x, az = a.z, b = edgePoint(e, bS);
    const dx = b.x - ax, dz = b.z - az, dl = Math.hypot(dx, dz);
    if (dl > 0.5) { stx = dx / dl; stz = dz / dl; }
  }
  _out.x = px_; _out.z = pz_;
  const tx = stx * sg, tz = stz * sg;            /* direction of travel */
  /* right-hand side of travel direction (three.js, +Z nose, +Y up) = (-tz, tx) */
  _out.x = px_ - tz * lat;
  _out.z = pz_ + tx * lat;
  _out.tx = tx; _out.tz = tz;
  return _out;
}

function laneOffsetFor(edge, bias) { return Math.min(edge.w * 0.28, 5.8) + bias; }

/* pick (but do not take yet) the road a car continues onto at the end of its current one */
function pickNext(car) {
  const key = car.fwd ? car.edge.kb : car.edge.ka;
  const opts = (_nodes.get(key) || []).filter(o => o.edge !== car.edge);
  if (!opts.length) return { edge: car.edge, fwd: !car.fwd };          /* dead end -> turn around */
  const cur = carPose({ edge: car.edge, fwd: car.fwd, s: car.edge.len }, 0);
  const ctx = cur.tx, ctz = cur.tz;
  let total = 0;
  const weighted = opts.map(o => {
    const pa = o.edge.pts[o.end === 0 ? 0 : o.edge.pts.length - 1];
    const pb = o.edge.pts[o.end === 0 ? 1 : o.edge.pts.length - 2];
    let dx = pb[0] - pa[0], dz = pb[1] - pa[1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const dot = dx * ctx + dz * ctz;
    const w = dot < -0.8 ? 0.15 : 0.6 + Math.max(0, dot) * 1.4;   /* U-turns rare */
    total += w;
    return { o, w };
  });
  let r = Math.random() * total, pick = weighted[0];
  for (const w of weighted) { r -= w.w; if (r <= 0) { pick = w; break; } }
  return { edge: pick.o.edge, fwd: pick.o.end === 0 };
}
/* cos of the angle between the way the car points at the end of its road and the way the next road starts */
function turnCos(car, nx) {
  const c = carPose({ edge: car.edge, fwd: car.fwd, s: car.edge.len }, 0), ctx = c.tx, ctz = c.tz;
  const q = carPose({ edge: nx.edge, fwd: nx.fwd, s: 0 }, 0);
  return nx.edge === car.edge ? -1 : ctx * q.tx + ctz * q.tz;
}
/* a safe cornering speed for a turn of this sharpness */
function turnSpeed(cos) { return cos < -0.5 ? 3.2 : cos < 0.3 ? 4.2 : cos < 0.8 ? 6 : cos < 0.985 ? 9 : 99; }

/* a smooth curve (cubic Bezier) from where the car is now into its lane on the new road, so the car steers round
   the corner with its nose along the curve instead of sliding sideways towards the new lane */
function startTurn(car, f, lane) {
  const entryS = Math.min(car.edge.len * 0.45, 5);
  const q = carPose({ edge: car.edge, fwd: car.fwd, s: entryS }, lane);
  const qx = q.x, qz = q.z, qtx = q.tx, qtz = q.tz;
  const cos = f.tx * qtx + f.tz * qtz, dist = Math.hypot(qx - f.x, qz - f.z);
  if (cos > 0.985 && dist < 2.5) return;                              /* effectively straight on: ordinary lane easing */
  const k = Math.max(3, dist * (cos < -0.5 ? 0.9 : 0.55));
  const P = [[f.x, f.z], [f.x + f.tx * k, f.z + f.tz * k], [qx - qtx * k, qz - qtz * k], [qx, qz]];
  const N = 16, tab = [0]; let lx = P[0][0], lz = P[0][1];
  for (let i = 1; i <= N; i++) { const t = i / N, u = 1 - t, x = u*u*u*P[0][0] + 3*u*u*t*P[1][0] + 3*u*t*t*P[2][0] + t*t*t*P[3][0], z = u*u*u*P[0][1] + 3*u*u*t*P[1][1] + 3*u*t*t*P[2][1] + t*t*t*P[3][1]; tab.push(tab[i - 1] + Math.hypot(x - lx, z - lz)); lx = x; lz = z; }
  car.turn = { P, tab, N, len: tab[N], d: 0, entryS, lane };
  car.turnV = turnSpeed(cos);
}
function turnPose(T) {
  const tab = T.tab, N = T.N; let i = 1;
  while (i < N && tab[i] < T.d) i++;
  const seg = (tab[i] - tab[i - 1]) || 1, t = Math.min(1, (i - 1 + (T.d - tab[i - 1]) / seg) / N), u = 1 - t, P = T.P;
  _out.x = u*u*u*P[0][0] + 3*u*u*t*P[1][0] + 3*u*t*t*P[2][0] + t*t*t*P[3][0];
  _out.z = u*u*u*P[0][1] + 3*u*u*t*P[1][1] + 3*u*t*t*P[2][1] + t*t*t*P[3][1];
  let dx = 3*u*u*(P[1][0]-P[0][0]) + 6*u*t*(P[2][0]-P[1][0]) + 3*t*t*(P[3][0]-P[2][0]);
  let dz = 3*u*u*(P[1][1]-P[0][1]) + 6*u*t*(P[2][1]-P[1][1]) + 3*t*t*(P[3][1]-P[2][1]);
  const dl = Math.hypot(dx, dz) || 1; _out.tx = dx / dl; _out.tz = dz / dl;
  return _out;
}
function chooseNext(car) {
  const c = carPose(car, car.lane), f = { x: c.x, z: c.z, tx: c.tx, tz: c.tz };    /* where the car is, at the end of the old road */
  const nx = car.next || pickNext(car); car.next = null;
  car.edge = nx.edge; car.fwd = nx.fwd; car.s = 0;
  startTurn(car, f, laneOffsetFor(car.edge, car.laneBias));
}

function buildCarMesh(model, body, rim) {
  return buildTrafficCar(model, body, rim);   /* real models from /vehicles */
}

/* stipple (dither) fade: the fragment is dropped where a screen pattern is above uFade, so a car can fade in and out
   without touching opacity / transparency (which the glass, lights and dents already use). One uniform per car. */
function patchFade(m, U) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFade = U;
    sh.fragmentShader = "uniform float uFade;\n" + sh.fragmentShader.replace("void main() {",
      "void main() {\n  if (uFade < 0.999) { float _d = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (_d > uFade) discard; }\n");
  };
  m.customProgramCacheKey = () => "npcfade";
  m.needsUpdate = true;
}
const STREAM_FAR = 330, STREAM_NEAR_MIN = 110, STREAM_NEAR_MAX = 230, STREAM_FADE = 1.1;

/* ── module state ─────────────────────────────────────────────── */
let _scene = null;
let _aabbs = [];
let _getPlayerState = () => null;
let _hitPlayer = () => false;
let _hitPlayerCar = () => {};
let _toast = () => {};

export const NPC_Cars = {
  list: [],

  spawn(scene, opts) {
    opts = opts || {};
    _scene = scene;
    _aabbs = opts.aabbs || [];
    _getPlayerState = opts.getPlayerState || (() => null);
    _hitPlayer      = opts.hitPlayer      || (() => false);
    _hitPlayerCar   = opts.hitPlayerCar   || (() => {});
    _toast          = opts.toast          || ((m) => { try { window.__ph3d_phone && window.__ph3d_phone._toast(m); } catch (e) {} });

    buildGraph(opts.roads);
    if (!_edges.length) {
      console.warn("[npc-cars] no road data supplied — no AI cars spawned");
      return;
    }

    /* Every AI car is a full vehicle model built from scratch, so 36 of them at once is a big part of the
       walk/drive loading freeze. Build a few now and the rest in the background. */
    const count = opts.count || 18;
    const maxTries = count * 8;
    let spawned = 0, tries = 0;
    const batch = (n) => {
      let made = 0;
      while (made < n && spawned < count && tries < maxTries) {
        tries++;
        if (this._spawnOne()) { spawned++; made++; }
      }
    };
    const report = () => console.log(
      "%c[npc-cars]",
      "background:#ff9d5c;color:#2a1400;font-weight:bold;padding:2px 6px;border-radius:4px",
      spawned + " AI cars on " + _edges.length + " roads"
    );
    batch(Math.min(count, 6));
    if (spawned >= count || tries >= maxTries) { report(); return; }
    const token = this._spawnToken = {};
    const pump = () => {
      if (this._spawnToken !== token || _scene !== scene) return;   /* scene was left */
      batch(2);
      if (spawned < count && tries < maxTries) setTimeout(pump, 120); else report();
    };
    setTimeout(pump, 400);
  },

  /* weighted random edge: longer roads get more cars */
  _randomEdge() {
    let total = 0;
    for (const e of _edges) total += e.len;
    let r = Math.random() * total;
    for (const e of _edges) { r -= e.len; if (r <= 0) return e; }
    return _edges[_edges.length - 1];
  },

  /* place a car on a random road at a spot that is clear of buildings
     and other cars. Returns { edge, fwd, s } or null. */
  _findSlot(minGap, nearPlayer, dMin, dMax) {
    /* near the player: only roads that pass within range of them (the city is large, random roads are mostly too far) */
    let pool = null;
    if (nearPlayer) {
      pool = [];
      const reach = (dMax || 220) + 10;
      for (const e of _edges) {
        const m = carPose({ edge: e, fwd: true, s: e.len / 2 }, 0);
        if (Math.hypot(m.x - nearPlayer.x, m.z - nearPlayer.z) < reach + e.len / 2) pool.push(e);
      }
      if (!pool.length) pool = null;
    }
    for (let attempt = 0; attempt < (nearPlayer ? 70 : 12); attempt++) {
      const edge = pool ? pool[Math.floor(Math.random() * pool.length)] : this._randomEdge();
      const fwd = Math.random() < 0.5;
      const s = 6 + Math.random() * Math.max(1, edge.len - 12);
      const bias = (Math.random() - 0.5) * 2.0;  /* spread across wider carriageway */
      const car = { edge, fwd, s };
      const p = carPose(car, laneOffsetFor(edge, bias));
      if (this._insideAABB(p.x, p.z, _aabbs, 2.0)) continue;
      let ok = true;
      for (const o of this.list) {
        const dx = o.mesh.position.x - p.x, dz = o.mesh.position.z - p.z;
        if (dx * dx + dz * dz < minGap * minGap) { ok = false; break; }
      }
      if (!ok) continue;
      if (nearPlayer) {
        const d = Math.hypot(p.x - nearPlayer.x, p.z - nearPlayer.z);
        if (d < (dMin || 100) || d > (dMax || 220)) continue;
      }
      return { edge, fwd, s, bias };
    }
    return null;
  },

  _spawnOne() {
    const type  = CAR_TYPES[Math.floor(Math.random() * CAR_TYPES.length)];
    const color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];

    const _pl = _getPlayerState();
    const _hasPl = _pl && isFinite(_pl.x) && isFinite(_pl.z);
    const slot = (_hasPl && this._findSlot(22, _pl, 25, 280)) || this._findSlot(22, null);
    if (!slot) return false;
    const fadeU = { value: 1 };

    let mesh;
    try { mesh = buildCarMesh(type.model, color, "#8d9298"); }
    catch (e) { console.warn("[npc-cars] build failed:", type.model, e); return false; }

    /* Merge per-material — cuts ~30 draw calls per car down to ~5. */
    try {
      const byMat = new Map();
      const toRemove = [];
      mesh.updateMatrixWorld(true);
      mesh.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!m) return;
        const key = m.uuid;
        if (!byMat.has(key)) byMat.set(key, { mat: m, geos: [] });
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        byMat.get(key).geos.push(g);
        toRemove.push(o);
      });
      for (const o of toRemove) if (o.parent) o.parent.remove(o);
      for (const { mat, geos } of byMat.values()) {
        if (!geos.length) continue;
        const merged = safeMerge(geos);
        geos.forEach((g) => g.dispose());
        if (!merged) continue;
        const own = mat.clone(); patchFade(own, fadeU);
        const mm = new THREE.Mesh(merged, own);
        mm.frustumCulled = true;
        mm.castShadow = false;
        mm.receiveShadow = false;
        mesh.add(mm);
      }
    } catch (e) {
      console.warn("[npc-cars] merge failed:", type.model, e);
    }

    /* real footprint from the model itself (not a fixed guess) */
    let _hw = CAR_HALF_W, _hl = CAR_HALF_L;
    try {
      const _ry = mesh.rotation.y; mesh.rotation.y = 0; mesh.updateMatrixWorld(true);
      const _sz = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3());
      mesh.rotation.y = _ry;
      if (_sz.x > 0.5 && _sz.z > 1) { _hw = Math.min(_sz.x, _sz.z) * 0.5; _hl = Math.max(_sz.x, _sz.z) * 0.5; }
    } catch (e) {}

    /* lowest point of the real model (wheels included) so every car model sits ON the road, never in it */
    let _yFix = 0.02;
    try {
      mesh.updateMatrixWorld(true);
      const _bb = new THREE.Box3().setFromObject(mesh);
      const _minY = _bb.min.y - mesh.position.y;
      if (isFinite(_minY) && Math.abs(_minY) > 0.01) _yFix = _clamp(-_minY, -0.3, 0.9) + 0.015;
    } catch (e) {}

    const car = {
      yFix: _yFix,
      halfW: _hw, halfL: _hl,
      id: "npccar_" + Math.random().toString(36).slice(2, 7),
      model: type.model,
      mass:  type.mass,
      mesh,
      edge: slot.edge, fwd: slot.fwd, s: slot.s,
      laneBias: slot.bias,
      lane: laneOffsetFor(slot.edge, slot.bias),
      baseSpeed: 8 + Math.random() * 4,
      speed: 0,
      vx: 0, vz: 0,
      radius: CAR_RADIUS,
      colorHex: new THREE.Color(color).getHex(),
      hp: 70 + type.mass / 30, maxHp: 70 + type.mass / 30,     /* heavier cars take more punishment */
      dead: false,
      hitCd: 0,
      blocked: 0,
      bob: Math.random() * Math.PI * 2,
    };
    this._place(car);
    mesh.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    _scene.add(mesh);
    car._fade = fadeU; car._fadeDir = 0; car._ghost = false;
    const _before = new Set(mesh.children);
    try { car._lights = addCarLights(mesh); } catch (e) { car._lights = null; }
    car._lightObjs = mesh.children.filter((c) => !_before.has(c));
    this.list.push(car);
    return true;
  },

  /* snap a car straight onto its road position + heading */
  _place(car) {
    car.turn = null; car.next = null;
    const p = carPose(car, car.lane);
    car.mesh.position.set(p.x, 0.02, p.z);
    car.mesh.rotation.y = Math.atan2(p.tx, p.tz);
    car.speed = car.baseSpeed;
  },

  /* top of the tallest collider under (x,z) that the given height clears (a roof to land on), else the ground (0) */
  _surfaceY(x, z, bottomY) {
    let y = 0;
    if (!_aabbs) return y;
    for (const b of _aabbs) {
      if (b.y1 === undefined || b.y1 <= y || b.y1 > bottomY + 0.6) continue;
      if (x > b.x - b.hx && x < b.x + b.hx && z > b.z - b.hz && z < b.z + b.hz) y = b.y1;
    }
    return y;
  },

  /* clearY (optional): colliders whose top is below this height do not count (the thing is flying over them) */
  _insideAABB(x, z, aabbs, pad, clearY) {
    if (!aabbs) return false;
    pad = pad || 0;
    for (const b of aabbs) {
      if (clearY !== undefined && b.y1 !== undefined && b.y1 <= clearY) continue;
      if (x > b.x - b.hx - pad && x < b.x + b.hx + pad &&
          z > b.z - b.hz - pad && z < b.z + b.hz + pad) return true;
    }
    return false;
  },

  /* Cars exist around the player: one that is left far behind fades out, then is put on a road 110-230 m from the
     player and fades back in, so there is always traffic to see and to follow, never an empty street. */
  _streamCar(car, dt, player) {
    const U = car._fade; if (!U) return;
    if (car._fadeDir === 1) { U.value = Math.min(1, U.value + dt / STREAM_FADE); if (U.value >= 1) car._fadeDir = 0; }
    else if (car._fadeDir === -1) {
      U.value = Math.max(0, U.value - dt / STREAM_FADE);
      if (U.value <= 0) { car._ghost = true; car._fadeDir = 0; car.mesh.visible = false; car._respawnT = 0; }
    }
    if (car._lightObjs) { const v = U.value > 0.97 && !car._ghost; for (const o of car._lightObjs) o.visible = v; }
    if (car._ghost) {
      car._respawnT -= dt; if (car._respawnT > 0 || !player) return;
      car._respawnT = 0.4;
      const slot = this._findSlot(22, player, STREAM_NEAR_MIN, STREAM_NEAR_MAX);
      if (!slot) return;
      car.edge = slot.edge; car.fwd = slot.fwd; car.s = slot.s; car.laneBias = slot.bias; car.lane = laneOffsetFor(slot.edge, slot.bias);
      this._place(car);
      car.hp = car.maxHp; car.blocked = 0; car.hitCd = 0; car._idle = 0;
      car._ghost = false; car.mesh.visible = true; car._fadeDir = 1; U.value = 0;
      return;
    }
    if (player && car._fadeDir === 0 && U.value >= 1) {
      const dx = car.mesh.position.x - player.x, dz = car.mesh.position.z - player.z;
      if (dx * dx + dz * dz > STREAM_FAR * STREAM_FAR) car._fadeDir = -1;
    }
  },

  tick(dt) {
    if (!this.list.length) return;
    dt = Math.min(dt, 0.1);
    const player = _getPlayerState();

    /* ── advance every car along its road ──────────────────── */
    for (const car of this.list.slice()) {
      if (car.dead) { this._tickWreck(car, dt); continue; }
      this._streamCar(car, dt, player);
      if (car._ghost) continue;
      car.hitCd = Math.max(0, car.hitCd - dt);
      car._cc = Math.max(0, (car._cc || 0) - dt);
      car.bob += dt;
      try {
        const night = (window.__ph3d_daynight && window.__ph3d_daynight.nightAmount) ? window.__ph3d_daynight.nightAmount() : 0;
        car._lights && car._lights.setNight(night);
      } catch (e) {}

      /* target speed: slow into junctions, keep distance to the car ahead */
      let target = car.baseSpeed;
      const toEnd = car.edge.len - car.s;
      if (!car.turn && !car.next && toEnd < 28) { car.next = pickNext(car); car.nextCos = turnCos(car, car.next); }
      const tv = car.turn ? car.turnV : (car.next ? turnSpeed(car.nextCos) : 99);
      if (tv < 99) target = Math.min(target, Math.sqrt(tv * tv + 8 * (car.turn ? 0 : Math.max(0, toEnd - 2))));   /* brake for the corner */
      else if (toEnd < 14) target *= 0.55 + 0.45 * (toEnd / 14);
      if (car.s < 8) target = Math.min(target, car.baseSpeed * (0.6 + 0.05 * car.s));

      const cur = carPose(car, car.lane);
      const fx = car.turn ? Math.sin(car.mesh.rotation.y) : cur.tx, fz = car.turn ? Math.cos(car.mesh.rotation.y) : cur.tz;
      /* pedestrian crossing with the green man on: cars ahead of it stop short of the stripes */
      if (this.holdZones && this.holdZones.length) {
        for (const z of this.holdZones) {
          if (!z.active) continue;
          const zx = z.x - car.mesh.position.x, zz = z.z - car.mesh.position.z, zd = Math.hypot(zx, zz);
          if (zd < z.r && zd > 6.5 && zx * fx + zz * fz > 0) { target = 0; break; }
        }
      }
      /* gridlock breaker: a car that has sat still for 5 s ignores other cars until it is moving again */
      car._idle = car.speed < 0.2 ? (car._idle || 0) + dt : (car.speed > 1.5 ? 0 : car._idle || 0);
      const _skipCars = car._idle > 5;
      for (const o of this.list) {
        if (_skipCars) break;
        if (o === car || o._ghost) continue;
        if (o.dead && !(o.wreck && o.wreck.landed)) continue;      /* a wreck still in the air is no obstacle */
        /* cars going the same way hold us up by their bumper. Crossing / merging cars: only ONE of the two yields
           (the higher id), so the pair never locks, and it only brakes when its own box would hit theirs. */
        if (!o.dead && Math.sin(o.mesh.rotation.y) * fx + Math.cos(o.mesh.rotation.y) * fz < 0.35) {
          if (car.id > o.id && boxesOverlap(car.mesh.position.x + fx * 2.2, car.mesh.position.z + fz * 2.2, car.mesh.rotation.y, car.halfW + 0.35, car.halfL,
                                            o.mesh.position.x, o.mesh.position.z, o.mesh.rotation.y, (o.halfW || CAR_HALF_W) + 0.35, o.halfL || CAR_HALF_L)) target = 0;
          continue;
        }
        const dx = o.mesh.position.x - car.mesh.position.x;
        const dz = o.mesh.position.z - car.mesh.position.z;
        const ahead = dx * fx + dz * fz;
        if (ahead <= 0 || ahead > 16) continue;
        const side = Math.abs(dx * fz - dz * fx);
        if (side > 2.6) continue;
        const gap = Math.max(0, ahead - ((car.halfL || CAR_HALF_L) + (o.halfL || CAR_HALF_L)) - 1.0);   /* real car lengths, 1 m of air between bumpers */
        target = Math.min(target, Math.max(0, o.speed * 0.9 + gap * 0.8));
      }

      /* people in the lane ahead: slow down and stop short instead of running them over (gives up after 7 s) */
      if ((car._pw || 0) > 11) car._pw = 0;
      let _pedHold = false;
      if ((car._pw || 0) <= 7) {
        const _pl = window.__ph3d_npcsList && window.__ph3d_npcsList();
        if (_pl) for (const n of _pl) {
          if (!n.ctl || n.dead || n._fly || n.state === "sitting" || n.state === "dying") continue;
          const px_ = n.ctl.pos.x - car.mesh.position.x, pz_ = n.ctl.pos.z - car.mesh.position.z;
          if (px_ > 16 || px_ < -16 || pz_ > 16 || pz_ < -16) continue;
          const ahead = px_ * fx + pz_ * fz;
          if (ahead <= 1.5 || ahead > 15) continue;
          if (Math.abs(px_ * fz - pz_ * fx) > 2.5) continue;
          target = Math.min(target, Math.max(0, ahead - 3.4) * 0.7); _pedHold = true;
        }
      }
      if (_pedHold && car.speed < 0.5) car._pw = (car._pw || 0) + dt; else if (!_pedHold && (car._pw || 0) <= 7) car._pw = 0; else if ((car._pw || 0) > 7) car._pw += dt;

      const accel = target > car.speed ? 5 : 12;
      car.speed += Math.sign(target - car.speed) * Math.min(Math.abs(target - car.speed), accel * dt);

      /* building in the way of the next few metres? wait; if stuck, relocate */
      const probe = car.turn ? null : carPose({ edge: car.edge, fwd: car.fwd, s: Math.min(car.edge.len, car.s + 4) }, car.lane);
      if (probe && this._insideAABB(probe.x, probe.z, _aabbs, 1.2)) {
        car.blocked += dt;
        car.speed = 0;
        if (car.blocked > 4) {
          const slot = this._findSlot(15, player);
          if (slot) { car.edge = slot.edge; car.fwd = slot.fwd; car.s = slot.s; car.laneBias = slot.bias; car.lane = laneOffsetFor(slot.edge, slot.bias); car.turn = null; car.next = null; this._place(car); }
          car.blocked = 0;
        }
      } else {
        car.blocked = 0;
        if (car.turn) {
          car.turn.d += car.speed * dt;                       /* following the corner curve */
          if (car.turn.d >= car.turn.len) { car.s = Math.min(car.turn.entryS + (car.turn.d - car.turn.len), car.edge.len); car.lane = car.turn.lane; car.turn = null; }
        } else {
          car.s += car.speed * dt;
          if (car.s >= car.edge.len) {
            const over = car.s - car.edge.len;
            chooseNext(car);
            if (!car.turn) car.s = Math.min(over, car.edge.len);
            else car.turn.d = over;
          }
        }
      }

      /* ease the lane offset toward the new road's lane */
      const wantLane = laneOffsetFor(car.edge, car.laneBias);
      car.lane += (wantLane - car.lane) * Math.min(1, dt * 2);

      const p = car.turn ? turnPose(car.turn) : carPose(car, car.lane);
      const px0 = car.mesh.position.x;
      const pz0 = car.mesh.position.z;
      /* glide onto the lane point, but never faster than a car can really
         move sideways — turns at junctions become smooth arcs, not snaps */
      let ex = p.x - px0, ez = p.z - pz0;
      const el = Math.hypot(ex, ez);
      const maxMove = (car.speed * 1.5 + 2.5) * dt;
      const want = Math.min(el, Math.max(el * Math.min(1, dt * 8), 0));
      const mv = Math.min(maxMove, want > 0 ? Math.max(want, Math.min(el, car.speed * dt * 1.2)) : 0);
      if (el < 4) { car.mesh.position.x = p.x; car.mesh.position.z = p.z; }       /* continuous path: sit exactly on it */
      else if (el > 1e-6) {                                                         /* a jump (relocation etc.): glide */
        car.mesh.position.x += ex / el * mv;
        car.mesh.position.z += ez / el * mv;
      }
      car.vx = (car.mesh.position.x - px0) / Math.max(dt, 0.001);
      car.vz = (car.mesh.position.z - pz0) / Math.max(dt, 0.001);

      /* face the way the car is really travelling (road tangent when slow) */
      const vmag = Math.hypot(car.vx, car.vz);
      const targetYaw = Math.atan2(p.tx, p.tz);          /* nose along the road / corner curve */
      let dy = targetYaw - car.mesh.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      car.mesh.rotation.y += dy * Math.min(1, dt * 12);

      car.mesh.position.y = (car.yFix != null ? car.yFix : 0.02) + Math.sin(car.bob * 8) * 0.012;
      if (car.speed > 3) this._runOverPeds(car);

      /* You can ram an NPC car. NPC cars never crash into each other,
         and a car that runs into you while you are slow does not count. */
      if (player && player.mode === "drive" && car.hitCd <= 0 && !car.dead) {
        const pSpeed = player.speed || 0;
        const pvx = Math.sin(player.heading || 0) * pSpeed;
        const pvz = Math.cos(player.heading || 0) * pSpeed;
        const toX = car.mesh.position.x - player.x;
        const toZ = car.mesh.position.z - player.z;
        const toL = Math.hypot(toX, toZ) || 1;
        const playerInto = (pvx * toX + pvz * toZ) / toL;
        const rel = Math.hypot(car.vx - pvx, car.vz - pvz);
        const cyaw = car.mesh.rotation.y;
        if (Math.abs(pSpeed) > 6 && playerInto > 2.5 && rel > 6 &&
            boxesOverlap(car.mesh.position.x, car.mesh.position.z, cyaw, car.halfW, car.halfL,
                         player.x, player.z, player.heading || 0, (player.halfW || 1.0), (player.halfL || 2.4))) {
          _hitPlayerCar(car.vx, car.vz, car.mass, rel);
          const cx = (player.x + car.mesh.position.x) * 0.5, cz = (player.z + car.mesh.position.z) * 0.5;
          try { Blood.spray(_scene, cx, 0.8, cz, { count: 10, spread: 3, color: 0xffcc5e, gravity: -18 }); } catch (e) {}
          try {
            const power = _clamp(rel / 26, 0.25, 1.25);
            CrashFX.impact(cx, 0.9, cz, { power, color: car.colorHex, dir: { x: pvx, z: pvz } });
            this.hurt(car, rel * 2.6, {
              power,
              dir: { x: car.mesh.position.x - player.x, z: car.mesh.position.z - player.z },
            });
          } catch (e) { console.warn("[npc-cars] player ram", e); }
          try {
            const Cr = window.__ph3d_crime;
            if (Cr && Cr.addEvent && Math.abs(pSpeed) > 9 && rel > 12) Cr.addEvent("attack", 15, "You");
          } catch (e) {}
          car.hitCd = 2.0;
        }
      }

      /* ── recycle far cars so roads never go empty ─────────── */
      if (player && !car._recycleCd) {
        const dxp = car.mesh.position.x - player.x;
        const dzp = car.mesh.position.z - player.z;
        if (dxp * dxp + dzp * dzp > 400 * 400) {
          car._recycleCd = true;
          const slot = this._findSlot(15, player);
          if (slot) {
            car.edge = slot.edge; car.fwd = slot.fwd; car.s = slot.s;
            car.laneBias = slot.bias; car.lane = laneOffsetFor(slot.edge, slot.bias);
            this._place(car);
          }
          setTimeout(() => { car._recycleCd = false; }, 1000);
        }
      }
    }
    /* NPC cars keep clear of each other by braking (see the following logic above); only the player crashes into one. */
  },

  /* ── Damage, wrecks and explosions ─────────────────────────────── */

  /* dent the body a little more each hit */
  _crumple(car, f, dir) {
    /* the body metal is pressed in at the point the force reached it */
    CarDent.hit(car.mesh, dir || null, f);
  },

  /* returns true if this hit destroyed the car. o: { dir:{x,z}, power } */
  hurt(car, dmg, o) {
    if (!car || car.dead || !(dmg > 0)) return false;
    o = o || {};
    car.hp -= dmg;
    this._crumple(car, dmg / car.maxHp, o.dir);
    if (car.hp <= 0) { this.wreck(car, o); return true; }
    if (dmg > 18 && o.dir) {                                    /* a hard knock slews the car sideways */
      const l = Math.hypot(o.dir.x, o.dir.z) || 1;
      car.mesh.position.x += o.dir.x / l * Math.min(1.6, dmg * 0.03);
      car.mesh.position.z += o.dir.z / l * Math.min(1.6, dmg * 0.03);
      car.mesh.rotation.y += _rnd(-0.4, 0.4);
      car.speed *= 0.4;
    }
    if (car.hp < car.maxHp * 0.55 && !car._smoke) {
      car._smoke = CrashFX.fire(car.mesh.position.x, 1, car.mesh.position.z, { follow: car.mesh, smokeOnly: true, life: 90, scale: 0.7, offsetY: 1.1 });
    }
    return false;
  },

  /* the car blows up: fireball, flying wheels, thrown into the air, then burns */
  wreck(car, o) {
    if (!car || car.dead) return;
    o = o || {};
    car.dead = true; car.speed = 0; car.hitCd = 99;
    const m = car.mesh, p = m.position;
    if (car._smoke) { CrashFX.stopFire(car._smoke); car._smoke = null; }
    const dir = o.dir || { x: car.vx, z: car.vz };
    const dl = Math.hypot(dir.x, dir.z) || 1;
    const pw = o.power == null ? 1 : _clamp(o.power, 0.3, 1.3);
    try { CarDent.crush(m, dir, pw); } catch (e) {}                /* caved-in, crumpled body (before measuring, so the box matches it) */
    const _bx = CrashFX.measureBody(m);                              /* this model's real size, so no part can sink into the road */
    car.wreck = {
      t: 0, landed: false,
      body: CrashFX.makeWreckBody(m, _bx.size, {
        center: _bx.center,
        vx: dir.x / dl * (8 + 14 * pw), vz: dir.z / dl * (8 + 14 * pw), vy: 9 + 9 * pw,
        wx: _rnd(-4, 4) * pw, wy: _rnd(-3, 3), wz: _rnd(-4, 4) * pw, color: car.colorHex,
        onBounce: (bn) => {                                          /* every hard landing dents the body where it touched down */
          try {
            CarDent.dentAt(m, new THREE.Vector3(bn.x, bn.y + 0.2, bn.z), new THREE.Vector3(0, 1, 0), { depth: 0.12 + 0.2 * Math.min(1, bn.vn / 14), radius: 0.8 });
            CrashFX.refreshWreckBody(car.wreck.body);                 /* keep the collision box hugging the dented body */
          } catch (e) {}
        },
      }),
    };
    CrashFX.explosion(p.x, 0.9, p.z, { scale: 1.15, color: car.colorHex, wheels: 2 });
    try { car._restore = CrashFX.charCar(m); } catch (e) {}
    car._fire = CrashFX.fire(p.x, p.y, p.z, { follow: m, life: 16, scale: 1.1, offsetY: 0.8 });
    try { car._lights && car._lights.setNight(0); } catch (e) {}
    /* the blast hurts whatever is next to it: cars smoke, people are thrown */
    try { CrashFX.blast({ x: p.x, y: 0.8, z: p.z }, { radius: 6.5, damage: 95, power: 0.7, source: "wreck", skip: car }); } catch (e) {}
    try {
      const pl = _getPlayerState();
      if (pl && Math.hypot(pl.x - p.x, pl.z - p.z) < 60) _toast("\uD83D\uDCA5 Car exploded!");
    } catch (e) {}
  },

  /* something exploded at pos: hurt and throw every car in range. o: { radius, damage, power, skip } */
  blast(pos, o) {
    o = o || {};
    const R = o.radius || 9;
    for (const car of this.list.slice()) {
      if (car.dead || car === o.skip) continue;
      const dx = car.mesh.position.x - pos.x, dz = car.mesh.position.z - pos.z;
      const dy = car.mesh.position.y + 0.8 - pos.y;
      const d = Math.max(0, Math.hypot(dx, dz, dy) - 1.6);          /* measured from the car's side, not its middle */
      if (d > R) continue;
      const k = 1 - d / R;
      const dmg = (o.damage || 100) * k;
      const died = this.hurt(car, dmg, { dir: { x: dx, z: dz }, power: (o.power || 1) * (0.5 + k) });
      if (!died) {
        car.speed = 0;
        const l = Math.hypot(dx, dz) || 1;
        car.mesh.position.x += dx / l * 1.5 * k; car.mesh.position.z += dz / l * 1.5 * k;
      }
    }
  },

  /* a point (x,y,z) inside a live car? (rockets use this to detonate on contact) */
  hitTest(x, y, z) {
    if (y < 0.05 || y > 2.4) return null;
    for (const car of this.list) {
      if (car.dead) continue;
      if (outsideBox(car.mesh.position.x, car.mesh.position.z, car.mesh.rotation.y, car.halfW, car.halfL, x, z) < 0.15) return car;
    }
    return null;
  },

  _tickWreck(car, dt) {
    const w = car.wreck, m = car.mesh;
    if (!w) return;
    w.t += dt;
    const bd = w.body;
    if (!bd.done) {
      /* a wreck in the air flies OVER buildings and lands anywhere (road, grass, pavement, a rooftop);
         it is only stopped by a wall it is still lower than */
      const bot = bd.c.y - bd.size.y * 0.5;
      const nx = bd.c.x + bd.vx * dt, nz = bd.c.z + bd.vz * dt;
      if (this._insideAABB(nx, nz, _aabbs, 1.2, bot + 0.25)) { bd.vx *= -0.2; bd.vz *= -0.2; }
      const gy = this._surfaceY(bd.c.x, bd.c.z, bot) + 0.02;
      CrashFX.stepWreckBody(bd, dt, gy);
      w.landed = bd.landed;
    }
    /* burnt out: remove it and put a fresh car back on the road */
    if (w.t > 16) {
      const i = this.list.indexOf(car);
      if (i >= 0) this.list.splice(i, 1);
      try { CrashFX.stopFire(car._fire); CrashFX.stopFire(car._smoke); } catch (e) {}
      try { CarDent.release(m); if (m.parent) m.parent.remove(m); disposeObject3D(m); } catch (e) {}
      setTimeout(() => { try { if (_scene) this._spawnOne(); } catch (e) {} }, 600);
    }
  },

  /* a moving car that meets a pedestrian throws them */
  _runOverPeds(car) {
    const list = window.__ph3d_npcsList && window.__ph3d_npcsList();
    const NP = window.__ph3d_NPCs, Col = window.__ph3d_npcCollider;
    if (!list || !NP || !Col) return;
    const cx = car.mesh.position.x, cz = car.mesh.position.z, yaw = car.mesh.rotation.y;
    for (const npc of list) {
      if (!npc.ctl || npc.dead || npc._fly || npc.state === "sitting" || npc.state === "downed" || npc.state === "dying" || npc.hitCd > 0) continue;
      const dx = npc.ctl.pos.x - cx, dz = npc.ctl.pos.z - cz;
      if (dx * dx + dz * dz > 36) continue;
      const hit = Col.hitByCar(npc, { x: cx, z: cz, heading: yaw, halfW: car.halfW || CAR_HALF_W, halfL: car.halfL || CAR_HALF_L, height: 1.5, groundY: 0 });
      if (!hit) continue;
      const sp = Math.hypot(car.vx, car.vz);
      npc.hitCd = 3;
      NP.launch(npc, { vx: car.vx * 0.95 + hit.nx * 3, vy: 4 + sp * 0.35, vz: car.vz * 0.95 + hit.nz * 3 }, { damage: sp > 9 ? 220 : 25 + sp * 4, type: "car" });
      car.speed *= 0.5;
      try {
        CrashFX.impact(npc.ctl.pos.x, 1.0, npc.ctl.pos.z, { power: _clamp(sp / 24, 0.3, 0.9), dust: true });
        const pl = _getPlayerState();
      } catch (e) {}
    }
  },

  despawn() {
    this._spawnToken = null;          /* stops any still-queued car building */
    for (const car of this.list) {
      if (car.mesh && car.mesh.parent) car.mesh.parent.remove(car.mesh);
      /* frees geometry, materials AND their canvas textures (the plates/lights textures leaked before) */
      try { disposeObject3D(car.mesh); } catch (e) {}
    }
    this.list.length = 0;
    _scene = null;
    _aabbs = [];
    _edges = []; _nodes = new Map();
  },
};

if (typeof window !== "undefined") window.__ph3d_npc_cars = NPC_Cars;
