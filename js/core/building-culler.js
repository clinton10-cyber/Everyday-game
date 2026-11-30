/* building-culler.js — show city building chunks only when they are in
   camera line-of-sight (frustum) and within range. On flight (jetpack in
   the air, Skyfury, or camera high above the ground) every chunk is shown
   so the skyline stays complete. Collision AABBs / landmarks are never
   touched — the game always knows where buildings are; only the meshes
   are hidden to cut draw calls and GPU work.

   Usage:
     const culler = createBuildingCuller(camera, meshes, opts);
     culler.update(dt, { flying: bool, altitude: number });
     culler.dispose();   // restores visibility
*/
import * as THREE from "three";

const _frustum = new THREE.Frustum();
const _proj = new THREE.Matrix4();
const _sphere = new THREE.Sphere();

export function createBuildingCuller(camera, meshes, opts) {
  opts = opts || {};
  /* ground range: how far a chunk centre can be before it is hidden */
  const range = opts.range != null ? opts.range : 420;
  /* once flying this high (metres) force full skyline */
  const flyAlt = opts.flyAlt != null ? opts.flyAlt : 18;
  const interval = opts.interval != null ? opts.interval : 0.2;
  const hysteresis = 0.88;   /* re-show a little earlier than we hide */

  const entries = [];
  for (let i = 0; i < (meshes || []).length; i++) {
    const m = meshes[i];
    if (!m || !m.isMesh) continue;
    /* ensure bounding sphere exists so frustum tests are cheap */
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    const bs = m.geometry.boundingSphere;
    entries.push({
      mesh: m,
      cx: bs ? bs.center.x + m.position.x : m.position.x,
      cy: bs ? bs.center.y + m.position.y : m.position.y,
      cz: bs ? bs.center.z + m.position.z : m.position.z,
      r: bs ? bs.radius : 80,
      hidden: false,
    });
  }

  let acc = 0;
  let lastFlying = false;
  const stats = { hidden: 0, shown: 0, total: entries.length };

  function showAll() {
    let n = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.hidden) { e.mesh.visible = true; e.hidden = false; }
      n++;
    }
    stats.hidden = 0; stats.shown = n;
  }

  function update(dt, state) {
    acc += dt || 0;
    const flying = !!(state && (state.flying || (state.altitude != null && state.altitude > flyAlt)));
    /* flying → always show the full city (user request) */
    if (flying) {
      if (!lastFlying) showAll();
      lastFlying = true;
      acc = 0;
      return;
    }
    lastFlying = false;
    if (acc < interval) return;
    acc = 0;

    camera.updateMatrixWorld(true);
    _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_proj);

    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    let hidden = 0, shown = 0;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const dx = e.cx - cx, dy = e.cy - cy, dz = e.cz - cz;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) - e.r;
      const limit = e.hidden ? range * hysteresis : range;

      let inView = false;
      if (dist < limit) {
        _sphere.center.set(e.cx, e.cy, e.cz);
        _sphere.radius = e.r + 4;   /* small pad so edge buildings don't pop */
        inView = _frustum.intersectsSphere(_sphere);
      }

      if (inView) {
        if (e.hidden) { e.mesh.visible = true; e.hidden = false; }
        shown++;
      } else {
        if (!e.hidden) { e.mesh.visible = false; e.hidden = true; }
        hidden++;
      }
    }
    stats.hidden = hidden; stats.shown = shown;
  }

  function dispose() {
    showAll();
    entries.length = 0;
  }

  return { update, dispose, stats, showAll };
}
