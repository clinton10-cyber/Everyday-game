/* estate/interior.js -- the open-world ESTATE: walled grounds, river + yacht dock, bridge, villa you can walk into,
   pool, monument plaza and a helipad. The helicopter on the pad is the real vehicle: walk up and press E to fly it
   (it is added to your vehicle list and you take off into the city). */
import * as THREE from "three";
import { ThirdPersonControls } from "../../core/thirdperson.js";
import { State } from "../../core/state.js";
import { Garage } from "../../core/garage.js";
import { buildHelicopter, updateHeliRotors } from "../../vehicles/helicopter.js";

export async function buildInterior(router) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbdd7f2);
  scene.fog = new THREE.Fog(0xbdd7f2, 130, 430);
  const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.08, 900);
  camera.rotation.order = "YXZ";
  scene.add(new THREE.HemisphereLight(0xc3dcff, 0x4d6b3c, 1.15));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.5); sun.position.set(70, 105, 46); scene.add(sun);

  /* ---- textures / materials ---- */
  const tex = (size, draw, rx, ry) => {
    const cv = document.createElement("canvas"); cv.width = cv.height = size; draw(cv.getContext("2d"), size);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(rx, ry); return t;
  };
  const speck = (base, n, lo, hi) => (ctx, s) => { ctx.fillStyle = base; ctx.fillRect(0, 0, s, s); for (let i = 0; i < n; i++) { const v = lo + Math.random() * (hi - lo); ctx.fillStyle = `rgba(${v | 0},${(v + 8) | 0},${(v - 6) | 0},.5)`; ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2); } };
  const L = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  const M = {
    grass: new THREE.MeshLambertMaterial({ map: tex(128, speck("#4d7a37", 3000, 50, 120), 20, 24) }),
    far: new THREE.MeshLambertMaterial({ map: tex(128, speck("#40662f", 1500, 40, 100), 60, 60) }),
    asphalt: new THREE.MeshLambertMaterial({ map: tex(128, speck("#3b3c41", 2500, 40, 100), 4, 4) }),
    paving: new THREE.MeshLambertMaterial({ map: tex(128, speck("#c6c0b2", 1800, 150, 215), 5, 5) }),
    stucco: L(0xf2ece0), stone: L(0x9c968a), wood: L(0x8a5b34), floor: L(0xe8e2d6), roof: L(0x545a60), metal: L(0xb6bcc2),
    dark: L(0x2b2f34), glass: L(0x8fc3e8, { transparent: true, opacity: 0.42 }), white: L(0xf6f7f9), fabric: L(0x4a5b74), fabric2: L(0xb9a888),
    bark: L(0x5a3f27), leaf: L(0x2f6b2a), leaf2: L(0x3d7d33), bush: L(0x35702c), gold: L(0xd9a83c), red: L(0xb63b32), dirt: L(0x6b5a44),
    navy: L(0x123a5e), teak: L(0xa9743f), hull: L(0xf3f6f8), glow: new THREE.MeshBasicMaterial({ color: 0xffe6a8 })
  };
  const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14), SPH = new THREE.SphereGeometry(0.5, 12, 8);
  const solids = [];
  function solid(x0, x1, y0, y1, z0, z1, m, col, noShadow) {
    const me = new THREE.Mesh(BOX, m); me.scale.set(Math.max(1e-4, x1 - x0), Math.max(1e-4, y1 - y0), Math.max(1e-4, z1 - z0));
    me.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); me.castShadow = !noShadow; me.receiveShadow = true; scene.add(me);
    if (col) solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2 });
    return me;
  }
  function cyl(r, h, m, x, y, z) { const me = new THREE.Mesh(CYL, m); me.scale.set(r * 2, h, r * 2); me.position.set(x, y, z); me.castShadow = true; scene.add(me); return me; }
  function sph(r, m, x, y, z) { const me = new THREE.Mesh(SPH, m); me.scale.setScalar(r * 2); me.position.set(x, y, z); scene.add(me); return me; }
  const col = (x0, x1, z0, z1) => solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2 });
  function plane(x0, x1, z0, z1, y, m) { const me = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m); me.rotation.x = -Math.PI / 2; me.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); me.receiveShadow = true; scene.add(me); }

  /* ---- world constants (same layout as the prototype) ---- */
  const XMIN = -95, XMAX = 92, ZMIN = -92, ZMAX = 92, RN = -58, RF = -85, WY = -1.2, BZ0 = 52, BZ1 = 60;

  /* ---- ground + river ---- */
  plane(RN, XMAX, ZMIN, ZMAX, 0, M.grass); plane(XMIN, RF, ZMIN, ZMAX, 0, M.grass);
  plane(-420, 420, ZMAX, 420, -0.06, M.far); plane(-420, 420, -420, ZMIN, -0.06, M.far); plane(XMAX, 420, ZMIN, ZMAX, -0.06, M.far); plane(-420, XMIN, ZMIN, ZMAX, -0.06, M.far);
  plane(-81, -62, ZMIN, ZMAX, -2.4, M.dirt);
  const slope = (a, b, c, d, m) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); const me = new THREE.Mesh(g, m); me.material.side = THREE.DoubleSide; scene.add(me); };
  slope([RN, 0, ZMIN], [-62, -2.4, ZMIN], [-62, -2.4, ZMAX], [RN, 0, ZMAX], M.dirt);
  slope([-81, -2.4, ZMIN], [RF, 0, ZMIN], [RF, 0, ZMAX], [-81, -2.4, ZMAX], M.dirt);
  const wu = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.52, 0.62, 0.34).normalize() }, uShallow: { value: new THREE.Color(0x2f8ba8) }, uDeep: { value: new THREE.Color(0x0a3350) } };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: wu, transparent: true, side: THREE.DoubleSide,
    vertexShader: "uniform float uTime;varying vec3 vW;void main(){vec3 p=position;p.z+=sin(p.x*.55+uTime*1.35)*.10+cos(p.y*.72-uTime*1.05)*.085;vec4 wp=modelMatrix*vec4(p,1.);vW=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}",
    fragmentShader: "uniform float uTime;uniform vec3 uSun,uShallow,uDeep;varying vec3 vW;float wv(vec2 p){return sin(p.x*.55+uTime*1.35)*.10+cos(p.y*.72-uTime*1.05)*.085;}void main(){vec2 p=vW.xz;float e=.4,h0=wv(p),hx=wv(p+vec2(e,0.)),hz=wv(p+vec2(0.,e));vec3 n=normalize(vec3(-(hx-h0)/e,1.,-(hz-h0)/e));vec3 v=normalize(cameraPosition-vW);float fr=pow(1.-max(dot(n,v),0.),3.);vec3 base=mix(uDeep,uShallow,clamp(.30+fr*1.4,0.,1.));vec3 r=reflect(-v,n);float sp=pow(max(dot(r,uSun),0.),90.);gl_FragColor=vec4(base+vec3(1.,.97,.86)*sp*1.8,.88);}"
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(21, 184, 26, 90), waterMat); water.rotation.x = -Math.PI / 2; water.position.set(-71.5, WY, 0); scene.add(water);
  col(-61, RN, ZMIN, BZ0); col(-61, RN, BZ1, ZMAX); col(RF, -83, ZMIN, BZ0); col(RF, -83, BZ1, ZMAX);

  /* ---- roads ---- */
  const road = (x0, x1, z0, z1) => solid(x0, x1, 0, 0.1, z0, z1, M.asphalt, false, true);
  road(45.5, 54.5, -85, 74); road(-50, 80, 10, 18); road(1.5, 8.5, -13, 10); road(1.5, 8.5, -31.5, -13);
  for (let z = -82; z < 72; z += 7) solid(49.83, 50.17, 0.1, 0.13, z, z + 3.2, M.white, false, true);
  for (let x = -47; x < 78; x += 7) solid(x, x + 3.2, 0.1, 0.13, 13.83, 14.17, M.white, false, true);

  /* ---- perimeter wall ---- */
  { const H = 3.6, T = 0.9;
    solid(XMIN - T / 2, XMIN + T / 2, 0, H, ZMIN, ZMAX, M.stone, true); solid(XMAX - T / 2, XMAX + T / 2, 0, H, ZMIN, ZMAX, M.stone, true);
    solid(XMIN, XMAX, 0, H, ZMIN - T / 2, ZMIN + T / 2, M.stone, true); solid(XMIN, XMAX, 0, H, ZMAX - T / 2, ZMAX + T / 2, M.stone, true);
    for (let x = XMIN; x <= XMAX; x += 18.7) { solid(x - .75, x + .75, 0, H + .9, ZMIN - .85, ZMIN + .85, M.stone); solid(x - .75, x + .75, 0, H + .9, ZMAX - .85, ZMAX + .85, M.stone); }
    for (let z = ZMIN; z <= ZMAX; z += 18.4) { solid(XMIN - .85, XMIN + .85, 0, H + .9, z - .75, z + .75, M.stone); solid(XMAX - .85, XMAX + .85, 0, H + .9, z - .75, z + .75, M.stone); } }

  /* ---- the villa ---- */
  const VX0 = -10, VX1 = 20, VZ0 = -55, VZ1 = -35, T = 0.5, H = 5.0, FY = 0.18;
  solid(VX0 - .9, VX1 + .9, -0.4, FY, VZ0 - .9, VZ1 + .9, M.floor);
  solid(VX0, 2.5, 0, H, VZ1 - T / 2, VZ1 + T / 2, M.stucco, true); solid(7.5, VX1, 0, H, VZ1 - T / 2, VZ1 + T / 2, M.stucco, true); solid(2.5, 7.5, 3.6, H, VZ1 - T / 2, VZ1 + T / 2, M.stucco);
  solid(VX0, VX1, 0, H, VZ0 - T / 2, VZ0 + T / 2, M.stucco, true); solid(VX0 - T / 2, VX0 + T / 2, 0, H, VZ0, VZ1, M.stucco, true); solid(VX1 - T / 2, VX1 + T / 2, 0, H, VZ0, VZ1, M.stucco, true);
  solid(8, 16, 0, H, -45.25, -44.75, M.stucco, true); solid(7.75, 8.25, 0, H, VZ0, -45, M.stucco, true);
  solid(VX0 - 1.1, VX1 + 1.1, H, H + .55, VZ0 - 1.1, VZ1 + 1.1, M.roof);
  solid(-8, 16, H + .55, H + 4.6, VZ0, -42, M.stucco); solid(-9, 17, H + 4.6, H + 5, VZ0 - 1, -41, M.roof);
  solid(-8, 16, H + .45, H + .75, -42, -37.5, M.roof); for (let x = -8; x <= 16; x += 2) solid(x - .06, x + .06, H + .75, H + 1.75, -37.55, -37.43, M.metal, false, true); solid(-8, 16, H + 1.69, H + 1.81, -37.6, -37.38, M.metal, false, true);
  for (let x = -6; x <= 14; x += 5) solid(x - 1.3, x + 1.3, H + 1.4, H + 3.6, -42.16, -41.95, M.glass, false, true);
  for (const x of [-8, -3.5, 10.5, 15.5]) solid(x - 1.25, x + 1.25, 1.4, 3.6, VZ1 + .19, VZ1 + .3, M.glass, false, true);
  solid(-1, 11, 3.9, 4.45, VZ1, VZ1 + 3.6, M.roof);
  for (const px of [.4, 9.6]) for (const pz of [VZ1 + .55, VZ1 + 3.1]) cyl(.3, 3.9, M.stone, px, 2.13, pz);
  for (let i = 0; i < 3; i++) solid(1.5, 8.5, 0, .15 * (i + 1), VZ1 + 4.2 - i * .7, VZ1 + 4.9 - i * .7, M.paving, false, true);
  /* furniture */
  solid(2, 12, FY, FY + .03, -43.5, -36.5, M.fabric2, false, true);
  solid(-8.5, -2, FY, FY + .55, -42.5, -40.8, M.fabric, true); solid(-8.5, -2, FY + .55, FY + 1.25, -42.7, -42.3, M.fabric); solid(-8.9, -8.5, FY, FY + .75, -42.7, -40.6, M.fabric);
  solid(-6.5, -3.5, FY + .42, FY + .55, -39.6, -37.6, M.wood);
  solid(18.4, 19.4, FY, FY + 1.1, -42.5, -37.5, M.wood); solid(18.25, 18.42, FY + 1.4, FY + 3.2, -42, -38, M.dark);
  solid(11, 15, FY + .7, FY + .82, -39.6, -36.8, M.wood, true);
  solid(-2.2, 1.8, FY, FY + .55, -53.6, -49.6, M.fabric2, true); solid(-2.2, 1.8, FY + .55, FY + 1.15, -54.4, -53.6, M.wood); solid(-9.6, -8.4, FY, FY + 2.4, -54.4, -50, M.wood, true);
  solid(8.4, 19.6, FY, FY + .92, -54.9, -53.9, M.white, true); solid(12.4, 16.4, FY, FY + .92, -50, -48.6, M.white, true); solid(18.6, 19.6, FY, FY + 1.95, -52, -50.4, M.metal, true);
  for (const [lx, lz, I] of [[5, -40, 26], [-1, -51, 16], [15, -50, 14]]) { const pl = new THREE.PointLight(0xffe2b0, I, 16, 2); pl.position.set(lx, 4.4, lz); scene.add(pl); sph(.2, M.glow, lx, 4.7, lz); }

  /* ---- pool ---- */
  solid(-16, 2, 0, .18, -31, -13, M.paving, false, true); solid(-13.15, -.85, -1.8, .02, -28.15, -15.85, M.navy, false, true);
  { const wm = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), L(0x3fa8c9, { transparent: true, opacity: .75 })); wm.rotation.x = -Math.PI / 2; wm.position.set(-7, .07, -22); scene.add(wm); }
  col(-13, -1, -28, -16);
  solid(-13.5, -.5, .18, .3, -28.5, -28, M.white, false, true); solid(-13.5, -.5, .18, .3, -16, -15.5, M.white, false, true);
  for (let i = 0; i < 3; i++) { const lz = -25 + i * 3.2; solid(-15.65, -14.75, .35, .45, lz - 1, lz + 1, M.white); solid(-15.65, -14.75, .45, .95, lz + .6, lz + 1, M.white); }
  cyl(.07, 2.6, M.metal, -15.2, 1.3, -16); { const um = new THREE.Mesh(new THREE.ConeGeometry(1.6, .9, 16), M.red); um.position.set(-15.2, 2.75, -16); scene.add(um); }

  /* ---- helipad + the real helicopter ---- */
  const HELI = { x: 65, z: -55 };
  { const pad = new THREE.Mesh(new THREE.CircleGeometry(9.5, 40), M.asphalt); pad.rotation.x = -Math.PI / 2; pad.position.set(HELI.x, .05, HELI.z); scene.add(pad);
    const ring = new THREE.Mesh(new THREE.RingGeometry(8.6, 9.4, 40), M.white); ring.rotation.x = -Math.PI / 2; ring.position.set(HELI.x, .07, HELI.z); scene.add(ring);
    solid(HELI.x - 2.6, HELI.x - 1.4, .08, .11, HELI.z - 3, HELI.z + 3, M.white, false, true); solid(HELI.x + 1.4, HELI.x + 2.6, .08, .11, HELI.z - 3, HELI.z + 3, M.white, false, true); solid(HELI.x - 1.4, HELI.x + 1.4, .08, .11, HELI.z - .6, HELI.z + .6, M.white, false, true);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; sph(.16, M.glow, HELI.x + Math.cos(a) * 10.4, .18, HELI.z + Math.sin(a) * 10.4); }
    cyl(.08, 4.2, M.metal, HELI.x - 13, 2.1, HELI.z + 9); }
  const heli = buildHelicopter(State.vehicle && State.vehicle.model === "helicopter" ? State.vehicle.body : "#f3f6f8", "#123a5e");
  heli.position.set(HELI.x, 0, HELI.z); heli.rotation.y = -0.35; scene.add(heli);
  col(HELI.x - 2, HELI.x + 2, HELI.z - 3, HELI.z + 3);

  /* ---- yacht + dock ---- */
  { const YX = -71, YZ = 18, dy = WY + .95;
    const sh = new THREE.Shape(); sh.moveTo(-2.3, -7.2); sh.lineTo(2.3, -7.2); sh.lineTo(2.5, 2.2); sh.quadraticCurveTo(2.3, 6.2, 0, 7.6); sh.quadraticCurveTo(-2.3, 6.2, -2.5, 2.2); sh.lineTo(-2.3, -7.2);
    const hg = new THREE.ExtrudeGeometry(sh, { depth: 2.1, bevelEnabled: false, curveSegments: 10 }); hg.rotateX(-Math.PI / 2);
    const hull = new THREE.Mesh(hg, M.hull); hull.position.set(YX, WY - 1.15, YZ); hull.castShadow = true; scene.add(hull);
    solid(YX - 2.3, YX + 2.3, dy - .08, dy + .08, YZ - 7.1, YZ + 7.1, M.teak, false, true);
    solid(YX - 1.8, YX + 1.8, dy + .08, dy + 1.58, YZ - 3.3, YZ + 2.1, M.hull); solid(YX - 1.85, YX + 1.85, dy + .8, dy + 1.4, YZ - 3, YZ + 1.8, M.dark, false, true);
    solid(YX - 1.6, YX + 1.6, dy + 1.62, dy + 1.78, YZ - 2.9, YZ + .5, M.hull); cyl(.03, 3, M.metal, YX, dy + 4.2, YZ - 2.4);
    for (let i = 0; i < 10; i++) solid(RN - 1 - i * .85, RN - .15 - i * .85, .48, .62, DZ(YZ) - 2, DZ(YZ) + 2, M.wood, false, true);
    for (let i = 0; i < 5; i++) for (const pz of [YZ - 1.8, YZ + 1.8]) cyl(.13, 3.2, M.bark, RN - 1.5 - i * 2, -.8, pz); }
  function DZ(z) { return z; }

  /* ---- monument plaza ---- */
  { const MX = -30, MZ = 34; const pl = new THREE.Mesh(new THREE.CircleGeometry(14, 40), M.paving); pl.rotation.x = -Math.PI / 2; pl.position.set(MX, .06, MZ); scene.add(pl);
    solid(MX - 4.4, MX + 4.4, 0, .45, MZ - 4.4, MZ + 4.4, M.stone, true); solid(MX - 3.5, MX + 3.5, .45, .9, MZ - 3.5, MZ + 3.5, M.stone, true); solid(MX - 2.7, MX + 2.7, .9, 1.35, MZ - 2.7, MZ + 2.7, M.stone, true);
    const ob = new THREE.Mesh(new THREE.CylinderGeometry(.75, 1.45, 15, 4), M.stone); ob.position.set(MX, 8.85, MZ); ob.rotation.y = Math.PI / 4; ob.castShadow = true; scene.add(ob);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.06, 1.6, 4), M.gold); cap.position.set(MX, 17.15, MZ); cap.rotation.y = Math.PI / 4; scene.add(cap);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .39, cx = MX + Math.cos(a) * 10.5, cz = MZ + Math.sin(a) * 10.5; cyl(.45, 4.2, M.stone, cx, 2.1, cz); solid(cx - .62, cx + .62, 4.2, 4.55, cz - .62, cz + .62, M.stone); col(cx - .55, cx + .55, cz - .55, cz + .55); } }

  /* ---- bridge ---- */
  solid(RF, RN, 0, .3, BZ0, BZ1, M.stone, false, true);
  for (const rz of [BZ0 + .15, BZ1 - .15]) { solid(RF, RN, 1.4, 1.62, rz - .21, rz + .21, M.stone); for (let x = RF; x <= RN; x += 3.2) cyl(.17, 1.15, M.stone, x, .87, rz); }

  /* ---- street lights ---- */
  const sl = (x, z, f) => { const s = f ? -1 : 1; cyl(.11, 6.6, M.dark, x, 3.3, z); solid(x, x + s * 1.9, 6.27, 6.43, z - .08, z + .08, M.dark, false, true); sph(.32, M.glow, x + s * 1.9, 6.1, z); col(x - .28, x + .28, z - .28, z + .28); };
  for (let z = -78; z <= 68; z += 19) sl(56.5, z, false); for (let x = -44; x <= 76; x += 20) sl(x, 20.5, false);

  /* ---- vegetation ---- */
  const keep = [[-20, 30, -62, -10], [42, 58, -90, 80], [-55, 85, 6, 22], [52, 78, -68, -42], [-47, -13, 18, 50], [-62, -54, -92, 92], [-95, -83, -92, 92]];
  const free = (x, z, r) => { if (x < XMIN + 4 || x > XMAX - 4 || z < ZMIN + 4 || z > ZMAX - 4) return false; for (const k of keep) if (x > k[0] - r && x < k[1] + r && z > k[2] - r && z < k[3] + r) return false; return true; };
  let pt = 0, pb = 0;
  for (let tries = 0; (pt < 40 || pb < 70) && tries < 3000; tries++) {
    const x = XMIN + 5 + Math.random() * (XMAX - XMIN - 10), z = ZMIN + 5 + Math.random() * (ZMAX - ZMIN - 10);
    if (!free(x, z, 3.5)) continue;
    if (pt < 40 && Math.random() < .4) {
      const h = 3.2 + Math.random() * 2.4; cyl(.28, h, M.bark, x, h / 2, z);
      for (let i = 0; i < 3; i++) { const s = 2 + Math.random() * 1.5; const b = sph(s / 2, Math.random() > .5 ? M.leaf : M.leaf2, x + (Math.random() - .5) * 2, h + .4 + i * .85, z + (Math.random() - .5) * 2); b.scale.set(s, s * .85, s); }
      col(x - .55, x + .55, z - .55, z + .55); pt++;
    } else if (pb < 70) { const s = .8 + Math.random() * .9; const b = sph(s / 2, M.bush, x, s * .38, z); b.scale.set(s, s * .8, s); pb++; }
  }

  /* ======== game glue ======== */
  camera.fov = 78; camera.updateProjectionMatrix();
  const cols = solids.map(b => ({ minX: b.x - b.hw, maxX: b.x + b.hw, minZ: b.z - b.hd, maxZ: b.z + b.hd, y0: 0, y1: 60, level: 0 }));
  const uses = [{ kind: "heli", label: "FLY THE HELICOPTER", x: HELI.x - 3.4, z: HELI.z - 1.5, y: 0, level: 0, r: 6 }];
  const __world = { colliders: cols, seats: [], uses, stairs: [], platforms: [], levelHeight: () => 0, bounds: { minX: XMIN + 1.5, maxX: XMAX - 1.5, minZ: ZMIN + 1.5, maxZ: ZMAX - 1.5 } };
  const toast = (m) => { try { window.__ph3d_phone && window.__ph3d_phone._toast(m); } catch (e) {} };
  const ctl = new ThirdPersonControls(camera, router.renderer.domElement, __world, {
    scene, x: 5, z: 8, yaw: Math.PI, level: 0,
    onUse: (use) => {
      if (use.kind === "heli") {
        try { Garage.grantCar("helicopter"); } catch (e) {}
        State.vehicle = State.vehicle || {};
        if (State.vehicle.model !== "helicopter") State.vehicle.body = "#f3f6f8";
        State.vehicle.model = "helicopter"; State.vehicle.rim = "#123a5e";
        toast("Helicopter added to your vehicles \u00B7 taking off");
        setTimeout(() => { try { router.go("drive"); } catch (e) { console.warn(e); } }, 450);
        return;
      }
      toast(use.label || "USE");
    }
  });
  let tt = 0;
  return {
    three: scene, camera, controls: { update: () => {} },
    crumb: "THE ESTATE", title: "VILLA · POOL · HELIPAD", subtitle: "", hint: "LEFT: MOVE · RIGHT: LOOK · E: USE (helicopter on the pad)",
    isInterior: true, sceneId: "estate",
    update: (dt) => {
      ctl.update(dt); tt += dt; wu.uTime.value = tt;
      updateHeliRotors(heli, 1, dt);
      sun.position.set(camera.position.x + 70, 105, camera.position.z + 46);
    },
    dispose: () => ctl.dispose(),
  };
}
