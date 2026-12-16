/* drive.js -- Port LIFEX future-city open world.
   v12 — adds NPCs (path-following pedestrians), NPC cars (real
   physics + blood), blood particle system, and ragdoll-impulse
   helpers. Everything else is unchanged from v11. */

import { Weather } from "../core/weather.js";
import * as THREE from "three";
import { State } from "../core/state.js";
import { Quality } from "../core/quality.js";
import { Sfx } from "../core/sfx.js";
import { buildGWagon3D } from "../vehicles/gwagon3d.js";
import { buildCybertruck3D } from "../vehicles/cybertruck3d.js";
import { buildRangeRover3D } from "../vehicles/rangerover_compound.js";
import { buildMercedes3D } from "../vehicles/mercedes3d.js";
import { buildBMW3D } from "../vehicles/bmw3d.js";
import { buildChiron3D } from "../vehicles/chiron3d.js";
import { buildVehicle as buildVehicleSimple } from "../vehicles/models.js";
import { buildTaxi3D } from "../vehicles/taxi3d.js";
import { buildScrappy3D } from "../vehicles/scrappy3d.js";
import { buildSkyfury, updateSkyfuryThrottle } from "../vehicles/skyfury.js";
import { buildHelicopter, updateHeliRotors } from "../vehicles/helicopter.js";
import { addCarDoors, setDoorTarget, updateDoors, doorPoints, isDoorOpen } from "../vehicles/car-doors.js";
import { buildCharacter, HIP_HEIGHT, attachPhone, liveApplyConfig } from "../characters/lowpoly.js";
import { Wardrobe } from "../core/wardrobe.js";
import { HeroPowers } from "../core/hero-powers.js";
import { Combat } from "../core/combat.js";
import { Weapons } from "../core/guns.js";
import { createJetpack } from "../core/jetpack.js";
import { hasWingFlight, WING_FLIGHT } from "../core/style-ability-shop.js";
import { createSpeedFx } from "../core/speed-fx.js";
import * as Animator from "../characters/animator.js";
import { Limp } from "../characters/limp.js";
import { LocationMarkers } from "../core/location-markers.js";
import { WorldObjects } from "../core/world-objects.js";
import { Structures } from "../core/city-structures.js";
import { Scenery, terrainHeight as sceneryHeight } from "../core/scenery.js";
import { buildPHWorld } from "../world/phworld.js";
import { addNightGlow } from "../core/night-glow.js";
import { NPCs } from "../core/npcs.js";
import { Pursuit } from "../core/pursuit.js";
import { NPC_Cars } from "../core/npc-cars.js";
import { CrashFX } from "../core/crash-fx.js";
import { CarDent } from "../core/car-dent.js";
import { ArrestWatch } from "../core/arrest-watch.js";
import { Economy } from "../core/economy.js";
import { Blood } from "../core/blood.js";
import { Social } from "../core/npc-social.js";
import { WorldEvents } from "../core/world-events.js";
import { JobObjectives } from "../core/job-objectives.js";
import { ObjectiveHUD } from "../ui/objective-hud.js";
import { WalkActions } from "../core/walk-actions.js";
import { askAndRoute } from "../core/landmark-routing.js";
import { createPropCuller } from "../core/prop-culler.js";
import { createBuildingCuller } from "../core/building-culler.js";
import { Kidnap } from "../core/kidnap.js";
import { disposeObject3D } from "../core/disposer.js";
import { isTyping } from "../core/typing-guard.js";

/* ================================================================
   CONSTANTS
   ================================================================ */
const CAR_SURFACES = {
  gwagon:     { hood: 0.575, trunk: 0.575, roof: 1.00 },
  cybertruck: { hood: 0.560, trunk: 0.820, roof: 1.00 },
  rangerover: { hood: 0.750, trunk: 0.750, roof: 1.00 },
  mercedes:   { hood: 0.650, trunk: 0.650, roof: 1.00 },
  bmw:        { hood: 0.667, trunk: 0.667, roof: 1.00 },
  chiron:     { hood: 0.640, trunk: 0.640, roof: 1.00 },
  hilux:      { hood: 0.690, trunk: 0.490, roof: 1.00 },
  taxi:       { hood: 0.570, trunk: 0.570, roof: 1.00 },
  scrappy:    { hood: 0.585, trunk: 0.585, roof: 1.00 },
  hoverboard: { hood: 0.600, trunk: 0.600, roof: 1.00 },
  nk250:      { hood: 0.600, trunk: 0.600, roof: 1.00 },
  default:    { hood: 0.600, trunk: 0.600, roof: 1.00 },
};

const STAND_ON_MIN_ROOF = 1.35;
const RAGDOLL_GRAVITY   = 22;
const RAGDOLL_DURATION  = 2.2;
const RAGDOLL_GROUND_Y  = 0;

const WORLD_HALF = 2000;
const WORLD_OCEAN_EDGE = 1800;
/* Flight wraps around like a globe: leave the map in any direction and you come back in from the opposite side.
   The seam sits far enough out (land edge 1800 + fog distance 1600) that neither side can be seen from the other. */
const FLIGHT_WRAP = 3400;
const wrapFlight = (v) => (v > FLIGHT_WRAP ? v - FLIGHT_WRAP * 2 : v < -FLIGHT_WRAP ? v + FLIGHT_WRAP * 2 : v);
const GRID_RADIUS = 3, BLOCK_SIZE = 50, ROAD_W = 20;

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

/* ================================================================
   TERRAIN (flat city plain; sea beyond the edge)
   ================================================================ */
function getTerrainHeight(x, z) {
  const maxDist = Math.max(Math.abs(x), Math.abs(z));
  if (maxDist > WORLD_OCEAN_EDGE) return -80;
  return sceneryHeight(x, z);
}

function sampleTerrainMeshHeight(wx, wz) {
  return getTerrainHeight(wx, wz);
}

/* ================================================================
   SHARED REFERENCE WORLD
   ================================================================ */
function buildCity() {
  const { baseGeometry, detailGeometry, baseChunks, detailChunks, colliders, landmarks, roads, lampSpots, poles } = buildPHWorld();

  const aabbs = [];
  for (const c of colliders) {
    if (c.circle) {
      aabbs.push({ x: c.x, z: c.z, hx: c.r, hz: c.r, label: "circle", y1: c.h });
    } else {
      const cos = Math.abs(c.cos), sin = Math.abs(c.sin);
      const hx = c.hw * cos + c.hd * sin;
      const hz = c.hw * sin + c.hd * cos;
      aabbs.push({ x: c.x, z: c.z, hx, hz, label: "box", y1: c.h });
    }
  }

  const compounds = landmarks.map((lm) => ({
    lm: {
      id: lm.id,
      name: lm.name,
      sub: "",
      kind: (lm.id === "university" || lm.id === "pleasurepark") ? "parent" : "place",
      // Keep world coordinates on the landmark passed to JobObjectives.
      x: lm.x, z: lm.z,
    },
    x: lm.x, z: lm.z, ry: 0,
  }));

  return {
    RING_R: 450, RING_RZ: 400, ROAD_W: 20, SW: 4,
    baseGeometry,
    detailGeometry,
    baseChunks,
    detailChunks,
    lampSpots,
    poles,
    aabbs,
    roads,
    platforms: [],
    compounds,
  };
}

/* ================================================================
   AABB RESOLVER
   ================================================================ */
function resolveAABBs(x, z, radius, aabbs, walkerY) {
  if (walkerY === undefined) walkerY = -Infinity;
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < aabbs.length; i++) {
      const b = aabbs[i];
      if (b.y1 !== undefined && walkerY >= b.y1 - 0.05) continue;
      const dx = x - b.x; const dz = z - b.z;
      if (dx * dx + dz * dz > (b.hx + radius + 5) * (b.hx + radius + 5)) continue;
      const cx = x < b.x - b.hx ? b.x - b.hx : (x > b.x + b.hx ? b.x + b.hx : x);
      const cz = z < b.z - b.hz ? b.z - b.hz : (z > b.z + b.hz ? b.z + b.hz : z);
      const ddx = x - cx, ddz = z - cz, d2 = ddx * ddx + ddz * ddz;
      if (d2 < radius * radius) {
        if (d2 > 1e-7) {
          const d = Math.sqrt(d2); const k = (radius - d) / d;
          x += ddx * k; z += ddz * k;
        } else {
          const dl = x - (b.x - b.hx); const dr = (b.x + b.hx) - x;
          const db = z - (b.z - b.hz); const dt = (b.z + b.hz) - z;
          const m = Math.min(dl, dr, db, dt);
          if (m === dl) x = b.x - b.hx - radius;
          else if (m === dr) x = b.x + b.hx + radius;
          else if (m === db) z = b.z - b.hz - radius;
          else z = b.z + b.hz + radius;
        }
      }
    }
  }
  return [x, z];
}

/* ================================================================
   CAR vs WORLD
   The old test used ONE circle of radius 2.4 m around the car centre. A car is only ~2 m wide,
   so it "hit" things 1.3 m before its bodywork reached them, could not use narrow gaps, and
   lost 60% of its speed on every frame it was touching anything.
   Now the car is three small circles (front / middle / rear) that follow its real footprint,
   low things (kerbs, pads) are driven over, and a hit only removes the speed that was going INTO
   the obstacle, so grazing a wall or a pole slides instead of stopping dead.
   ================================================================ */
const CAR_CLEAR_H = 0.45;   /* colliders lower than this (kerbs, pads) do not stop a car */
function resolveCarAABBs(x, z, heading, halfW, halfL, aabbs, clearH) {
  const r = Math.max(0.7, halfW * 0.9);
  const off = Math.max(0, halfL - r);
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const offs = off > 0.5 ? [off, 0, -off] : [0];
  let px = x, pz = z;
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < offs.length; i++) {
      const cx = px + fx * offs[i], cz = pz + fz * offs[i];
      const rr = resolveAABBs(cx, cz, r, aabbs, clearH == null ? CAR_CLEAR_H : clearH);
      px += rr[0] - cx; pz += rr[1] - cz;
    }
  }
  return [px, pz];
}

/* ================================================================
   MAIN SCENE ENTRY
   ================================================================ */
export async function driveScene(params, router) {
  try { return await _driveInner(params, router); }
  catch (e) {
    console.error("[drive] FATAL:", e && e.stack ? e.stack : e);
    throw e;
  }
}

/* Hand the main thread back so the loading screen can paint and the browser stays responsive between heavy build steps. */
const _yieldToBrowser = () => new Promise((r) => setTimeout(r, 0));

async function _driveInner(params, router) {
  await _yieldToBrowser();   /* let the "STARTING THE ENGINE" loader paint BEFORE the heavy build starts */
  const TIER = (Quality.current && Quality.current.tier) || "medium";
  const LOW = TIER === "low";
  const POTATO = !!(Quality.current && Quality.current.potato);

  const SKY = 0xa6c8e6;
  const three = new THREE.Scene();
  three.background = new THREE.Color(SKY);
  three.fog = new THREE.Fog(SKY, LOW ? 260 : 550, LOW ? 900 : 1600);

  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 1.2, 1600);

  /* Lights */
  const ambL = new THREE.AmbientLight(0xffffff, 0.18);
  three.add(ambL);
  const hemiL = new THREE.HemisphereLight(0xbfe0ff, 0x4a6b38, 0.55);
  three.add(hemiL);
  const _skyMats = [];
  const sun = new THREE.DirectionalLight(0xfff2d6, LOW ? 1.4 : 2.4);
  sun.position.set(120, 180, 90);
  sun.castShadow = false;   // shadows off globally — saves ~30% per frame
  if (!LOW) {
    sun.shadow.mapSize.set(1024, 1024);
    const S = 110;
    sun.shadow.camera.left   = -S;
    sun.shadow.camera.right  =  S;
    sun.shadow.camera.top    =  S;
    sun.shadow.camera.bottom = -S;
    sun.shadow.camera.near   = 1;
    sun.shadow.camera.far    = 420;
    sun.shadow.bias          = -0.0008;
    sun.shadow.normalBias    = 0.04;
    sun.shadow.camera.updateProjectionMatrix();
  }
  three.add(sun);

  /* Sky dome */
  {
    const R = 2400;
    const g = new THREE.SphereGeometry(R, LOW ? 12 : 24, LOW ? 8 : 16);
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const top = new THREE.Color(0x2a6dbf);
    const mid = new THREE.Color(0x8ec2ee);
    const bot = new THREE.Color(0xdcecf7);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / R;
      if (y > 0) c.copy(mid).lerp(top, Math.min(1, y / 0.62));
      else c.copy(mid).lerp(bot, Math.min(1, -y / 0.35));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    const _domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    _skyMats.push(_domeMat);
    three.add(new THREE.Mesh(g, _domeMat));
  }

  const startMode = (params && params.startMode === "walk") ? "walk" : "drive";
  const AuthMod = window.__ph3d_auth;
  const userCars = (AuthMod && AuthMod.user && Array.isArray(AuthMod.user.cars)) ? AuthMod.user.cars : [];

  let userCarsSafe = userCars;
  if (userCarsSafe.length === 0) {
    userCarsSafe = ["scrappy"];
    if (AuthMod && AuthMod.user) {
      AuthMod.user.cars = ["scrappy"];
      if (!AuthMod.user.vehicle) AuthMod.user.vehicle = { model: "scrappy", body: "#4d6b74", rim: "#8d9298" };
    }
    if (State) {
      State.owned = State.owned && State.owned.indexOf("scrappy") >= 0 ? State.owned : ["scrappy"];
      if (State.vehicle && !State.vehicle.model) State.vehicle.model = "scrappy";
    }
    if (AuthMod && AuthMod.save) { try { AuthMod.save({ cars: ["scrappy"] }); } catch (e) {} }
  }

  let mode = startMode;
  if (mode === "drive" && userCarsSafe.length === 0) mode = "walk";

  /* -------- city (two meshes: base + detail) -------- */
  const city = buildCity();
  await _yieldToBrowser();
  const RING_R = city.RING_R;
  const RING_RZ = city.RING_RZ;
  const worldAABBs = city.aabbs.slice();
  const walkablePlatforms = city.platforms.slice();
  const compounds = city.compounds;

  /* Distant sky dome to hide terrain edge */
  {
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(1800, 24, 16),
      new THREE.MeshBasicMaterial({
        color: 0xa6c8e6,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      })
    );
    skyDome.renderOrder = -1000;
    three.add(skyDome);
    _skyMats.push(skyDome.material);
  }
  /* Seasons + live weather (summer / harmattan / rainy) */
  try { Weather.mount(three, camera, { sun, hemi: hemiL, amb: ambL, skyMats: _skyMats }); } catch (e) { console.warn("[weather]", e); }
  window.__ph3d_three = three;

  const baseMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  const detailMat = new THREE.MeshPhongMaterial({
    vertexColors: true,
    shininess: 16,
    specular: new THREE.Color(0x303840),
    flatShading: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const cityChunkMeshes = [];
  for (const g of city.baseChunks) {
    const m = new THREE.Mesh(g, baseMat);
    m.matrixAutoUpdate = false; m.renderOrder = 0;
    three.add(m);
    cityChunkMeshes.push(m);
  }
  for (const g of city.detailChunks) {
    const m = new THREE.Mesh(g, detailMat);
    m.matrixAutoUpdate = false; m.renderOrder = 1;
    three.add(m);
    cityChunkMeshes.push(m);
  }

  /* Endless surroundings: the city ground is only ~1.4 km wide, so flying out used to show nothing but sky.
     A grass plain continues to the map edge and open sea runs beyond it (the sea plane follows the camera). */
  /* a frame of grass around the city ground (|x|,|z| 700 → 1800); it abuts the city ground instead of overlapping it, so nothing z-fights */
  const landMat = new THREE.MeshLambertMaterial({ color: 0x587e38 });
  const R_IN = 700, R_OUT = WORLD_OCEAN_EDGE, SPAN = R_OUT - R_IN, MID = R_IN + SPAN / 2;
  const strip = (cx, cz, w, d) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), landMat);
    m.rotation.x = -Math.PI / 2; m.position.set(cx, -0.02, cz); m.renderOrder = -2; m.frustumCulled = false; three.add(m);
  };
  let _hills = false;
  try { _hills = Scenery.buildGround(three, { low: LOW }); } catch (e) { console.warn("[scenery] ground", e); }
  if (!_hills) {
    strip(-MID, 0, SPAN, R_OUT * 2); strip(MID, 0, SPAN, R_OUT * 2);
    strip(0, -MID, R_IN * 2, SPAN);  strip(0, MID, R_IN * 2, SPAN);
  }
  const farSea = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000), new THREE.MeshLambertMaterial({ color: 0x3a7090 }));
  farSea.rotation.x = -Math.PI / 2; farSea.position.y = -2.5; farSea.renderOrder = -3; farSea.frustumCulled = false;
  three.add(farSea);

  /* -------- night: streetlights light up (glow + ground pools, plus the
     real PointLight pool that follows the player through __lampSpots) -------- */
  try {
    addNightGlow(three, city.lampSpots, { poolRadius: LOW ? 11 : 15 });
    three.userData.__lampSpots = city.lampSpots;
  } catch (e) { console.warn("[drive] night glow failed:", e); }

  /* -------- landmark tap planes + compound markers -------- */
  const buildings = [];

  for (let i = 0; i < compounds.length; i++) {
    const c = compounds[i];
    const group = new THREE.Group();
    group.position.set(c.x, 0, c.z);
    group.rotation.y = c.ry;
    three.add(group);

    const hit = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.rotation.x = -Math.PI / 2;
    hit.position.set(c.x, 12, c.z);
    hit.userData.tap = () => routeToLandmark(c.lm, router);
    three.add(hit);

    buildings.push({ group, x: c.x, z: c.z, r: 22 });
  }

  function routeToLandmark(lm, router) {
    askAndRoute(lm, router);
  }

  /* -------- airplane gate -------- */
  const planeGates = [];
  {
    const planeComp = compounds.find((c) => c.lm.id === "airplane");
    if (planeComp) {
      planeGates.push({
        id: "airplane_0",
        x: planeComp.x,
        z: planeComp.z + 10,
        name: "AIRPLANE",
      });
    }
  }

  window.__ph3d_world_aabbs = worldAABBs;

  /* Location markers */
  try { LocationMarkers.build(three, compounds, camera); } catch (e) { console.warn("[drive] LocationMarkers:", e); }

  /* World objects */
  try {
    WorldObjects.init(three);
    WorldObjects.seedCity(three, POTATO ? 28 : LOW ? 55 : 130, GRID_RADIUS, BLOCK_SIZE, ROAD_W);
    window.__ph3d_world_objects = WorldObjects;
  } catch (e) { console.warn("[drive] WorldObjects:", e); }
  await _yieldToBrowser();

/* -------- Police pursuit (up to 3 cars) -------- */
const policeCars = [];
const MAX_POLICE = 2;           /* was 3 */
let _policeAccum = 0;           /* 30 Hz throttle */
let _policeCarTemplate = null;  /* built once, cloned per spawn */
const POLICE_MODEL_CORRECTION = -Math.PI / 2;

  const _arrM = new THREE.Matrix4(), _arrF = new THREE.Frustum(), _arrB = new THREE.Box3();
  ArrestWatch.init({
    getPlayer: () => (window.__ph3d_drive && window.__ph3d_drive.getPos()) || null,
    getPoliceCars: () => policeCars,
    isVisible: (pc) => {
      try {
        if (!camera) return false;
        camera.updateMatrixWorld();
        _arrM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _arrF.setFromProjectionMatrix(_arrM);
        _arrB.setFromObject(pc.mesh);
        return _arrF.intersectsBox(_arrB);
      } catch (e) { return false; }
    },
    onArrest: () => {
      /* Stop the car, charge the fine, then use the normal arrest flow
         (Police.arrive → Prison.sentence → jail clothes → prisonScene). */
      try { input.throttle = 0; input.brake = 0; speed = 0; } catch (e) {}
      try {
        const fine = Math.min(Economy.balance, 250000);
        if (fine > 0) { Economy.withdraw(fine); window.__ph3d_lastFine = fine; }
      } catch (e) {}
      try {
        const P = window.__ph3d_police;
        if (P) { P.target = "You"; P.arrive(); }
      } catch (e) { console.warn("[arrest] failed:", e); }
    },
  });

  const _WILDERNESS = !!(params && params.wilderness);
  const SPAWN_X = _WILDERNESS ? (params.startX || 0) : 0;
  const SPAWN_Z = _WILDERNESS ? (params.startZ || 350) : 240;
  const SPAWN_YAW = _WILDERNESS ? 0 : Math.PI;

  function _spawnPoliceCar(playerX, playerZ) {
    if (!_policeCarTemplate) {
      _policeCarTemplate = buildMercedes3D("#1976d2", "#ffffff");
      _policeCarTemplate.rotation.y = POLICE_MODEL_CORRECTION;
    }
    const car = _policeCarTemplate.clone();   /* shares geometry + materials */
    three.add(car);
    const useYaw = (mode === "walk") ? (walker && walker.yaw != null ? walker.yaw : heading) : heading;
    const ang = useYaw + Math.PI + (Math.random() - 0.5) * 0.7;
    const dist = 55 + Math.random() * 25;
    car.position.set(playerX + Math.sin(ang) * dist, 0.02, playerZ + Math.cos(ang) * dist);
    return { mesh: car, speed: 0, id: Math.random().toString(36).slice(2, 7),
             stuckTimer: 0, hitCd: 0, didHit: false };
  }

  let _sirenOn = false;
  function tickPolice(dt, t, playerX, playerZ) {
    try { ArrestWatch.tick(dt); } catch (e) {}
    const active = !!(window.__ph3d_police && window.__ph3d_police.dispatched);
    if (!active) {
      if (_sirenOn) { try { Sfx.stop("police_siren"); } catch (_) {} _sirenOn = false; }
      if (!policeCars.length) return;
      /* Clones share the template's geometry/materials, so only detach them. */
      for (const car of policeCars) {
        if (car.mesh && car.mesh.parent) car.mesh.parent.remove(car.mesh);
      }
      policeCars.length = 0;
      _policeAccum = 0;
      return;
    }
    if (!_sirenOn) { try { Sfx.loop("police_siren"); } catch (_) {} _sirenOn = true; }

    _policeAccum += dt;
    if (_policeAccum < 0.033) return;
    const step = _policeAccum;
    _policeAccum = 0;

    while (policeCars.length < MAX_POLICE) policeCars.push(_spawnPoliceCar(playerX, playerZ));

    for (let i = policeCars.length - 1; i >= 0; i--) {
      const pc = policeCars[i];
      if (pc.parked) continue;                       /* parked: the officer is on foot now */
      const dx = playerX - pc.mesh.position.x;
      const dz = playerZ - pc.mesh.position.z;
      const dist = Math.hypot(dx, dz);

      /* never ram: brake early and stop ~10m away */
      let targetSpeed;
      if (dist < 10)      targetSpeed = 0;
      else if (dist < 24) targetSpeed = (dist - 10) * 1.2;
      else                targetSpeed = Math.min(34, 14 + dist * 0.55);

      /* keep police cars from overlapping each other */
      for (const o of policeCars) {
        if (o === pc || !o.mesh) continue;
        const ox = pc.mesh.position.x - o.mesh.position.x, oz = pc.mesh.position.z - o.mesh.position.z;
        const od = Math.hypot(ox, oz);
        if (od < 5 && od > 0.01) { pc.mesh.position.x += (ox / od) * (5 - od) * 0.5; pc.mesh.position.z += (oz / od) * (5 - od) * 0.5; }
      }

      if (dist < 16 && pc.speed < 1.5 && !pc.parked) {
        pc.parked = true; pc.speed = 0;
        try {
          const a = pc.mesh.rotation.y - POLICE_MODEL_CORRECTION + Math.PI / 2;
          const cop = NPCs._spawnRole(pc.mesh.position.x + Math.sin(a) * 2.2, pc.mesh.position.z + Math.cos(a) * 2.2, "police");
          /* police ARREST, they don't fight: officer steps out, then the arrest triggers */
          if (cop) {
            cop.state = "walk"; cop.stateT = 4;
            setTimeout(() => {
              try {
                const P = window.__ph3d_police;
                /* arrests disabled: officers no longer arrest the player */
              } catch (e) { console.warn("[arrest] failed:", e); }
            }, 3000);
          }
        } catch (e) { console.warn("[police] cop exit failed", e); }
        continue;
      }

      pc.speed += (targetSpeed - pc.speed) * Math.min(1, step * 2.4);
      if (pc.speed < 0.2) pc.speed = 0;

      if (pc.speed > 0.4) {
        const desiredYaw = Math.atan2(dx, dz) + POLICE_MODEL_CORRECTION;
        let dyaw = desiredYaw - pc.mesh.rotation.y;
        dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
        pc.mesh.rotation.y += dyaw * Math.min(1, step * 3.0);

        const fx = Math.sin(pc.mesh.rotation.y - POLICE_MODEL_CORRECTION);
        const fz = Math.cos(pc.mesh.rotation.y - POLICE_MODEL_CORRECTION);
        pc.mesh.position.x += fx * pc.speed * step;
        pc.mesh.position.z += fz * pc.speed * step;

        const rr = resolveAABBs(pc.mesh.position.x, pc.mesh.position.z, 1.4, worldAABBs, CAR_CLEAR_H);
        if (rr[0] !== pc.mesh.position.x || rr[1] !== pc.mesh.position.z) {
          pc.mesh.position.x = rr[0]; pc.mesh.position.z = rr[1];
          pc.speed *= 0.7;
          pc.stuckTimer += step;
          if (pc.stuckTimer > 12) {
            if (pc.mesh && pc.mesh.parent) pc.mesh.parent.remove(pc.mesh);
            policeCars.splice(i, 1);
            continue;
          }
        } else {
          pc.stuckTimer = Math.max(0, pc.stuckTimer - step * 0.5);
        }
      }


    }
  }

  /* -------- car selection -------- */
  const FRONT_CORRECTION = { nk250: 0, hoverboard: 0, skyfury: 0, helicopter: 0, gwagon: Math.PI, cybertruck: 0, rangerover: 0, mercedes: -Math.PI / 2, chiron: -Math.PI / 2, scrappy: 0 };
  const MODELS_JS_CORRECTION = -Math.PI / 2;
  const model = (State.vehicle && State.vehicle.model) || "scrappy";
  let carMesh, frontCorrection;
  if (model === "scrappy") { carMesh = buildScrappy3D(State.vehicle.body, State.vehicle.rim); frontCorrection = FRONT_CORRECTION.scrappy; }
  else if (model === "taxi") { carMesh = buildTaxi3D(State.vehicle.body || "#f2c31a", "#2a2d35"); frontCorrection = MODELS_JS_CORRECTION; }
  else if (model === "cybertruck") { carMesh = buildCybertruck3D(State.vehicle.body, State.vehicle.rim); frontCorrection = FRONT_CORRECTION.cybertruck; }
  else if (model === "rangerover") { carMesh = buildRangeRover3D(State.vehicle.body, State.vehicle.rim); frontCorrection = FRONT_CORRECTION.rangerover; }
  else if (model === "gwagon") { carMesh = buildGWagon3D(State.vehicle.body, State.vehicle.rim); frontCorrection = FRONT_CORRECTION.gwagon; }
  else if (model === "mercedes") { carMesh = buildMercedes3D(State.vehicle.body, State.vehicle.rim); frontCorrection = FRONT_CORRECTION.mercedes; }
  else if (model === "bmw") { carMesh = buildBMW3D(State.vehicle.body, State.vehicle.rim); frontCorrection = MODELS_JS_CORRECTION; }
  else if (model === "chiron") { carMesh = buildChiron3D(State.vehicle.body, State.vehicle.rim); frontCorrection = FRONT_CORRECTION.chiron; }
  else if (model === "skyfury") { carMesh = buildSkyfury(State.vehicle.body || "#9aa7b4", State.vehicle.rim || "#27313d"); frontCorrection = FRONT_CORRECTION.skyfury; }
  else if (model === "helicopter") { carMesh = buildHelicopter(State.vehicle.body || "#f3f6f8", State.vehicle.rim || "#123a5e"); frontCorrection = FRONT_CORRECTION.helicopter; }
  else { carMesh = buildVehicleSimple(model, State.vehicle.body, State.vehicle.rim, { riderless: true }) || buildTaxi(); frontCorrection = FRONT_CORRECTION[model] !== undefined ? FRONT_CORRECTION[model] : MODELS_JS_CORRECTION; }

  const carRoot = new THREE.Group();
  carRoot.rotation.order = "YXZ";
  carMesh.rotation.y = frontCorrection;
  carRoot.add(carMesh);
  three.add(carRoot);

  carMesh.updateMatrixWorld(true);
  const hiddenForBox = [];
  carMesh.traverse(n => { if (n.isMesh && n.material && n.material.transparent) { hiddenForBox.push(n); n.visible = false; } });
  const carBox = new THREE.Box3().setFromObject(carMesh);
  const carSize = new THREE.Vector3(); carBox.getSize(carSize);
  for (const n of hiddenForBox) n.visible = true;

  /* Hinged doors on every car (not bikes / hoverboard) */
  const IS_CAR = !["nk250", "hoverboard", "skyfury", "helicopter"].includes(model);
  if (IS_CAR) {
    try {
      addCarDoors(carMesh, { size: carSize, model });
    } catch (e) { console.warn("[doors]", e); }
  }

  const carWing = (carMesh.userData && carMesh.userData.wing) || null;
  const carWingLight = (carMesh.userData && carMesh.userData.wingLight) || null;
  const surf = CAR_SURFACES[model] || CAR_SURFACES.default;
  const roofHeight = carSize.y * surf.roof;
  const CAN_STAND_ON = roofHeight > STAND_ON_MIN_ROOF;

  const charBuilt = buildCharacter(Wardrobe && Wardrobe.config ? Wardrobe.config : null);
  let character = charBuilt.root;
  character.userData.noDent = true;   /* on the bike / hoverboard / jet the avatar is a child of the vehicle: crash dents must never touch the body */
  let charRig = charBuilt.rig;
  character.visible = false;
  three.add(character);
  try { attachPhone(charRig); } catch (e) {}

  /* Wardrobe changes show on your character right away (no scene change needed). */
  let _wdRaf = 0;
  const _unWardrobe = Wardrobe.onChange((cfg) => {
    if (_wdRaf) return;
    _wdRaf = requestAnimationFrame(() => {
      _wdRaf = 0;
      try { if (liveApplyConfig(character, charRig, cfg)) attachPhone(charRig); } catch (e) { console.warn("[drive] wardrobe", e); }
    });
  });

  /* ── Bike / hoverboard: the PLAYER'S own avatar rides it; the vehicle itself is empty ── */
  const RIDE = (model === "nk250" || model === "hoverboard" || model === "skyfury" || model === "helicopter") ? model : null;
  function mountRider() {
    if (!RIDE) return;
    const parent = RIDE === "hoverboard" ? ((carMesh.userData && carMesh.userData.hoverBoard) || carMesh) : carMesh;
    if (character.parent !== parent) parent.add(character);
    if (RIDE === "nk250") { character.position.set(0, 0.93 - HIP_HEIGHT, -0.3); character.rotation.set(0, 0, 0); }
    else if (RIDE === "skyfury" || RIDE === "helicopter") {
      const s = (carMesh.userData && carMesh.userData.seatLocal) || { x: 0, y: 0.95, z: 1.35 };
      character.position.set(s.x, s.y - HIP_HEIGHT, s.z);
      character.rotation.set(0, 0, 0);
    }
    else { character.position.set(0, 0.04 - 0.035, 0); character.rotation.set(0, -Math.PI / 2, 0); }
    character.visible = true;
  }
  function poseRider(dt) {
    if (!RIDE || !charRig) return;
    const r = charRig, k = Math.min(1, (dt || 0.016) * 10);
    const set = (j, x, y, z) => { if (!j) return; j.rotation.x += (x - j.rotation.x) * k; j.rotation.y += (y - j.rotation.y) * k; j.rotation.z += (z - j.rotation.z) * k; };
    if (r.hips) { r.hips.position.y = HIP_HEIGHT; set(r.hips, 0, 0, 0); }
    if (RIDE === "nk250") {
      const tuck = Math.min(1, Math.abs(speed) / 25);
      set(r.spine, 0.35 + tuck * 0.35, 0, 0); set(r.neck, -0.25 - tuck * 0.2, 0, 0); set(r.head, 0, 0, 0);
      for (const leg of [r.legL, r.legR]) if (leg) { set(leg.hip, -0.98, 0, 0); set(leg.knee, 1.64, 0, 0); set(leg.ankle, -0.66, 0, 0); }
      const sh = -(0.92 + 0.35 + tuck * 0.35);
      if (r.armL) { set(r.armL.shoulder, sh, 0, 0.12); set(r.armL.elbow, -0.15, 0, 0); }
      if (r.armR) { set(r.armR.shoulder, sh, 0, -0.12); set(r.armR.elbow, -0.15, 0, 0); }
    } else if (RIDE === "skyfury" || RIDE === "helicopter") {
      /* seated pilot: hands on stick/throttle, knees bent in cockpit */
      set(r.spine, 0.12, 0, 0); set(r.neck, -0.08, 0, 0); set(r.head, 0.05, 0, 0);
      for (const leg of [r.legL, r.legR]) if (leg) { set(leg.hip, -0.85, 0, 0); set(leg.knee, 1.35, 0, 0); set(leg.ankle, -0.45, 0, 0); }
      if (r.armL) { set(r.armL.shoulder, -0.55, 0, 0.25); set(r.armL.elbow, -0.85, 0, 0); }
      if (r.armR) { set(r.armR.shoulder, -0.55, 0, -0.25); set(r.armR.elbow, -0.85, 0, 0); }
    } else {
      set(r.spine, 0.08, 0, 0); set(r.neck, 0, 0, 0); set(r.head, 0, 0, 0);
      for (const [leg, s] of [[r.legL, 1], [r.legR, -1]]) if (leg) { set(leg.hip, -0.12, 0, s * 0.28); set(leg.knee, 0.24, 0, 0); set(leg.ankle, -0.12, 0, 0); }
      if (r.armL) { set(r.armL.shoulder, -0.1, 0, 0.55); set(r.armL.elbow, -0.25, 0, 0); }
      if (r.armR) { set(r.armR.shoulder, -0.1, 0, -0.55); set(r.armR.elbow, -0.25, 0, 0); }
    }
  }

  const carPos = new THREE.Vector3();
  let heading = Math.PI;
  let speed = 0, steer = 0, wheelRot = 0;
  /* GTA-style car feel: sprung body (pitch / roll / hop) + damped chase camera */
  let _sp0 = 0, _susP = 0, _susPV = 0, _susR = 0, _susRV = 0, _susY = 0, _susYV = 0, _prevCarY = null, _camHS = null, _camKick = 0;
  const _adiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  let heliVy = 0, heliTilt = 0, heliRoll = 0;   /* HELICOPTER flight state */
  let jetAir = false, jetPitch = 0, jetVy = 0;   /* SKYFURY flight state: in the air?, nose-up angle, vertical speed */
  let cameraYaw = 0, cameraPitch = 0.15;

  carPos.set(SPAWN_X, 0, SPAWN_Z);
  heading = SPAWN_YAW;

  const input = { throttle: 0, brake: 0, steerL: 0, steerR: 0, joyX: 0, joyY: 0 };
  const keys = Object.create(null);

  const walker = {
    x: SPAWN_X + (_WILDERNESS ? 4 : 2.5), z: SPAWN_Z + (_WILDERNESS ? 4 : 0),
    y: 0, yaw: SPAWN_YAW, pitch: 0, vy: 0, onGround: true, sitting: null, nearSeat: null, ragdoll: null,
  };
  walker.pos = walker;
  walker.rig = charRig;
  walker.scene = three;

  /* Weapons expect a controller whose forward is -(sin yaw, cos yaw);
     this walker faces +(sin yaw, cos yaw), so aim through a proxy
     that adds π to the yaw. */
  /* a gun (not knife / fists) is drawn: the walker switches to a shoulder aim camera */
  function gunOutNow() {
    return !!(walkerWeapons && walkerWeapons.isArmed() &&
      ["pistol", "sniper", "rifle", "smg", "shotgun", "lmg", "bazooka"].includes(walkerWeapons.current));
  }
  let walkShoulder = 1;                 /* locked: player always on RIGHT of crosshair (-1). B no longer flips. */
  /* ray vs. a vertical cylinder (a person): distance t, or -1 */
  function rayVertCyl(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1, maxT) {
    const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz;
    if (a < 1e-8) return -1;
    const b = 2 * (px * dx + pz * dz), c = px * px + pz * pz - r * r, disc = b * b - 4 * a * c;
    if (disc < 0) return -1;
    const s = Math.sqrt(disc); let t = (-b - s) / (2 * a); if (t < 0) t = (-b + s) / (2 * a);
    if (t < 0 || t > maxT) return -1;
    const y = oy + dy * t;
    return (y >= y0 && y <= y1) ? t : -1;
  }
  const weaponCtl = {
    get pos()    { return walker; },
    get yaw()    { return walker.yaw + Math.PI; },
    get rig()    { return walker.rig; },
    get scene()  { return three; },
    get floorY() { return walker.y; },
    groundY(x, z) { return sampleTerrainMeshHeight(x, z); },       /* terrain height under any point (hills) */
    get opts()   { return walker.opts; },
    get aimPitch() { return walker.pitch || 0; },
    /* The animator writes walk amount onto the walker. This proxy is what the
       guns actually read — without it a drawn gun thinks you are standing still
       and locks the legs in the firing stance while the body slides. */
    get state() { return walker.state; },
    get onGround() { return walker.onGround !== false; },
    get jet() { return jet; },
    get aiming() { return !!walker.aiming; },
    get noShotgunScope() { return true; },        /* open-world aim zooms a little but does not hide the shotgun crosshair */
    setAiming(v) {                                /* guns call this when you switch weapon; AIM button / wheel use it too */
      walker.aiming = !!v;
      try { walkerWeapons && walkerWeapons._syncCrosshair && walkerWeapons._syncCrosshair(); } catch (e) {}
    },
    get _moveAmt() { return walker._moveAmt || 0; },
    get _gunVisPitch() { return walker._gunVisPitch; },
    getAim() {
      const gun = gunOutNow();
      const cp = Math.cos(walker.pitch || 0), sp = Math.sin(walker.pitch || 0), yawA = gun ? walkCameraYaw : walker.yaw;
      const origin = new THREE.Vector3(walker.x, walker.y + 1.4, walker.z);
      let dir = new THREE.Vector3(Math.sin(yawA) * cp, sp, Math.cos(yawA) * cp).normalize();
      if (gun) {
        /* the camera is over the shoulder: send the bullet to whatever the crosshair is on (a person, or far away) */
        const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
        const cam = camera.position; let D = 60;
        try {
          for (const tg of WalkActions.targets()) {
            if (!tg || !tg.alive) continue;
            const cy = tg.y || 0;
            const t = rayVertCyl(cam.x, cam.y, cam.z, fwd.x, fwd.y, fwd.z, tg.x, tg.z, 0.5, cy, cy + 1.8, D);
            if (t > 1 && t < D) D = t;
          }
        } catch (e) {}
        const sd = cam.clone().addScaledVector(fwd, D).sub(origin);
        if (sd.lengthSq() > 0.25) { sd.normalize(); if (sd.dot(fwd) > 0.6) dir = sd; }
      }
      return { origin, dir };
    },
  };
  const JET_SWIM_ANGLE = Math.PI / 2;   /* swimming pitches the body 90 degrees, head first; jetpack/wing flight uses the same angle */
  const jet = { on: false, thrust: false, fuel: 1, tilt: 0 };
  const jetVis = createJetpack();
  const speedFx = createSpeedFx(camera, 68);   /* speed blur: vehicles and wing flight, anywhere in the world */
  const walkerWeapons = new Weapons(weaponCtl);
  walker.weapons = walkerWeapons;
  window.__ph3d_weapons = walkerWeapons;

  try { jetVis.attach(character); } catch (e) {}
  walker.y = sampleTerrainMeshHeight(walker.x, walker.z);
  character.position.set(walker.x, walker.y, walker.z);
  character.rotation.y = walker.yaw;

  let prevLocalX = 2.5, prevLocalZ = 0;
  const WALK_SPEED = 4.6;
  const WALK_RADIUS = 0.45;

  if (mode === "walk") { character.position.set(walker.x, walker.y, walker.z); character.rotation.y = walker.yaw; character.visible = true; }
  else if (RIDE) mountRider();

  const dom = router.renderer.domElement;
  const onKD = e => {
    if (isTyping(e)) return;
    keys[e.code] = 1;
    if (e.code === "KeyH" && mode === "drive") {
      try { Sfx.play("car_horn", { x: carPos.x, z: carPos.z }); } catch (_) {}
    }
  };
  const onKU = e => { keys[e.code] = 0; };
  window.addEventListener("keydown", onKD);
  window.addEventListener("keyup", onKU);
  const onTyping = () => { for (const k in keys) keys[k] = 0; };
  window.addEventListener("ph3d-typing", onTyping);

  /* Start outdoor ambience */
  /* ambience beds are handled by AudioSystem (js/core/audio.js) */

  /* Handle a nearby world event (crash, fire, wallet…). Works on foot
     and in a car.  Returns true if something was handled. */
  function tryWorldEvent() {
    try {
      const px = (mode === "walk") ? walker.x : carPos.x;
      const pz = (mode === "walk") ? walker.z : carPos.z;
      const ev = WorldEvents.nearestInteractable(px, pz);
      if (ev) { WorldEvents.interact(ev); return true; }
    } catch (err) {}
    return false;
  }

  let _eWasDown = false;
  const onKeyE = e => {
    if (e.code !== "KeyE") return;
    const down = e.type === "keydown";
    if (mode !== "walk") {
      if (down && !e.repeat) tryWorldEvent();
      return;
    }
    if (down && !_eWasDown) {
      /* 0. Kidnap — grab a downed NPC nearby */
      if (!Kidnap.isHolding()) {
        try {
          const target = Kidnap.nearestTarget(walker.x, walker.z, 2.6);
          if (target) {
            Kidnap.grab(target);
            _eWasDown = down;
            return;
          }
        } catch (err) {}
      }

      /* 1. Try to talk to an NPC first */
      let talked = false;
      try {
        const npc = NPCs.nearest(walker.x, walker.z, 2.5);
        if (npc) { NPCs.talk(npc); talked = true; }
      } catch (err) {}
      if (talked) { _eWasDown = down; return; }

      /* 1b. World event in reach (crash / fire / wallet / …) */
      if (tryWorldEvent()) { _eWasDown = down; return; }

      /* 2. Existing pickup / throw / use logic */
      const item = window.__ph3d_nearObj;
      if (e.shiftKey) {
        try {
          const pkt = window.__ph3d_pocket;
          const slot = pkt && pkt.slots ? pkt.slots.findIndex(Boolean) : -1;
          if (slot >= 0) {
            const held = pkt.slots[slot];
            const tx = walker.x + Math.sin(walker.yaw) * 4;
            const tz = walker.z + Math.cos(walker.yaw) * 4;
            WorldObjects.throw({ type: held.id, label: held.id, icon: "✋", mesh: null }, tx, tz, walker);
            pkt.remove(slot, 1);
            window.__ph3d_phone?._toast(`Threw ${held.id}`);
          }
        } catch (err) {}
      } else if (item) {
        try {
          if (window.__ph3d_playerActions && !window.__ph3d_playerActions.isBusy()) {
            window.__ph3d_playerActions.pickup(walker, item);
          } else {
            WorldObjects.pickup(item, walker);
          }
        } catch (err) {}
      } else {
        try {
          const pkt = window.__ph3d_pocket;
          const slot = pkt && pkt.slots ? pkt.slots.find(Boolean) : null;
          if (slot) {
            window.__ph3d_phone?._toast(`✋ Used ${slot.id}`);
            WorldObjects.use({ type: slot.id, label: slot.id, icon: "✋", use: "" }, walker);
          }
        } catch (err) {}
      }
    }
    _eWasDown = down;
  };
  window.addEventListener("keydown", onKeyE);
  window.addEventListener("keyup", onKeyE);
  dom.addEventListener("contextmenu", e => e.preventDefault());

  const joyBaseEl = document.createElement("div");
  joyBaseEl.id = "ph3d-walk-joy-base";
  joyBaseEl.style.cssText = "position:fixed;left:calc(env(safe-area-inset-left) + 22px);bottom:calc(env(safe-area-inset-bottom) + 30px);width:130px;height:130px;border-radius:50%;background:radial-gradient(circle,rgba(94,224,255,0.10) 0%,rgba(94,224,255,0.04) 55%,rgba(94,224,255,0.00) 100%);border:2px solid rgba(94,224,255,0.55);box-shadow:0 0 24px rgba(94,224,255,0.22),inset 0 0 12px rgba(94,224,255,0.10);backdrop-filter:blur(3px);pointer-events:none;z-index:9998;display:none;opacity:0.85;transition:opacity .18s";
  document.body.appendChild(joyBaseEl);

  const joyKnobEl = document.createElement("div");
  joyKnobEl.id = "ph3d-walk-joy-knob";
  joyKnobEl.style.cssText = "position:absolute;left:50%;top:50%;width:54px;height:54px;border-radius:50%;background:radial-gradient(circle at 40% 35%,rgba(180,240,255,0.95),rgba(94,224,255,0.75));border:2px solid rgba(255,255,255,0.85);box-shadow:0 4px 14px rgba(0,0,0,0.45),0 0 18px rgba(94,224,255,0.4);transform:translate(-50%,-50%);pointer-events:none;transition:transform .05s";
  joyBaseEl.appendChild(joyKnobEl);

  const walkJoyCenter = { x: 0, y: 0 };
  let walkJoyId = null;
  const JOY_RADIUS = 50;
  const JOY_VIS_RADIUS = 35;

  function applyJoyFromTouch(cx, cy) {
    const dx = cx - walkJoyCenter.x, dy = cy - walkJoyCenter.y;
    const mag = Math.hypot(dx, dy);
    let jx = dx, jy = dy;
    if (mag > JOY_RADIUS) { jx = dx / mag * JOY_RADIUS; jy = dy / mag * JOY_RADIUS; }
    input.joyX = jx / JOY_RADIUS;
    input.joyY = jy / JOY_RADIUS;
    joyKnobEl.style.transform = "translate(calc(-50% + " + ((jx / JOY_RADIUS) * JOY_VIS_RADIUS) + "px),calc(-50% + " + ((jy / JOY_RADIUS) * JOY_VIS_RADIUS) + "px))";
  }

  let dragId = null, lx = 0, ly = 0;
  let walkCameraYaw = heading;

  const onPD = function (e) {
    if (walker.ragdoll) return;
    const isLeftHalf = e.clientX < innerWidth * 0.5;
    if (mode === "walk" && isLeftHalf && walkJoyId === null) {
      const r = joyBaseEl.getBoundingClientRect();
      walkJoyCenter.x = r.left + r.width / 2;
      walkJoyCenter.y = r.top + r.height / 2;
      walkJoyId = e.pointerId;
      joyBaseEl.style.opacity = "1";
      applyJoyFromTouch(e.clientX, e.clientY);
      try { dom.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    dragId = e.pointerId; lx = e.clientX; ly = e.clientY;
    try { dom.setPointerCapture(e.pointerId); } catch (err) {}
  };

  const onPM = function (e) {
    if (e.pointerId === walkJoyId) { applyJoyFromTouch(e.clientX, e.clientY); return; }
    if (e.pointerId !== dragId) return;
    const _ls = window.__ph3d_lookSens || 1;
    const dx = (e.clientX - lx) * _ls, dy = (e.clientY - ly) * _ls;
    lx = e.clientX; ly = e.clientY;
    if (mode === "drive") { cameraYaw -= dx * 0.0055; cameraPitch = Math.max(-0.55, Math.min(1.05, cameraPitch + dy * 0.004)); }
    else { walkCameraYaw -= dx * 0.0055; walker.pitch = Math.max(-1.15, Math.min(1.15, walker.pitch - dy * 0.0045)); }
  };

  const onPU = function (e) {
    if (e.pointerId === walkJoyId) {
      walkJoyId = null;
      input.joyX = 0; input.joyY = 0;
      joyKnobEl.style.transform = "translate(-50%, -50%)";
      joyBaseEl.style.opacity = "0.85";
      try { dom.releasePointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    if (e.pointerId === dragId) dragId = null;
  };
  dom.addEventListener("pointerdown", onPD);
  dom.addEventListener("pointermove", onPM);
  dom.addEventListener("pointerup", onPU);
  dom.addEventListener("pointercancel", onPU);

  const enterBtn = document.getElementById("drive-enter");
  const hudEl = document.getElementById("drive-hud");
  let nearGate = null;
  let nearPlaneGate = null;

  const getOutBtn = document.createElement("button");
  getOutBtn.id = "ph3d-drive-getout";
  getOutBtn.textContent = (mode === "walk") ? "GET IN CAR" : "GET OUT";
  /* HUD handles all colour/position */
  getOutBtn.style.cssText = "cursor:pointer;pointer-events:auto;touch-action:manipulation;user-select:none;-webkit-user-select:none;";
  document.body.appendChild(getOutBtn);

  const carSitBtn = document.createElement("button");
  carSitBtn.id = "ph3d-car-sit";
  carSitBtn.textContent = "SIT ON CAR";
  /* HUD handles all colour/position */
  carSitBtn.style.cssText = "cursor:pointer;pointer-events:none;opacity:0;transition:opacity .2s;touch-action:manipulation;";
  document.body.appendChild(carSitBtn);
  /* Sit button: stand up if seated; else sit on the nearest car seat; else
     sit right here on any flat ground (road, pavement, grass). */
  function sitOnGroundHere() {
    if (walker.ragdoll || !walker.onGround || walker.vy > 0.01) return false;
    const gy = sampleTerrainMeshHeight(walker.x, walker.z);
    const R = 0.7;
    const hs = [sampleTerrainMeshHeight(walker.x + R, walker.z), sampleTerrainMeshHeight(walker.x - R, walker.z),
                sampleTerrainMeshHeight(walker.x, walker.z + R), sampleTerrainMeshHeight(walker.x, walker.z - R)];
    for (const h of hs) {
      if (Math.abs(h - gy) > 0.3) {
        if (window.__ph3d_phone) window.__ph3d_phone._toast("Ground is too uneven to sit here");
        return false;
      }
    }
    walker.sitting = { ground: true, x: walker.x, z: walker.z, y: gy + 0.15, yaw: walker.yaw };
    return true;
  }
  carSitBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    if (walker.ragdoll) return;
    if (walker.sitting) walker.sitting = null;
    else if (walker.nearSeat) walker.sitting = walker.nearSeat;
    else sitOnGroundHere();
  }, { passive: false });

  const aftermath = document.createElement("div");
  aftermath.id = "ph3d-aftermath";
  aftermath.style.cssText = "position:fixed;inset:0;z-index:120;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.78);backdrop-filter:blur(6px);opacity:0;transition:opacity .5s";
  aftermath.innerHTML = `
    <div style="max-width:340px;width:88vw;text-align:center;font-family:Inter,system-ui,sans-serif;color:#fff">
      <div style="font-size:11px;letter-spacing:.32em;color:#ff8080;font-weight:900" id="aftermath-title">ACCIDENT</div>
      <div style="font-size:24px;font-weight:900;margin-top:8px;letter-spacing:-.3px" id="aftermath-sub">You got hit.</div>
      <div style="font-size:13px;color:rgba(255,255,255,.65);margin-top:10px;line-height:1.5" id="aftermath-hp"></div>
      <div style="margin-top:22px;display:flex;flex-direction:column;gap:10px" id="aftermath-actions">
        <button id="aftermath-car" style="width:100%;padding:15px;border-radius:16px;border:none;cursor:pointer;background:linear-gradient(135deg,#5ee0ff,#4ab6ff);color:#04121c;font:900 12px Inter,system-ui,sans-serif;letter-spacing:.14em">GO TO CAR</button>
        <button id="aftermath-home" style="width:100%;padding:15px;border-radius:16px;border:none;cursor:pointer;background:linear-gradient(135deg,#a78bfa,#c4b5fd);color:#0b0620;font:900 12px Inter,system-ui,sans-serif;letter-spacing:.14em">GO HOME</button>
      </div>
    </div>`;
  document.body.appendChild(aftermath);

  function showAftermath() {
    const hp = (Combat && typeof Combat.hp === "number") ? Math.max(0, Math.round(Combat.hp)) : 0;
    const isDead = hp <= 0;
    const sub = document.getElementById("aftermath-sub");
    const hpEl = document.getElementById("aftermath-hp");
    const carBtn = document.getElementById("aftermath-car");
    if (isDead) {
      document.getElementById("aftermath-title").textContent = "YOU DIED";
      sub.textContent = "The car took you out.";
      hpEl.textContent = "You blacked out on the road. Time to head home.";
      carBtn.style.display = "none";
    } else {
      document.getElementById("aftermath-title").textContent = "ACCIDENT";
      sub.textContent = "You got hit by a car.";
      hpEl.textContent = "HP: " + hp + " / " + (Combat.maxHp || 100) + " · You can still walk back to your car.";
      carBtn.style.display = "block";
    }
    aftermath.style.display = "flex";
    requestAnimationFrame(() => { aftermath.style.opacity = "1"; });
  }
  function hideAftermath() {
    aftermath.style.opacity = "0";
    setTimeout(() => { aftermath.style.display = "none"; }, 450);
  }

  document.getElementById("aftermath-car").onclick = () => {
    hideAftermath();
    walker.ragdoll = null; try { Limp.release(charRig); } catch (e) {} walker.y = 0; walker.vy = 0; walker.onGround = true;
    walker.x = carPos.x; walker.z = carPos.z;
    character.rotation.set(0, heading, 0);
    character.position.set(walker.x, walker.y, walker.z);
    enterCar(true);
  };

  document.getElementById("aftermath-home").onclick = () => {
    hideAftermath(); walker.ragdoll = null; try { Limp.release(charRig); } catch (e) {}
    if (Combat && Combat.hp <= 0) { try { Combat.heal(Combat.maxHp || 100); } catch (e) {} }
    if (window.__ph3d_goHome) window.__ph3d_goHome(router, false);
    else router.go("interior", { id: "myhouse" });
  };

  /* ── Enter / exit vehicle animation: real doors open, walk up, sit down, door closes ── */
  let carTransit = null; /* { kind:"enter"|"exit", t, phase, side, stand, door, seat } */
  const SEAT_DROP = 0.46; /* seat cushion height above the car floor (leg length for the sit pose) */

  /* car-frame point (+X left, +Z fwd, y up) → world */
  function carFrameToWorld(p) {
    const cH = Math.cos(heading), sH = Math.sin(heading);
    const gy = sampleTerrainMeshHeight(carPos.x, carPos.z);
    return { x: carPos.x + p.x * cH + p.z * sH, z: carPos.z - p.x * sH + p.z * cH, y: gy + (p.y || 0) };
  }
  function easeIO(u) { return u * u * (3 - 2 * u); }
  function lerpPt(a, b, e) { return { x: a.x + (b.x - a.x) * e, z: a.z + (b.z - a.z) * e }; }
  /* yaw that makes the character face the world point (tx,tz) */
  function yawToward(fx, fz, tx, tz) { return Math.atan2(tx - fx, tz - fz); }

  /* put the avatar in the seat with the real seated pose */
  function poseSeated(dt, seatW, yawOverride) {
    walker.x = seatW.x; walker.z = seatW.z;
    walker.y = seatW.y - HIP_HEIGHT + 0.10;
    walker.yaw = yawOverride !== undefined ? yawOverride : heading;
    walker.vy = 0; walker.onGround = true;
    walker.state = "sitting"; walker.driving = true;
    walker.sitTarget = { x: seatW.x, z: seatW.z, h: seatW.y, yaw: walker.yaw };
    walker.level = 0;
    const floorY = seatW.y - SEAT_DROP;
    walker._groundInfo = () => ({ y: floorY });
    walker._ul = () => {};
    walker.rig = charRig;
    walker._intentSpeed = 0;
    character.visible = true;
    character.position.set(walker.x, walker.y, walker.z);
    character.rotation.y = walker.yaw;
    try { Animator.animate(walker, dt); } catch (err) { console.error("[car sit]", err); }
  }
  /* drive the avatar with the REAL animator: legs walk because the measured ground speed is real */
  function stepAnim(tr, dt, state) {
    const d = Math.hypot(walker.x - (tr.lx === undefined ? walker.x : tr.lx), walker.z - (tr.lz === undefined ? walker.z : tr.lz));
    tr.lx = walker.x; tr.lz = walker.z;
    walker.state = state || "standing"; walker.sitTarget = null; walker.driving = false;
    walker.pos = walker; walker.rig = charRig; walker.onGround = true; walker.vy = 0;
    walker._groundInfo = () => ({ y: walker.y }); walker._ul = () => {};
    walker._intentSpeed = dt > 0 ? Math.min(2.2, d / dt) : 0;
    character.visible = true;
    character.position.set(walker.x, walker.y, walker.z);
    character.rotation.y = walker.yaw;
    try { Animator.animate(walker, dt); } catch (err) { console.error("[car walk]", err); }
  }
  function clearSeated() {
    walker.sitTarget = null; walker.state = "idle";
    try { if (charRig.hips) { charRig.hips.rotation.set(0, 0, 0); charRig.hips.position.y = HIP_HEIGHT; } } catch (e) {}
    try { if (charRig.spine) charRig.spine.rotation.set(0, 0, 0); } catch (e) {}
  }
  function seatWorld(seat) { const w = carFrameToWorld(seat); return w; }

  function beginEnterCar(force) {
    if (mode !== "walk" || carTransit) return;
    if (carWrecked) { try { window.__ph3d_phone && window.__ph3d_phone._toast("Your car is wrecked \u00B7 it will be towed and repaired soon"); } catch (e) {} return; }
    const dx = walker.x - carPos.x, dz = walker.z - carPos.z;
    if (!force && (dx * dx + dz * dz > 6 * 6)) {
      if (window.__ph3d_phone) window.__ph3d_phone._toast("Too far from the car");
      return;
    }
    if (RIDE) {
      if (RIDE === "skyfury") {
        /* climb into the cockpit: walk to the wing, step up, settle in the seat */
        const cH = Math.cos(heading), sH = Math.sin(heading);
        const stand = { x: carPos.x - cH * 2.8, z: carPos.z + sH * 2.8 }; /* left wing side */
        carTransit = {
          kind: "enter_jet", t: 0, phase: 0,
          from: { x: walker.x, z: walker.z },
          stand,
          d0: Math.max(0.6, Math.hypot(stand.x - walker.x, stand.z - walker.z) / 1.8),
        };
        getOutBtn.style.pointerEvents = "none";
        joyBaseEl.style.display = "none";
        input.joyX = 0; input.joyY = 0;
        return;
      }
      mode = "drive"; speed = 0;
      try { Sfx.play("car_engine_start"); } catch (_) {}
      getOutBtn.textContent = "GET OUT";
      mountRider();
      joyBaseEl.style.display = "none";
      input.joyX = 0; input.joyY = 0;
      carSitBtn.style.opacity = "0"; carSitBtn.style.pointerEvents = "none";
      return;
    }
    /* use whichever front door is on the player's side of the car */
    const cH = Math.cos(heading), sH = Math.sin(heading);
    const lx = dx * cH - dz * sH;                 /* player's lateral offset in the car frame (+ = left) */
    const side = lx >= 0 ? "left" : "right";
    const pts = doorPoints(carMesh, side);
    const stand = carFrameToWorld({ x: pts.stand.x, z: pts.stand.z });
    const door = carFrameToWorld({ x: pts.door.x, z: pts.door.z });
    const dPts = doorPoints(carMesh, "left");     /* driver seat is always the left one */
    carTransit = {
      kind: "enter", t: 0, phase: 0, side,
      from: { x: walker.x, z: walker.z }, stand, door,
      d0: Math.max(0.7, Math.hypot(stand.x - walker.x, stand.z - walker.z) / 1.7),
      seat: dPts.seat,                            /* car-frame seat (follows the car) */
    };
    try { setDoorTarget(carMesh, side, 1); } catch (e) {}
    getOutBtn.style.pointerEvents = "none";
    joyBaseEl.style.display = "none";
    input.joyX = 0; input.joyY = 0;
  }

  function beginExitCar() {
    if (mode !== "drive" || carTransit) return;
    if (RIDE) {
      if (RIDE === "helicopter") {
        const _g = Math.max(0, sampleTerrainMeshHeight(carPos.x, carPos.z));
        if ((carRoot.position.y || 0) > _g + 1.2) { try { window.__ph3d_phone && window.__ph3d_phone._toast("Land the helicopter before you get out"); } catch (e) {} return; }
        heliVy = 0; heliTilt = 0; heliRoll = 0; carRoot.rotation.set(0, heading, 0, "YXZ");
      }
      if (RIDE === "skyfury") {
        if (jetAir) { try { window.__ph3d_phone && window.__ph3d_phone._toast("Land the jet before you get out"); } catch (e) {} return; }
        if (Math.abs(speed) > 6) { try { window.__ph3d_phone && window.__ph3d_phone._toast("Stop the jet first"); } catch (e) {} return; }
        /* climb out of the cockpit onto the wing, then step to the ground */
        if (character.parent !== three) {
          three.add(character);
          try { charRig.hips.rotation.set(0, 0, 0); charRig.spine.rotation.set(0, 0, 0); } catch (e) {}
        }
        character.visible = true;
        const cH = Math.cos(heading), sH = Math.sin(heading);
        const wing = { x: carPos.x - cH * 2.4, z: carPos.z + sH * 2.4 };
        const stand = { x: carPos.x - cH * 3.6, z: carPos.z + sH * 3.6 };
        const seatY = (carRoot.position.y || 0) + 1.0;
        carTransit = {
          kind: "exit_jet", t: 0, phase: 0,
          from: { x: carPos.x, z: carPos.z, y: seatY },
          wing, stand,
        };
        getOutBtn.style.pointerEvents = "none";
        joyBaseEl.style.display = "none";
        input.joyX = 0; input.joyY = 0;
        return;
      }
      mode = "walk";
      try { Sfx.play("car_engine_stop"); } catch (_) {}
      const cH = Math.cos(heading), sH = Math.sin(heading);
      const exW = carSize.x * 0.5 + 0.9;
      walker.x = carPos.x + exW * cH; walker.z = carPos.z - exW * sH;
      walker.y = sampleTerrainMeshHeight(walker.x, walker.z);
      walker.yaw = heading; walker.pitch = 0; walker.vy = 0; walker.onGround = true;
      speed = 0;
      getOutBtn.textContent = "GET IN CAR";
      if (character.parent !== three) { three.add(character); try { charRig.hips.rotation.set(0, 0, 0); charRig.spine.rotation.set(0, 0, 0); } catch (e) {} }
      character.position.set(walker.x, walker.y, walker.z);
      character.rotation.y = walker.yaw;
      character.visible = true;
      joyBaseEl.style.display = "block";
      return;
    }
    const pts = doorPoints(carMesh, "left");
    carTransit = { kind: "exit", t: 0, phase: 0, side: "left", seat: pts.seat, ptsCar: pts };
    speed = 0;
    try { setDoorTarget(carMesh, "left", 1); } catch (e) {}
    getOutBtn.style.pointerEvents = "none";
  }

  function enterCar(force) {
    if (mode === "walk") beginEnterCar(force);
  }

  function exitCar() {
    if (mode === "drive") beginExitCar();
    else enterCar();
  }

  function tickCarTransit(dt) {
    if (!carTransit) return false;
    const tr = carTransit;
    tr.t += dt;
    try { updateDoors(carMesh, dt); } catch (e) {}


    if (tr.kind === "enter_jet") {
      if (tr.phase === 0) {
        const u = Math.min(1, tr.t / Math.max(0.55, tr.d0 || 0.8));
        const e = u * u * (3 - 2 * u);
        const p = { x: tr.from.x + (tr.stand.x - tr.from.x) * e, z: tr.from.z + (tr.stand.z - tr.from.z) * e };
        walker.x = p.x; walker.z = p.z;
        walker.y = sampleTerrainMeshHeight(p.x, p.z);
        walker.yaw = Math.atan2(tr.stand.x - tr.from.x, tr.stand.z - tr.from.z);
        stepAnim(tr, dt, "standing");
        if (u >= 1) { tr.phase = 1; tr.t = 0; }
        return true;
      }
      if (tr.phase === 1) {
        const u = Math.min(1, tr.t / 0.85);
        const e = u * u * (3 - 2 * u);
        const seatY = (carRoot.position.y || 0) + 1.05;
        const gy = sampleTerrainMeshHeight(tr.stand.x, tr.stand.z);
        walker.x = tr.stand.x + (carPos.x - tr.stand.x) * e * 0.55;
        walker.z = tr.stand.z + (carPos.z - tr.stand.z) * e * 0.55;
        walker.y = gy + (seatY - gy) * e;
        walker.yaw = heading;
        stepAnim(tr, dt, "crouching");
        if (u >= 1) {
          mode = "drive"; speed = 0;
          try { Sfx.play("car_engine_start"); } catch (_) {}
          getOutBtn.textContent = "GET OUT";
          getOutBtn.style.pointerEvents = "auto";
          mountRider();
          carSitBtn.style.opacity = "0"; carSitBtn.style.pointerEvents = "none";
          carTransit = null;
        }
        return true;
      }
      return true;
    }

    if (tr.kind === "exit_jet") {
      if (tr.phase === 0) {
        const u = Math.min(1, tr.t / 0.7);
        const e = u * u * (3 - 2 * u);
        walker.x = tr.from.x + (tr.wing.x - tr.from.x) * e;
        walker.z = tr.from.z + (tr.wing.z - tr.from.z) * e;
        const gy = sampleTerrainMeshHeight(tr.wing.x, tr.wing.z);
        walker.y = tr.from.y + (gy + 0.9 - tr.from.y) * e;
        walker.yaw = heading + Math.PI / 2;
        stepAnim(tr, dt, "crouching");
        if (u >= 1) { tr.phase = 1; tr.t = 0; tr.from2 = { x: walker.x, z: walker.z }; }
        return true;
      }
      if (tr.phase === 1) {
        const u = Math.min(1, tr.t / 0.75);
        const e = u * u * (3 - 2 * u);
        walker.x = tr.from2.x + (tr.stand.x - tr.from2.x) * e;
        walker.z = tr.from2.z + (tr.stand.z - tr.from2.z) * e;
        walker.y = sampleTerrainMeshHeight(walker.x, walker.z);
        walker.yaw = heading + Math.PI / 2;
        stepAnim(tr, dt, "standing");
        if (u >= 1) {
          mode = "walk";
          try { Sfx.play("car_engine_stop"); } catch (_) {}
          walker.pitch = 0; walker.vy = 0; walker.onGround = true;
          speed = 0;
          getOutBtn.textContent = "GET IN CAR";
          getOutBtn.style.pointerEvents = "auto";
          character.visible = true;
          joyBaseEl.style.display = "block";
          carTransit = null;
        }
        return true;
      }
      return true;
    }

    if (tr.kind === "enter") {
      /* phase 0: walk up to the door while it swings open */
      if (tr.phase === 0) {
        const u = Math.min(1, tr.t / tr.d0);
        const p = lerpPt(tr.from, tr.stand, u);          /* constant speed = a real walking gait */
        walker.x = p.x; walker.z = p.z;
        walker.y = sampleTerrainMeshHeight(walker.x, walker.z);
        const faceDoor = yawToward(walker.x, walker.z, tr.door.x, tr.door.z);
        let dy0 = faceDoor - walker.yaw; while (dy0 > Math.PI) dy0 -= 2 * Math.PI; while (dy0 < -Math.PI) dy0 += 2 * Math.PI;
        walker.yaw += dy0 * Math.min(1, dt * 9);
        stepAnim(tr, dt, "standing");
        if (u >= 1) { tr.hold = (tr.hold || 0) + dt; }  /* beat at the door: reach for the handle */
        if (u >= 1 && tr.hold > 0.3) { tr.phase = 1; tr.t = 0; tr.from = { x: walker.x, z: walker.z }; }
        return true;
      }
      /* phase 1: step into the doorway, turning to face forward */
      if (tr.phase === 1) {
        const u = Math.min(1, tr.t / 0.55), e = easeIO(u);
        const doorNow = carFrameToWorld({ x: doorPoints(carMesh, tr.side).door.x, z: doorPoints(carMesh, tr.side).door.z });
        const p = lerpPt(tr.from, doorNow, e);
        walker.x = p.x; walker.z = p.z;
        walker.y = sampleTerrainMeshHeight(walker.x, walker.z);
        const yaw0 = yawToward(tr.from.x, tr.from.z, doorNow.x, doorNow.z);
        let dy = heading - yaw0; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
        walker.yaw = yaw0 + dy * e;
        stepAnim(tr, dt, "crouching");                    /* duck the head under the door frame */
        if (u >= 1) { tr.phase = 2; tr.t = 0; tr.from = { x: walker.x, z: walker.z }; }
        return true;
      }
      /* phase 2: lower into the seat (sit pose), sliding across to the driver seat if needed */
      if (tr.phase === 2) {
        const u = Math.min(1, tr.t / 0.95), e = easeIO(u);
        const seatW = seatWorld(tr.seat);
        const doorY = sampleTerrainMeshHeight(tr.from.x, tr.from.z);
        const p = lerpPt(tr.from, seatW, e);
        /* start standing height at the door, end at seat height (arc: duck then drop) */
        const yTop = doorY + HIP_HEIGHT - 0.10;
        const yNow = yTop + (seatW.y - yTop) * e;
        poseSeated(dt, { x: p.x, z: p.z, y: yNow }, heading);
        if (u >= 1) { tr.phase = 3; tr.t = 0; try { setDoorTarget(carMesh, tr.side, 0); } catch (e2) {} }
        return true;
      }
      /* phase 3: pull the door shut, then you're driving */
      if (tr.phase === 3) {
        poseSeated(dt, seatWorld(tr.seat), heading);
        if (tr.t >= 0.6 && !isDoorOpen(carMesh, tr.side)) {
          mode = "drive"; speed = 0;
          try { Sfx.play("car_engine_start"); } catch (_) {}
          getOutBtn.textContent = "GET OUT";
          getOutBtn.style.pointerEvents = "auto";
          carSitBtn.style.opacity = "0"; carSitBtn.style.pointerEvents = "none";
          carTransit = null;
        }
        return true;
      }
    }

    if (tr.kind === "exit") {
      /* phase 0: door swings open while seated */
      if (tr.phase === 0) {
        poseSeated(dt, seatWorld(tr.seat), heading);
        if (tr.t >= 0.5) {
          tr.phase = 1; tr.t = 0;
          tr.door = carFrameToWorld({ x: tr.ptsCar.door.x, z: tr.ptsCar.door.z });
          tr.stand = carFrameToWorld({ x: tr.ptsCar.stand.x, z: tr.ptsCar.stand.z });
        }
        return true;
      }
      /* phase 1: swing out of the seat to the doorway */
      if (tr.phase === 1) {
        const u = Math.min(1, tr.t / 0.85), e = easeIO(u);
        const seatW = seatWorld(tr.seat);
        const doorNow = carFrameToWorld({ x: tr.ptsCar.door.x, z: tr.ptsCar.door.z });
        const p = lerpPt(seatW, doorNow, e);
        const gy = sampleTerrainMeshHeight(doorNow.x, doorNow.z);
        const yTop = gy + HIP_HEIGHT - 0.10;
        const yNow = seatW.y + (yTop - seatW.y) * e;
        const outYaw = heading + Math.PI / 2;      /* turn toward the open door (left of the car) */
        if (u < 0.45) poseSeated(dt, { x: p.x, z: p.z, y: yNow }, heading + (outYaw - heading) * e);
        else {
          walker.x = p.x; walker.z = p.z; walker.y = gy; walker.yaw = heading + (outYaw - heading) * e;
          stepAnim(tr, dt, "crouching");               /* lean out under the door frame */
        }
        if (u >= 1) { tr.phase = 2; tr.t = 0; tr.from = { x: p.x, z: p.z }; tr.lx = p.x; tr.lz = p.z; }
        return true;
      }
      /* phase 2: step away from the car */
      if (tr.phase === 2) {
        const away = carFrameToWorld({ x: tr.ptsCar.stand.x + 0.7, z: tr.ptsCar.stand.z - 0.15 });
        const u = Math.min(1, tr.t / 1.0);
        const p = lerpPt(tr.from, away, u);
        walker.x = p.x; walker.z = p.z;
        walker.y = sampleTerrainMeshHeight(walker.x, walker.z);
        walker.yaw = heading + Math.PI / 2;
        stepAnim(tr, dt, "standing");
        if (u >= 0.55 && !tr.shut) { tr.shut = true; try { setDoorTarget(carMesh, "left", 0); } catch (e2) {} }
        if (u >= 1) { tr.phase = 3; tr.t = 0; try { setDoorTarget(carMesh, "left", 0); } catch (e2) {} }
        return true;
      }
      /* phase 3: turn, door closes behind you */
      if (tr.phase === 3) {
        stepAnim(tr, dt, "standing");
        if (tr.t >= 0.4 && !isDoorOpen(carMesh, "left")) {
          mode = "walk";
          try { Sfx.play("car_engine_stop"); } catch (_) {}
          walker.yaw = heading + Math.PI / 2; walker.pitch = 0; walker.vy = 0; walker.onGround = true;
          speed = 0;
          getOutBtn.textContent = "GET IN CAR";
          getOutBtn.style.pointerEvents = "auto";
          character.visible = true;
          joyBaseEl.style.display = "block";
          carTransit = null;
        }
        return true;
      }
    }
    return true;
  }

  getOutBtn.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); exitCar(); }, { passive: false });

  let walkRunHold = false;
  const walkRunBtn = document.createElement("button");
  walkRunBtn.id = "ph3d-walk-run"; walkRunBtn.textContent = "RUN";
  /* HUD handles all colour/position */
  walkRunBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(walkRunBtn);
  walkRunBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    walkRunHold = !walkRunHold;
    walkRunBtn.classList.toggle("is-on", walkRunHold);
  }, { passive: false });

  const walkJumpBtn = document.createElement("button");
  walkJumpBtn.id = "ph3d-walk-jump"; walkJumpBtn.textContent = "JUMP";
  /* HUD handles all colour/position */
  walkJumpBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(walkJumpBtn);
  walkJumpBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    if (walker.ragdoll) return;
    if (jet.on) { jet.thrust = true; walkJumpBtn.classList.add("h-flash"); return; }
    if (walker.onGround && !walker.sitting) { walker.vy = 6.5; walker.onGround = false; walker.y += 0.001; }
    walkJumpBtn.classList.add("h-flash");
    setTimeout(() => walkJumpBtn.classList.remove("h-flash"), 180);
  }, { passive: false });
  const _jetRelease = () => { jet.thrust = false; if (jet.on) walkJumpBtn.classList.remove("h-flash"); };
  ["pointerup", "pointercancel", "pointerleave"].forEach(k => walkJumpBtn.addEventListener(k, _jetRelease));

  /* HERO POWER: every hero costume has one special power (core/hero-powers.js). Tap POWER or press V. */
  const heroBtn = document.createElement("button");
  heroBtn.id = "ph3d-hero-power"; heroBtn.textContent = "POWER";
  heroBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(heroBtn);
  const _heroCtx = () => ({ walker, character, scene: three, NPCs, Combat, CrashFX, toast: (t) => { try { window.__ph3d_phone && window.__ph3d_phone._toast(t); } catch (e) {} },
    setFlight: (on) => { window.__ph3d_heroWings = !!on; jet.on = !!on; jet.thrust = !!on; walkFlyBtn.classList.toggle("is-on", !!on); } });
  const _heroGo = () => { if (mode !== "walk") return; const c = Wardrobe.config && Wardrobe.config.costume; if (c) HeroPowers.trigger(c, _heroCtx()); };
  heroBtn.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); _heroGo(); }, { passive: false });
  const _onKeyHero = e => { if (e.code === "KeyV" && !e.repeat && !/INPUT|TEXTAREA/.test((e.target || {}).tagName || "")) _heroGo(); };
  window.addEventListener("keydown", _onKeyHero);

  /* Jetpack: FLY toggles it; then hold JUMP (or Space) to thrust. Joystick + look drag steer as normal. */
  const walkFlyBtn = document.createElement("button");
  walkFlyBtn.id = "ph3d-walk-fly"; walkFlyBtn.textContent = "JETPACK";
  walkFlyBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(walkFlyBtn);
  const toggleJet = () => {
    if (walker.ragdoll || walker.sitting) return;
    jet.on = !jet.on; jet.thrust = false;
    walkFlyBtn.classList.toggle("is-on", jet.on);
    walkFlyBtn.textContent = jet.on ? "JETPACK ON" : "JETPACK";
    try { window.__ph3d_phone && window.__ph3d_phone._toast(jet.on ? "Jetpack on. Hold JUMP to fly" : "Jetpack off"); } catch (e) {}
  };
  walkFlyBtn.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); toggleJet(); }, { passive: false });
  const _onKeyFly = e => { /* shoulder locked to right — B no longer swaps */ if (e.code === "KeyJ" && !e.repeat && mode === "walk") toggleJet();   /* J = jetpack (F is Fight/Fire only) */ };
  window.addEventListener("keydown", _onKeyFly);

  const walkEnterBtn = document.createElement("button");
  walkEnterBtn.id = "ph3d-walk-enter"; walkEnterBtn.textContent = "ENTER";
  /* HUD handles all colour/position */
  walkEnterBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(walkEnterBtn);
  walkEnterBtn.addEventListener("click", e => {
    e.stopPropagation();
    if (nearPlaneGate) { router.go("airplane"); return; }
    if (!nearGate) return;
    routeToLandmark(nearGate.lm, router);
  });

  /* Interactive structures: pedestrian crossing, network mast, basket tower, crane, cave */
  try {
    Structures.init({
      scene: three, aabbs: worldAABBs, platforms: walkablePlatforms, roads: city.roads, compounds,
      spawn: { x: SPAWN_X, z: SPAWN_Z }, walker, jet,
      get character() { return character; },
      toast: (m) => { try { window.__ph3d_phone && window.__ph3d_phone._toast(m); } catch (e) {} },
    });
  } catch (e) { console.warn("[drive] Structures:", e); }
  try {
    Scenery.buildProps({ scene: three, aabbs: worldAABBs, roads: city.roads, compounds, tier: TIER, potato: POTATO, exclude: window.__ph3d_structures || [] });
  } catch (e) { console.warn("[drive] Scenery:", e); }

  const walkTalkBtn = document.createElement("button");
  walkTalkBtn.id = "ph3d-walk-talk";
  walkTalkBtn.textContent = "TALK";
  /* HUD handles all colour/position — only keep the display state */
  walkTalkBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(walkTalkBtn);
  walkTalkBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    const npc = walkTalkBtn._npc;
    if (!npc) return;
    /* In a vehicle, open the full message composer directly. On foot, keep
       the familiar spoken greeting and let its line appear in the chat thread. */
    if (mode === "drive") {
      import("../ui/talk-chat.js").then(m => m.TalkChat.open(npc)).catch(err => console.warn("[drive] NPC chat", err));
    } else {
      NPCs.talk(npc);
    }
  }, { passive: false });

  /* RELATIONSHIP chip: sits beside TALK whenever someone is in reach, opens the full relationships panel */
  const walkRelBtn = document.createElement("button");
  walkRelBtn.id = "ph3d-walk-rel";
  walkRelBtn.textContent = "RELATIONSHIP";
  walkRelBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(walkRelBtn);
  walkRelBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    const npc = walkRelBtn._npc;
    if (!npc) return;
    try { window.__ph3d_lives.openRelationship(npc); } catch (err) { console.warn("[drive] relationship", err); }
  }, { passive: false });

  /* ── GRAB button (kidnap a downed NPC) ─────────────────── */
  const grabBtn = document.createElement("button");
  grabBtn.id = "ph3d-walk-grab";
  grabBtn.textContent = "GRAB";
  /* HUD handles all colour/position */
  grabBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(grabBtn);
  grabBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    if (grabBtn._target) Kidnap.grab(grabBtn._target);
  }, { passive: false });

  const pickBtn = document.createElement("button");
  pickBtn.id = "ph3d-walk-pick";
  pickBtn.textContent = "PICK UP";
  /* HUD handles all colour/position */
  pickBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(pickBtn);
  pickBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    const item = window.__ph3d_nearObj;
    if (item) try { WorldObjects.pickup(item, walker); } catch (err) {}
  }, { passive: false });

  const useBtn = document.createElement("button");
  useBtn.id = "ph3d-walk-use";
  useBtn.textContent = "USE";
  /* HUD handles all colour/position */
  useBtn.style.cssText = "display:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;";
  document.body.appendChild(useBtn);
  useBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    const item = window.__ph3d_nearObj;
    if (item) {
      try { WorldObjects.use(item, walker); } catch (err) {}
    } else {
      try {
        const pkt = window.__ph3d_pocket;
        if (pkt) {
          const slot = pkt.slots ? pkt.slots.find(Boolean) : null;
          if (slot) {
            window.__ph3d_phone?._toast(`✋ Used ${slot.id}`);
            WorldObjects.use({ type: slot.id, label: slot.id, icon: "✋", use: "" }, walker);
          }
        }
      } catch (err) {}
    }
  }, { passive: false });

  if (mode === "walk") {
    walkRunBtn.style.display = "block"; walkJumpBtn.style.display = "block";
    joyBaseEl.style.display = "block";
  }

  /* ── HORN touch button (drive mode only) ─────────────── */
  const hornBtn = document.createElement("button");
  hornBtn.id = "ph3d-drive-horn"; hornBtn.textContent = "HORN";
  /* HUD handles colour/position */
  hornBtn.style.cssText = "cursor:pointer;pointer-events:auto;touch-action:manipulation;user-select:none;-webkit-user-select:none;display:" + (mode === "drive" ? "block" : "none") + ";";
  document.body.appendChild(hornBtn);
  hornBtn.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    if (mode !== "drive") return;
    try { Sfx.play("car_horn", { x: carPos.x, z: carPos.z }); } catch (_) {}
    hornBtn.classList.add("h-flash");
    setTimeout(() => hornBtn.classList.remove("h-flash"), 300);
  }, { passive: false });
  ["pointerup", "pointermove", "click"].forEach(k => hornBtn.addEventListener(k, e => e.stopPropagation()));

  const hoodLocalZ = carSize.z * 0.32, roofLocalZ = -carSize.z * 0.05;
  const hoodHeight = carSize.y * surf.hood, roofSeatHeight = carSize.y * surf.roof;

  const carSeats = [
    { type: "sit", label: "SIT ON BONNET", localX: 0, localZ: hoodLocalZ, seatH: hoodHeight + 0.10, x: 0, z: 0, y: 0, yaw: 0 },
    { type: "sit", label: "SIT ON ROOF",   localX: 0, localZ: roofLocalZ, seatH: roofSeatHeight + 0.10, x: 0, z: 0, y: 0, yaw: 0 },
  ];

  function refreshCarSeats() {
    const c = Math.cos(heading), s = Math.sin(heading);
    for (const seat of carSeats) {
      seat.x = carPos.x + seat.localX * c + seat.localZ * s;
      seat.z = carPos.z - seat.localX * s + seat.localZ * c;
      seat.y = seat.seatH;
      seat.yaw = heading + Math.PI;
    }
  }

  function flingRagdoll(fromX, fromZ, impulseX, impulseZ, upward, spinScale) {
    upward    = upward    != null ? upward    : 9.5;
    spinScale = spinScale != null ? spinScale : 15;
    walker.ragdoll = {
      vx: impulseX, vy: upward, vz: impulseZ,
      spinX: (Math.random() - 0.5) * spinScale * 2,
      spinY: (Math.random() - 0.5) * spinScale * 2,
      spinZ: (Math.random() - 0.5) * spinScale * 2,
      t: 0, landed: false,
    };
    walker.sitting = null;
    walker.onGround = false;
    character.rotation.set(0, walker.yaw, 0);
    try { Limp.release(charRig); Limp.step(charRig, character, 1 / 60); Limp.kick(charRig, impulseX * 3, upward * 2, impulseZ * 3, 1.5); } catch (e) {}
  }

  /* ═══════ Your car: damage, fire, explosion ═══════ */
  let carHp = 160; const CAR_MAX_HP = 160;
  let carWrecked = false, carWreckT = 0, carFly = null, carCharRestore = null;
  let carSmoke = null, carBurn = null, carFuse = 0, carBurning = false, carDent = 0;
  const _carHex = () => { try { return new THREE.Color((State.vehicle && State.vehicle.body) || "#888888").getHex(); } catch (e) { return 0x888888; } };

  function damagePlayerCar(dmg, o) {
    if (carWrecked || !(dmg > 0)) return;
    o = o || {};
    carHp -= dmg;
    carDent += dmg / CAR_MAX_HP;
    /* the body metal is pressed in where the force hit it */
    try { CarDent.hit(carMesh, o.dirX != null ? { x: o.dirX, z: o.dirZ } : null, dmg / CAR_MAX_HP); } catch (e) {}
    if (carHp <= 0) { explodePlayerCar(o); return; }
    if (carHp < CAR_MAX_HP * 0.55 && !carSmoke) carSmoke = CrashFX.fire(carPos.x, 1, carPos.z, { follow: carRoot, smokeOnly: true, life: 600, scale: 0.75, offsetY: 1.1 });
    if (carHp < CAR_MAX_HP * 0.22 && !carBurning) {            /* engine on fire: it WILL blow up soon */
      carBurning = true; carFuse = 8;
      carBurn = CrashFX.fire(carPos.x, 1, carPos.z, { follow: carRoot, life: 12, scale: 0.8, offsetY: 0.9 });
      try { window.__ph3d_phone && window.__ph3d_phone._toast("\uD83D\uDD25 Your car is on fire \u00B7 get out!"); } catch (e) {}
    }
  }

  function ejectPlayer(dx, dz) {
    carTransit = null;
    mode = "walk";
    try { Sfx.play("car_engine_stop"); } catch (_) {}
    getOutBtn.textContent = "GET IN CAR"; getOutBtn.style.pointerEvents = "auto";
    if (character.parent !== three) { three.add(character); try { charRig.hips.rotation.set(0, 0, 0); charRig.spine.rotation.set(0, 0, 0); } catch (e) {} }
    character.visible = true; joyBaseEl.style.display = "none";
    walker.x = carPos.x + dx * 1.0; walker.z = carPos.z + dz * 1.0;
    walker.y = carRoot.position.y + 1.0; walker.yaw = heading; walker.pitch = 0; walker.vy = 0; walker.onGround = false;
    character.position.set(walker.x, walker.y, walker.z);
    flingRagdoll(walker.x, walker.z, dx * 11, dz * 11, 11, 18);
  }

  function explodePlayerCar(o) {
    if (carWrecked) return;
    o = o || {};
    carWrecked = true; carWreckT = 0; carBurning = false;
    try { CrashFX.stopFire(carSmoke); CrashFX.stopFire(carBurn); } catch (e) {}
    carSmoke = null;
    let dx = o.dirX != null ? o.dirX : Math.sin(heading), dz = o.dirZ != null ? o.dirZ : Math.cos(heading);
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const y0 = carRoot.position.y;
    CrashFX.explosion(carPos.x, y0 + 0.9, carPos.z, { scale: 1.25, color: _carHex(), wheels: 2, groundY: y0 });
    try { CarDent.crush(carMesh, { x: dx, z: dz }, o.power || 1); } catch (e) {}
    try { carCharRestore = CrashFX.charCar(carMesh); } catch (e) {}
    carBurn = CrashFX.fire(carPos.x, y0, carPos.z, { follow: carRoot, life: 30, scale: 1.2, offsetY: 0.8 });
    const _bx = CrashFX.measureBody(carRoot);
    carFly = CrashFX.makeWreckBody(carRoot, _bx.size, {
      center: _bx.center,
      vx: dx * 8, vz: dz * 8, vy: 8 + 4 * (o.power || 1),
      wx: (Math.random() - 0.5) * 8, wy: (Math.random() - 0.5) * 4, wz: (Math.random() - 0.5) * 8, color: _carHex(),
      onBounce: (bn) => { try { CarDent.dentAt(carMesh, new THREE.Vector3(bn.x, bn.y + 0.2, bn.z), new THREE.Vector3(0, 1, 0), { depth: 0.12 + 0.2 * Math.min(1, bn.vn / 14), radius: 0.8 }); CrashFX.refreshWreckBody(carFly); } catch (e) {} },
    });
    const driving = (mode === "drive");
    speed = 0;
    if (driving) {                                             /* you are thrown out of the fireball */
      ejectPlayer(dx, dz);
      try { Combat.damage(30, "car-explosion"); } catch (e) {}
      try { CrashFX.hurt(1); } catch (e) {}
    }
    try { window.__ph3d_phone && window.__ph3d_phone._toast("\uD83D\uDCA5 Your car exploded!"); } catch (e) {}
    /* the explosion hurts everyone next to it (and sets neighbouring cars smoking) */
    try { CrashFX.blast({ x: carPos.x, y: y0 + 0.8, z: carPos.z }, { radius: 7, damage: 110, power: 0.8, source: "wreck" }); } catch (e) {}
  }

  function repairPlayerCar() {
    carWrecked = false; carFly = null; carHp = CAR_MAX_HP; carDent = 0; carBurning = false;
    try { CrashFX.stopFire(carBurn); } catch (e) {}
    carBurn = null;
    try { if (carCharRestore) carCharRestore(); } catch (e) {}
    carCharRestore = null;
    try { CarDent.repair(carMesh); } catch (e) {}                 /* the body is straightened out again */
    carMesh.scale.set(1, 1, 1);
    const gy = sampleTerrainMeshHeight(carPos.x, carPos.z) + 0.02;
    carRoot.position.set(carPos.x, gy, carPos.z); carRoot.rotation.set(0, heading, 0, "YXZ");
    try { window.__ph3d_phone && window.__ph3d_phone._toast("\uD83D\uDD27 Your car was towed and repaired"); } catch (e) {}
  }

  /* wreck flight + fuse, run every frame */
  function tickPlayerCarWreck(dt) {
    if (!carWrecked) {
      if (carBurning) { carFuse -= dt; if (carFuse <= 0) explodePlayerCar({}); }
      return;
    }
    carWreckT += dt;
    const f = carFly;
    if (f && !f.done) {
      /* rigid-body wreck: spins about its centre, bounces, lowest corner always above the road (no sinking) */
      /* flies over buildings and lands anywhere: ground, or the roof it comes down on */
      const bot = f.c.y - f.size.y * 0.5;
      const nx = f.c.x + f.vx * dt, nz = f.c.z + f.vz * dt;
      const res = resolveCarAABBs(nx, nz, heading, carSize.x * 0.5, carSize.z * 0.5, worldAABBs, Math.max(CAR_CLEAR_H, bot + 0.25));
      if (Math.abs(res[0] - nx) > 1e-4 || Math.abs(res[1] - nz) > 1e-4) { f.vx *= -0.2; f.vz *= -0.2; }
      let roof = 0;
      for (const b of worldAABBs) {
        if (b.y1 === undefined || b.y1 <= roof || b.y1 > bot + 0.6) continue;
        if (f.c.x > b.x - b.hx && f.c.x < b.x + b.hx && f.c.z > b.z - b.hz && f.c.z < b.z + b.hz) roof = b.y1;
      }
      CrashFX.stepWreckBody(f, dt, Math.max(sampleTerrainMeshHeight(f.c.x, f.c.z), roof) + 0.02);
      carPos.x = f.c.x; carPos.z = f.c.z;
    }
    if (carWreckT > 30) repairPlayerCar();
  }

  /* explosion near my car */
  function blastPlayerCar(pos, o) {
    if (carWrecked) return;
    const R = o.radius || 9;
    const dx = carPos.x - pos.x, dz = carPos.z - pos.z;
    const d = Math.max(0, Math.hypot(dx, dz, carRoot.position.y + 0.8 - pos.y) - carSize.z * 0.4);
    if (d > R) return;
    const k = 1 - d / R;
    damagePlayerCar((o.damage || 100) * k, { dirX: dx, dirZ: dz, power: (o.power || 1) * (0.5 + k) });
  }

  /* explosion near me on foot: thrown into the air */
  function blastPlayer(pos, o) {
    if (mode !== "walk" || walker.ragdoll || carTransit) return;
    const R = o.radius || 9;
    const dx = walker.x - pos.x, dz = walker.z - pos.z;
    const d = Math.hypot(dx, dz, walker.y + 0.9 - pos.y);
    if (d > R) return;
    const k = 1 - d / R;
    const l = Math.hypot(dx, dz) || 1;
    const nx = d < 0.4 ? 0 : dx / l, nz = d < 0.4 ? 1 : dz / l;
    if (k > 0.22) {
      flingRagdoll(walker.x, walker.z, nx * (8 + 12 * k), nz * (8 + 12 * k), 7 + 8 * k, 16);
      CrashFX.hurt(Math.min(1, 0.4 + k));
      CrashFX.shake(1.0 * k + 0.3, 0.9);
    }
    /* the bazooka already applies your own-blast damage; other explosions do it here */
    if (!o.launchOnly && o.damage) { try { Combat.damage(Math.round(o.damage * k * 0.5), "explosion"); } catch (e) {} }
  }

  /* is a point inside my (live) car? rockets use this */
  function hitTestCar(x, y, z) {
    if (carWrecked) return false;
    const gy = carRoot.position.y;
    if (y < gy + 0.05 || y > gy + carSize.y + 0.2) return false;
    const dx = x - carPos.x, dz = z - carPos.z, c = Math.cos(heading), sn = Math.sin(heading);
    return Math.abs(dx * c - dz * sn) < carSize.x * 0.5 + 0.15 && Math.abs(dx * sn + dz * c) < carSize.z * 0.5 + 0.15;
  }

  function hitPlayerByCar(impulseX, impulseZ, upward, spinScale) {
    if (walker.ragdoll) return false;
    flingRagdoll(walker.x, walker.z, impulseX, impulseZ, upward, spinScale);
    return true;
  }

  function hitPlayerCarByCar(impulseX, impulseZ, npcMass, rel) {
    const playerMass = 2200;
    const fac = npcMass / (npcMass + playerMass);
    const dvx = impulseX * fac;
    const dvz = impulseZ * fac;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const forward = dvx * fx + dvz * fz;
    const lateral = dvx * -fz + dvz * fx;

    speed = Math.max(-10, speed + forward * 0.4);
    carPos.x += dvx * 0.15;
    carPos.z += dvz * 0.15;
    heading += Math.max(-0.45, Math.min(0.45, lateral * 0.05));

    const dmg = Math.min(60, 3 + Math.abs(forward) * 0.9 + Math.abs(lateral) * 0.5);
    try { Combat.damage(dmg, "car-accident"); } catch (e) {}
    try { Combat.flash && Combat.flash(0.7); } catch (e) {}
    try { damagePlayerCar((rel != null ? rel : Math.abs(forward) * 2) * 2.0, { dirX: dvx, dirZ: dvz, power: 0.8 }); } catch (e) {}
    if (window.__ph3d_phone) {
      window.__ph3d_phone._toast("\uD83D\uDCA5 Car accident \u00B7 -" + Math.round(dmg) + " HP");
    }
    try { Social.onAccident(carPos.x, carPos.z); } catch (e) {}
  }

  window.__ph3d_drive = {
    enter: function () {
      if (nearPlaneGate) { router.go("airplane"); return; }
      if (!nearGate) return;
      routeToLandmark(nearGate.lm, router);
    },
    setInput: function (k, v) { input[k] = v; },
    getPos: function () {
      return (mode === "walk") ? { x: walker.x, z: walker.z, yaw: walker.yaw } : { x: carPos.x, z: carPos.z, yaw: heading };
    },
    exit: exitCar,
    getMode: function () { return mode; },
    getLook: function () { return { yaw: walkCameraYaw, pitch: walker.pitch || 0, aiming: !!walker.aiming, zoom: camera.zoom, ads: _adsK }; },
    getWalkState: function () { if (mode !== "walk") return null; return { walker, character, charRig }; },
    hitPlayer: hitPlayerByCar,
    hitPlayerCar: hitPlayerCarByCar,
    hitTestCar: hitTestCar,
    getPlayerState: function () {
      if (mode === "walk") {
        return {
          mode: "walk",
          x: walker.x, z: walker.z,
          carX: carPos.x, carZ: carPos.z,
          ragdoll: !!walker.ragdoll,
        };
      }
      return {
        mode: "drive",
        x: carPos.x, z: carPos.z,
        carX: carPos.x, carZ: carPos.z,
        heading, speed,
        halfW: carSize.x * 0.5, halfL: carSize.z * 0.5,
        height: carSize.y, groundY: carRoot.position.y,
      };
    },
  };

  const _cf = new THREE.Vector3(); const _cr = new THREE.Vector3();
  const _camP = new THREE.Vector3(); const _camL = new THREE.Vector3(); const _camLS = new THREE.Vector3(); let _camLSinit = false;
  const _walkCamP = new THREE.Vector3();
  const _aimCamP = new THREE.Vector3();

  try { Blood.setGroundSampler(sampleTerrainMeshHeight); } catch (e) {}      /* blood droplets + stains follow the hills */
  let _adsK = 0;                                   /* 0..1 aim blend (AIM button) */
  const _scopeEl = document.createElement("div");  /* sniper scope: dark vignette + thin cross, shown while aimed with a sniper */
  _scopeEl.id = "ph3d-scope";
  _scopeEl.style.cssText = "position:fixed;inset:0;z-index:20;pointer-events:none;display:none;" +
    "background:radial-gradient(circle at 50% 50%,rgba(0,0,0,0) 0,rgba(0,0,0,0) 27vmin,rgba(0,0,0,.94) 28.5vmin);";
  _scopeEl.innerHTML = '<div style="position:absolute;left:50%;top:calc(50% - 28vmin);width:1px;height:56vmin;background:rgba(255,255,255,.55)"></div>' +
    '<div style="position:absolute;top:50%;left:calc(50% - 28vmin);height:1px;width:56vmin;background:rgba(255,255,255,.55)"></div>' +
    '<div style="position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#ff3b30"></div>';
  document.body.appendChild(_scopeEl);  let _lastWorldHitT = -10;

  /* Reuse the historic buildTaxi helper */
  function buildTaxi() {
    const g = new THREE.Group();
    const yellow = new THREE.MeshLambertMaterial({ color: 0xf2c31a });
    const black  = new THREE.MeshLambertMaterial({ color: 0x141414 });
    const glass  = new THREE.MeshLambertMaterial({ color: 0x8fb8d8, transparent: true, opacity: 0.55 });
    const chrome = new THREE.MeshLambertMaterial({ color: 0xa9b6c6 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.10, 0.92, 5.55), yellow);
    lower.position.y = 0.96; g.add(lower);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.22, 5.62), black);
    stripe.position.y = 1.24; g.add(stripe);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.13, 5.62), black);
    skirt.position.y = 0.56; g.add(skirt);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.12, 5.55), yellow);
    roof.position.y = 2.48; g.add(roof);
    for (const sx of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.96, 5.50), glass);
      win.position.set(sx * 1.00, 1.95, 0); g.add(win);
      const frontWin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.96, 0.06), glass);
      frontWin.position.set(0, 1.95, sx * 2.74); g.add(frontWin);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.20, 0.08), chrome);
      l.position.set(sx * 0.72, 0.98, 2.84); g.add(l);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.06), black);
      t.position.set(sx * 0.80, 1.02, -2.84); g.add(t);
    }
    const bump1 = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.26, 0.20), black);
    bump1.position.set(0, 0.62, 2.86); g.add(bump1);
    const bump2 = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.26, 0.20), black);
    bump2.position.set(0, 0.62, -2.86); g.add(bump2);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.07, 4.20), black);
    rack.position.set(0, 2.58, -0.20); g.add(rack);
    const wheels = [];
    const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.30, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const wz of [-1.85, 1.85]) {
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, black);
        w.position.set(sx * 0.98, 0.46, wz);
        g.add(w);
        wheels.push({ mesh: w, isSimple: true });
      }
    }
    g.userData.wheels = wheels;
    return g;
  }

  /* ── NPCs ─────────────────────────────────────────────────── */
  try {
    NPCs.spawn(three, {
      count: POTATO ? 7 : LOW ? 12 : 22,       // reduced a bit for lag
      aabbs: worldAABBs,
      roleSpots: compounds,
    });
    NPCs.visRange = POTATO ? 60 : LOW ? 85 : 120;   /* people beyond this are hidden (they are tiny dots in the fog anyway) */
    console.log("[drive] pedestrian groups:", NPCs.list.length);
  } catch (e) { console.warn("[drive] NPCs failed:", e); }

  /* ── NPC cars ─────────────────────────────────────────────── */
  try {
    NPC_Cars.spawn(three, {
      count: POTATO ? 6 : LOW ? 12 : 24,
      aabbs: worldAABBs,
      roads: city.roads,
      getPlayerState: () => window.__ph3d_drive.getPlayerState(),
      hitPlayer:      (ix, iz, up, spins) => window.__ph3d_drive.hitPlayer(ix, iz, up, spins),
      hitPlayerCar:   (ix, iz, mass, rel) => window.__ph3d_drive.hitPlayerCar(ix, iz, mass, rel),
      toast:          (m) => { try { window.__ph3d_phone && window.__ph3d_phone._toast(m); } catch (e) {} },
    });
    console.log("[drive] AI cars:", NPC_Cars.list.length);
  } catch (e) { console.warn("[drive] NPC cars failed:", e); }

  /* ── crash / explosion effects: every system that can be hurt by a blast registers here ── */
  try {
    CrashFX.init(three, camera);
    CrashFX.onBlast((pos, o) => {
      try { NPC_Cars.blast(pos, o); } catch (e) {}
      try { NPCs.blast(pos, { radius: o.radius, power: o.power, damage: o.launchOnly ? 0 : (o.damage || 0) }); } catch (e) {}
      try { blastPlayerCar(pos, o); } catch (e) {}
      try { blastPlayer(pos, o); } catch (e) {}
    });
  } catch (e) { console.warn("[drive] crash fx failed:", e); }

  /* Walk mode courtesy: spawn 4 extra "local" pedestrian groups right
     around the walk spawn so the first minute isn't empty. */
  try {
    const walkSpawnX = SPAWN_X + 2.5;
    const walkSpawnZ = SPAWN_Z;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const wx = walkSpawnX + Math.cos(a) * 25;
      const wz = walkSpawnZ + Math.sin(a) * 25;
      const npc = NPCs._spawnRole(wx, wz, "walker");
      if (npc) npc.stateT = 8; // let them loiter
    }
  } catch (e) {}

  /* Wire weapon hooks to scare NPCs */
  walker.opts = walker.opts || {};
  walker.opts.onGunFire   = () => {
    try { NPCs.scare(walker.x, walker.z, 15); } catch (e) {}
    try { Social.onCrime(walker.x, walker.z, "gun"); } catch (e) {}
  };
  walker.opts.onKnifeStab = () => {
    try { NPCs.scare(walker.x, walker.z, 10); } catch (e) {}
    try { Social.onCrime(walker.x, walker.z, "knife"); } catch (e) {}
  };

  /* ── Weapons + emotes on foot (menu, keys, buttons) ────────── */
  try {
    /* dragging the AIM or FIRE button orbits the camera exactly like a drag on the screen (slightly finer while aimed) */
    const lookBy = (dx, dy) => {
      if (mode === "drive") { const l0 = window.__ph3d_lookSens || 1; cameraYaw -= dx * 0.0055 * l0; cameraPitch = Math.max(-0.55, Math.min(1.05, cameraPitch + dy * 0.004 * l0)); return; }
      if (mode !== "walk") return;
      const ls = (window.__ph3d_lookSens || 1) * (walker.aiming ? 0.7 : 1);
      walkCameraYaw -= dx * 0.0055 * ls;
      walker.pitch = Math.max(-1.15, Math.min(1.15, (walker.pitch || 0) - dy * 0.0045 * ls));
    };
    WalkActions.mount({
      walker, weapons: walkerWeapons, getMode: () => mode, onLook: lookBy,
      aim: { get: () => !!walker.aiming, set: (v) => weaponCtl.setAiming(v), can: () => gunOutNow() },
    });
  } catch (e) { console.warn("[drive] WalkActions:", e); }

  /* ── Single-player kidnap flow ──────────────────────────────── */
  try {
    Kidnap.mount({
      getWalker:  () => ({ x: walker.x, z: walker.z, yaw: walker.yaw }),
      getVehicle: () => ({ model, x: carPos.x, z: carPos.z, yaw: heading, root: carMesh }),
      getScene:   () => three,
      onGrabIntoCar: () => {
        if (mode !== "drive") {
          walker.x = carPos.x;
          walker.z = carPos.z;
          enterCar(true);
        }
      },
    });
  } catch (e) { console.warn("[drive] Kidnap mount:", e); }

  /* ── Social reactions, world events, job objectives ─────────── */
  window.__ph3d_social = Social;
  try { WorldEvents.init(three); } catch (e) { console.warn("[drive] WorldEvents:", e); }
  try { JobObjectives.init(three, compounds.map((c) => c.lm), city.roads); } catch (e) { console.warn("[drive] JobObjectives:", e); }
  try { ObjectiveHUD.mount(); } catch (e) { console.warn("[drive] ObjectiveHUD:", e); }

  /* Any new crime event (not the periodic decay ping) draws a reaction.
     Wrapped once per scene and restored on dispose. */
  let _restoreCrimeHook = null;
  try {
    const Cr = window.__ph3d_crime;
    if (Cr) {
      const orig = Cr.onAlertChange;
      Cr.onAlertChange = function (level, entry) {
        if (orig) orig.call(Cr, level, entry);
        if (level === 0) {
          try { ArrestWatch.cancel(); } catch (e) {}
        }
        if (!entry || level <= 30) return;
        try {
          const pos = window.__ph3d_drive.getPos();
          Social.onCrime(pos.x, pos.z, entry.kind);
        } catch (e) {}
      };
      const mine = Cr.onAlertChange;
      _restoreCrimeHook = () => { if (Cr.onAlertChange === mine) Cr.onAlertChange = orig || null; };
    }
  } catch (e) {}

  /* distance-cull loose props: parked cars, street furniture, pickups (see core/prop-culler.js) */
  const _propCuller = createPropCuller(three, camera, { range: POTATO ? 90 : LOW ? 130 : TIER === "high" ? 300 : 200 });
  window.__ph3d_propCuller = _propCuller;
  /* Building chunks: only draw what is in camera view on the ground; show everything while flying */
  const _buildingCuller = createBuildingCuller(camera, cityChunkMeshes, {
    range: POTATO ? 280 : LOW ? 340 : TIER === "high" ? 520 : 420,
    flyAlt: 18,
    interval: 0.2,
  });
  window.__ph3d_buildingCuller = _buildingCuller;

  return {
    three, camera, controls: { update: function () {} },
    crumb: "OPEN WORLD", title: "PORT LIFEX",
    subtitle: (mode === "walk") ? "ON FOOT" :
              (model === "cybertruck" ? "CYBERTRUCK" :
               model === "rangerover" ? "RANGE ROVER" :
               model === "mercedes" ? "S-CLASS" :
               model === "bmw" ? "M4" :
               model === "chiron" ? "CHIRON" :
               model === "nk250" ? "QLINK NK250" :
               model === "hoverboard" ? "HOVERBOARD X-1" : model === "skyfury" ? "SKYFURY JET" : model === "helicopter" ? "HELICOPTER" : "G-WAGON"),
    hint: "",
    dispose: function () {
      try { _scopeEl.remove(); camera.zoom = 1; camera.updateProjectionMatrix(); } catch (_) {}
      try { Blood.setGroundSampler(null); Blood.clear(); } catch (_) {}      /* interiors use flat floors again */
      try { _propCuller.dispose(); window.__ph3d_propCuller = null; } catch (_) {}
      try { _buildingCuller.dispose(); window.__ph3d_buildingCuller = null; } catch (_) {}
      try { _unWardrobe(); if (_wdRaf) cancelAnimationFrame(_wdRaf); } catch (_) {}
      try { Sfx.stopAll(); } catch (_) {}
      window.__ph3d_world_aabbs = null;
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keydown", _onKeyFly); window.removeEventListener("keydown", _onKeyHero); try { heroBtn.remove(); HeroPowers.reset(); window.__ph3d_heroWings = false; } catch (e) {} try { walkFlyBtn.remove(); jetVis.dispose(); } catch (e) {}
      try { speedFx.dispose(); } catch (e) {}
      window.removeEventListener("keyup", onKU);
      window.removeEventListener("ph3d-typing", onTyping);
      window.removeEventListener("keydown", onKeyE);
      window.removeEventListener("keyup", onKeyE);
      dom.removeEventListener("pointerdown", onPD);
      dom.removeEventListener("pointermove", onPM);
      dom.removeEventListener("pointerup", onPU);
      dom.removeEventListener("pointercancel", onPU);
      try { getOutBtn.remove(); } catch (e) {}
      try { walkRunBtn.remove(); } catch (e) {}
      try { walkJumpBtn.remove(); } catch (e) {}
      try { walkEnterBtn.remove(); } catch (e) {}
      try { walkTalkBtn.remove(); } catch (e) {}
      try { walkRelBtn.remove(); } catch (e) {}
      try { pickBtn.remove(); } catch (e) {}
      try { useBtn.remove(); } catch (e) {}
      try { joyBaseEl.remove(); } catch (e) {}
      try { carSitBtn.remove(); } catch (e) {}
      try { aftermath.remove(); } catch (e) {}
      try { if (character && character.parent) character.parent.remove(character); disposeObject3D(character); } catch (e) {}
      try { walkerWeapons.dispose(); } catch (e) {}
      try { WorldObjects.clear(); } catch (e) {}
      try { Structures.dispose(); } catch (e) {}
      try { Scenery.dispose(); } catch (e) {}
      try { LocationMarkers.clear(); } catch (e) {}
      try { NPCs.despawn(); } catch (e) {}
      try { NPC_Cars.despawn(); } catch (e) {}
      try { if (carCharRestore) carCharRestore(); } catch (e) {}
      try { CrashFX.dispose(); } catch (e) {}
      try { Blood.clear(); } catch (e) {}
      try { WalkActions.unmount(); } catch (e) {}
      try { Kidnap.unmount(); } catch (e) {}
      try { grabBtn.remove(); } catch (e) {}
      try { hornBtn.remove(); } catch (e) {}
      try { Weather.unmount(); } catch (e) {}
      try { if (window.__ph3d_three === three) window.__ph3d_three = null; } catch (e) {}
      try { WorldEvents.despawn(); } catch (e) {}
      try { JobObjectives.despawn(); } catch (e) {}
      try { ObjectiveHUD.unmount(); } catch (e) {}
      try { if (_restoreCrimeHook) _restoreCrimeHook(); } catch (e) {}
      try { if (window.__ph3d_social === Social) window.__ph3d_social = null; } catch (e) {}
    try { document.getElementById("ph3d-pickup-prompt")?.remove(); } catch (e) {}
try {
  for (const car of policeCars) {
    if (car.mesh && car.mesh.parent) car.mesh.parent.remove(car.mesh);
    car.mesh.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(m => m && m.dispose && m.dispose());
      }
    });
  }
  policeCars.length = 0;
} catch (e) {}
      try { three.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m && m.dispose && m.dispose()); } }); } catch (e) {}
      try { const d = document.getElementById("drive-ui"); if (d) d.style.display = "none"; } catch (e) {}
      try { ArrestWatch.destroy(); } catch (e) {}
      delete window.__ph3d_drive;
    },
    update: function (dt, t) {
      /* crash drama: slow-motion scales the world's dt, camera shake is added after the frame and removed before the next */
      try { dt = CrashFX.beforeFrame(dt, camera); } catch (e) {}
      try { return this._upd(dt, t); }
      finally { try { CrashFX.afterFrame(camera); } catch (e) {} }
    },
    _upd: function (dt, t) {
      try { Weather.tick(dt); } catch (e) {}
      try { _propCuller.update(dt); } catch (e) {}
      try {
        const flying = (mode === "drive" && (model === "skyfury" || model === "helicopter"))
          || (mode === "walk" && jet && jet.on && walker && !walker.onGround && !walker.ragdoll)
          || (camera.position.y > 22);
        _buildingCuller.update(dt, { flying, altitude: camera.position.y });
      } catch (e) {}
      try {
        /* speed blur: cars start to blur at ~35% of top speed; wing flight always blurs, jetpack lightly */
        let _fx = 0;
        if (mode === "drive") _fx = (Math.abs(speed) / 55 - 0.3) / 0.7;
        else if (mode === "walk" && jet.on && !walker.onGround && !walker.ragdoll) _fx = hasWingFlight() ? 0.9 : 0.35;
        speedFx.fovOff = mode === "drive";
        speedFx.update(dt, _fx);
      } catch (e) {}
      const driveUIEl = document.getElementById("drive-ui");
      if (driveUIEl) driveUIEl.style.display = mode === "drive" ? "block" : "none";
      farSea.position.x = camera.position.x; farSea.position.z = camera.position.z;       /* the sea always reaches the horizon */
      const _pitchUI = document.getElementById("dr-pitch");
      if (_pitchUI) _pitchUI.style.display = (mode === "drive" && (model === "skyfury" || model === "helicopter")) ? "flex" : "none";
      if (model === "helicopter" && mode !== "drive") { try { updateHeliRotors(carMesh, 0, dt); } catch (e) {} }

      if (mode === "walk" && walker && window.__ph3d_playerActions) {
        try { window.__ph3d_playerActions.tick(walker, dt); } catch (e) {}
      }
      walkRunBtn.style.display = (mode === "walk") ? "block" : "none";
      walkJumpBtn.style.display = (mode === "walk") ? "block" : "none";
      walkFlyBtn.style.display = (mode === "walk") ? "block" : "none";
      { const hc = Wardrobe.config && Wardrobe.config.costume, hp = mode === "walk" && HeroPowers.powerFor(hc); heroBtn.style.display = hp ? "block" : "none"; if (!hp) { try { HeroPowers.clearIfIdle(_heroCtx()); } catch (e) {} }
        if (hp) { const c = HeroPowers.cooldown(); heroBtn.textContent = hp.icon + " " + (c > 0 ? Math.ceil(c) + "s" : hp.name.toUpperCase()); heroBtn.style.opacity = c > 0 ? 0.55 : 1; } }
      if (mode !== "walk" && jet.on) { jet.on = false; jet.thrust = false; walkFlyBtn.classList.remove("is-on"); walkFlyBtn.textContent = "JETPACK"; }
      hornBtn.style.display = (mode === "drive") ? "block" : "none";

      pickBtn.style.display = (mode === "walk" && window.__ph3d_nearObj) ? "block" : "none";
      useBtn.style.display = (mode === "walk" && window.__ph3d_nearObj) ? "block" : "none";

      if (mode === "walk" && !walker.ragdoll) joyBaseEl.style.display = "block";
      else { joyBaseEl.style.display = "none"; if (walkJoyId !== null) { walkJoyId = null; input.joyX = 0; input.joyY = 0; } }

      if (walker.ragdoll) {
        const rd = walker.ragdoll;
        rd.t += dt;
        if (!rd.landed) {
          rd.vy -= RAGDOLL_GRAVITY * dt;
          walker.x += rd.vx * dt; walker.z += rd.vz * dt; walker.y += rd.vy * dt;
          character.rotation.x += rd.spinX * dt; character.rotation.y += rd.spinY * dt; character.rotation.z += rd.spinZ * dt;
          const groundHere = sampleTerrainMeshHeight(walker.x, walker.z);
          if (walker.y <= groundHere + 0.3 && rd.vy < 0) {
            rd.landed = true; walker.y = groundHere + 0.3;
            rd.vx *= 0.2; rd.vz *= 0.2;
            character.rotation.x = -Math.PI / 2; character.rotation.z = 0; character.rotation.y = walker.yaw;
            setTimeout(showAftermath, 600);
          }
        } else { walker.x += rd.vx * dt; walker.z += rd.vz * dt; }
        character.position.set(walker.x, walker.y, walker.z);
        if (charRig) Limp.step(charRig, character, dt);   /* thrown / run over: joints are dead weight */
        const camBack = 6.0; const camH = Math.max(2.0, walker.y + 3.0);
        const camX = walker.x - Math.sin(walkCameraYaw) * camBack;
        const camZ = walker.z - Math.cos(walkCameraYaw) * camBack;
        camera.position.lerp(new THREE.Vector3(camX, camH, camZ), Math.min(1, dt * 10));
        camera.lookAt(walker.x, walker.y + 0.5, walker.z);
        tickPolice(dt, t, walker.x, walker.z);
        /* keep the world moving while you fly: the fireball, burning cars and the crowd carry on */
        try { NPCs.tick(dt, walker.x, walker.z); } catch (e) {}
        try { NPC_Cars.tick(dt); } catch (e) {}
        try { Blood.tick(dt); } catch (e) {}
        try { CrashFX.tick(dt); } catch (e) {}
        try { tickPlayerCarWreck(dt); } catch (e) {}
        return;
      }

      const px = (mode === "walk") ? walker.x : carPos.x;
      const pz = (mode === "walk") ? walker.z : carPos.z;

      if (sun.castShadow) {
        const dx = px - (sun.target.position.x || 0);
        const dz = pz - (sun.target.position.z || 0);
        if (dx * dx + dz * dz > 40 * 40) {
          sun.position.set(px + 120, 180, pz + 90);
          sun.target.position.set(px, 0, pz);
          sun.target.updateMatrixWorld();
        }
      }

      tickPolice(dt, t, px, pz);

      try { WorldObjects.tick(dt, px, pz); } catch (e) {}
      try { Structures.update(dt, px, pz, mode); } catch (e) {}
      try { Scenery.update(dt); } catch (e) {}
      try { LocationMarkers.tick(dt, camera, px, pz); } catch (e) {}
      try { NPCs.tick(dt, px, pz); } catch (e) {}
      try { NPC_Cars.tick(dt); } catch (e) {}
      try { Blood.tick(dt); } catch (e) {}
      try { CrashFX.tick(dt); } catch (e) {}
      try { tickPlayerCarWreck(dt); } catch (e) {}
      try { Social.tick(dt, px, pz); } catch (e) {}
      try { WorldEvents.tick(dt, px, pz); } catch (e) {}
      try { Kidnap.tick(dt); } catch (e) {}
      try { JobObjectives.tick(dt, px, pz, mode); } catch (e) {}
      try { ObjectiveHUD.tick(px, pz); } catch (e) {}
      try { WalkActions.tick(dt, walker._intentSpeed || 0); } catch (e) {}

      try { if (carMesh) updateDoors(carMesh, dt); } catch (e) {}
      if (tickCarTransit(dt)) {
        try {
          const carY = sampleTerrainMeshHeight(carPos.x, carPos.z);
          carRoot.position.set(carPos.x, carY, carPos.z);
          carRoot.rotation.y = heading;
        } catch (e) {}
        /* still render camera for transit */
        try {
          const camDist = 7.5, camH = 3.2;
          const cx = carPos.x - Math.sin(heading + cameraYaw) * camDist;
          const cz = carPos.z - Math.cos(heading + cameraYaw) * camDist;
          camera.position.lerp(new THREE.Vector3(cx, carPos.y + camH, cz), Math.min(1, dt * 3.5));
          camera.lookAt(carPos.x, carPos.y + 1.2, carPos.z);
        } catch (e) {}
        window.__ph3d_player = walker;
        return;
      }

      window.__ph3d_player = walker;

      if (mode === "drive") {
        if (RIDE) poseRider(dt);
        /* (the seated driver is posed further down, AFTER the car has moved this frame — posing
           here used last frame's car matrix, so at speed the owner lagged behind and slid out) */
        carSitBtn.style.opacity = "0"; carSitBtn.style.pointerEvents = "none";


        /* ── HELICOPTER: spin up the rotors, climb (R / Space / ▲), descend (F / Shift / ▼), fly with W/S, yaw with A/D ── */
        if (model === "helicopter") {
          let f = 0;
          if (input.throttle || keys.KeyW || keys.ArrowUp) f += 1;
          if (input.brake || keys.KeyS || keys.ArrowDown) f -= 1;
          if (input.joyY) f = -input.joyY;
          let yawIn = 0;
          if (input.steerL || keys.KeyA || keys.ArrowLeft) yawIn -= 1;       /* +1 = turn RIGHT */
          if (input.steerR || keys.KeyD || keys.ArrowRight) yawIn += 1;
          if (input.joyX) yawIn = input.joyX;
          let lift = 0;
          if (keys.KeyR || keys.Space || input.pitchUp) lift += 1;
          if (keys.KeyF || keys.ShiftLeft || input.pitchDown) lift -= 1;
          f = Math.max(-1, Math.min(1, f)); yawIn = Math.max(-1, Math.min(1, yawIn));

          const pow = updateHeliRotors(carMesh, 1, dt);
          const ready = pow > 0.75;
          let cy = carRoot.position.y;
          const gnd = Math.max(0, sampleTerrainMeshHeight(carPos.x, carPos.z));
          if (cy == null || !isFinite(cy)) cy = gnd;
          const air = cy > gnd + 0.35;

          const tgtV = ready ? (lift > 0 ? 15 : lift < 0 ? -12 : 0) : 0;
          heliVy += (tgtV - heliVy) * Math.min(1, dt * 2.4);
          cy += heliVy * dt;
          if (cy <= gnd) {
            if (heliVy < -9) { try { CrashFX.impact(carPos.x, gnd, carPos.z, { power: 0.7, color: _carHex() }); CrashFX.shake(0.7, 0.5); } catch (e) {} }
            cy = gnd; heliVy = Math.max(0, heliVy);
          }
          if (cy > 900) { cy = 900; if (heliVy > 0) heliVy = 0; }

          const MAXS = 75;
          if (air) { speed += f * 32 * dt; speed -= speed * 0.35 * dt; }
          else { speed -= speed * Math.min(1, dt * 4); }               /* skids on the ground: no taxiing */
          speed = Math.max(-18, Math.min(MAXS, speed));
          heading += -yawIn * (air ? 1.15 : 0.5) * (ready ? 1 : 0) * dt;
          while (heading > Math.PI) heading -= Math.PI * 2;
          while (heading < -Math.PI) heading += Math.PI * 2;

          carPos.x += Math.sin(heading) * speed * dt; carPos.z += Math.cos(heading) * speed * dt;
          { const wx = wrapFlight(carPos.x), wz = wrapFlight(carPos.z);
            if (wx !== carPos.x || wz !== carPos.z) { camera.position.x += wx - carPos.x; camera.position.z += wz - carPos.z; carPos.x = wx; carPos.z = wz; } }

          heliTilt += ((air ? speed / MAXS * 0.34 : 0) - heliTilt) * Math.min(1, dt * 3);     /* nose down when flying forward */
          heliRoll += ((air ? yawIn * 0.35 : 0) - heliRoll) * Math.min(1, dt * 3);
          carRoot.position.set(carPos.x, cy, carPos.z);
          carRoot.rotation.set(heliTilt, heading, heliRoll, "YXZ");

          const camDist = 16.5;
          const cxp = carPos.x - Math.sin(heading + cameraYaw) * camDist;
          const czp = carPos.z - Math.cos(heading + cameraYaw) * camDist;
          camera.position.lerp(new THREE.Vector3(cxp, cy + 5.5, czp), Math.min(1, dt * 3));
          camera.lookAt(carPos.x, cy + 2, carPos.z);

          if (hudEl) hudEl.textContent = Math.round(Math.abs(speed) * 3.6) + " km/h · ALT " + Math.round(cy - gnd) + " m" + (!ready ? " · SPINNING UP…" : air ? "" : " · HOLD ▲ / R TO LIFT OFF");
          if (RIDE) { try { poseRider(dt); } catch (e) {} }
          window.__ph3d_player = { x: carPos.x, z: carPos.z, yaw: heading, y: cy };
          return;
        }

        /* ── SKYFURY: a real aircraft — taxi, take off, bank + turn, climb/dive, stall, land ─────────
           Nose points along the flight path (nose-up = NEGATIVE euler X for a +Z-forward model). */
        if (model === "skyfury" || (carMesh && carMesh.userData && carMesh.userData.isSkyfury)) {
          const th = (input.throttle || keys.KeyW || keys.ArrowUp) ? 1 : 0;
          const br = (input.brake || keys.KeyS || keys.ArrowDown) ? 1 : 0;
          let steerIn = 0;
          if (input.steerL || keys.KeyA || keys.ArrowLeft) steerIn -= 1;      /* +1 = bank/turn RIGHT */
          if (input.steerR || keys.KeyD || keys.ArrowRight) steerIn += 1;
          if (input.joyX) steerIn = input.joyX;
          let pitchIn = 0;                                                    /* +1 = nose UP */
          if (input.joyY) pitchIn = -input.joyY;
          if (keys.KeyR || keys.Space) pitchIn += 1;
          if (keys.KeyF || keys.ShiftLeft) pitchIn -= 1;
          if (input.pitchUp) pitchIn += 1;                                    /* on-screen CLIMB / DIVE buttons (phones have no R / F keys) */
          if (input.pitchDown) pitchIn -= 1;
          pitchIn = Math.max(-1, Math.min(1, pitchIn));

          const GEAR = 0.85;                                                  /* wheel height: carRoot.y when parked on the ground */
          const VR = 45, VSTALL = 32, VMAX = 220;                             /* rotate speed, stall speed, top speed (m/s) */
          let cy = carRoot.position.y;
          const gnd = Math.max(0, sampleTerrainMeshHeight(carPos.x, carPos.z));          /* the sea is the floor out there, not a pit */
          if (cy == null || !isFinite(cy)) cy = gnd + GEAR;
          const onGround = !jetAir;

          /* throttle / brake / drag */
          if (th) speed += (onGround ? 38 : 60) * dt;
          if (br) speed -= (onGround ? 55 : 30) * dt;
          speed -= speed * (onGround ? 0.01 : 0.12) * dt;
          if (onGround && !th && !br) speed -= Math.sign(speed) * Math.min(Math.abs(speed), 5 * dt);   /* rolling friction */
          speed = Math.max(onGround ? 0 : VSTALL * 0.5, Math.min(VMAX, speed));

          if (onGround) {
            /* taxi / take-off run: wheels on the ground, steer the nose wheel, pull up past rotate speed to fly */
            heading += -steerIn * 0.7 * Math.min(1, speed / 12) * dt;
            jetPitch += (0 - jetPitch) * Math.min(1, dt * 5);
            carRoot.rotation.z += (0 - carRoot.rotation.z) * Math.min(1, dt * 6);
            cy = gnd + GEAR;
            jetVy = 0;
            /* LIFT-OFF: pull up past rotate speed — or just keep the throttle on and the aircraft rotates by itself */
            if (speed >= VR && (pitchIn > 0.2 || speed >= VR * 1.3)) { jetAir = true; jetVy = 5; jetPitch = Math.max(jetPitch, 0.2); }
          } else {
            /* roll to an ANGLE (not a rate), pitch from the stick, turn from the bank */
            const bank = steerIn * 0.85;
            carRoot.rotation.z += (bank - carRoot.rotation.z) * Math.min(1, dt * 3.5);
            jetPitch += pitchIn * 1.0 * dt;
            if (Math.abs(pitchIn) < 0.08) jetPitch *= Math.max(0, 1 - dt * 0.6);           /* hands off: ease level */
            if (speed < VSTALL) jetPitch -= (VSTALL - speed) / VSTALL * 0.9 * dt;          /* stall: nose drops */
            jetPitch = Math.max(-0.85, Math.min(0.75, jetPitch));
            heading += -carRoot.rotation.z * 1.35 * Math.min(1, speed / 60) * dt;
            const climbV = speed * Math.sin(jetPitch);                                     /* nose up = climb */
            const sag = speed < VR ? ((VR - speed) / VR) * 16 : 0;                         /* too slow: it sinks */
            jetVy += ((climbV - sag) - jetVy) * Math.min(1, dt * 3);
            cy += jetVy * dt;
            if (cy <= gnd + GEAR) {                                                         /* touch-down */
              cy = gnd + GEAR;
              if (jetVy < -22) { speed *= 0.5; try { CrashFX.impact(carPos.x, cy, carPos.z, { power: 0.8, color: _carHex() }); CrashFX.shake(0.8, 0.6); } catch (e) {} }
              jetVy = 0; jetAir = false; jetPitch = 0;                                      /* landed: rolls out on the wheels */
            }
          }
          while (heading > Math.PI) heading -= Math.PI * 2;
          while (heading < -Math.PI) heading += Math.PI * 2;

          const fx = Math.sin(heading), fz = Math.cos(heading);
          const hs = speed * Math.cos(jetPitch);                                           /* horizontal speed */
          carPos.x += fx * hs * dt; carPos.z += fz * hs * dt;
          /* leave the map in any direction and you come back in from the other side (camera moves with you: no sweep) */
          { const wx = wrapFlight(carPos.x), wz = wrapFlight(carPos.z);
            if (wx !== carPos.x || wz !== carPos.z) { camera.position.x += wx - carPos.x; camera.position.z += wz - carPos.z; carPos.x = wx; carPos.z = wz; } }
          if (cy > 900) { cy = 900; if (jetVy > 0) jetVy = 0; }

          carRoot.position.set(carPos.x, cy, carPos.z);
          carRoot.rotation.set(-jetPitch, heading, carRoot.rotation.z, "YXZ");           /* nose along its flight path */
          try { updateSkyfuryThrottle(carMesh, th || (speed > VR ? 0.35 : 0)); } catch (e) {}

          /* chase camera behind and slightly above, following the climb a little */
          const camDist = 18.5;
          const camH = cy + 4.5 + jetPitch * 6;
          const cx = carPos.x - Math.sin(heading + cameraYaw) * camDist;
          const cz = carPos.z - Math.cos(heading + cameraYaw) * camDist;
          camera.position.lerp(new THREE.Vector3(cx, camH, cz), Math.min(1, dt * 3.2));
          camera.lookAt(carPos.x, cy + 1.2, carPos.z);

          if (hudEl) hudEl.textContent = Math.round(speed * 3.6) + " km/h · ALT " + Math.round(cy - GEAR - gnd) + " m" + (jetAir ? "" : (speed >= VR * 0.9 ? " · CLIMB ▲ TO TAKE OFF" : " · ON GROUND"));
          if (RIDE) { try { poseRider(dt); } catch (e) {} }
          window.__ph3d_player = { x: carPos.x, z: carPos.z, yaw: heading, y: cy };
          return;
        }

        const th = (input.throttle || keys.KeyW || keys.ArrowUp) ? 1 : 0;
        const br = (input.brake || keys.KeyS || keys.ArrowDown) ? 1 : 0;
        const sL = (input.steerL || keys.KeyA || keys.ArrowLeft) ? 1 : 0;
        const sR = (input.steerR || keys.KeyD || keys.ArrowRight) ? 1 : 0;

        const MAX_SPEED = 55, MAX_REV = -10, ACCEL = 28, BRAKE = 36;
        let a = 0;
        if (th) a += ACCEL;
        if (br) a -= (speed > 0.6 ? BRAKE : ACCEL * 0.55);
        speed += a * dt;
        speed -= speed * 0.5 * dt;
        if (!th && !br) speed -= Math.sign(speed) * Math.min(Math.abs(speed), 2.5 * dt);
        const _arrestMul = ArrestWatch.speedMultiplier();   /* 1 normally, 0.2 during arrest countdown */
        speed = Math.max(MAX_REV * _arrestMul, Math.min(MAX_SPEED * _arrestMul, speed));

        let steerInput = sL - sR;
        /* orbiting the camera steers the car, like orbiting turns the player: it heads where the camera looks */
        const _orb = Math.abs(cameraYaw) > 0.05 ? Math.max(-1, Math.min(1, (cameraYaw - Math.sign(cameraYaw) * 0.05) * 2.4)) * (speed < -0.5 ? -1 : 1) : 0;
        const _orbSteer = !steerInput && Math.abs(speed) > 0.8 && _orb !== 0;
        if (_orbSteer) steerInput = _orb;
        /* wheel lock eases in when you hold a button and snaps back to centre faster when you let go (visual wheels + body roll use `steer`) */
        steer += (steerInput * 0.55 - steer) * Math.min(1, dt * (steerInput ? 7 : 11));
        /* bicycle model: tight turns when slow, but grip limits the sideways acceleration so fast corners are wide arcs, not a spin */
        const _L = Math.max(2.4, carSize.z * 0.62);                               /* wheelbase */
        let _yawRate = speed * Math.tan((steer / 0.55) * 0.40) / _L;
        const _wMax = Math.min(1.0, 13 / Math.max(Math.abs(speed), 1));          /* ~1.3 g grip limit (arcade), and never spin faster than ~57°/s */
        _yawRate = Math.max(-_wMax, Math.min(_wMax, _yawRate));
        heading += _yawRate * dt;
        if (_orbSteer) cameraYaw -= _yawRate * dt;                                  /* the camera holds its view while the car swings round to it */

        let nx = carPos.x + Math.sin(heading) * speed * dt;
        let nz = carPos.z + Math.cos(heading) * speed * dt;
        const res = resolveCarAABBs(nx, nz, heading, carSize.x * 0.5, carSize.z * 0.5, worldAABBs);
        const pushX = res[0] - nx, pushZ = res[1] - nz;
        const pushLen = Math.hypot(pushX, pushZ);
        if (pushLen > 1e-4) {
          /* contact normal = the way the world pushed the car back out; only the speed going into it is lost */
          const nxn = pushX / pushLen, nzn = pushZ / pushLen;
          const fwdX = Math.sin(heading), fwdZ = Math.cos(heading);
          const fDotN = fwdX * nxn + fwdZ * nzn;
          const vn = speed * fDotN;                              /* < 0 = driving into the obstacle */
          if (vn < 0) {
            /* velocity after the hit = old velocity minus the into-obstacle part (heavy: absorb energy) */
            const k = 0.88 * vn;
            const wx = speed * fwdX - k * nxn, wz = speed * fwdZ - k * nzn;
            const wl = Math.hypot(wx, wz) || 1e-6;
            const dir = speed >= 0 ? 1 : -1;                      /* driving forwards or reversing */
            if ((wx * fwdX + wz * fwdZ) * dir / wl > -0.25) {
              /* angled / glancing hit: keep the sliding speed and swing the car along the obstacle */
              let dy = Math.atan2(dir * wx, dir * wz) - heading;
              dy = Math.atan2(Math.sin(dy), Math.cos(dy));
              heading += dy * 0.6;
              speed = dir * wl;
            } else {
              speed = wx * fwdX + wz * fwdZ;                      /* (nearly) head-on: stops / rolls back a little */
            }
            if (-vn > 10 && t - _lastWorldHitT > 0.7) {
              _lastWorldHitT = t;
              try {
                const _pw = Math.min(1.25, -vn / 28);
                CrashFX.impact(carPos.x + fwdX * dir * carSize.z * 0.5, 0.8, carPos.z + fwdZ * dir * carSize.z * 0.5, { power: _pw, color: _carHex(), dir: { x: nxn, z: nzn } });
                if (-vn > 14) { Combat.damage(Math.min(40, (-vn - 12) * 1.3), "car-accident"); CrashFX.hurt(Math.min(1, -vn / 40)); }
                damagePlayerCar((-vn - 8) * 2.4, { dirX: nxn, dirZ: nzn, power: _pw });
              } catch (_) {}
            }
          }
        }
        carPos.x = res[0]; carPos.z = res[1];

        carPos.x = Math.max(-1900, Math.min(1900, carPos.x));
        carPos.z = Math.max(-1900, Math.min(1900, carPos.z));

        const fx = Math.sin(heading), fz = Math.cos(heading);
        const rx = Math.cos(heading), rz = -Math.sin(heading);
        const halfLen = carSize.z * 0.5, halfWid = carSize.x * 0.5;
        const hFront = sampleTerrainMeshHeight(carPos.x + fx * halfLen, carPos.z + fz * halfLen);
        const hBack  = sampleTerrainMeshHeight(carPos.x - fx * halfLen, carPos.z - fz * halfLen);
        const hRight = sampleTerrainMeshHeight(carPos.x + rx * halfWid, carPos.z + rz * halfWid);
        const hLeft  = sampleTerrainMeshHeight(carPos.x - rx * halfWid, carPos.z - rz * halfWid);
        const carY = (hFront + hBack + hLeft + hRight) * 0.25 + 0.02;
        const pitch = Math.atan2(hBack - hFront, carSize.z);
        const roll  = Math.atan2(hRight - hLeft, carSize.x);

        /* suspension: springs on pitch / roll / height. Throttle lifts the nose, braking dives it, steering rolls the body,
           terrain drops and crashes make it hop, and it settles back like real dampers */
        {
          const sdt = Math.min(dt, 0.033);
          const dv = speed - _sp0;                                                                           /* speed change THIS frame */
          const acc = Math.max(-80, Math.min(40, dv / Math.max(sdt, 0.001)));
          /* a crash is a sudden one-frame drop in speed (braking only sheds ~1 m/s per frame, so it never counts) */
          if (-dv > Math.max(4.5, Math.abs(_sp0) * 0.22)) { _susYV += Math.min(2.2, -dv * 0.12); _camKick = Math.min(1.5, _camKick + 0.7); }
          _sp0 = speed;
          _susPV += (((-acc * 0.0042) - _susP) * 70 - _susPV * 8.5) * sdt; _susP += _susPV * sdt;
          const lat = Math.max(-1, Math.min(1, steer)) * Math.min(1, Math.abs(speed) / 26);
          _susRV += (((lat * 0.07) - _susR) * 60 - _susRV * 7.5) * sdt; _susR += _susRV * sdt;
          if (_prevCarY != null) _susYV -= Math.max(-1, Math.min(1, carY - _prevCarY)) * 22;                       /* body lags terrain changes (bumps, crests) */
          _prevCarY = carY;
          _susYV += ((-_susY) * 95 - _susYV * 11) * sdt; _susY += _susYV * sdt;
          _susY = Math.max(-0.14, Math.min(0.3, _susY)); _susP = Math.max(-0.12, Math.min(0.12, _susP)); _susR = Math.max(-0.12, Math.min(0.12, _susR));
        }
        carRoot.position.set(carPos.x, carY + _susY, carPos.z);
        carRoot.rotation.set(pitch + _susP, heading, -roll + _susR, "YXZ");

        if (!RIDE) {
          /* driver stays locked to the seat (follows the car's pitch/roll) using THIS frame's car matrix */
          try {
            carRoot.updateMatrixWorld(true);
            const sp = doorPoints(carMesh, "left").seat;
            const w = carRoot.localToWorld(new THREE.Vector3(sp.x, sp.y, sp.z));
            poseSeated(dt, { x: w.x, z: w.z, y: w.y }, heading);
          } catch (e) { character.visible = false; }
        }

        wheelRot += (speed * dt / 0.44) * 0.42;
        if (wheelRot > Math.PI * 2) wheelRot -= Math.PI * 2;
        if (carMesh.userData && carMesh.userData.isNK250) {
          const sf = Math.min(1, Math.abs(speed) / 20);
          const targetLean = -steer * 0.8 * sf;   /* steer>0 = left → lean left */
          carMesh.rotation.z += (targetLean - carMesh.rotation.z) * Math.min(1, dt * 6);
        }
        if (carMesh.userData && carMesh.userData.isHoverboard) {
          const u = carMesh.userData, sf = Math.min(1, Math.abs(speed) / 15);
          carMesh.rotation.z += (-steer * 0.7 * sf - carMesh.rotation.z) * Math.min(1, dt * 6);
          const hb = u.hoverBoard;
          if (hb) hb.position.y = 0.34 + Math.sin(t * 1.5) * 0.03 + Math.sin(t * 3.1) * 0.006;
          u.spinners[0].rotation.y += dt * 15; u.spinners[1].rotation.y -= dt * 15;
        }
        const ws = carMesh.userData && carMesh.userData.wheels;
        if (ws) {
          for (const w of ws) {
            if (w.spin && w.pivot) { if (w.spinZ) w.spin.rotation.z = -wheelRot; else w.spin.rotation.x = wheelRot; if (w.steer) w.pivot.rotation.y = steer; }
            else if (w.mesh) { if (w.spinZ) w.mesh.rotation.z = -wheelRot; else w.mesh.rotation.x = wheelRot; }
          }
        }

        if (carWing) {
          const rise = Math.min(Math.abs(speed) / 95, 1) * 0.18;
          carWing.position.y = 1.00 + rise;
          carWing.rotation.z = -0.14 - rise * 1.2;
          if (carWingLight) carWingLight.material.emissiveIntensity = 0.3 + Math.min(Math.abs(speed) / 95, 1) * 0.9;
        }

        if (model === "scrappy") {
          const dp = carMesh.userData && carMesh.userData.doorPivot;
          if (dp) {
            dp.rotation.y = -0.035 + Math.sin(t * 13.0) * 0.024 + Math.sin(t * 27.7) * 0.010;
            dp.rotation.x = Math.sin(t * 19.3) * 0.006;
            dp.position.y = 0.72 + Math.abs(Math.sin(t * 19.0)) * 0.008;
          }
          const ws2 = carMesh.userData && carMesh.userData.wheels;
          if (ws2 && ws2[0] && ws2[0].shaky) {
            ws2[0].pivot.rotation.z = Math.sin(t * 22.0) * 0.105;
            ws2[0].pivot.rotation.y = Math.sin(t * 15.5) * 0.075;
            ws2[0].pivot.position.y = 0.36 + Math.abs(Math.sin(t * 11.0)) * 0.022;
          }
        }

        /* GTA-style chase camera: close and low so the car fills the frame next to the player, swings out behind it in turns,
           widens the FOV with speed (speedFx), never dips under a hill, and jolts when you crash */
        const tgtHead = heading + cameraYaw;
        if (_camHS == null || Math.abs(_adiff(tgtHead, _camHS)) > 2.6) _camHS = tgtHead;
        const spd = Math.abs(speed), sk = Math.min(1, spd / 45);
        _camHS += _adiff(tgtHead, _camHS) * (1 - Math.exp(-dt * 6.5));                       /* trails the car's heading a little (same at every speed) */
        _cf.set(Math.sin(_camHS), 0, Math.cos(_camHS));
        _cr.set(Math.cos(_camHS), 0, -Math.sin(_camHS));
        _camKick *= Math.exp(-dt * 5);
        const dist = 6.6 + _camKick * 0.5;                                                    /* the SAME camera distance and height whether crawling or flat out */
        const h = 2.05 + cameraPitch * 4.2;
        _camP.set(carPos.x - _cf.x * dist, carY + _susY + h, carPos.z - _cf.z * dist);
        {                                                                                     /* keep the whole car->camera line above the terrain */
          const base = carY + 1.4; let need = _camP.y;
          for (let k = 1; k <= 6; k++) {
            const u = k / 6, gx = carPos.x + (_camP.x - carPos.x) * u, gz = carPos.z + (_camP.z - carPos.z) * u;
            const yN = base + ((sampleTerrainMeshHeight(gx, gz) + 0.9) - base) / u;
            if (yN > need) need = yN;
          }
          _camP.y = need;
        }
        const kxz = 1, ky = 1 - Math.exp(-dt * (_camP.y > camera.position.y ? 16 : 7));
        camera.position.x += (_camP.x - camera.position.x) * kxz;
        camera.position.z += (_camP.z - camera.position.z) * kxz;
        camera.position.y += (_camP.y - camera.position.y) * ky;
        camera.position.y = Math.max(camera.position.y, sampleTerrainMeshHeight(camera.position.x, camera.position.z) + 0.8);
        if (_camKick > 0.02) { camera.position.y += Math.sin(t * 70) * 0.06 * _camKick; camera.position.x += Math.cos(t * 63) * 0.05 * _camKick; }
        _camL.set(carPos.x + _cf.x * 6.5, carY + _susY + 1.2, carPos.z + _cf.z * 6.5);
        camera.up.set(0, 1, 0);
        if (!_camLSinit || _camLS.distanceToSquared(_camL) > 900) { _camLS.copy(_camL); _camLSinit = true; }  /* snap on first frame / after a teleport */
        _camLS.lerp(_camL, Math.min(1, dt * 6.0));                                                              /* softened look target */
        camera.lookAt(_camLS);

        if (hudEl) {
          let hud = Math.round(Math.abs(speed) * 3.6) + " km/h";
          if (model === "chiron") {
            const rpm = (1.0 + Math.min(Math.abs(speed) / 95, 1) * 7.5).toFixed(1);
            hud += "  ·  " + rpm + "k rpm";
          }
          hudEl.textContent = hud;
        }
      } else {
        character.visible = true;
        let horizSpeed = 0;
        refreshCarSeats();
        /* nearest car seat (bonnet / roof) within reach, else ground-sit */
        walker.nearSeat = null;
        if (!walker.sitting && !walker.ragdoll) {
          let bd = 1.9 * 1.9;
          for (const seat of carSeats) {
            const sx = seat.x - walker.x, sz = seat.z - walker.z, d2 = sx * sx + sz * sz;
            if (d2 < bd) { bd = d2; walker.nearSeat = seat; }
          }
        }
        if (walker.ragdoll) {
          carSitBtn.style.opacity = "0"; carSitBtn.style.pointerEvents = "none";
        } else {
          carSitBtn.textContent = walker.sitting ? "STAND UP"
            : (walker.nearSeat ? walker.nearSeat.label : "SIT HERE");
          carSitBtn.style.opacity = "1"; carSitBtn.style.pointerEvents = "auto";
        }
        /* walking input while sitting on the ground stands you back up */
        if (walker.sitting && walker.sitting.ground) {
          const _jx = input.joyX || 0, _jy = input.joyY || 0;
          const _k = (keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || keys.ArrowUp || keys.ArrowDown || keys.ArrowLeft || keys.ArrowRight);
          if (Math.hypot(_jx, _jy) > 0.35 || _k) walker.sitting = null;
        }

        if (walker.sitting) {
          const dx = Math.abs(walker.x - walker.sitting.x);
          const dz = Math.abs(walker.z - walker.sitting.z);
          if (dx * dx + dz * dz > 1.2 * 1.2) walker.sitting = null;
        }

        if (walker.sitting) {
          walker.x = walker.sitting.x; walker.z = walker.sitting.z;
          walker.y = walker.sitting.y - HIP_HEIGHT + 0.10;
          walker.yaw = walker.sitting.yaw;
          walker.vy = 0; walker.onGround = true;
          /* pose the avatar: same seat maths as ThirdPersonControls */
          walker.state = "sitting";
          walker.sitTarget = { x: walker.sitting.x, z: walker.sitting.z, h: walker.sitting.y, yaw: walker.sitting.yaw };
          walker.level = 0;
          walker._groundInfo = (gx, gz) => ({ y: sampleTerrainMeshHeight(gx, gz) });
          walker._ul = () => {};
          walker.rig = charRig;
          walker._intentSpeed = 0;
          character.position.set(walker.x, walker.y, walker.z);
          character.rotation.y = walker.yaw;
          try { Animator.animate(walker, dt); } catch (err) { console.error("[sit animate]", err); }
          try { window.__ph3d_playerActions && window.__ph3d_playerActions.tick(walker, dt); } catch (e) {}   /* held items stay posed while seated */
        } else {
          walker.sitTarget = null;
          if (charRig.hips) { charRig.hips.rotation.set(0, 0, 0); charRig.hips.position.y = HIP_HEIGHT; }
          if (charRig.spine) charRig.spine.rotation.set(0, 0, 0);
          if (charRig.legL && charRig.legL.hip) charRig.legL.hip.rotation.z = 0;
          if (charRig.legR && charRig.legR.hip) charRig.legR.hip.rotation.z = 0;
          if (charRig.legL && charRig.legL.ankle) charRig.legL.ankle.rotation.x = 0;
          if (charRig.legR && charRig.legR.ankle) charRig.legR.ankle.rotation.x = 0;
          if (charRig.armL && charRig.armL.shoulder) charRig.armL.shoulder.rotation.z = 0;
          if (charRig.armR && charRig.armR.shoulder) charRig.armR.shoulder.rotation.z = 0;

          let mx = input.joyX, mz = input.joyY;
          if (keys.KeyW || keys.ArrowUp) mz -= 1;
          if (keys.KeyS || keys.ArrowDown) mz += 1;
          if (keys.KeyA || keys.ArrowLeft) mx -= 1;
          if (keys.KeyD || keys.ArrowRight) mx += 1;
          const jm = Math.sqrt(mx * mx + mz * mz);
          if (jm > 1) { mx /= jm; mz /= jm; }

          HeroPowers.update(dt, _heroCtx());
          const run = walkRunHold || !!(keys.ShiftLeft || keys.ShiftRight);
          const _jetFly = jet.on && !walker.onGround;
          const sp = (_jetFly ? WALK_SPEED * (hasWingFlight() ? (run ? WING_FLIGHT.driveRun : WING_FLIGHT.driveWalk) : (run ? 7.5 : 5)) : (run ? WALK_SPEED * 1.7 : WALK_SPEED)) * (window.__ph3d_moveSpeed || 1) * HeroPowers.speedMul * (walker._carryMul || 1) * (Weather.walkMul || 1);

          const camFx = Math.sin(walkCameraYaw), camFz = Math.cos(walkCameraYaw);
          const camRx = Math.cos(walkCameraYaw), camRz = -Math.sin(walkCameraYaw);
          const worldDirX = camFx * (-mz) - camRx * mx;
          const worldDirZ = camFz * (-mz) - camRz * mx;

          try { Sfx.stepTick(dt, jm > 0.15 && walker.onGround && !jet.on, run); } catch (_) {}
          if (gunOutNow() && !_jetFly) {
            /* gun out: face the crosshair direction, move relative to the camera (strafe) */
            let dYawA = walkCameraYaw - walker.yaw;
            while (dYawA > Math.PI) dYawA -= TAU;
            while (dYawA < -Math.PI) dYawA += TAU;
            walker.yaw += dYawA * Math.min(1, dt * 18);
          } else if (jm > 0.15) {
            const targetYaw = Math.atan2(worldDirX, worldDirZ);
            let dYaw = targetYaw - walker.yaw;
            while (dYaw > Math.PI) dYaw -= TAU;
            while (dYaw < -Math.PI) dYaw += TAU;
            const turnRate = run ? 14 : 10;
            walker.yaw += dYaw * Math.min(1, dt * turnRate);
          }

          const _arrestMul = ArrestWatch.speedMultiplier();
          const moveX = worldDirX * sp * _arrestMul * dt;
          const moveZ = worldDirZ * sp * _arrestMul * dt;
          const _dtSafe = Math.max(1e-4, Math.min(dt, 0.05));
          horizSpeed = Math.hypot(moveX, moveZ) / _dtSafe;

          let nx = walker.x + moveX;
          let nz = walker.z + moveZ;

          const res = resolveAABBs(nx, nz, WALK_RADIUS, worldAABBs, walker.y);
          walker.x = res[0]; walker.z = res[1];

          /* NPC cars are not solid. You walk through them; they only hit NPC pedestrians. */

          const dxC = walker.x - carPos.x;
          const dzC = walker.z - carPos.z;
          const cH = Math.cos(heading), sH = Math.sin(heading);
          const localX = dxC * cH - dzC * sH;
          const localZ = dxC * sH + dzC * cH;
          const halfW = carSize.x * 0.5, halfL = carSize.z * 0.5;
          const TOUCH_SKIN = 0.25;
          const reachW = halfW + Math.max(0.05, WALK_RADIUS - TOUCH_SKIN);
          const reachL = halfL + Math.max(0.05, WALK_RADIUS - TOUCH_SKIN);
          const insideX = Math.abs(localX) < reachW;
          const insideZ = Math.abs(localZ) < reachL;
          let groundLevel = sampleTerrainMeshHeight(walker.x, walker.z);

          for (const p of walkablePlatforms) {
            if (walker.x > p.minX && walker.x < p.maxX && walker.z > p.minZ && walker.z < p.maxZ) {
              if (walker.y >= p.top - 0.15) groundLevel = Math.max(groundLevel, p.top);
            }
          }

          if (insideX && insideZ) {
            if (CAN_STAND_ON && walker.y >= roofHeight - 0.30 + groundLevel - getTerrainHeight(carPos.x, carPos.z)) {
              const relZ = localZ / carSize.z;
              if (relZ > 0.30) groundLevel = Math.max(groundLevel, getTerrainHeight(carPos.x, carPos.z) + carSize.y * surf.hood);
              else if (relZ < -0.30) groundLevel = Math.max(groundLevel, getTerrainHeight(carPos.x, carPos.z) + carSize.y * surf.trunk);
              else groundLevel = Math.max(groundLevel, getTerrainHeight(carPos.x, carPos.z) + carSize.y * surf.roof);
            } else {
              const overlapX = reachW - Math.abs(localX);
              const overlapZ = reachL - Math.abs(localZ);
              let lxW = localX, lzW = localZ;
              if (overlapX < overlapZ) { const sgn = (Math.abs(prevLocalX) > 1e-4) ? Math.sign(prevLocalX) : Math.sign(lxW || 1); lxW = sgn * reachW; }
              else { const sgn = (Math.abs(prevLocalZ) > 1e-4) ? Math.sign(prevLocalZ) : Math.sign(lzW || 1); lzW = sgn * reachL; }
              walker.x = carPos.x + lxW * cH + lzW * sH;
              walker.z = carPos.z - lxW * sH + lzW * cH;
            }
          }
          prevLocalX = localX; prevLocalZ = localZ;

          if (!walker.ragdoll) {
            if (jet.on) {
              const _wings = hasWingFlight();
              const want = (jet.thrust || keys.Space) && (_wings || jet.fuel > 0);
              if (want) {
                if (walker.onGround) { walker.onGround = false; walker.y += 0.05; walker.vy = Math.max(walker.vy, 2); }
                walker.vy = _wings ? Math.min(WING_FLIGHT.climb, walker.vy + WING_FLIGHT.accel * dt) : Math.min(14, walker.vy + 50 * dt);
                if (!_wings) jet.fuel = Math.max(0, jet.fuel - dt * 0.2);
              } else if (!walker.onGround) {
                walker.vy = Math.max(-7, walker.vy - 14 * dt);
              }
              if (walker.onGround || !want) jet.fuel = Math.min(1, jet.fuel + dt * (walker.onGround ? 0.5 : 0.04));
              walkFlyBtn.textContent = hasWingFlight() ? "WINGS" : "JETPACK " + Math.round(jet.fuel * 100) + "%";
            }
            const _wf2 = hasWingFlight();
            jetVis.update(dt, jet.on && !_wf2, jet.on && !_wf2 && (jet.thrust || keys.Space) && jet.fuel > 0);
            if (jet.on && !walker.onGround) {                 /* flying (jetpack / wings): same looping world as the jet */
              const wx = wrapFlight(walker.x), wz = wrapFlight(walker.z);
              if (wx !== walker.x || wz !== walker.z) { camera.position.x += wx - walker.x; camera.position.z += wz - walker.z; walker.x = wx; walker.z = wz; }
            }
            if (!walker.onGround) {
              walker.vy -= (jet.on ? 0 : 20) * dt;
              walker.y += walker.vy * dt;
              if (walker.vy <= 0 && walker.y <= groundLevel) { walker.y = groundLevel; walker.vy = 0; walker.onGround = true; }
            } else { walker.y = groundLevel; }

            character.position.set(walker.x, walker.y, walker.z);
            character.rotation.y = walker.yaw;

            walker._intentSpeed = horizSpeed;
            walker.rig = charRig;
            walker.vel = { y: walker.vy };
            walker.state = walker.sitting ? "sitting" : "standing";
            walker.running = walkRunHold;
            walker._ul = () => {};

            try {
              walkerWeapons.update(dt, walkerWeapons.isArmed() ? WalkActions.targets() : []);
              Animator.animate(walker, dt);
              if (window.__ph3d_playerActions) {
                try { window.__ph3d_playerActions.tick(walker, dt); } catch (e) {}
              }
            } catch (err) { console.error("[walk update] Animator crashed:", err); }

            /* jetpack flight pose: lean/lie forward into the air, pivoting about the hips */
            {
              const flying = jet.on && !walker.onGround;
              const want = flying ? 0.22 + Math.min(1, horizSpeed / 4) * (JET_SWIM_ANGLE - 0.22) : 0;   /* same head-first angle as swimming */
              jet.tilt += (want - jet.tilt) * Math.min(1, dt * 6);
              if (jet.tilt < 0.002 && !flying) jet.tilt = 0;
              character.rotation.order = "YXZ";
              character.rotation.x = jet.tilt;
              const HP = 1.0, c = Math.cos(jet.tilt), sn = Math.sin(jet.tilt);
              character.position.y = walker.y + HP * (1 - c);
              character.position.x = walker.x - Math.sin(walker.yaw) * HP * sn;
              character.position.z = walker.z - Math.cos(walker.yaw) * HP * sn;
              if (flying && charRig.legL && charRig.legL.hip && charRig.legR && charRig.legR.hip) {
                charRig.legL.hip.rotation.x = 0.15; charRig.legR.hip.rotation.x = 0.15;
              }
            }
          }
        }

        try { Structures.enforce(); } catch (e) {}

        if (walker.y < -5 && !walker.ragdoll) {
          if (window.__ph3d_phone) window.__ph3d_phone._toast("You fell in the water!");
          walker.x = SPAWN_X; walker.z = SPAWN_Z;
          walker.y = sampleTerrainMeshHeight(SPAWN_X, SPAWN_Z);
          walker.vy = 0;
        }

        const camBack = 5.0;
        const camH = Math.max(1.4, walker.y + 2.6 + walker.pitch * 1.8);
        const camX = walker.x - Math.sin(walkCameraYaw) * camBack;
        const camZ = walker.z - Math.cos(walkCameraYaw) * camBack;
        const targetY = walker.y + 0.9;
        /* While flying the avatar moves up to ~64 m/s. A follow rate of 8/s lets the camera trail ~8 m behind
           (the "lag"), so it follows much tighter in the air. */
        const _flyCam = jet.on && !walker.onGround;
        const _gunCam = gunOutNow() && !_flyCam;
        /* aiming (AIM button) pulls the camera in and zooms; only while a gun is out on foot */
        _adsK += (((_gunCam && walker.aiming) ? 1 : 0) - _adsK) * Math.min(1, dt * 11);
        if (!_gunCam && walker.aiming) walker.aiming = false;
        {
          const cw = walkerWeapons.current, zt = 1 + _adsK * (cw === "sniper" ? 2.6 : cw === "bazooka" ? 1.15 : cw === "shotgun" ? 1.2 : 1.45);
          if (Math.abs(camera.zoom - zt) > 0.003) { camera.zoom = zt; camera.updateProjectionMatrix(); }
          const sc = (_adsK > 0.6 && cw === "sniper") ? "block" : "none";
          if (_scopeEl.style.display !== sc) _scopeEl.style.display = sc;
          /* Keep shoot / aim buttons above the scope vignette while sniping */
          if (sc === "block") {
            try {
              const fire = document.getElementById("ph3d-walk-attack") || document.getElementById("ph3d-fire");
              const aim = document.getElementById("ph3d-aim-btn");
              if (fire) { fire.style.zIndex = "40"; fire.style.visibility = "visible"; fire.style.opacity = "1"; if (fire.style.display === "none") fire.style.display = "block"; }
              if (aim) { aim.style.zIndex = "40"; aim.style.visibility = "visible"; aim.style.opacity = "1"; }
            } catch (e) {}
          }
        }
        if (_gunCam) {
          /* Over-the-shoulder aim camera: it looks ALONG the aim line, so the crosshair is never on the player */
          const pp = walker.pitch || 0, cpp = Math.cos(pp), spp = Math.sin(pp);
          const fx = Math.sin(walkCameraYaw) * cpp, fy = spp, fz = Math.cos(walkCameraYaw) * cpp;
          const rx = Math.cos(walkCameraYaw), rz = -Math.sin(walkCameraYaw);
          /* Player locked on RIGHT of screen; larger lateral offset so body never covers crosshair.
             Aiming only pulls the camera IN (more sideways angle), so the player stays off the crosshair. */
          const bk = 2.85 - 0.75 * _adsK;
          _aimCamP.set(
            walker.x - fx * bk + rx * 1.25 * walkShoulder,
            walker.y + 1.55 - fy * bk + 0.22,
            walker.z - fz * bk + rz * 1.25 * walkShoulder);
          const gh = sampleTerrainMeshHeight(_aimCamP.x, _aimCamP.z) + 0.45;
          if (_aimCamP.y < gh) _aimCamP.y = gh;
          camera.position.lerp(_aimCamP, Math.min(1, dt * 16));
          camera.lookAt(camera.position.x + fx * 50, camera.position.y + fy * 50, camera.position.z + fz * 50);
        } else {
          _walkCamP.set(camX, camH, camZ);
          camera.position.lerp(_walkCamP, Math.min(1, dt * (_flyCam ? 28 : 8)));
          camera.lookAt(walker.x, targetY, walker.z);
        }

        if (hudEl) hudEl.textContent = Math.round(horizSpeed * 3.6) + " km/h";
      }

      if (mode !== "walk" && (_adsK > 0 || camera.zoom !== 1)) { _adsK = 0; walker.aiming = false; camera.zoom = 1; camera.updateProjectionMatrix(); _scopeEl.style.display = "none"; }

      let planeBest = null;
      let planeBd = 22 * 22;
      for (const g of planeGates) {
        const _rp = (mode === "walk") ? walker : carPos;
        const dx = g.x - _rp.x, dz = g.z - _rp.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < planeBd) { planeBd = d2; planeBest = g; }
      }
      nearPlaneGate = planeBest;

      if (mode === "drive") {
        if (walkEnterBtn) walkEnterBtn.style.display = "none";
        if (grabBtn) grabBtn.style.display = "none";
        /* Let the player chat with pedestrians from a stopped/slow vehicle.
           Do not hide the talk control in drive mode: the old code did, making
           NPC chat impossible unless the player got out first. */
        let carNpc = null;
        if (Math.abs(speed) < 2.2) {
          try { carNpc = NPCs.nearest(carPos.x, carPos.z, 4.8); } catch (e) {}
        }
        if (walkTalkBtn) {
          if (carNpc) {
            walkTalkBtn._npc = carNpc;
            walkTalkBtn.textContent = "CHAT";
            walkTalkBtn.style.display = "block";
            walkRelBtn._npc = carNpc; walkRelBtn.style.display = "none";
          } else {
            walkTalkBtn._npc = null;
            walkTalkBtn.style.display = "none";
            walkRelBtn._npc = null; walkRelBtn.style.display = "none";
          }
        }
        let best = null, bd = 22 * 22;
        for (const c of compounds) {
          const dx = c.x - carPos.x, dz = c.z - carPos.z;
          const d = dx * dx + dz * dz;
          if (d < bd) { bd = d; best = c; }
        }
        nearGate = best;
        if (enterBtn) {
          if (nearPlaneGate) { enterBtn.style.display = "flex"; enterBtn.textContent = "ENTER · AIRPLANE"; }
          else if (nearGate) { enterBtn.style.display = "flex"; enterBtn.textContent = "ENTER \u00B7 " + nearGate.lm.name; }
          else { enterBtn.style.display = "none"; }
        }
      } else {
        if (enterBtn) enterBtn.style.display = "none";

        /* Kidnap grab button — show above talk btn when downed NPC nearby */
        if (!Kidnap.isHolding()) {
          try {
            const grabTarget = Kidnap.nearestTarget(walker.x, walker.z, 2.6);
            if (grabTarget) {
              grabBtn._target = grabTarget;
              grabBtn.textContent = "GRAB · " + ((grabTarget.roleDef && grabTarget.roleDef.label) || "PEDESTRIAN").toUpperCase();
              grabBtn.style.display = "block";
            } else {
              grabBtn._target = null;
              grabBtn.style.display = "none";
            }
          } catch (e) { grabBtn.style.display = "none"; }
        } else {
          grabBtn.style.display = "none";
        }

        let npcNear = null;
        try { npcNear = NPCs.nearest(walker.x, walker.z, 2.5); } catch (e) {}

        if (npcNear) {
          walkTalkBtn._npc = npcNear;
          walkTalkBtn.style.display = "block";
          walkRelBtn._npc = npcNear; walkRelBtn.style.display = "none";
          if (walkEnterBtn) walkEnterBtn.style.display = "none";
          nearGate = null;
        } else {
          walkTalkBtn._npc = null;
          walkTalkBtn.style.display = "none";
          walkRelBtn._npc = null; walkRelBtn.style.display = "none";

          let wbest = null, wbd = 28 * 28;
          for (const c of compounds) {
            const dx = c.x - walker.x, dz = c.z - walker.z;
            const d = dx * dx + dz * dz;
            if (d < wbd) { wbd = d; wbest = c; }
          }
          nearGate = wbest;
          if (walkEnterBtn) {
            if (nearPlaneGate) { walkEnterBtn.style.display = "block"; walkEnterBtn.textContent = "ENTER \u00B7 AIRPLANE"; }
            else if (wbest) { walkEnterBtn.style.display = "block"; walkEnterBtn.textContent = "ENTER \u00B7 " + wbest.lm.name; }
            else walkEnterBtn.style.display = "none";
          }
        }
      }
    },
  };
}
