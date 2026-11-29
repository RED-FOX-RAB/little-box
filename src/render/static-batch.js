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

const _nm = new THREE.Matrix3();
const _box = new THREE.Box3(), _sv = new THREE.Vector3(), _sp = new THREE.Sphere();
const DEFAULT_OBC = THREE.Material.prototype.onBeforeCompile;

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

export class StaticBatches {
  constructor(scene, onChange = null) {
    this.scene = scene; this.onChange = onChange;
    this.mChunks = new Map(); this.iChunks = new Map(); this.macros = new Map();
    this.instBatches = new Map();   // key -> { geo, mat, cast, recv, cap, n, mesh, arr } (visible GLB instances)
    this._instDirty = false;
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
      b = { k, geo, mat, cast, recv, cap: 0, n: 0, nCam: 0, mesh: null, arr: null };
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
    }
    m.count = b.n; m.visible = b.n > 0;
    this.scene.add(m);
    b.mesh = m; b.arr = m.instanceMatrix.array; b.cap = cap;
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
      if (!ic) this.iChunks.set(key, ic = { kind: 'inst', key, x: p.x, z: p.z, members: new Set(), entries: [], sphere: new THREE.Sphere(), built: false, vis: false, dirty: true, t: now });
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
        for (let i = ent.length - 1; i >= 0; i--) if (ent[i].v === v) { ent[i] = ent[ent.length - 1]; ent.pop(); }
        if (c.vis) this._instDirty = true;
      }
      if (!c.members.size) {
        c.entries.length = 0; c.built = false; c.vis = false;
        this._dirty.delete(c); this.iChunks.delete(c.key);
      }
    }
    if (this.onChange) this.onChange(v);
  }
  _unbuild(c) {
    if (c.kind === 'inst') {
      c.entries.length = 0;
      if (!c.built) return;
      c.built = false;
      if (c.vis) this._instDirty = true;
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
      const ent = c.entries; ent.length = 0;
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
          ent.push({ v, k: g.id + '|' + sig(o), geo: g, mat: o.material, cast: o.castShadow, recv: o.receiveShadow, el: new Float32Array(o.matrixWorld.elements), s: new THREE.Sphere().copy(_sp), c: 0 });
          o.visible = false;
        }
        v.sb.icBuilt = true;
      }
      if (_box.isEmpty()) c.sphere.set(_sv.set(0, 0, 0), 0);
      else _box.getBoundingSphere(c.sphere);
      c.built = true; c.dirty = false; this._dirty.delete(c); this.rebuilds++;
      this._instDirty = true;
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
    for (const ic of this.iChunks.values()) {
      if (!ic.built) { if (ic.vis) { ic.vis = 0; this._instDirty = true; } continue; }
      // 2 = in the camera's view, 1 = only casts a shadow into it, 0 = neither
      const vis = !camFr ? 2 : ic.sphere.radius <= 0 ? 0 : camFr.intersectsSphere(ic.sphere) ? 2 : shFr && shFr.intersectsSphere(ic.sphere) ? 1 : 0;
      if (vis !== ic.vis) { ic.vis = vis; this._instDirty = true; }
    }
    if (camFr && (this._frMoved(camFr, 0) | this._frMoved(shFr, 24))) this._instDirty = true;
    if (!this._instDirty) return;
    this._instDirty = false;
    for (const b of this.instBatches.values()) b.n = 0;
    // each instance on its own (as three.js culls a mesh): 2 = in the camera's view, 1 = only casts a shadow into it
    for (const ic of this.iChunks.values()) {
      if (!ic.vis) continue;
      const ent = ic.entries;
      for (let i = 0; i < ent.length; i++) { const e = ent[i]; e.c = !camFr ? 2 : ic.vis === 2 && camFr.intersectsSphere(e.s) ? 2 : shFr && shFr.intersectsSphere(e.s) ? 1 : 0; }
    }
    for (let pass = 2; pass >= 1; pass--) {
      for (const ic of this.iChunks.values()) {
        if (!ic.vis) continue;
        const ent = ic.entries;
        for (let i = 0; i < ent.length; i++) {
          const e = ent[i];
          if (e.c !== pass) continue;
          const b = this._getInstBatch(e.k, e.geo, e.mat, e.cast, e.recv);
          if (b.n >= b.cap) this._growInstBatch(b, b.n + 1);
          b.arr.set(e.el, b.n * 16);
          b.n++;
        }
      }
      if (pass === 2) for (const b of this.instBatches.values()) b.nCam = b.n;
    }
    for (const b of this.instBatches.values()) {
      const m = b.mesh;
      m.count = b.nCam;
      m.visible = b.n > 0;
      if (b.n > 0) {
        if (m.instanceMatrix.clearUpdateRanges) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, b.n * 16); }
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }
  // true when the frustum differs from the one the instances were last sorted for (slot 0: camera, 24: shadow)
  _frMoved(fr, o) {
    const L = this._frLast || (this._frLast = new Float64Array(48));
    if (!fr) { if (L[o + 3] === 1e300) return false; L[o + 3] = 1e300; return true; }
    let moved = false;
    for (let i = 0; i < 6; i++) {
      const p = fr.planes[i], k = o + i * 4;
      if (L[k] !== p.normal.x || L[k + 1] !== p.normal.y || L[k + 2] !== p.normal.z || L[k + 3] !== p.constant) { moved = true; L[k] = p.normal.x; L[k + 1] = p.normal.y; L[k + 2] = p.normal.z; L[k + 3] = p.constant; }
    }
    return moved;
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
    for (const b of this.instBatches.values()) { if (b.mesh) { this.scene.remove(b.mesh); b.mesh.dispose(); } }
    this.instBatches.clear();
    for (const mc of this.macros.values()) this.scene.remove(mc.group);
    this.macros.clear(); this._dirty.clear(); this._instDirty = false;
  }
}
