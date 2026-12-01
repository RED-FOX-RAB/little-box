// Aevum - static batching of finished buildings (view only, 2026-11-15).
// Late in a match most draw calls were buildings: every wall / gate piece drew ~5 baked meshes (one per material),
// twice with the shadow pass. Finished buildings that look exactly like their static model are merged here, per
// 16x16-tile chunk and per material, into one world-space mesh. The view's own meshes stay in place (selection,
// proxies, rings, repair rigs, smoke and every animation keep working) and are only hidden while the chunk's merged
// mesh draws them. A building leaves its chunk on the frame it stops looking static (under construction, finish
// bounce, age-up pop, damaged tint, hidden by fog, a new model for a new mask or age, dead); the chunk then falls back to
// drawing every member on its own until it is rebuilt (after its members have been stable for a moment, at most a
// couple of chunk rebuilds per frame). Merged geometries are disposed on every rebuild.
import * as THREE from 'three';

const CHUNK = 16;            // tiles per merged-geometry chunk side (procedural meshes / resources; 16 as before: bigger chunks cull worse and cost GPU triangles)
const INST_CHUNK = 8;        // tiles per spatial instancing cell (tight bounds -> low GPU tris, packed into per-type visible InstancedMeshes)
const MACRO = 64;            // tiles per spatial macro-chunk Group for merged meshes (frustum + shadow culled)
const SETTLE = .3;           // seconds a chunk's membership must stay unchanged before it is (re)merged
const BUDGET_MS = 2;         // rebuild more than one chunk in a frame only while under this budget
const INST_MIN = 3000;       // vertices: a mesh this big (a generated building) is instanced, not copied into the merge
const SH_TOL = 1.0;          // world-unit shift tolerance before slow sun drift triggers shadow re-culling
const SH_PAD = 1.2;          // conservative shadow-frustum sphere padding (> SH_TOL so no caster is missed)
// The shadow pass draws instanced models from a position-only, indexed copy of their geometry (shadowGeo): the same
// triangles with the same vertex positions (so the same shadow map), but ~5k shared vertices instead of ~30k
// separate ones with normals and uvs per model. false: the model's own mesh casts the shadow, as before.
const SHADOW_WELD = true;

const _nm = new THREE.Matrix3();
const _box = new THREE.Box3(), _sv = new THREE.Vector3(), _sp = new THREE.Sphere();
const DEFAULT_OBC = THREE.Material.prototype.onBeforeCompile;

// 0 = completely outside frustum, 1 = straddling a plane, 2 = completely inside all 6 planes
function sphereFrustum(fr, sp, pad) {
  const planes = fr.planes, c = sp.center, x = c.x, y = c.y, z = c.z, r = sp.radius + pad;
  let inside = 2;
  for (let i = 0; i < 6; i++) {
    const p = planes[i], n = p.normal;
    const d = n.x * x + n.y * y + n.z * z + p.constant;
    if (d < -r) return 0;
    if (d < r) inside = 1;
  }
  return inside;
}
function sphereHitsFrustum(fr, sp, pad) {
  const planes = fr.planes, c = sp.center, x = c.x, y = c.y, z = c.z, r = sp.radius + pad;
  for (let i = 0; i < 6; i++) {
    const p = planes[i], n = p.normal;
    if (n.x * x + n.y * y + n.z * z + p.constant < -r) return false;
  }
  return true;
}

// the meshes of a building model that are drawn as-is and can be merged: slab, body and roof groups only
// (spinning sails, sheep, crops, scaffolds, rigs, rings and the pick proxy are other children of the root)
function modelMeshes(root) {
  const U = root.userData, out = [];
  for (const g of [U.slab, U.body, U.roof]) {
    if (!g || !g.visible) continue;
    g.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
      const m = o.material;
      if (!m || Array.isArray(m) || m.transparent || m.visible === false || o.renderOrder !== 0) return;
      const geo = o.geometry;
      if (!geo || !geo.attributes.position || geo.morphAttributes.position || geo.groups.length > 1) return;
      for (const k in geo.attributes) if (geo.attributes[k].isInterleavedBufferAttribute) return;
      for (let p = o; p && p !== g; p = p.parent) if (!p.visible) return;
      out.push(o);
    });
  }
  return out;
}
function sig(o) {
  const a = o.geometry.attributes; let s = o.material.id + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0);
  for (const k of Object.keys(a).sort()) s += '|' + k + a[k].itemSize + (a[k].normalized ? 'n' : '') + a[k].array.constructor.name;
  return s;
}

// merge meshes (same material + attribute layout) into one non-indexed world-space geometry
function mergeWorld(list) {
  const first = list[0].geometry, names = Object.keys(first.attributes);
  let total = 0;
  for (const o of list) { const g = o.geometry; total += g.index ? g.index.count : g.attributes.position.count; }
  const out = {};
  for (const k of names) { const a = first.attributes[k]; out[k] = new a.array.constructor(total * a.itemSize); }
  let base = 0;
  for (const o of list) {
    const g = o.geometry, idx = g.index, n = idx ? idx.count : g.attributes.position.count, mw = o.matrixWorld;
    _nm.getNormalMatrix(mw);
    for (const k of names) {
      const a = g.attributes[k], src = a.array, is = a.itemSize, dst = out[k];
      let w = base * is;
      if (k === 'position') {
        const e = mw.elements;
        for (let i = 0; i < n; i++) {
          const j = (idx ? idx.array[i] : i) * is, x = src[j], y = src[j + 1], z = src[j + 2];
          dst[w] = e[0] * x + e[4] * y + e[8] * z + e[12];
          dst[w + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          dst[w + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; w += 3;
        }
      } else if (k === 'normal') {
        const e = _nm.elements;
        for (let i = 0; i < n; i++) {
          const j = (idx ? idx.array[i] : i) * is, x = src[j], y = src[j + 1], z = src[j + 2];
          const nx = e[0] * x + e[3] * y + e[6] * z, ny = e[1] * x + e[4] * y + e[7] * z, nz = e[2] * x + e[5] * y + e[8] * z;
          const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          dst[w] = nx / l; dst[w + 1] = ny / l; dst[w + 2] = nz / l; w += 3;
        }
      } else {
        for (let i = 0; i < n; i++) { const j = (idx ? idx.array[i] : i) * is; for (let c = 0; c < is; c++) dst[w++] = src[j + c]; }
      }
    }
    base += n;
  }
  const geo = new THREE.BufferGeometry();
  for (const k of names) { const a = first.attributes[k]; geo.setAttribute(k, new THREE.BufferAttribute(out[k], a.itemSize, a.normalized)); }
  geo.computeBoundingSphere();
  return geo;
}

// position-only, indexed twin of a non-indexed geometry for the shadow pass: vertices with the very same position
// bits are shared, triangles keep their order and winding (those with two identical corners cover nothing and are
// left out). Cached per geometry; null when the geometry is not a plain float triangle soup.
const SHADOW_GEO = new WeakMap();
export function shadowGeo(geo) {
  const have = SHADOW_GEO.get(geo);
  if (have !== undefined) return have;
  SHADOW_GEO.set(geo, null);
  const P = geo.attributes.position;
  if (geo.index || !P || P.isInterleavedBufferAttribute || P.itemSize !== 3 || !(P.array instanceof Float32Array) || P.count % 3 || geo.morphAttributes.position) return null;
  if (geo.drawRange && (geo.drawRange.start !== 0 || geo.drawRange.count < P.count)) return null;
  const f = P.array, n = P.count, u = new Uint32Array(f.buffer, f.byteOffset, n * 3);
  let cap = 1024; while (cap < n * 2) cap *= 2;
  const mask = cap - 1, table = new Int32Array(cap).fill(-1), ou = new Uint32Array(n * 3), id = new Uint32Array(n);
  let nv = 0;
  for (let i = 0; i < n; i++) {
    const a = u[i * 3], b = u[i * 3 + 1], c = u[i * 3 + 2];
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & mask, v;
    while ((v = table[h]) !== -1 && (ou[v * 3] !== a || ou[v * 3 + 1] !== b || ou[v * 3 + 2] !== c)) h = (h + 1) & mask;
    if (v === -1) { v = nv++; table[h] = v; ou[v * 3] = a; ou[v * 3 + 1] = b; ou[v * 3 + 2] = c; }
    id[i] = v;
  }
  const idx = nv > 65535 ? new Uint32Array(n) : new Uint16Array(n);
  let k = 0;
  for (let i = 0; i < n; i += 3) {
    const a = id[i], b = id[i + 1], c = id[i + 2];
    if (a === b || b === c || a === c) continue;
    idx[k++] = a; idx[k++] = b; idx[k++] = c;
  }
  if (!k) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ou.buffer, 0, nv * 3).slice(), 3));
  g.setIndex(new THREE.BufferAttribute(idx.slice(0, k), 1));
  SHADOW_GEO.set(geo, g);
  if (typeof geo.addEventListener === 'function') {
    const onDispose = () => { geo.removeEventListener('dispose', onDispose); if (SHADOW_GEO.get(geo) === g) { SHADOW_GEO.delete(geo); g.dispose(); } };
    geo.addEventListener('dispose', onDispose);
  }
  return g;
}

export class StaticBatches {
  constructor(scene, onChange = null) {
    this.scene = scene; this.onChange = onChange;
    this.mChunks = new Map(); this.iChunks = new Map(); this.macros = new Map();
    this.instBatches = new Map();   // key -> { geo, mat, cast, recv, cap, n, nCam, mesh, arr, dirty } (visible GLB instances)
    this._instDirty = false;
    this._instCheck = false;
    this._visChunks = [];
    this._dirtyBatches = [];
    this._frLast = null;
    this._shMeta = null;
    this._dirty = new Set(); this.rebuilds = 0; this._now = 0;
  }
  _macroFor(x, z) {
    const key = Math.floor(x / MACRO) + ',' + Math.floor(z / MACRO);
    let mc = this.macros.get(key);
    if (!mc) {
      const group = new THREE.Group();
      group.matrixAutoUpdate = false; group.matrixWorldAutoUpdate = false;
      group.updateMatrix(); group.matrixWorld.copy(group.matrix); group.matrixWorldNeedsUpdate = false;
      this.scene.add(group);
      this.macros.set(key, mc = { key, group, meshes: new Set(), sphere: new THREE.Sphere(), dirty: true });
    }
    return mc;
  }
  _addMacroMesh(mc, mesh) {
    mc.group.add(mesh); mc.meshes.add(mesh); mc.dirty = true;
  }
  _remMacroMesh(mc, mesh) {
    mc.group.remove(mesh); mc.meshes.delete(mesh); mc.dirty = true;
    if (!mc.meshes.size) { this.scene.remove(mc.group); this.macros.delete(mc.key); }
  }
  _getInstBatch(k, geo, mat, cast, recv) {
    let b = this.instBatches.get(k);
    if (!b) {
      b = { k, geo, mat, cast, recv, cap: 0, n: 0, nCam: 0, mesh: null, shMesh: null, arr: null, dirty: false };
      this._growInstBatch(b, 8);
      this.instBatches.set(k, b);
    }
    return b;
  }
  _growInstBatch(b, minCap) {
    let cap = Math.max(8, b.cap * 2);
    while (cap < minCap) cap *= 2;
    const m = new THREE.InstancedMesh(b.geo, b.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;   // only instances from cells intersecting camera / shadow frustum are pushed
    m.castShadow = b.cast; m.receiveShadow = b.recv;
    m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false;
    m.updateMatrix(); m.matrixWorld.copy(m.matrix); m.matrixWorldNeedsUpdate = false;
    m.userData.staticBatch = b.k; m.userData.inst = true;
    // the instances of camera-visible cells come first: the camera pass draws only those, the shadow pass all of them
    // (cells that only cast a shadow into view would otherwise be drawn twice, doubling the GPU's triangles)
    m.onBeforeShadow = () => { m.count = b.n; };
    m.onBeforeRender = () => { m.count = b.nCam; };
    if (b.mesh) {
      if (b.n) m.instanceMatrix.array.set(b.arr.subarray(0, b.n * 16));
      this.scene.remove(b.mesh); b.mesh.dispose();
      if (b.shMesh) { this.scene.remove(b.shMesh); b.shMesh.dispose(); b.shMesh = null; }
    }
    m.count = b.n; m.visible = b.n > 0;
    this.scene.add(m);
    b.mesh = m; b.arr = m.instanceMatrix.array; b.cap = cap;
    // the shadow twin: same instances (the very same matrix attribute), drawn by the shadow pass only. Its count is
    // every instance (camera-visible + shadow-only) except while the camera pass has it, where it is 0 (no draw).
    const mat = b.mat;
    const matOk = !((mat.alphaTest > 0 && (mat.map || mat.alphaMap)) || (mat.displacementMap && mat.displacementScale !== 0));
    const sg = SHADOW_WELD && b.cast && matOk ? shadowGeo(b.geo) : null;
    if (sg) {
      const s = new THREE.InstancedMesh(sg, b.mat, 0);
      s.instanceMatrix = m.instanceMatrix;
      s.boundingSphere = new THREE.Sphere();   // (frustumCulled is off and camera draws 0: skip computeBoundingSphere on first frame)
      s.frustumCulled = false; s.castShadow = true; s.receiveShadow = false;
      s.matrixAutoUpdate = false; s.matrixWorldAutoUpdate = false;
      s.updateMatrix(); s.matrixWorld.copy(s.matrix); s.matrixWorldNeedsUpdate = false;
      s.userData.staticBatch = b.k; s.userData.inst = true; s.userData.shadowOnly = true;
      s.raycast = () => {};
      s.onBeforeShadow = () => { s.count = b.n; };
      s.onBeforeRender = () => { s.count = 0; };
      s.onAfterRender = () => { s.count = b.n; };
      s.count = b.n; s.visible = b.n > 0;
      m.castShadow = false;
      this.scene.add(s);
      b.shMesh = s;
    }
  }
  isBuilt(v) {
    const m = v && v.sb;
    return !!(m && (!m.mc || m.mcBuilt) && (!m.ic || m.icBuilt));
  }
  // per building view and frame: want = it looks exactly like its static model this frame
  sync(v, want, now) {
    const m = v.sb;
    if (m && (!want || m.root !== v.root || m.x !== v.root.position.x || m.y !== v.root.position.y || m.z !== v.root.position.z || m.ry !== v.root.rotation.y)) this.leave(v);
    if (want && !v.sb && v.sbSkip !== v.root) this._join(v, now);
  }
  _join(v, now) {
    const root = v.root, meshes = modelMeshes(root);
    if (!meshes.length) { v.sbSkip = root; return; }
    const iMeshes = [], mMeshes = [];
    for (let i = 0; i < meshes.length; i++) {
      const o = meshes[i], g = o.geometry;
      // (a material with its own shader code may read modelMatrix as the world transform: those stay merged)
      if ((g.index ? g.index.count : g.attributes.position.count) >= INST_MIN && o.material.onBeforeCompile === DEFAULT_OBC) iMeshes.push(o);
      else mMeshes.push(o);
    }
    const p = root.position;
    let mc = null, ic = null;
    if (mMeshes.length) {
      const key = Math.floor(p.x / CHUNK) + ',' + Math.floor(p.z / CHUNK);
      mc = this.mChunks.get(key);
      if (!mc) this.mChunks.set(key, mc = { kind: 'merge', key, x: p.x, z: p.z, macro: null, members: new Set(), meshes: [], built: false, dirty: true, t: now });
      mc.members.add(v); mc.t = now; mc.dirty = true; this._dirty.add(mc);
    }
    if (iMeshes.length) {
      const key = Math.floor(p.x / INST_CHUNK) + ',' + Math.floor(p.z / INST_CHUNK);
      ic = this.iChunks.get(key);
      if (!ic) this.iChunks.set(key, ic = { kind: 'inst', key, x: p.x, z: p.z, members: new Set(), entries: [], sphere: new THREE.Sphere(), built: false, vis: 0, dirtyC: false, dirty: true, t: now });
      ic.members.add(v); ic.t = now; ic.dirty = true; this._dirty.add(ic);
    }
    v.sb = { mc, ic, mcBuilt: false, icBuilt: false, root, mMeshes, iMeshes, x: p.x, y: p.y, z: p.z, ry: root.rotation.y };
  }
  // the view stops being static (or is removed): drawn on its own again
  leave(v) {
    const m = v.sb; if (!m) return;
    v.sb = null;
    if (v.root) v.root.matrixWorldAutoUpdate = true;
    for (let i = 0; i < m.mMeshes.length; i++) m.mMeshes[i].visible = true;
    for (let i = 0; i < m.iMeshes.length; i++) m.iMeshes[i].visible = true;
    if (m.mc) {
      const c = m.mc;
      c.members.delete(v);
      this._unbuild(c);
      if (!c.members.size) { this._dirty.delete(c); this.mChunks.delete(c.key); }
      else { c.t = this._now || 0; c.dirty = true; this._dirty.add(c); }
    }
    if (m.ic) {
      const c = m.ic;
      c.members.delete(v);
      // drop only this view's instances without unbuilding the other static buildings in the cell
      if (m.icBuilt) {
        const ent = c.entries;
        for (let i = ent.length - 1; i >= 0; i--) if (ent[i].v === v) {
          if (ent[i].c) { if (ent[i].b) ent[i].b.dirty = true; this._instDirty = true; }
          ent[i] = ent[ent.length - 1]; ent.pop();
        }
      }
      if (!c.members.size) {
        c.entries.length = 0; c.built = false; c.vis = 0; c.dirtyC = false;
        this._dirty.delete(c); this.iChunks.delete(c.key);
        this._instCheck = true;
      }
    }
    if (this.onChange) this.onChange(v);
  }
  _unbuild(c) {
    if (c.kind === 'inst') {
      const ent = c.entries;
      for (let i = 0; i < ent.length; i++) if (ent[i].c && ent[i].b) { ent[i].b.dirty = true; this._instDirty = true; }
      ent.length = 0;
      if (!c.built) return;
      c.built = false;
      if (c.vis) { c.vis = 0; this._instDirty = true; }
      c.dirtyC = false; this._instCheck = true;
      for (const v of c.members) {
        if (v.sb) { v.sb.icBuilt = false; for (let i = 0; i < v.sb.iMeshes.length; i++) v.sb.iMeshes[i].visible = true; }
        if (v.root) v.root.matrixWorldAutoUpdate = true;
        if (this.onChange) this.onChange(v);
      }
      return;
    }
    const macro = c.macro;
    for (let i = 0; i < c.meshes.length; i++) {
      const mesh = c.meshes[i];
      if (macro) this._remMacroMesh(macro, mesh); else this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    c.meshes.length = 0; c.macro = null;
    if (!c.built) return;
    c.built = false;
    for (const v of c.members) {
      if (v.root) v.root.matrixWorldAutoUpdate = true;
      if (v.sb) { v.sb.mcBuilt = false; for (let i = 0; i < v.sb.mMeshes.length; i++) v.sb.mMeshes[i].visible = true; }
      if (this.onChange) this.onChange(v);
    }
  }
  _build(c) {
    if (!c.members.size) { c.dirty = false; this._dirty.delete(c); return; }
    if (c.kind === 'inst') {
      const ent = c.entries;
      for (let i = 0; i < ent.length; i++) if (ent[i].c && ent[i].b) { ent[i].b.dirty = true; this._instDirty = true; }
      ent.length = 0;
      _box.makeEmpty();
      for (const v of c.members) {
        v.root.updateWorldMatrix(true, true);
        const ms = v.sb.iMeshes;
        for (let i = 0; i < ms.length; i++) {
          const o = ms[i], g = o.geometry;
          if (!g.boundingSphere) g.computeBoundingSphere();
          _sp.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
          const r = _sp.radius + 1;
          _sv.set(_sp.center.x - r, _sp.center.y - r, _sp.center.z - r); _box.expandByPoint(_sv);
          _sv.set(_sp.center.x + r, _sp.center.y + r, _sp.center.z + r); _box.expandByPoint(_sv);
          ent.push({ v, k: g.id + '|' + sig(o), b: null, geo: g, mat: o.material, cast: o.castShadow, recv: o.receiveShadow, el: new Float32Array(o.matrixWorld.elements), s: new THREE.Sphere().copy(_sp), c: 0 });
          o.visible = false;
        }
        v.sb.icBuilt = true;
      }
      if (_box.isEmpty()) c.sphere.set(_sv.set(0, 0, 0), 0);
      else _box.getBoundingSphere(c.sphere);
      c.built = true; c.dirty = false; c.dirtyC = true; this._dirty.delete(c); this.rebuilds++;
      this._instCheck = true;
      if (this.onChange) for (const v of c.members) this.onChange(v);
      return;
    }
    this._unbuild(c);
    const macro = c.macro = this._macroFor(c.x, c.z);
    const groups = new Map();
    for (const v of c.members) {
      v.root.updateWorldMatrix(true, true);
      const ms = v.sb.mMeshes;
      for (let i = 0; i < ms.length; i++) {
        const o = ms[i], k = sig(o);
        let a = groups.get(k); if (!a) groups.set(k, a = []);
        a.push(o);
      }
    }
    for (const list of groups.values()) {
      const o0 = list[0], mesh = new THREE.Mesh(mergeWorld(list), o0.material);
      mesh.castShadow = o0.castShadow; mesh.receiveShadow = o0.receiveShadow;
      mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false;
      mesh.userData.staticBatch = c.key;
      this._addMacroMesh(macro, mesh); c.meshes.push(mesh);
    }
    for (const v of c.members) {
      const ms = v.sb.mMeshes;
      for (let i = 0; i < ms.length; i++) ms[i].visible = false;
      v.sb.mcBuilt = true;
    }
    c.built = true; c.dirty = false; this._dirty.delete(c); this.rebuilds++;
    if (this.onChange) for (const v of c.members) this.onChange(v);
  }
  // after all views were synced: merge/instance chunks whose membership has settled
  flush(now) {
    this._now = now;
    if (!this._dirty.size) return;
    const t0 = performance.now();
    let n = 0;
    for (const c of this._dirty) {
      if (!c.dirty || now - c.t < SETTLE) continue;
      if (n && performance.now() - t0 > BUDGET_MS) break;
      try { this._build(c); } catch (err) { console.warn('[static-batch]', err); this._unbuild(c); c.t = now + 5; c.dirty = true; }
      n++;
    }
  }
  // hide spatial macro-chunk groups outside both camera and shadow frustums, and sync visible instanced cells
  cull(camFr, shFr) {
    for (const mc of this.macros.values()) {
      if (mc.dirty) {
        mc.dirty = false;
        _box.makeEmpty();
        for (const m of mc.meshes) {
          const bs = m.boundingSphere || (m.geometry && m.geometry.boundingSphere);
          if (!bs) continue;
          const r = bs.radius + 1;
          _sv.set(bs.center.x - r, bs.center.y - r, bs.center.z - r); _box.expandByPoint(_sv);
          _sv.set(bs.center.x + r, bs.center.y + r, bs.center.z + r); _box.expandByPoint(_sv);
        }
        if (_box.isEmpty()) mc.sphere.set(_sv.set(0, 0, 0), 0);
        else _box.getBoundingSphere(mc.sphere);
      }
      if (!camFr) { mc.group.visible = true; continue; }
      mc.group.visible = mc.sphere.radius > 0 && (camFr.intersectsSphere(mc.sphere) || (shFr ? shFr.intersectsSphere(mc.sphere) : false));
    }
    const camMoved = this._camMoved(camFr);
    const shMoved = this._shMoved(shFr);
    if (!this._instDirty && !this._instCheck && !camMoved && !shMoved) return;
    let needRepack = this._instDirty;
    this._instDirty = false; this._instCheck = false;
    const visChunks = this._visChunks; visChunks.length = 0;
    // 4 = fully inside cam, 3 = straddling cam, 2 = outside cam & fully inside shadow, 1 = straddling shadow, 0 = outside both
    for (const ic of this.iChunks.values()) {
      if (!ic.built) {
        if (ic.vis) { ic.vis = 0; needRepack = true; }
        continue;
      }
      let vis;
      if (!camFr) vis = 4;
      else if (ic.sphere.radius <= 0) vis = 0;
      else {
        const cv = sphereFrustum(camFr, ic.sphere, 0);
        if (cv === 2) vis = 4;
        else if (cv === 1) vis = 3;
        else if (shFr) vis = sphereFrustum(shFr, ic.sphere, SH_PAD);
        else vis = 0;
      }
      const prevVis = ic.vis, dirtyC = ic.dirtyC;
      ic.vis = vis; ic.dirtyC = false;
      const ent = ic.entries;
      if (vis === 0) {
        if (prevVis !== 0) {
          for (let i = 0; i < ent.length; i++) {
            const e = ent[i];
            if (e.c !== 0) { e.c = 0; if (e.b) e.b.dirty = true; needRepack = true; }
          }
        }
        continue;
      }
      visChunks.push(ic);
      if (vis === 4) {
        if (prevVis !== 4 || dirtyC) {
          for (let i = 0; i < ent.length; i++) {
            const e = ent[i];
            if (e.c !== 2) {
              e.c = 2;
              const b = e.b || (e.b = this._getInstBatch(e.k, e.geo, e.mat, e.cast, e.recv));
              b.dirty = true; needRepack = true;
            }
          }
        }
      } else if (vis === 2) {
        if (prevVis !== 2 || dirtyC) {
          for (let i = 0; i < ent.length; i++) {
            const e = ent[i];
            if (e.c !== 1) {
              e.c = 1;
              const b = e.b || (e.b = this._getInstBatch(e.k, e.geo, e.mat, e.cast, e.recv));
              b.dirty = true; needRepack = true;
            }
          }
        }
      } else if (vis === 3) {
        if (camMoved || shMoved || prevVis !== 3 || dirtyC) {
          for (let i = 0; i < ent.length; i++) {
            const e = ent[i];
            const nc = sphereHitsFrustum(camFr, e.s, 0) ? 2 : shFr && sphereHitsFrustum(shFr, e.s, SH_PAD) ? 1 : 0;
            if (nc !== e.c) {
              e.c = nc;
              const b = e.b || (e.b = this._getInstBatch(e.k, e.geo, e.mat, e.cast, e.recv));
              b.dirty = true; needRepack = true;
            }
          }
        }
      } else {
        // vis === 1: outside camera, straddling shadow frustum
        if (shMoved || prevVis !== 1 || dirtyC) {
          for (let i = 0; i < ent.length; i++) {
            const e = ent[i];
            const nc = shFr && sphereHitsFrustum(shFr, e.s, SH_PAD) ? 1 : 0;
            if (nc !== e.c) {
              e.c = nc;
              const b = e.b || (e.b = this._getInstBatch(e.k, e.geo, e.mat, e.cast, e.recv));
              b.dirty = true; needRepack = true;
            }
          }
        }
      }
    }
    if (!needRepack) return;
    const dirtyBatches = this._dirtyBatches; dirtyBatches.length = 0;
    for (const b of this.instBatches.values()) if (b.dirty) { b.n = 0; dirtyBatches.push(b); }
    if (!dirtyBatches.length) return;
    for (let pass = 2; pass >= 1; pass--) {
      for (let ci = 0; ci < visChunks.length; ci++) {
        const ent = visChunks[ci].entries;
        for (let i = 0; i < ent.length; i++) {
          const e = ent[i];
          if (e.c !== pass) continue;
          const b = e.b;
          if (!b || !b.dirty) continue;
          if (b.n >= b.cap) this._growInstBatch(b, b.n + 1);
          b.arr.set(e.el, b.n * 16);
          b.n++;
        }
      }
      if (pass === 2) for (let i = 0; i < dirtyBatches.length; i++) dirtyBatches[i].nCam = dirtyBatches[i].n;
    }
    for (let i = 0; i < dirtyBatches.length; i++) {
      const b = dirtyBatches[i], m = b.mesh;
      b.dirty = false;
      m.count = b.nCam;
      m.visible = b.n > 0;
      if (b.shMesh) { b.shMesh.count = b.n; b.shMesh.visible = b.n > 0; }
      if (b.n > 0) {
        if (m.instanceMatrix.clearUpdateRanges) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, b.n * 16); }
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }
  _initFrLast() {
    const L = new Float64Array(48);
    L[0] = 1e300; L[24] = 1e300; // impossible unit-normal value = uninitialized / null frustum
    this._shMeta = new Float64Array(4);
    this._shMeta[3] = -1;
    return (this._frLast = L);
  }
  // true when the camera frustum moved beyond float noise (slot 0..23; only overwrites snapshot when triggered)
  _camMoved(fr) {
    const L = this._frLast || this._initFrLast();
    if (!fr) { if (L[0] === 1e300) return false; L[0] = 1e300; return true; }
    let moved = L[0] === 1e300;
    if (!moved) {
      for (let i = 0; i < 6; i++) {
        const p = fr.planes[i], n = p.normal, k = i * 4;
        if (Math.abs(L[k] - n.x) > 1e-7 || Math.abs(L[k + 1] - n.y) > 1e-7 || Math.abs(L[k + 2] - n.z) > 1e-7 || Math.abs(L[k + 3] - p.constant) > 1e-5) { moved = true; break; }
      }
    }
    if (!moved) return false;
    for (let i = 0; i < 6; i++) {
      const p = fr.planes[i], n = p.normal, k = i * 4;
      L[k] = n.x; L[k + 1] = n.y; L[k + 2] = n.z; L[k + 3] = p.constant;
    }
    return true;
  }
  // true when the shadow frustum shifted by more than SH_TOL world units anywhere in its volume (slot 24..47)
  _shMoved(fr) {
    const L = this._frLast || this._initFrLast();
    const M = this._shMeta;
    if (!fr) { if (L[24] === 1e300) return false; L[24] = 1e300; M[3] = -1; return true; }
    let moved = L[24] === 1e300;
    if (!moved) {
      const cx = M[0], cy = M[1], cz = M[2], R = M[3];
      for (let i = 0; i < 6; i++) {
        const p = fr.planes[i], n = p.normal, k = 24 + i * 4;
        const dx = n.x - L[k], dy = n.y - L[k + 1], dz = n.z - L[k + 2];
        const dn = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (R > 0) {
          const dOld = L[k] * cx + L[k + 1] * cy + L[k + 2] * cz + L[k + 3];
          const dNew = n.x * cx + n.y * cy + n.z * cz + p.constant;
          if (Math.abs(dNew - dOld) + dn * R > SH_TOL) { moved = true; break; }
        } else if (dn > 5e-4 || Math.abs(p.constant - L[k + 3]) > 0.25) {
          moved = true; break;
        }
      }
    }
    if (!moved) return false;
    for (let i = 0; i < 6; i++) {
      const p = fr.planes[i], n = p.normal, k = 24 + i * 4;
      L[k] = n.x; L[k + 1] = n.y; L[k + 2] = n.z; L[k + 3] = p.constant;
    }
    // compute center and bounding radius for orthographic shadow frustums (3 opposite parallel plane pairs)
    const pl = fr.planes, n0 = pl[0].normal, n1 = pl[1].normal, n2 = pl[2].normal, n3 = pl[3].normal, n4 = pl[4].normal, n5 = pl[5].normal;
    if (n0.x * n1.x + n0.y * n1.y + n0.z * n1.z < -0.99 &&
        n2.x * n3.x + n2.y * n3.y + n2.z * n3.z < -0.99 &&
        n4.x * n5.x + n4.y * n5.y + n4.z * n5.z < -0.99) {
      const s0 = (pl[1].constant - pl[0].constant) * 0.5, h0 = (pl[0].constant + pl[1].constant) * 0.5;
      const s2 = (pl[3].constant - pl[2].constant) * 0.5, h2 = (pl[2].constant + pl[3].constant) * 0.5;
      const s4 = (pl[5].constant - pl[4].constant) * 0.5, h4 = (pl[4].constant + pl[5].constant) * 0.5;
      M[0] = s0 * n0.x + s2 * n2.x + s4 * n4.x;
      M[1] = s0 * n0.y + s2 * n2.y + s4 * n4.y;
      M[2] = s0 * n0.z + s2 * n2.z + s4 * n4.z;
      M[3] = Math.sqrt(h0 * h0 + h2 * h2 + h4 * h4) + 20;
    } else {
      M[3] = -1;
    }
    return true;
  }
  stats() {
    let built = 0, meshes = 0;
    const seen = new Set();
    for (const c of this.mChunks.values()) {
      if (c.built) built++;
      meshes += c.meshes.length;
      for (const v of c.members) seen.add(v);
    }
    for (const c of this.iChunks.values()) {
      if (c.built) built++;
      for (const v of c.members) seen.add(v);
    }
    for (const b of this.instBatches.values()) if (b.mesh && b.mesh.visible) meshes++;
    return { chunks: this.mChunks.size + this.iChunks.size, built, members: seen.size, meshes, rebuilds: this.rebuilds, macros: this.macros.size, instBatches: this.instBatches.size };
  }
  dispose() {
    for (const c of this.mChunks.values()) {
      for (let i = 0; i < c.meshes.length; i++) c.meshes[i].geometry.dispose();
      for (const v of c.members) {
        if (v.root) v.root.matrixWorldAutoUpdate = true;
        if (v.sb) { for (let i = 0; i < v.sb.mMeshes.length; i++) v.sb.mMeshes[i].visible = true; }
      }
    }
    for (const c of this.iChunks.values()) {
      for (const v of c.members) {
        if (v.root) v.root.matrixWorldAutoUpdate = true;
        if (v.sb) { for (let i = 0; i < v.sb.iMeshes.length; i++) v.sb.iMeshes[i].visible = true; }
      }
    }
    for (const c of this.mChunks.values()) for (const v of c.members) v.sb = null;
    for (const c of this.iChunks.values()) for (const v of c.members) v.sb = null;
    this.mChunks.clear(); this.iChunks.clear();
    for (const b of this.instBatches.values()) { if (b.mesh) { this.scene.remove(b.mesh); b.mesh.dispose(); } if (b.shMesh) { this.scene.remove(b.shMesh); b.shMesh.dispose(); b.shMesh = null; } }
    this.instBatches.clear();
    for (const mc of this.macros.values()) this.scene.remove(mc.group);
    this.macros.clear(); this._dirty.clear(); this._instDirty = false; this._instCheck = false;
    this._visChunks.length = 0; this._dirtyBatches.length = 0; this._frLast = null; this._shMeta = null;
  }
}
