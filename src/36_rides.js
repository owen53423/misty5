// ============================================================
//  Rides: snowmobile, sled, snow tube and snowboard.
//  The model hangs off r.air at ground level (r.rideGroup), so it
//  flips and spins with the rider. poseRide() sits the rider on it.
//  How each kind handles lives in RIDES (game-items.js).
// ============================================================
// fresh geometry each time: clearGroup() disposes it when the ride changes
const rBox = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function rideMesh(g, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = rigMesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o;
}

// a box that narrows towards the front (-z): back face w0 x h0, front face w1 x h1 lifted by dy1
function taperBox(w0, h0, w1, h1, len, dy1) {
  const geo = new THREE.BoxGeometry(1, 1, len), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), f = z < 0 ? 1 : 0;
    p.setXYZ(i, p.getX(i) * (f ? w1 : w0), p.getY(i) * (f ? h1 : h0) + (f ? dy1 : 0), z);
  }
  geo.computeVertexNormals();
  return geo;
}
// a round bar from point a to point b
function rideRod(g, mat, r, ax, ay, az, bx, by, bz) {
  const d = V3().set(bx - ax, by - ay, bz - az), len = d.length();
  const o = rigMesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  o.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  o.quaternion.setFromUnitVectors(V3().set(0, 1, 0), d.normalize());
  g.add(o);
  return o;
}
// join all the little parts into one mesh per material (far fewer draw calls with lots of racers)
function mergeRide(g) {
  const groups = new Map(), v = V3(), n = V3(), nm = new THREE.Matrix3();
  for (const o of [...g.children]) {
    if (!o.isMesh) continue;
    o.updateMatrix();
    if (!groups.has(o.material)) groups.set(o.material, []);
    groups.get(o.material).push({ geo: o.geometry, m: o.matrix.clone() });
    g.remove(o);
  }
  for (const [mat, list] of groups) {
    let nv = 0, ni = 0;
    for (const e of list) { nv += e.geo.attributes.position.count; ni += e.geo.index ? e.geo.index.count : e.geo.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const e of list) {
      const P = e.geo.attributes.position, N = e.geo.attributes.normal, U = e.geo.attributes.uv;
      nm.getNormalMatrix(e.m);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(e.m); pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
        if (N) { n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[(vo + i) * 3] = n.x; nor[(vo + i) * 3 + 1] = n.y; nor[(vo + i) * 3 + 2] = n.z; }
        if (U) { uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); }
      }
      if (e.geo.index) for (let i = 0; i < e.geo.index.count; i++) idx[io++] = e.geo.index.getX(i) + vo;
      else for (let i = 0; i < P.count; i++) idx[io++] = vo + i;
      vo += P.count;
      e.geo.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const m = rigMesh(geo, mat);
    m.receiveShadow = false;
    g.add(m);
  }
}
// modern mountain snowmobile: sharp nose, slim LED lights, tall riser bars, long tunnel and an open track
function buildSnowmobile(g, L) {
  const body = stdMat(L.body || '#e11d48', L.metal ? { roughness: 0.22, metalness: 0.55, emissive: new THREE.Color(L.body).multiplyScalar(0.12) } : { roughness: 0.24, metalness: 0.3 });
  const dark = stdMat(L.accent || '#111827', { roughness: 0.5, metalness: 0.15 });
  const track = stdMat('#0b0d12', { roughness: 0.9 });
  const seat = stdMat(L.seat || '#1f2937', { roughness: 0.8 });
  const stripe = stdMat(L.stripe || '#fbbf24', { roughness: 0.3, metalness: 0.1 });
  const chrome = stdMat('#d1d5db', { roughness: 0.2, metalness: 0.9 });
  const smoke = new THREE.MeshStandardMaterial({ color: 0x2a3646, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.58 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xe8f4ff, emissive: 0xd6ecff, emissiveIntensity: 2.2 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff1a1a, emissiveIntensity: 1.4 });
  // front: skid plate, pointed nose, hood that rises to the windshield, angled side panels
  rideMesh(g, taperBox(0.78, 0.14, 0.38, 0.08, 1.1, 0.12), dark, 0, 0.2, -0.9);
  rideMesh(g, taperBox(0.8, 0.3, 0.26, 0.1, 0.72, -0.02), body, 0, 0.45, -1.2);
  rideMesh(g, taperBox(0.64, 0.14, 0.78, 0.14, 0.62, -0.16), body, 0, 0.69, -0.64);
  for (const sd of [-1, 1]) {
    rideMesh(g, rBox(0.04, 0.3, 0.8), body, sd * 0.41, 0.45, -0.64, 0, sd * 0.1, sd * 0.14);
    rideMesh(g, taperBox(0.05, 0.22, 0.05, 0.05, 0.74, -0.06), stripe, sd * 0.43, 0.44, -0.7, 0, sd * 0.1, sd * 0.14);   // side swoosh
    rideMesh(g, rBox(0.2, 0.034, 0.03), lamp, sd * 0.15, 0.51, -1.45, 0, sd * 0.42, -sd * 0.14);      // LED eyes
  }
  rideMesh(g, rBox(0.12, 0.02, 0.56), stripe, 0, 0.775, -0.63, 0.24);        // hood stripe
  rideMesh(g, rBox(0.14, 0.026, 0.02), lamp, 0, 0.4, -1.55);                 // light bar
  rideMesh(g, rBox(0.56, 0.32, 0.02), smoke, 0, 0.93, -0.36, -0.6);          // smoked windshield
  rideMesh(g, rBox(0.13, 0.07, 0.02), dark, 0, 0.88, -0.43, -0.5);           // gauge
  rideMesh(g, new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), chrome, 0, 0.3, -1.6, 0, 0, Math.PI / 2);   // front bumper
  // tall riser handlebar with hand guards
  rideRod(g, dark, 0.03, 0, 0.72, -0.36, 0, 0.98, -0.44);
  rideMesh(g, new THREE.CylinderGeometry(0.018, 0.018, 0.7, 8), chrome, 0, 0.99, -0.44, 0, 0, Math.PI / 2);
  for (const sd of [-1, 1]) {
    rideMesh(g, new THREE.CylinderGeometry(0.027, 0.027, 0.12, 8), dark, sd * 0.3, 0.99, -0.44, 0, 0, Math.PI / 2);
    rideMesh(g, rBox(0.05, 0.1, 0.17), stripe, sd * 0.38, 1.0, -0.53, 0, sd * 0.45, 0);
  }
  // one-piece seat, long tunnel with coloured side panels, open track with paddles
  rideMesh(g, taperBox(0.36, 0.18, 0.38, 0.12, 1.0, -0.03), seat, 0, 0.66, 0.38);
  rideMesh(g, rBox(0.48, 0.2, 1.85), dark, 0, 0.42, 0.74);
  rideMesh(g, rBox(0.5, 0.03, 0.75), body, 0, 0.535, 1.27);
  rideMesh(g, rBox(0.4, 0.2, 1.8), track, 0, 0.12, 0.72);
  for (let i = 0; i < 13; i++) rideMesh(g, rBox(0.42, 0.04, 0.035), track, 0, 0.005, -0.12 + i * 0.145);
  for (let i = 0; i < 3; i++) rideMesh(g, rBox(0.42, 0.04, 0.045), track, 0, 0.06 + i * 0.07, 1.635);
  for (const sd of [-1, 1]) {
    rideMesh(g, rBox(0.012, 0.13, 1.35), body, sd * 0.246, 0.43, 0.78);          // tunnel side panel
    rideMesh(g, rBox(0.014, 0.03, 1.2), stripe, sd * 0.247, 0.5, 0.8);           // tunnel stripe
    rideMesh(g, rBox(0.17, 0.035, 1.05), dark, sd * 0.33, 0.27, 0.32);            // running boards
    rideMesh(g, new THREE.CylinderGeometry(0.016, 0.016, 0.16, 6), chrome, sd * 0.33, 0.33, -0.2, 0, 0, Math.PI / 2);   // toe hold
  }
  // rear: snow flap, bumper, LED tail light
  rideMesh(g, rBox(0.42, 0.22, 0.02), dark, 0, 0.17, 1.7, 0.18);
  rideMesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), chrome, 0, 0.42, 1.72, 0, 0, Math.PI / 2);
  for (const sd of [-1, 1]) rideMesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.18, 8), chrome, sd * 0.24, 0.42, 1.64, Math.PI / 2);
  rideMesh(g, rBox(0.34, 0.035, 0.02), tail, 0, 0.5, 1.66);
  // narrow skis on A-arms with coil-over shocks
  for (const sd of [-1, 1]) {
    const ski = rideMesh(g, SK_GEO.ski.clone(), dark, sd * 0.47, 0.02, -0.86); ski.scale.set(1.9, 1.3, 0.72);
    rideRod(g, chrome, 0.024, sd * 0.47, 0.05, -0.82, sd * 0.47, 0.3, -0.82);
    rideRod(g, dark, 0.018, sd * 0.47, 0.27, -0.82, sd * 0.2, 0.3, -0.66);
    rideRod(g, dark, 0.018, sd * 0.47, 0.22, -0.82, sd * 0.2, 0.2, -0.98);
    rideRod(g, stripe, 0.036, sd * 0.44, 0.28, -0.8, sd * 0.24, 0.6, -0.74);
  }
  if (L.turbo) {
    // racing wing and twin exhausts that glow
    const glow = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 1.6 });
    rideMesh(g, rBox(0.66, 0.035, 0.2), stripe, 0, 0.8, 1.42, -0.15);
    for (const sd of [-1, 1]) {
      rideMesh(g, rBox(0.04, 0.24, 0.12), dark, sd * 0.24, 0.67, 1.4);
      rideMesh(g, new THREE.CylinderGeometry(0.05, 0.06, 0.32, 10), chrome, sd * 0.14, 0.3, 1.66, Math.PI / 2 - 0.25);
      rideMesh(g, new THREE.CylinderGeometry(0.036, 0.036, 0.02, 10), glow, sd * 0.14, 0.27, 1.82, Math.PI / 2 - 0.25);
    }
  }
  mergeRide(g);
}
function buildSled(g, L) {
  const body = stdMat(L.body || '#dc2626', { roughness: 0.4, metalness: 0.05 });
  const rail = stdMat(L.rail || '#cbd5e1', { roughness: 0.25, metalness: 0.8 });
  const rope = stdMat(L.rope || '#facc15', { roughness: 0.9 });
  rideMesh(g, rBox(0.5, 0.05, 1.12), body, 0, 0.17, 0.06);
  rideMesh(g, rBox(0.5, 0.05, 0.3), body, 0, 0.26, -0.6, 0.85);
  for (const sd of [-1, 1]) {
    rideMesh(g, rBox(0.035, 0.035, 1.22), rail, sd * 0.21, 0.03, 0.02);
    rideMesh(g, rBox(0.035, 0.035, 0.3), rail, sd * 0.21, 0.13, -0.68, 0.95);
    for (const z of [-0.36, 0.1, 0.5]) rideMesh(g, rBox(0.03, 0.12, 0.03), rail, sd * 0.21, 0.1, z);
  }
  rideMesh(g, new THREE.TorusGeometry(0.21, 0.013, 6, 16, Math.PI), rope, 0, 0.3, -0.7, -Math.PI / 2);
}
function buildTube(g, L) {
  const body = stdMat(L.body || '#f97316', { roughness: 0.32, metalness: 0.05 });
  const dark = stdMat(L.handle || '#1f2937', { roughness: 0.6 });
  rideMesh(g, new THREE.TorusGeometry(0.55, 0.22, 14, 30), body, 0, 0.22, 0, Math.PI / 2);
  rideMesh(g, new THREE.CircleGeometry(0.42, 24), dark, 0, 0.05, 0, -Math.PI / 2);
  for (const sd of [-1, 1]) rideMesh(g, new THREE.TorusGeometry(0.09, 0.022, 6, 12, Math.PI), dark, sd * 0.7, 0.36, 0, 0, Math.PI / 2);
}
function buildSnowboard(g, L) {
  const geo = new THREE.BoxGeometry(0.29, 0.022, 1.55, 1, 1, 18);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), az = Math.abs(z);
    let y = p.getY(i), x = p.getX(i);
    if (az > 0.6) { const t = (az - 0.6) / 0.175; y += t * t * 0.075; }       // twin tips
    x *= 1 - 0.07 * Math.cos((z / 0.775) * Math.PI / 2);                     // waist
    if (az > 0.68) x *= 1 - (az - 0.68) * 2.6;                                // rounded ends
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  geo.translate(0, 0.011, 0);
  const pt = patternTexture(L.pat, L.base || '#0ea5e9', L.c1, L.c2, 128, 512);
  const top = new THREE.MeshStandardMaterial({ map: pt.tex, roughness: 0.3, metalness: L.metal ? 0.8 : 0.05 });
  if (L.glow) { top.emissiveMap = pt.tex; top.emissive.set(0xffffff); top.emissiveIntensity = 0.6; }
  rideMesh(g, geo, top, 0, 0, 0);
  const dark = stdMat('#1b1d22', { roughness: 0.5 });
  for (const z of [-0.27, 0.27]) {
    rideMesh(g, rBox(0.25, 0.04, 0.17), dark, 0, 0.04, z);
    rideMesh(g, rBox(0.03, 0.17, 0.15), dark, -0.12, 0.12, z);                // highback on the heel side
  }
}

function setRide(r, it) {
  const L = (it && it.look) || { kind: 'skis' };
  const kind = RIDES[L.kind] ? L.kind : 'skis';
  clearGroup(r.rideGroup);
  r.rideKind = kind; r.rideSpin = 0;
  r.body.rotation.y = 0; r.rideGroup.rotation.y = 0;
  if (kind === 'snowmobile') buildSnowmobile(r.rideGroup, L);
  else if (kind === 'sled') buildSled(r.rideGroup, L);
  else if (kind === 'tube') buildTube(r.rideGroup, L);
  else if (kind === 'snowboard') buildSnowboard(r.rideGroup, L);
  for (const leg of r.legs) leg.ski.visible = kind === 'skis';
  for (const arm of r.arms) arm.pole.visible = kind === 'skis';
}

// sit/stand the rider on the ride. Same inputs as poseRig; A is already smoothed.
const RIDE_LEAN = { snowmobile: 0.35, sled: 0.5, tube: 0.25, snowboard: 1 };
function poseRide(r, P, dt) {
  const A = r.A, k = r.rideKind, tuck = A.tuck, cr = A.crouch, gr = A.grab, air = A.air;
  const breathe = P.idle ? Math.sin(r.time * 1.8) * 0.006 : 0;
  const superman = gr > 0.01 && A.grabType === 'mute';
  let pelvisY, pelvisZ, spinePitch, footY, footZ, bodyYaw = 0, spread = 0.04, neckYaw = 0, spineYaw = 0;
  let arm = { pitch: 0.5, out: 0.3, elbow: 0.6 };
  if (k === 'snowmobile') {
    pelvisY = 0.84 - tuck * 0.05 - cr * 0.08; pelvisZ = 0.3 + tuck * 0.04;
    spinePitch = 0.42 + tuck * 0.3 + cr * 0.12;
    footY = 0.4; footZ = 0.04;
    arm = { pitch: 1.12 + spinePitch, out: 0.14, elbow: 0.3 };
  } else if (k === 'sled') {
    pelvisY = 0.36; pelvisZ = 0.24;
    spinePitch = 0.12 - tuck * 0.7 - cr * 0.1;
    footY = 0.3; footZ = -0.62;
    arm = { pitch: 0.7 - tuck * 0.5, out: 0.36, elbow: 0.25 };
  } else if (k === 'tube') {
    pelvisY = 0.3; pelvisZ = 0.08;
    spinePitch = -0.2 - tuck * 0.2;
    footY = 0.44; footZ = -0.8;
    arm = { pitch: 0.22, out: 1.1, elbow: 0.25 };
    if (P.speed > 1 || P.idle) r.rideSpin += dt * (P.idle ? 0.25 : 0.45 + Math.min(P.speed, 30) * 0.03);
    bodyYaw = r.rideSpin;
  } else { // snowboard: sideways, left foot forward
    pelvisY = 0.84 - tuck * 0.12 - cr * 0.22; pelvisZ = 0.02;
    spinePitch = 0.22 + tuck * 0.35 + cr * 0.25;
    footY = RIG.footY + 0.024 + air * 0.18; footZ = 0;
    bodyYaw = -1.4; spread = 0.26; neckYaw = 1.15; spineYaw = 0.3;
    arm = { pitch: 0.35 + tuck * 0.3, out: 0.5, elbow: 0.45 };
  }
  pelvisY += breathe;
  // tricks: a superman (legs out the back) or a no-hander (arms out)
  if (superman) { footZ += 0.55 * gr; footY += 0.3 * gr; spinePitch += 0.5 * gr; }
  r.body.rotation.y = bodyYaw;
  r.rideGroup.rotation.y = k === 'tube' ? r.rideSpin : 0;
  r.lean.rotation.z = A.lean * (RIDE_LEAN[k] || 1);
  r.pelvis.position.set(0, pelvisY, pelvisZ);
  const aimYaw = (A.aimYaw - bodyYaw) * A.aim;
  r.spine.rotation.set(-spinePitch * (1 - A.aim * 0.4), spineYaw * (1 - A.aim) + aimYaw, -A.lean * 0.3 * (k === 'snowboard' ? 0.5 : 1));
  r.neck.rotation.set(spinePitch * 0.7 - 0.08, neckYaw * (1 - A.aim) + A.look, 0);
  for (const leg of r.legs) {
    solveLeg(leg, pelvisY - 0.03, pelvisZ, footY, footZ, k === 'tube' ? 0.9 : k === 'sled' ? 1.1 : 0);
    leg.hip.rotation.z = leg.side * spread;
  }
  const showGun = A.aim > 0.3;
  for (const a of r.arms) {
    const sd = a.side;
    let pitch = arm.pitch, out = arm.out, elbow = arm.elbow;
    if (gr > 0.01 && !superman) { pitch = lerp(pitch, 2.3, gr); out = lerp(out, 0.9, gr); elbow = lerp(elbow, 0.2, gr); }
    if (P.idle && k === 'snowboard') { pitch = 0.25 + Math.sin(r.time * 1.6 + sd) * 0.03; out = 0.32; elbow = 0.5; }
    if (A.wave > 0.01 && sd > 0) { pitch = lerp(pitch, 2.6, A.wave); out = lerp(out, 0.5, A.wave); elbow = lerp(elbow, 0.4 + Math.sin(r.time * 10) * 0.35, A.wave); }
    if (sd > 0 && A.aim > 0.01) {
      const sp2 = spinePitch * (1 - A.aim * 0.4);
      pitch = lerp(pitch, Math.PI / 2 + sp2, A.aim); out = lerp(out, 0.04, A.aim); elbow = lerp(elbow, 0.05, A.aim);
    }
    a.sh.rotation.set(pitch, 0, sd * out);
    a.el.rotation.x = elbow;
    a.pole.visible = false;
  }
  if (r.blasterHand) { r.blasterHand.visible = showGun; r.blasterBack.visible = !showGun; }
}
