// Merge static opaque meshes that share a material into a handful of big
// buffers. The cutaway has well over a thousand small boxes; drawing them as
// one mesh per material keeps the frame cheap on laptops and phones.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mergeStatic(scene, excluded) {
  scene.updateMatrixWorld(true);
  const skip = excluded instanceof Set ? excluded : new Set(excluded || []);
  const buckets = new Map();
  const sources = [];

  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    if (skip.has(o) || o.userData.anchor || o.userData.noMerge) return;
    const m = o.material;
    if (!m || Array.isArray(m) || m.transparent || m.isShaderMaterial || m.colorWrite === false) return;
    if (m.depthWrite === false) return;
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position) return;
    const keys = Object.keys(g.attributes).sort().join(',');
    // Only standard static attributes; anything exotic stays where it is.
    if (keys !== 'normal,position' && keys !== 'normal,position,uv' && keys !== 'position' && keys !== 'position,uv' && keys !== 'normal,position,uv,color') return;
    if (g.morphAttributes && Object.keys(g.morphAttributes).length) return;
    const key = `${m.uuid}|${keys.includes('uv') ? 'uv' : 'nouv'}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}|${keys.includes('color') ? 'c' : ''}`;
    if (!buckets.has(key)) buckets.set(key, { material: m, cast: o.castShadow, receive: o.receiveShadow, hasColor: keys.includes('color'), geos: [], meshes: [] });
    const b = buckets.get(key);
    b.geos.push(g);
    b.meshes.push(o);
    sources.push(o);
    o.userData.__merged = key;
  });

  const merged = [];
  for (const b of buckets.values()) {
    if (b.geos.length < 2) { b.meshes[0].userData.__merged = null; continue; }
    const parts = [];
    for (let i = 0; i < b.geos.length; i++) {
      const src = b.geos[i];
      let g;
      try { g = src.index ? src.toNonIndexed() : src.clone(); } catch { g = null; }
      if (!g) continue;
      g.applyMatrix4(b.meshes[i].matrixWorld);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv && !b.hasColor) {
        // All geometries in this bucket either have uv or not; if the first one
        // lacked uv, every part lacks it and merge works without uv.
        const has = Object.values(b.geos).every((x) => !x.attributes.uv);
        if (!has) { g.dispose(); continue; }
      }
      // Keep only the shared attributes.
      for (const name of Object.keys(g.attributes)) {
        if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
      }
      parts.push(g);
    }
    if (parts.length < 2) { b.meshes[0].userData.__merged = null; continue; }
    const geo = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    if (!geo) {
      for (const m of b.meshes) m.userData.__merged = null;
      continue;
    }
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, b.material);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    mesh.matrixAutoUpdate = false;
    mesh.name = 'merged-static';
    merged.push(mesh);
  }

  const group = new THREE.Group();
  group.name = 'merged-static-group';
  for (const m of merged) group.add(m);
  scene.add(group);

  // Remove the originals that were merged.
  for (const o of sources) {
    if (o.userData.__merged) {
      if (o.parent) o.parent.remove(o);
      delete o.userData.__merged;
    }
  }
  return { mergedCount: merged.length, removed: sources.filter((o) => !o.parent).length, drawables: merged.reduce((a, m) => a + 1, 0) };
}
