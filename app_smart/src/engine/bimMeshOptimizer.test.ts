import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyMeshOptimizationToGroup,
  isBoxStrictlyEnclosed,
  optimizeBufferGeometry,
} from './bimMeshOptimizer';

test('optimizeBufferGeometry strips degenerate slivers, duplicate faces, and hidden opposing interior faces', () => {
  // Build a BufferGeometry with:
  // - 1 valid exterior triangle
  // - 1 exact duplicate of that triangle (should remove 1)
  // - 2 back-to-back opposing interior triangles sharing the same 3 vertices (should remove BOTH = 2)
  // - 1 zero-area degenerate sliver triangle (should remove 1)
  const positions = new Float32Array([
    // Tri 0: valid exterior
    0, 0, 0,  2, 0, 0,  0, 2, 0,
    // Tri 1: exact duplicate of Tri 0
    0, 0, 0,  2, 0, 0,  0, 2, 0,
    // Tri 2: hidden interior seam face A (front normal +Z)
    1, 0, 1,  2, 0, 1,  1, 2, 1,
    // Tri 3: hidden interior seam face B (opposing normal -Z on same 3 vertices)
    1, 0, 1,  1, 2, 1,  2, 0, 1,
    // Tri 4: degenerate collinear sliver
    0, 0, 0,  1, 0, 0,  2, 0, 0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const res = optimizeBufferGeometry(geo, 'balanced');
  assert.equal(res.originalTriangles, 5);
  assert.equal(res.optimizedTriangles, 1);
  assert.equal(res.removedDegenerate, 1);
  assert.equal(res.removedHiddenInterior, 3); // 1 duplicate + 2 opposing back-to-back
  res.geometry.dispose();
  geo.dispose();
});

test('optimizeBufferGeometry detects outward closed solids, rejects inward-wound boxes from FrontSide culling, and decimates dense spheres without polar holes', () => {
  // High-segment sphere: 64x48 = 6,016 triangles (outward watertight closed solid)
  const sphere = new THREE.SphereGeometry(4, 64, 48);
  const bal = optimizeBufferGeometry(sphere, 'balanced');
  assert.equal(bal.isClosedSolid, true);

  const agg = optimizeBufferGeometry(sphere, 'aggressive');
  assert.ok(agg.originalTriangles > 5000);
  assert.ok(agg.optimizedTriangles < agg.originalTriangles * 0.55);
  assert.ok(agg.removedDecimated > 1000);
  // Valid polar triangles must NOT be erroneously deleted as degenerate slivers
  assert.equal(agg.removedDegenerate, 0);

  // Inward-wound box (inverted triangle indices -> negative signed volume) must stay DoubleSide
  const invertedBox = new THREE.BoxGeometry(4, 4, 4);
  const idx = invertedBox.getIndex()!;
  for (let i = 0; i < idx.count; i += 3) {
    const b = idx.getX(i + 1);
    const c = idx.getX(i + 2);
    idx.setX(i + 1, c);
    idx.setX(i + 2, b);
  }
  const invRes = optimizeBufferGeometry(invertedBox, 'balanced');
  assert.equal(invRes.isClosedSolid, false);

  bal.geometry.dispose();
  agg.geometry.dispose();
  invRes.geometry.dispose();
  sphere.dispose();
  invertedBox.dispose();
});

test('applyMeshOptimizationToGroup culls enclosed hidden meshes and tiny micro-details, enables FrontSide culling, and restores cleanly in off mode', () => {
  const root = new THREE.Group();

  // 1. Large opaque exterior wall/box (10m x 4m x 6m)
  const outerMesh = new THREE.Mesh(
    new THREE.BoxGeometry(10, 4, 6),
    new THREE.MeshStandardMaterial({ color: 0xcccccc, side: THREE.DoubleSide })
  );
  outerMesh.name = 'OUTER_ENCLOSURE';
  root.add(outerMesh);

  // 2. Completely hidden internal solid strictly enclosed inside OUTER_ENCLOSURE
  const hiddenInnerMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 1.5, 2),
    new THREE.MeshStandardMaterial({ color: 0x999999, side: THREE.DoubleSide })
  );
  hiddenInnerMesh.name = 'HIDDEN_INTERNAL_CORE';
  root.add(hiddenInnerMesh);

  // 3. Tiny micro-detail bolt (0.02m) sitting outside the box (<0.8% of 10m span)
  const microBolt = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.02, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x666666, side: THREE.DoubleSide })
  );
  microBolt.position.set(6, 0, 0);
  microBolt.name = 'MICRO_BOLT';
  root.add(microBolt);

  const statsBalanced = applyMeshOptimizationToGroup(root, 'balanced', []);
  assert.equal(statsBalanced.culledOccludedMeshes, 1);
  assert.equal(statsBalanced.culledMicroMeshes, 1);
  assert.equal(hiddenInnerMesh.visible, false);
  assert.equal(microBolt.visible, false);
  assert.equal(outerMesh.visible, true);
  // Watertight outer box gets hardware Back-Face Culling (FrontSide)
  assert.equal((outerMesh.material as THREE.MeshStandardMaterial).side, THREE.FrontSide);
  assert.equal(statsBalanced.backfaceCulledMeshes, 1);
  assert.ok(statsBalanced.reductionPct >= 60);

  // Switching back to 'off' restores original geometry & visibility losslessly
  const statsOff = applyMeshOptimizationToGroup(root, 'off', []);
  assert.equal(statsOff.culledOccludedMeshes, 0);
  assert.equal(statsOff.culledMicroMeshes, 0);
  assert.equal(hiddenInnerMesh.visible, true);
  assert.equal(microBolt.visible, true);
  assert.equal(statsOff.optimizedTriangles, statsOff.originalTriangles);
  assert.equal((outerMesh.material as THREE.MeshStandardMaterial).side, THREE.DoubleSide);

  // Verify isBoxStrictlyEnclosed math
  const outer = new THREE.Box3(new THREE.Vector3(-5, -2, -3), new THREE.Vector3(5, 2, 3));
  const inner = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  const protruding = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(6, 1, 1));
  assert.equal(isBoxStrictlyEnclosed(inner, outer), true);
  assert.equal(isBoxStrictlyEnclosed(protruding, outer), false);
});
