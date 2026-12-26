// ============================================================
//  Skier rig: articulated character, cosmetics, IK posing
//  Rig faces -Z. Root sits at the ski base.
// ============================================================
const RIG = { thigh: 0.43, shin: 0.43, footY: 0.115, hipX: 0.105, upper: 0.27, fore: 0.25 };
const SK_GEO = {};
function initSkierGeo() {
  SK_GEO.thigh = new THREE.CapsuleGeometry(0.102, 0.25, 4, 12).translate(0, -0.215, 0);
  SK_GEO.shin = new THREE.CapsuleGeometry(0.088, 0.26, 4, 12).translate(0, -0.2, 0);
  SK_GEO.boot = new THREE.BoxGeometry(0.165, 0.22, 0.34, 1, 1, 1).translate(0, -0.005, -0.035);
  SK_GEO.pelvis = new THREE.CapsuleGeometry(0.165, 0.11, 4, 14).rotateZ(Math.PI / 2);
  SK_GEO.torso = new THREE.CapsuleGeometry(0.195, 0.22, 8, 16).scale(1, 1, 0.82).translate(0, 0.24, 0);
  SK_GEO.hem = new THREE.TorusGeometry(0.19, 0.04, 8, 20).rotateX(Math.PI / 2).scale(1, 1, 0.84).translate(0, 0.03, 0);
  SK_GEO.collar = new THREE.TorusGeometry(0.1, 0.05, 8, 16).rotateX(Math.PI / 2).translate(0, 0.46, 0.005);
  SK_GEO.neck = new THREE.CylinderGeometry(0.06, 0.07, 0.12, 10);
  SK_GEO.head = new THREE.SphereGeometry(0.105, 18, 14);
  SK_GEO.helmet = new THREE.SphereGeometry(0.134, 22, 14, 0, TAU, 0, Math.PI * 0.6).translate(0, 0.016, 0.004);
  SK_GEO.goggle = new THREE.CylinderGeometry(0.14, 0.133, 0.08, 22, 1, true, Math.PI - 1.15, 2.3).translate(0, 0.012, 0);
  SK_GEO.strap = new THREE.CylinderGeometry(0.136, 0.136, 0.04, 22, 1, true, Math.PI + 1.15, TAU - 2.3).translate(0, 0.014, 0);
  SK_GEO.gaiter = new THREE.CylinderGeometry(0.1, 0.108, 0.1, 16, 1, false).translate(0, -0.06, 0);
  SK_GEO.upper = new THREE.CapsuleGeometry(0.07, 0.15, 4, 12).translate(0, -0.13, 0);
  SK_GEO.fore = new THREE.CapsuleGeometry(0.064, 0.14, 4, 12).translate(0, -0.12, 0);
  SK_GEO.glove = new THREE.SphereGeometry(0.072, 12, 10).scale(1, 1.15, 1).translate(0, -0.02, 0);
  SK_GEO.pole = new THREE.CylinderGeometry(0.009, 0.007, 1.18, 6).translate(0, -0.56, 0);
  SK_GEO.basket = new THREE.CylinderGeometry(0.045, 0.045, 0.012, 12).translate(0, -1.04, 0);
  const ski = new THREE.BoxGeometry(0.1, 0.024, 1.74, 1, 1, 16);
  const p = ski.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), az = Math.abs(z);
    let y = p.getY(i), x = p.getX(i);
    if (az > 0.6) { const t = (az - 0.6) / 0.27; y += t * t * (z < 0 ? 0.12 : 0.08); }
    if (az > 0.72) x *= 1 - (az - 0.72) * 0.9;
    p.setXYZ(i, x, y, z);
  }
  ski.computeVertexNormals();
  SK_GEO.ski = ski.translate(0, 0.012, 0);
  SK_GEO.binding = new THREE.BoxGeometry(0.11, 0.05, 0.42).translate(0, 0.035, -0.02);
}

function rigMesh(g, m) { const o = new THREE.Mesh(g, m); o.castShadow = true; return o; }

function buildRig() {
  const M = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.7, metalness: 0 }, o));
  const mats = {
    jacket: M({}), pants: M({}), gloves: M({ roughness: 0.8 }), helmet: M({ roughness: 0.35 }),
    lens: M({ roughness: 0.12, metalness: 0.85 }), gaiter: M({ roughness: 0.9 }), boots: M({ roughness: 0.45 }),
    ski: M({ roughness: 0.32 }), pole: M({ color: 0x2a2f38, metalness: 0.6, roughness: 0.35 }), strap: M({ color: 0x15171c }), bind: M({ color: 0x1b1d22, roughness: 0.5 }),
  };
  const r = { mats, arms: [], legs: [], equip: null, time: 0, propeller: null, halo: null, crown: null, cape: null };
  r.root = new THREE.Group();
  r.lean = new THREE.Group(); r.root.add(r.lean);
  r.air = new THREE.Group(); r.air.position.y = 0.95; r.lean.add(r.air);
  r.body = new THREE.Group(); r.body.position.y = -0.95; r.air.add(r.body);
  r.pelvis = new THREE.Group(); r.body.add(r.pelvis);
  r.pelvis.add(rigMesh(SK_GEO.pelvis, mats.pants));
  r.spine = new THREE.Group(); r.spine.position.y = 0.04; r.pelvis.add(r.spine);
  r.spine.add(rigMesh(SK_GEO.torso, mats.jacket), rigMesh(SK_GEO.hem, mats.jacket), rigMesh(SK_GEO.collar, mats.gaiter));
  r.neck = new THREE.Group(); r.neck.position.y = 0.47; r.spine.add(r.neck);
  r.neckMesh = rigMesh(SK_GEO.neck, mats.gaiter); r.neck.add(r.neckMesh);
  r.head = new THREE.Group(); r.head.position.y = 0.12; r.neck.add(r.head);
  r.headMesh = rigMesh(SK_GEO.head, mats.gaiter);
  // helmet, goggles and neck gaiter: hidden by outfits with face: true
  r.mask = [rigMesh(SK_GEO.helmet, mats.helmet), rigMesh(SK_GEO.goggle, mats.lens), rigMesh(SK_GEO.strap, mats.strap), rigMesh(SK_GEO.gaiter, mats.gaiter)];
  r.head.add(r.headMesh, ...r.mask);
  r.hatSlot = new THREE.Group(); r.hatSlot.position.y = 0.105; r.head.add(r.hatSlot);
  r.extras = new THREE.Group(); r.spine.add(r.extras);
  r.headExtras = new THREE.Group(); r.head.add(r.headExtras);
  r.hipExtras = new THREE.Group(); r.pelvis.add(r.hipExtras);
  for (const side of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(side * 0.205, 0.4, 0); r.spine.add(sh);
    sh.add(rigMesh(SK_GEO.upper, mats.jacket));
    const el = new THREE.Group(); el.position.y = -RIG.upper; sh.add(el);
    el.add(rigMesh(SK_GEO.fore, mats.jacket));
    const hand = new THREE.Group(); hand.position.y = -RIG.fore; el.add(hand);
    hand.add(rigMesh(SK_GEO.glove, mats.gloves));
    const pole = new THREE.Group(); hand.add(pole);
    pole.add(rigMesh(SK_GEO.pole, mats.pole), rigMesh(SK_GEO.basket, mats.pole));
    r.arms.push({ side, sh, el, hand, pole });
    const hip = new THREE.Group(); hip.position.set(side * RIG.hipX, -0.03, 0); r.pelvis.add(hip);
    hip.add(rigMesh(SK_GEO.thigh, mats.pants));
    const knee = new THREE.Group(); knee.position.y = -RIG.thigh; hip.add(knee);
    knee.add(rigMesh(SK_GEO.shin, mats.pants));
    const ankle = new THREE.Group(); ankle.position.y = -RIG.shin; knee.add(ankle);
    ankle.add(rigMesh(SK_GEO.boot, mats.boots));
    const ski = new THREE.Group(); ski.position.y = -RIG.footY; ankle.add(ski);
    ski.add(rigMesh(SK_GEO.ski, mats.ski), rigMesh(SK_GEO.binding, mats.bind));
    r.legs.push({ side, hip, knee, ankle, ski });
  }
  // smoothed animation state
  // blaster: one copy in the right hand (shown while shooting), one on the back
  r.blasterHand = new THREE.Group(); r.arms[1].hand.add(r.blasterHand);
  r.blasterBack = new THREE.Group(); r.blasterBack.position.set(0.08, 0.3, 0.17); r.blasterBack.rotation.set(0.2, 0, -0.55); r.spine.add(r.blasterBack);
  // rides (snowmobile, sled, tube, snowboard) at ground level under the air pivot: see 36_rides.js
  r.rideGroup = new THREE.Group(); r.rideGroup.position.y = -0.95; r.air.add(r.rideGroup);
  r.rideKind = 'skis'; r.rideSpin = 0;
  r.A = { crouch: 0, tuck: 0, air: 0, grab: 0, grabType: 'safety', lean: 0, brake: 0, flail: 0, wave: 0, push: 0, skiYaw: 0, look: 0, aim: 0, aimYaw: 0,
    fold: 0, open: 0, lead: 0, reach: 0, absorb: 0, twist: 0, wobble: 0 };
  return r;
}

// ---------------- cosmetics ----------------
function setPatMat(m, color, pat, c2, c3, glow) {
  m.emissiveMap = null; m.emissive.set(0x000000); m.emissiveIntensity = 1;
  if (pat) {
    const pt = patternTexture(pat, color, c2, c3);
    m.map = pt.tex; m.color.set(0xffffff);
    if (pt.emissive && glow) { m.emissiveMap = pt.tex; m.emissive.set(0xffffff); m.emissiveIntensity = pat === 'iridescent' ? 0.3 : pat === 'diamond' ? 0.35 : pat === 'prism' ? 0.14 : 0.6; }
  } else { m.map = null; m.color.set(color); }
  m.metalness = 0; m.roughness = 0.7;
  m.needsUpdate = true;
}
function applyEquip(r, equip) {
  r.equip = Object.assign({}, equip);
  const o = ITEM[equip.outfit] || ITEM.o_rookie, L = o.look, M = r.mats;
  setPatMat(M.jacket, L.jacket, L.jacketPat, L.pat2, L.pat3, L.glow);
  setPatMat(M.pants, L.pants, L.pantsPat, L.pat2, L.pat3, L.glow);
  setPatMat(M.helmet, L.helmet, L.helmetPat, L.pat2, L.pat3, L.glow);
  M.helmet.roughness = 0.3;
  if (L.helmetMetal || L.metal) { M.helmet.metalness = 0.8; M.helmet.roughness = 0.22; }
  if (L.metal) { M.jacket.metalness = 0.75; M.jacket.roughness = 0.28; }
  M.gloves.color.set(L.gloves || '#222222');
  M.gaiter.color.set(L.gaiter || '#222222');
  M.boots.color.set(L.boots || '#dddddd');
  M.lens.color.set(L.lens || '#ff8a3d');
  M.lens.emissive.set(L.lens || '#ff8a3d'); M.lens.emissiveIntensity = L.mirror ? 0.35 : 0.15;
  const s = ITEM[equip.skis] || ITEM.s_classic, SL = s.look;
  const pt = patternTexture(SL.pat, SL.base, SL.c1, SL.c2, 128, 512);
  M.ski.map = pt.tex; M.ski.color.set(0xffffff);
  M.ski.metalness = SL.metal ? 0.85 : 0.08; M.ski.roughness = SL.metal ? 0.22 : 0.32;
  if (SL.glow) { M.ski.emissiveMap = pt.tex; M.ski.emissive.set(0xffffff); M.ski.emissiveIntensity = 0.7; } else { M.ski.emissiveMap = null; M.ski.emissive.set(0x000000); }
  M.ski.needsUpdate = true;
  buildExtras(r, L);
  buildHat(r, ITEM[equip.hat] || ITEM.h_none);
  setBlaster(r, ITEM[equip.blaster] || ITEM.b_mist);
  setRide(r, ITEM[equip.ride] || ITEM.r_skis);
}
// ---------- blasters ----------
function blasterMats(L) {
  const body = L.pat
    ? new THREE.MeshStandardMaterial({ map: patternTexture(L.pat, L.body, L.accent, L.glow, 128, 64).tex, roughness: L.metal ? 0.25 : 0.45, metalness: L.metal ? 0.85 : 0.1 })
    : stdMat(L.body, { roughness: 0.45, metalness: L.metal ? 0.8 : 0.1 });
  return { body, accent: stdMat(L.accent, { roughness: 0.4, metalness: 0.3 }), glow: new THREE.MeshStandardMaterial({ color: L.glow, emissive: L.glow, emissiveIntensity: 1.6, roughness: 0.3 }) };
}
// built pointing along -Z with the grip down, about 0.45 m long
function buildBlasterModel(L) {
  const g = new THREE.Group(), M = blasterMats(L);
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  const st = L.style || 'blaster';
  if (st === 'pistol') {
    add(new THREE.BoxGeometry(0.07, 0.09, 0.26), M.body, 0, 0.02, -0.06);
    add(new THREE.CylinderGeometry(0.022, 0.026, 0.14, 10), M.accent, 0, 0.035, -0.24, Math.PI / 2);
    add(new THREE.BoxGeometry(0.055, 0.13, 0.06), M.accent, 0, -0.07, 0.03, 0.25);
    add(new THREE.BoxGeometry(0.074, 0.025, 0.12), M.glow, 0, 0.075, -0.05);
    add(new THREE.SphereGeometry(0.022, 10, 8), M.glow, 0, 0.035, -0.315);
  } else if (st === 'cannon') {
    add(new THREE.CylinderGeometry(0.065, 0.078, 0.36, 14), M.body, 0, 0.03, -0.12, Math.PI / 2);
    add(new THREE.TorusGeometry(0.07, 0.016, 8, 18), M.glow, 0, 0.03, -0.3);
    add(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 14), M.accent, 0, 0.03, 0.03, Math.PI / 2);
    add(new THREE.BoxGeometry(0.05, 0.13, 0.06), M.accent, 0, -0.07, 0.0, 0.25);
    add(new THREE.SphereGeometry(0.03, 10, 8), M.glow, 0, 0.11, -0.08);
  } else {
    add(new THREE.BoxGeometry(0.08, 0.1, 0.34), M.body, 0, 0.02, -0.09);
    add(new THREE.BoxGeometry(0.05, 0.05, 0.16), M.accent, 0, 0.03, -0.32);
    add(new THREE.BoxGeometry(0.084, 0.03, 0.2), M.glow, 0, 0.0, -0.1);
    add(new THREE.BoxGeometry(0.03, 0.05, 0.12), M.accent, 0, 0.1, -0.06);
    add(new THREE.BoxGeometry(0.055, 0.13, 0.06), M.accent, 0, -0.08, 0.04, 0.25);
    add(new THREE.SphereGeometry(0.022, 10, 8), M.glow, 0, 0.03, -0.41);
  }
  return g;
}
function setBlaster(r, it) {
  clearGroup(r.blasterHand); clearGroup(r.blasterBack);
  const L = it.look;
  const inHand = buildBlasterModel(L); inHand.rotation.x = -Math.PI / 2; inHand.position.set(0, -0.06, -0.02); r.blasterHand.add(inHand);
  const onBack = buildBlasterModel(L); onBack.scale.setScalar(0.9); r.blasterBack.add(onBack);
  r.blasterHand.visible = false;
}
function clearGroup(g) {
  for (const c of [...g.children]) { g.remove(c); c.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material && !o.material.userData.keep) o.material.dispose(); } }); }
}
const stdMat = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0 }, o || {}));
function buildExtras(r, L) {
  clearGroup(r.extras); clearGroup(r.headExtras); clearGroup(r.hipExtras);
  r.cape = null;
  // face: true = no helmet, goggles or gaiter, just a cartoon face (skin + hair colours)
  const bare = !!L.face;
  for (const m of r.mask) m.visible = !bare;
  if (bare) {
    if (!r.skinMat) r.skinMat = stdMat('#f1c6a4', { roughness: 0.75 });
    r.skinMat.color.set(L.skin || '#f1c6a4');
    r.headMesh.material = r.neckMesh.material = r.skinMat;
    buildFace(r.headExtras, L);
  } else r.headMesh.material = r.neckMesh.material = r.mats.gaiter;
  const ex = L.extras || [];
  if (ex.includes('backpack')) {
    const b = rigMesh(new THREE.BoxGeometry(0.27, 0.32, 0.13), stdMat(L.pat3 || L.gaiter));
    b.position.set(0, 0.25, 0.19); r.extras.add(b);
    const roll = rigMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 10).rotateZ(Math.PI / 2), stdMat('#c2410c'));
    roll.position.set(0, 0.43, 0.2); r.extras.add(roll);
  }
  if (ex.includes('gumdrops')) {
    ['#ef4444', '#22c55e', '#fff7ed'].forEach((c, i) => { const g = rigMesh(new THREE.SphereGeometry(0.03, 10, 8), stdMat(c, { roughness: 0.3 })); g.position.set(0, 0.36 - i * 0.1, -0.135); r.extras.add(g); });
  }
  if (ex.includes('beak')) {
    const b = rigMesh(new THREE.ConeGeometry(0.04, 0.11, 10).rotateX(-Math.PI / 2), stdMat('#ffb020'));
    b.position.set(0, -0.045, -0.13); r.headExtras.add(b);
  }
  if (ex.includes('tail')) {
    const t = rigMesh(new THREE.ConeGeometry(0.07, 0.16, 8).rotateX(Math.PI / 2 + 0.5), stdMat(L.pants));
    t.position.set(0, -0.05, 0.16); r.hipExtras.add(t);
  }
  if (ex.includes('horns')) {
    for (const sg of [-1, 1]) { const h = rigMesh(new THREE.ConeGeometry(0.03, 0.15, 10), stdMat('#f3ead7', { roughness: 0.4 })); h.position.set(sg * 0.1, 0.12, 0); h.rotation.z = -sg * 0.6; r.headExtras.add(h); }
  }
  if (ex.includes('marshmallows')) {
    for (let i = 0; i < 4; i++) { const m = rigMesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), stdMat('#fffdf7', { roughness: 0.9 })); m.position.set(Math.cos(i * 1.7) * 0.06, 0.135 + (i % 2) * 0.02, Math.sin(i * 1.7) * 0.06); m.rotation.set(i, i * 2, i * 0.5); r.headExtras.add(m); }
  }
  if (ex.includes('antenna')) {
    const a = rigMesh(new THREE.CylinderGeometry(0.006, 0.006, 0.18, 6), stdMat('#94a3b8', { metalness: 0.7 })); a.position.set(0.07, 0.19, 0.02); r.headExtras.add(a);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), new THREE.MeshBasicMaterial({ color: 0x2ff5e1, toneMapped: false })); ball.position.set(0.07, 0.29, 0.02); r.headExtras.add(ball);
  }
  if (ex.includes('cape')) {
    const geo = new THREE.PlaneGeometry(0.46, 0.8, 4, 8).translate(0, -0.4, 0);
    const cape = new THREE.Group();
    const m = new THREE.Mesh(geo, stdMat(L.cape || '#c81e1e', { side: THREE.DoubleSide, roughness: 0.6 }));
    m.castShadow = true; cape.add(m);
    cape.position.set(0, 0.43, 0.15);
    r.extras.add(cape);
    r.cape = cape;
  }
}
// a simple cartoon face on the head sphere (radius 0.105, looking down -z) plus hair on top
function buildFace(H, L) {
  const add = (geo, mat, x, y, z) => { const m = rigMesh(geo, mat); m.position.set(x, y, z); H.add(m); return m; };
  const dark = stdMat('#1f2430', { roughness: 0.4 }), skin = stdMat(L.skin || '#f1c6a4', { roughness: 0.75 });
  const hair = stdMat(L.hair || '#4a3426', { roughness: 0.85 });
  for (const sg of [-1, 1]) {
    add(new THREE.SphereGeometry(0.0145, 10, 8), dark, sg * 0.036, 0.018, -0.096);                       // eyes
    add(new THREE.BoxGeometry(0.036, 0.009, 0.012), hair, sg * 0.037, 0.047, -0.094).rotation.z = sg * -0.12;  // brows
    add(new THREE.SphereGeometry(0.022, 10, 8).scale(0.55, 1, 0.8), skin, sg * 0.104, 0.004, 0.004);    // ears
  }
  add(new THREE.SphereGeometry(0.015, 10, 8), skin, 0, -0.004, -0.107);                                   // nose
  const smile = add(new THREE.TorusGeometry(0.03, 0.0055, 6, 14, Math.PI).rotateZ(Math.PI), stdMat('#7a2e2e', { roughness: 0.5 }), 0, -0.03, -0.097);
  smile.rotation.x = 0.35;
  // hair: a cap tipped back (high at the front, low at the back) and a swept-up front
  add(new THREE.SphereGeometry(0.113, 22, 12, 0, TAU, 0, Math.PI * 0.5).rotateX(0.45), hair, 0, 0.006, 0.004);
  add(new THREE.SphereGeometry(0.07, 14, 10).scale(1.12, 0.62, 0.82), hair, 0, 0.086, -0.052).rotation.x = -0.6;
  for (const sg of [-1, 1]) add(new THREE.SphereGeometry(0.05, 12, 8).scale(0.7, 0.9, 1.3), hair, sg * 0.072, 0.05, 0.03);   // sides
}
function buildHat(r, hat) {
  clearGroup(r.hatSlot);
  r.propeller = r.halo = r.crown = null;
  const L = hat.look || {}, H = r.hatSlot;
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = rigMesh(geo, mat); m.position.set(x, y, z); H.add(m); return m; };
  switch (L.kind) {
    case 'beanie': {
      add(new THREE.SphereGeometry(0.138, 18, 10, 0, TAU, 0, Math.PI / 2), stdMat(L.c1, { roughness: 0.95 }), 0, -0.02, 0);
      add(new THREE.TorusGeometry(0.135, 0.022, 8, 22).rotateX(Math.PI / 2), stdMat(L.c2, { roughness: 0.95 }), 0, -0.02, 0);
      add(new THREE.SphereGeometry(0.05, 10, 8), stdMat(L.c2, { roughness: 1 }), 0, 0.13, 0);
      break;
    }
    case 'party': {
      const tex = patternTexture('diag', L.c1, L.c2, null, 128, 128).tex;
      const m = add(new THREE.ConeGeometry(0.075, 0.24, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), 0.02, 0.13, 0); m.rotation.z = -0.25;
      add(new THREE.SphereGeometry(0.03, 8, 6), stdMat('#ffffff'), 0.05, 0.25, 0);
      break;
    }
    case 'santa': {
      const c = add(new THREE.ConeGeometry(0.12, 0.28, 16), stdMat('#d61f2c', { roughness: 0.9 }), 0, 0.1, 0.03); c.rotation.x = 0.55;
      add(new THREE.TorusGeometry(0.128, 0.03, 8, 22).rotateX(Math.PI / 2), stdMat('#ffffff', { roughness: 1 }), 0, -0.01, 0);
      add(new THREE.SphereGeometry(0.04, 10, 8), stdMat('#ffffff', { roughness: 1 }), 0, 0.2, 0.15);
      break;
    }
    case 'cat': {
      for (const sg of [-1, 1]) {
        const e = add(new THREE.ConeGeometry(0.05, 0.11, 4), stdMat(L.c1), sg * 0.075, 0.07, 0); e.rotation.z = -sg * 0.35;
        const i = add(new THREE.ConeGeometry(0.03, 0.07, 4), stdMat(L.c2), sg * 0.075, 0.066, -0.016); i.rotation.z = -sg * 0.35;
      }
      break;
    }
    case 'antlers': {
      const mat = stdMat('#7a4a28', { roughness: 0.8 });
      for (const sg of [-1, 1]) {
        const a = add(new THREE.CylinderGeometry(0.012, 0.016, 0.22, 6), mat, sg * 0.08, 0.1, 0); a.rotation.z = -sg * 0.45;
        const b = add(new THREE.CylinderGeometry(0.009, 0.012, 0.1, 6), mat, sg * 0.14, 0.17, -0.01); b.rotation.z = sg * 0.4;
        const c = add(new THREE.CylinderGeometry(0.009, 0.012, 0.09, 6), mat, sg * 0.12, 0.2, 0.02); c.rotation.set(0.5, 0, -sg * 0.9);
      }
      add(new THREE.SphereGeometry(0.035, 10, 8), stdMat('#e11d48', { roughness: 0.3 }), 0, -0.05, -0.16);
      break;
    }
    case 'propeller': {
      add(new THREE.SphereGeometry(0.135, 16, 8, 0, TAU, 0, Math.PI / 2), stdMat(L.c1), 0, -0.02, 0);
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6), stdMat('#cbd5e1', { metalness: 0.6 }), 0, 0.15, 0);
      const pr = new THREE.Group(); pr.position.y = 0.19;
      const b1 = rigMesh(new THREE.BoxGeometry(0.24, 0.006, 0.04), stdMat(L.c2)); const b2 = rigMesh(new THREE.BoxGeometry(0.04, 0.006, 0.24), stdMat(L.c3));
      pr.add(b1, b2); H.add(pr); r.propeller = pr;
      break;
    }
    case 'viking': {
      add(new THREE.SphereGeometry(0.14, 16, 8, 0, TAU, 0, Math.PI / 2), stdMat('#8b949e', { metalness: 0.7, roughness: 0.35 }), 0, -0.02, 0);
      for (const sg of [-1, 1]) { const h = add(new THREE.ConeGeometry(0.035, 0.2, 10), stdMat('#f3ead7', { roughness: 0.5 }), sg * 0.16, 0.06, 0); h.rotation.z = -sg * 1.0; }
      break;
    }
    case 'bunny': {
      for (const sg of [-1, 1]) {
        const e = add(new THREE.CapsuleGeometry(0.035, 0.2, 4, 8), stdMat(L.c1, { roughness: 0.95 }), sg * 0.05, 0.16, 0); e.rotation.z = -sg * 0.18;
        const i = add(new THREE.CapsuleGeometry(0.02, 0.16, 4, 6), stdMat(L.c2), sg * 0.05, 0.16, -0.022); i.rotation.z = -sg * 0.18;
      }
      break;
    }
    case 'shark': {
      const shape = new THREE.Shape(); shape.moveTo(0.11, 0); shape.quadraticCurveTo(0.02, 0.06, -0.06, 0.22); shape.quadraticCurveTo(-0.04, 0.08, -0.12, 0); shape.lineTo(0.11, 0);
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false }).translate(0, 0, -0.0125).rotateY(Math.PI / 2);
      add(g, stdMat(L.c1, { roughness: 0.5 }), 0, 0.01, 0);
      break;
    }
    case 'crown': {
      const gold = stdMat(L.c1 || '#ffcc33', { metalness: 0.9, roughness: 0.25 });
      add(new THREE.CylinderGeometry(0.11, 0.105, 0.07, 18, 1, true), new THREE.MeshStandardMaterial({ color: L.c1 || 0xffcc33, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }), 0, 0.03, 0);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; add(new THREE.ConeGeometry(0.022, 0.07, 6), gold, Math.cos(a) * 0.105, 0.095, Math.sin(a) * 0.105); }
      ['#ef4444', '#3b82f6', '#22c55e'].forEach((c, i) => { const a = Math.PI * 1.5 + (i - 1) * 0.6; add(new THREE.SphereGeometry(0.016, 8, 6), stdMat(c, { roughness: 0.15, metalness: 0.3 }), Math.cos(a) * 0.112, 0.03, Math.sin(a) * 0.112); });
      break;
    }
    case 'halo': {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff3a0, toneMapped: false }));
      h.position.y = 0.16; H.add(h); r.halo = h;
      break;
    }
    case 'mistcrown': {
      const g = new THREE.Group(); g.position.y = 0.12;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU;
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.035, 0), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xf0abfc : 0x5eead4, emissive: i % 2 ? 0xc026d3 : 0x14b8a6, emissiveIntensity: 1.2, roughness: 0.2, flatShading: true }));
        m.position.set(Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13); m.scale.y = 1.6; g.add(m);
      }
      H.add(g); r.crown = g;
      break;
    }
    default: break;
  }
}

// ---------------- posing ----------------
const _hip = V3(), _foot = V3();
function solveLeg(leg, hipY, hipZ, footY, footZ, footPitch) {
  const a = RIG.thigh, b = RIG.shin;
  const dy = footY - hipY, dz = footZ - hipZ;
  let d = Math.hypot(dy, dz);
  d = clamp(d, 0.12, a + b - 0.003);
  const knee = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  const alpha = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const phi = Math.atan2(-dz, -dy);
  leg.hip.rotation.x = phi + alpha;
  leg.knee.rotation.x = -knee;
  leg.ankle.rotation.x = -(phi + alpha - knee) + footPitch;
}
// P: inputs for this frame (targets); dt
function poseRig(r, P, dt) {
  const A = r.A;
  r.time += dt;
  A.crouch = damp(A.crouch, P.crouch || 0, 12, dt);
  A.tuck = damp(A.tuck, P.tuck || 0, 7, dt);
  A.air = damp(A.air, P.air || 0, 8, dt);
  A.grab = damp(A.grab, P.grab ? 1 : 0, 14, dt);
  if (P.grab) { A.grabType = P.grab; A.grabHand = P.grabHand || 1; }
  A.tweak = damp(A.tweak || 0, P.grab ? P.grabTweak || 0 : 0, 9, dt);
  A.lean = damp(A.lean, P.lean || 0, 7, dt);
  A.brake = damp(A.brake, P.brake || 0, 8, dt);
  A.flail = damp(A.flail, P.flail || 0, 10, dt);
  A.wave = damp(A.wave, P.wave || 0, 4, dt);
  A.skiYaw = damp(A.skiYaw, P.skiYaw || 0, 10, dt);
  A.push = P.push || 0;
  A.aim = damp(A.aim, P.aim || 0, 16, dt);
  if (P.aim) A.aimYaw = dampAngle(A.aimYaw, P.aimYaw || 0, 14, dt); else A.aimYaw = damp(A.aimYaw, 0, 6, dt);
  // trick and terrain body language (see player.updateVisual)
  A.fold = damp(A.fold, P.fold || 0, 10, dt);
  A.open = damp(A.open, P.open || 0, 8, dt);
  A.lead = damp(A.lead, P.lead || 0, 8, dt);
  A.reach = damp(A.reach, P.reach || 0, 12, dt);
  A.absorb = damp(A.absorb, P.absorb || 0, 16, dt);
  A.twist = damp(A.twist, P.twist || 0, 10, dt);
  A.wobble = damp(A.wobble, P.wobble || 0, 10, dt);
  if (r.rideKind !== 'skis' && A.flail < 0.5) { poseRide(r, P, dt); rigAccessories(r, P, dt, 0.4); return; }
  const tuck = A.tuck, cr = A.crouch, air = A.air, gr = A.grab, fl = A.flail;
  const fo = A.fold * (1 - gr * 0.5), op = A.open * (1 - fo), ab = A.absorb, re = A.reach * (1 - fo), wb = A.wobble;
  const pelvisY = lerp(0.9, 0.62, tuck) - cr * 0.24 - air * 0.05 - ab * 0.26 + re * 0.04 + (P.idle ? 0.01 + Math.sin(r.time * 1.8) * 0.006 : 0);
  const pelvisZ = lerp(0.04, 0.15, tuck) + cr * 0.05 - gr * 0.02 + ab * 0.05;
  const spinePitch = lerp(0.28, 1.08, tuck) + cr * 0.32 + air * 0.15 + gr * 0.4 + fo * 0.6 + ab * 0.32 - op * 0.22 - (P.idle ? 0.2 : 0);
  r.pelvis.position.set(0, pelvisY, pelvisZ);
  r.spine.rotation.set(-spinePitch * (1 - A.aim * 0.5), A.aimYaw * A.aim + A.lead * 0.5 + A.twist * 0.85 + (A.tweak || 0) * gr * (A.grabHand || 1) * 0.4,
    -A.lean * 0.35 + Math.sin(r.time * 9) * fl * 0.4 + Math.sin(r.time * 8.5) * wb * 0.2);
  r.neck.rotation.set(spinePitch * 0.75 - 0.08 - fo * 0.25, A.look + A.lead * 0.35 + A.twist * 0.15, 0);
  r.lean.rotation.z = A.lean;
  // legs (IK keeps boots on the skis): knees come up in a tuck, reach down for the landing
  const gh = A.grabHand || 1, tw = (A.tweak || 0) * gr, truck = A.grabType === 'truck' ? gr : 0;
  const footY = RIG.footY + air * 0.22 + gr * 0.16 + fo * 0.3 - re * 0.14 - op * 0.06 + truck * 0.12;
  for (const leg of r.legs) {
    const sd = leg.side;
    let fz = -air * 0.03 - truck * 0.1, fp = 0;
    if (gr > 0.01) {
      if (A.grabType === 'tail') fp = (0.45 + tw * 0.45) * gr;
      if (A.grabType === 'mute' || A.grabType === 'japan') fp = (-0.35 - tw * 0.25) * gr;
      if (A.grabType === 'safety') fp = tw * 0.5 * gr;
      if (truck) fp = -0.5 * truck;
    }
    if (A.push > 0) fz += Math.sin(r.time * 9 + (sd > 0 ? Math.PI : 0)) * 0.12 * A.push;
    if (fl > 0.01) { fz += Math.sin(r.time * 11 + sd) * 0.3 * fl; fp += Math.sin(r.time * 13 + sd * 2) * 0.8 * fl; }
    solveLeg(leg, pelvisY - 0.03, pelvisZ, footY + (fl > 0.01 ? (Math.sin(r.time * 10 + sd) * 0.15 + 0.15) * fl : 0), fz, fp);
    // a tweak pushes both skis out to one side (and crosses a japan)
    leg.hip.rotation.z = sd * (0.03 + gr * 0.05) + gh * tw * (A.grabType === 'japan' ? 0.42 : 0.3);
    leg.ski.rotation.y = A.skiYaw * (sd > 0 ? 1 : 1);
  }
  // arms
  for (const arm of r.arms) {
    const sd = arm.side;
    let pitch = lerp(0.5, 1.4, tuck) + air * 0.25 + cr * 0.2;
    let out = lerp(0.3, 0.1, tuck) + air * 0.35;
    let elbow = lerp(0.85, 1.75, tuck);
    if (P.idle) { pitch = 0.3 + Math.sin(r.time * 1.6 + sd) * 0.03; out = 0.3; elbow = 0.6; }
    if (A.wave > 0.01 && sd > 0) { pitch = lerp(pitch, 2.6, A.wave); out = lerp(out, 0.5, A.wave); elbow = lerp(elbow, 0.4 + Math.sin(r.time * 10) * 0.35, A.wave); }
    if (gr > 0.01) {
      const t = A.grabType;
      let gp = pitch, go = out, ge = elbow;
      // the grabbing hand is A.grabHand (-1 left, 1 right); the other arm goes out for balance
      if (t === 'truck') { gp = 1.5; go = 0.05; ge = 0.12; }
      else if (sd === gh && (t === 'mute' || t === 'safety' || t === 'indy' || t === 'tail')) {
        if (t === 'mute') { gp = 1.35; go = -0.35; ge = 0.25; }
        else if (t === 'safety') { gp = 0.95 - tw * 0.2; go = 0.18; ge = 0.15; }
        else if (t === 'indy') { gp = 1.05; go = -0.05; ge = 0.2; }
        else { gp = -0.55 - tw * 0.3; go = 0.3; ge = 0.1; }
      } else if (sd === gh && t === 'japan') { gp = 1.25; go = 0.25 + tw * 0.2; ge = 0.35; }
      else { gp = 1.1; go = 1.15; ge = 0.3; }
      pitch = lerp(pitch, gp, gr); out = lerp(out, go, gr); elbow = lerp(elbow, ge, gr);
    }
    // tucked flips hug the shins, opening out throws the arms wide, landings and bumps bring them forward
    if (fo > 0.01) { pitch = lerp(pitch, 1.3, fo); out = lerp(out, 0.14, fo); elbow = lerp(elbow, 1.45, fo); }
    if (op > 0.01) { pitch = lerp(pitch, 0.45, op); out = lerp(out, 1.25, op); elbow = lerp(elbow, 0.2, op); }
    if (wb > 0.01) { pitch += Math.sin(r.time * 13 + (sd > 0 ? 0 : Math.PI)) * 0.9 * wb; out += 0.5 * wb; }
    pitch += ab * 0.35 + re * 0.25;
    if (A.brake > 0.01) { out += 0.3 * A.brake; pitch -= 0.15 * A.brake; }
    if (A.push > 0) pitch += Math.sin(r.time * 9 + (sd > 0 ? 0 : Math.PI)) * 0.6 * A.push;
    if (fl > 0.01) { pitch += Math.sin(r.time * 12 + sd * 3) * 1.6 * fl; out += (1.2 + Math.sin(r.time * 9 + sd) * 0.5) * fl; }
    if (sd > 0 && A.aim > 0.01) {
      const sp2 = spinePitch * (1 - A.aim * 0.5);
      pitch = lerp(pitch, Math.PI / 2 + sp2, A.aim); out = lerp(out, 0.04, A.aim); elbow = lerp(elbow, 0.05, A.aim);
    }
    arm.sh.rotation.set(pitch, 0, sd * out);
    arm.el.rotation.x = elbow;
    if (sd > 0) { const showGun = A.aim > 0.3; arm.pole.visible = !showGun; if (r.blasterHand) { r.blasterHand.visible = showGun; r.blasterBack.visible = !showGun; } }
    const poleAbs = lerp(-0.5, -1.3, tuck) - gr * 0.5;
    arm.pole.rotation.set(poleAbs - (pitch - spinePitch + elbow), 0, -sd * 0.08);
  }
  rigAccessories(r, P, dt, spinePitch);
}
function rigAccessories(r, P, dt, spinePitch) {
  const air = r.A.air;
  if (r.propeller) r.propeller.rotation.y += dt * (8 + (P.speed || 0) * 1.2);
  if (r.halo) r.halo.position.y = 0.16 + Math.sin(r.time * 2.5) * 0.012;
  if (r.crown) { r.crown.rotation.y += dt * 1.2; r.crown.position.y = 0.12 + Math.sin(r.time * 2) * 0.01; }
  if (r.cape) r.cape.rotation.x = -(lerp(0.08, 1.1, clamp((P.speed || 0) / 30, 0, 1)) + Math.sin(r.time * 14) * 0.06 * clamp((P.speed || 0) / 20, 0, 1) + air * 0.4) + spinePitch * 0.5;
}
