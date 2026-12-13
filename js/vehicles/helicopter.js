/* helicopter.js — HELICOPTER (procedural, from the Estate helipad model).
   Forward = +Z. userData.isHelicopter / isAircraft; rotorMain + rotorTail spin through updateHeliRotors().
   Cockpit seat marker at userData.seatLocal for the rider mount. */
import * as THREE from "three";

export function buildHelicopter(body = "#f3f6f8", rim = "#123a5e") {
  const root = new THREE.Group();
  root.name = "helicopter";
  const L = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  const mBody = L(new THREE.Color(body).getHex()), mNavy = L(new THREE.Color(rim).getHex()), mDark = L(0x2b2f34), mMetal = L(0xb6bcc2);
  const mGlass = L(0x22384c, { transparent: true, opacity: 0.8 }), mRed = L(0xb63b32);
  const mGlow = new THREE.MeshBasicMaterial({ color: 0xffe6a8 });
  const BOX = new THREE.BoxGeometry(1, 1, 1), SPH = new THREE.SphereGeometry(0.5, 14, 10);
  const add = (geo, m, sx, sy, sz, x, y, z, parent) => {
    const me = new THREE.Mesh(geo, m); me.scale.set(sx, sy, sz); me.position.set(x, y, z);
    me.castShadow = true; (parent || root).add(me); return me;
  };

  add(SPH, mBody, 2.9, 3.2, 6.6, 0, 2.05, 0);                       // fuselage
  add(SPH, mNavy, 2.6, 1.6, 5.4, 0, 1.35, 0.2);                     // belly
  add(SPH, mGlass, 2.45, 1.9, 2.9, 0, 2.45, 2.25);                  // canopy
  add(SPH, mBody, 1.9, 1.5, 1.6, 0, 1.95, 3.35);                    // nose
  add(BOX, mDark, 2.1, 0.9, 2.6, 0, 3.55, -0.3);                    // engine housing
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.26, 6.4, 10), mBody);
  boom.rotation.x = Math.PI / 2; boom.position.set(0, 2.4, -5.6); boom.castShadow = true; root.add(boom);
  add(BOX, mBody, 0.2, 1.9, 1.3, 0, 3.15, -8.4);                    // tail fin
  add(BOX, mBody, 2.4, 0.16, 0.85, 0, 2.55, -7.9);                  // stabiliser
  for (const sx of [-1.35, 1.35]) {                                 // skids + struts
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.6, 8), mMetal);
    skid.rotation.x = Math.PI / 2; skid.position.set(sx, 0.3, 0.1); root.add(skid);
    for (const sz of [-1.5, 1.5]) { const s = add(BOX, mMetal, 0.14, 1.0, 0.14, sx * 0.78, 0.8, sz); s.rotation.z = sx > 0 ? -0.3 : 0.3; }
  }
  for (const sx of [-1.42, 1.42]) add(BOX, mNavy, 0.06, 1.5, 2.0, sx, 2.0, 0.4);   // doors
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.9, 8), mDark, 1, 1, 1, 0, 4.15, -0.3);   // mast

  const rotorMain = new THREE.Group(); rotorMain.position.set(0, 4.6, -0.3); root.add(rotorMain);
  rotorMain.add(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12), mDark));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const bl = add(BOX, mDark, 11.5, 0.09, 0.55, Math.cos(a) * 5.75, 0, -Math.sin(a) * 5.75, rotorMain); bl.rotation.y = a;
  }
  const rotorTail = new THREE.Group(); rotorTail.position.set(0.35, 3.2, -8.5); root.add(rotorTail);
  for (let i = 0; i < 2; i++) { const tb = add(BOX, mDark, 0.1, 2.6, 0.3, 0, 0, 0, rotorTail); tb.rotation.z = i * Math.PI / 2; }

  add(SPH, mRed, 0.24, 0.24, 0.24, -2.6, 2.2, -1.0);                // nav lights
  add(SPH, mGlow, 0.24, 0.24, 0.24, 2.6, 2.2, -1.0);

  root.userData.isHelicopter = true;
  root.userData.isAircraft = true;
  root.userData.rotorMain = rotorMain;
  root.userData.rotorTail = rotorTail;
  root.userData.pow = 0;
  root.userData.seatLocal = { x: 0, y: 1.95, z: 1.55 };
  return root;
}

/* target 1 = engine on (rotors spin up), 0 = spin down */
export function updateHeliRotors(mesh, target, dt) {
  const u = mesh && mesh.userData; if (!u || !u.rotorMain) return 0;
  u.pow += ((target ? 1 : 0) - u.pow) * Math.min(1, dt * (target ? 0.7 : 0.45));
  u.rotorMain.rotation.y += u.pow * dt * 38;
  u.rotorTail.rotation.x += u.pow * dt * 60;
  return u.pow;
}
