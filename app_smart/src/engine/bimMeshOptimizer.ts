import * as THREE from 'three';

export type MeshOptimizationLevel = 'off' | 'balanced' | 'aggressive';

export interface MeshOptimizationStats {
  level: MeshOptimizationLevel;
  originalTriangles: number;
  optimizedTriangles: number;
  removedDegenerate: number;
  removedHiddenInterior: number;
  removedDecimated: number;
  culledMicroMeshes: number;
  culledOccludedMeshes: number;
  backfaceCulledMeshes: number;
  reductionPct: number;
  processingMs: number;
}

export interface GeometryOptimizationResult {
  geometry: THREE.BufferGeometry;
  originalTriangles: number;
  optimizedTriangles: number;
  removedDegenerate: number;
  removedHiddenInterior: number;
  removedDecimated: number;
  isClosedSolid: boolean;
}

interface OptimizationPreset {
  /** Quantization precision factor relative to bounding span for interior-face detection */
  weldFraction: number;
  /** Minimum triangle area fraction (area / span^2) below which slivers/micro-tris are pruned */
  minAreaFraction: number;
  /** Target triangle cap per mesh before voxel-grid clustering engages */
  clusterThresholdTris: number;
  /** Grid resolution per axis when voxel clustering engages */
  clusterGridSteps: number;
  /** Sub-mesh diagonal fraction relative to overall model span below which tiny parts are culled */
  microMeshRatio: number;
  /** Whether to hide opaque sub-meshes strictly enclosed inside a larger opaque bounding box */
  cullEnclosedMeshes: boolean;
}

const PRESETS: Record<Exclude<MeshOptimizationLevel, 'off'>, OptimizationPreset> = {
  balanced: {
    weldFraction: 1e-4,
    minAreaFraction: 1e-10,
    clusterThresholdTris: 12_000,
    clusterGridSteps: 48,
    microMeshRatio: 0.008, // < 0.8% of overall model span
    cullEnclosedMeshes: true,
  },
  aggressive: {
    weldFraction: 1.5e-3,
    minAreaFraction: 1e-9,
    clusterThresholdTris: 1_500,
    clusterGridSteps: 20,
    microMeshRatio: 0.025, // < 2.5% of overall model span
    cullEnclosedMeshes: true,
  },
};

function hashVertex(x: number, y: number, z: number, invStep: number): string {
  const gx = Math.round(x * invStep);
  const gy = Math.round(y * invStep);
  const gz = Math.round(z * invStep);
  return `${gx},${gy},${gz}`;
}

function makeUnorderedTriKey(a: string, b: string, c: string): string {
  if (a <= b) {
    if (b <= c) return `${a}|${b}|${c}`;
    if (a <= c) return `${a}|${c}|${b}`;
    return `${c}|${a}|${b}`;
  } else {
    if (a <= c) return `${b}|${a}|${c}`;
    if (b <= c) return `${b}|${c}|${a}`;
    return `${c}|${b}|${a}`;
  }
}

/**
 * Pure, deterministic triangle-level optimization for any Three.js BufferGeometry.
 * 1. Strips degenerate / zero-area sliver triangles.
 * 2. Detects and removes duplicate AND hidden opposing back-to-back interior faces
 *    (extremely common where adjacent Revit/Navisworks walls, slabs, and families touch).
 * 3. Applies O(N) spatial voxel-grid vertex clustering when triangle count exceeds the
 *    active preset threshold, collapsing invisible micro-tessellation while keeping the silhouette.
 * 4. Checks manifold edge pairing to determine whether GPU hardware Back-Face Culling
 *    (THREE.FrontSide) can be safely enabled without hollowing out open single-sided sheets.
 */
export function optimizeBufferGeometry(
  source: THREE.BufferGeometry,
  level: MeshOptimizationLevel
): GeometryOptimizationResult {
  const posAttr = source.getAttribute('position');
  if (!posAttr || posAttr.count < 3) {
    return {
      geometry: source.clone(),
      originalTriangles: 0,
      optimizedTriangles: 0,
      removedDegenerate: 0,
      removedHiddenInterior: 0,
      removedDecimated: 0,
      isClosedSolid: false,
    };
  }

  const indexAttr = source.getIndex();
  const originalTriangles = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);

  if (level === 'off' || originalTriangles === 0) {
    return {
      geometry: source.clone(),
      originalTriangles,
      optimizedTriangles: originalTriangles,
      removedDegenerate: 0,
      removedHiddenInterior: 0,
      removedDecimated: 0,
      isClosedSolid: false,
    };
  }

  const preset = PRESETS[level];
  source.computeBoundingBox();
  const bbox = source.boundingBox;
  const spanX = bbox ? bbox.max.x - bbox.min.x : 1;
  const spanY = bbox ? bbox.max.y - bbox.min.y : 1;
  const spanZ = bbox ? bbox.max.z - bbox.min.z : 1;
  const maxSpan = Math.max(spanX, spanY, spanZ, 1e-4);

  const minArea2 = Math.pow(maxSpan, 2) * preset.minAreaFraction * 4; // |cross|^2 = (2*area)^2
  const weldStep = Math.max(maxSpan * preset.weldFraction, 1e-6);
  const invWeld = 1 / weldStep;

  const useClustering = originalTriangles > preset.clusterThresholdTris;
  const clusterStep = useClustering ? maxSpan / preset.clusterGridSteps : weldStep;
  const invCluster = 1 / Math.max(clusterStep, 1e-6);

  // Read triangles and track duplicates / back-to-back opposing interior faces
  interface RawTri {
    ax: number; ay: number; az: number;
    bx: number; by: number; bz: number;
    cx: number; cy: number; cz: number;
    u0?: number; v0?: number;
    u1?: number; v1?: number;
    u2?: number; v2?: number;
    ka: string; kb: string; kc: string;
    triKey: string;
    nx: number; ny: number; nz: number;
  }

  const uvAttr = source.getAttribute('uv');
  const hasUv = Boolean(uvAttr && uvAttr.itemSize >= 2);

  let removedDegenerate = 0;
  let removedHiddenInterior = 0;
  let removedDecimated = 0;

  // Map unordered triangle key -> list of indices in candidateTris
  const faceGroups = new Map<string, number[]>();
  const candidateTris: Array<RawTri | null> = [];

  for (let t = 0; t < originalTriangles; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const ax = posAttr.getX(i0);
    const ay = posAttr.getY(i0);
    const az = posAttr.getZ(i0);
    const bx = posAttr.getX(i1);
    const by = posAttr.getY(i1);
    const bz = posAttr.getZ(i1);
    const cx = posAttr.getX(i2);
    const cy = posAttr.getY(i2);
    const cz = posAttr.getZ(i2);

    // 1. Cross product check for degenerate / zero-area micro-sliver triangles
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const areaSq4 = nx * nx + ny * ny + nz * nz;

    if (!Number.isFinite(areaSq4) || areaSq4 <= minArea2) {
      removedDegenerate++;
      continue;
    }

    // 2. Spatial clustering / vertex welding keys
    const invQ = useClustering ? invCluster : invWeld;
    const ka = hashVertex(ax, ay, az, invQ);
    const kb = hashVertex(bx, by, bz, invQ);
    const kc = hashVertex(cx, cy, cz, invQ);

    if (ka === kb || kb === kc || ka === kc) {
      if (useClustering) removedDecimated++;
      else removedDegenerate++;
      continue;
    }

    const triKey = makeUnorderedTriKey(ka, kb, kc);
    const tri: RawTri = {
      ax, ay, az,
      bx, by, bz,
      cx, cy, cz,
      ka, kb, kc,
      triKey,
      nx, ny, nz,
    };
    if (hasUv && uvAttr) {
      tri.u0 = uvAttr.getX(i0); tri.v0 = uvAttr.getY(i0);
      tri.u1 = uvAttr.getX(i1); tri.v1 = uvAttr.getY(i1);
      tri.u2 = uvAttr.getX(i2); tri.v2 = uvAttr.getY(i2);
    }

    const existingList = faceGroups.get(triKey);
    if (!existingList) {
      const idx = candidateTris.length;
      candidateTris.push(tri);
      faceGroups.set(triKey, [idx]);
    } else {
      // Check against existing triangles sharing the exact same 3 vertices
      let matchedOpposing = false;
      let matchedDuplicate = false;
      for (let k = 0; k < existingList.length; k++) {
        const prevIdx = existingList[k];
        const prev = candidateTris[prevIdx];
        if (!prev) continue;
        const dot = prev.nx * nx + prev.ny * ny + prev.nz * nz;
        if (dot < 0) {
          // Back-to-back opposing internal face: BOTH triangles are completely invisible interior seams!
          candidateTris[prevIdx] = null;
          existingList.splice(k, 1);
          removedHiddenInterior += 2;
          matchedOpposing = true;
          break;
        } else {
          // Exact duplicate coplanar face: keep first, drop duplicate
          removedHiddenInterior += 1;
          matchedDuplicate = true;
          break;
        }
      }
      if (!matchedOpposing && !matchedDuplicate) {
        const idx = candidateTris.length;
        candidateTris.push(tri);
        existingList.push(idx);
      }
    }
  }

  // If clustering was enabled, compute averaged representative vertex position per cell
  const cellSum = new Map<string, { x: number; y: number; z: number; count: number }>();
  if (useClustering) {
    const addCell = (key: string, x: number, y: number, z: number) => {
      const entry = cellSum.get(key);
      if (entry) {
        entry.x += x;
        entry.y += y;
        entry.z += z;
        entry.count += 1;
      } else {
        cellSum.set(key, { x, y, z, count: 1 });
      }
    };
    for (const tri of candidateTris) {
      if (!tri) continue;
      addCell(tri.ka, tri.ax, tri.ay, tri.az);
      addCell(tri.kb, tri.bx, tri.by, tri.bz);
      addCell(tri.kc, tri.cx, tri.cy, tri.cz);
    }
  }

  const outPositions: number[] = [];
  const outUvs: number[] = [];
  // Track directed half-edges + signed volume (relative to bbox center) to detect outward-wound closed solids
  const centerX = bbox ? (bbox.min.x + bbox.max.x) * 0.5 : 0;
  const centerY = bbox ? (bbox.min.y + bbox.max.y) * 0.5 : 0;
  const centerZ = bbox ? (bbox.min.z + bbox.max.z) * 0.5 : 0;
  const directedEdges = new Map<string, number>();
  let signedVol6 = 0;
  let keptTriangles = 0;

  const addEdge = (u: string, v: string) => {
    const key = `${u}>${v}`;
    directedEdges.set(key, (directedEdges.get(key) ?? 0) + 1);
  };

  for (const tri of candidateTris) {
    if (!tri) continue;
    let ax = tri.ax, ay = tri.ay, az = tri.az;
    let bx = tri.bx, by = tri.by, bz = tri.bz;
    let cx = tri.cx, cy = tri.cy, cz = tri.cz;

    if (useClustering) {
      const ca = cellSum.get(tri.ka);
      const cb = cellSum.get(tri.kb);
      const cc = cellSum.get(tri.kc);
      if (ca) { ax = ca.x / ca.count; ay = ca.y / ca.count; az = ca.z / ca.count; }
      if (cb) { bx = cb.x / cb.count; by = cb.y / cb.count; bz = cb.z / cb.count; }
      if (cc) { cx = cc.x / cc.count; cy = cc.y / cc.count; cz = cc.z / cc.count; }
    }

    const rx0 = ax - centerX, ry0 = ay - centerY, rz0 = az - centerZ;
    const rx1 = bx - centerX, ry1 = by - centerY, rz1 = bz - centerZ;
    const rx2 = cx - centerX, ry2 = cy - centerY, rz2 = cz - centerZ;
    signedVol6 +=
      rx0 * (ry1 * rz2 - rz1 * ry2) +
      ry0 * (rz1 * rx2 - rx1 * rz2) +
      rz0 * (rx1 * ry2 - ry1 * rx2);

    outPositions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    if (hasUv) {
      outUvs.push(
        tri.u0 ?? 0, tri.v0 ?? 0,
        tri.u1 ?? 0, tri.v1 ?? 0,
        tri.u2 ?? 0, tri.v2 ?? 0
      );
    }
    addEdge(tri.ka, tri.kb);
    addEdge(tri.kb, tri.kc);
    addEdge(tri.kc, tri.ka);
    keptTriangles++;
  }

  // Fallback safeguard: never return 0 triangles if source had valid geometry
  if (keptTriangles === 0 && originalTriangles > 0) {
    return {
      geometry: source.clone(),
      originalTriangles,
      optimizedTriangles: originalTriangles,
      removedDegenerate: 0,
      removedHiddenInterior: 0,
      removedDecimated: 0,
      isClosedSolid: false,
    };
  }

  // Determine whether mesh is an OUTWARD-WOUND watertight closed solid:
  // >= 95% of directed edges have an opposing twin AND positive signed volume (> 0).
  // Inward-wound CAD/OBJ exports or open single-sided sheets keep DoubleSide so they never hollow out.
  let pairedEdges = 0;
  let totalEdges = 0;
  for (const [edgeKey, count] of directedEdges) {
    totalEdges += count;
    const sep = edgeKey.indexOf('>');
    const reverseKey = `${edgeKey.slice(sep + 1)}>${edgeKey.slice(0, sep)}`;
    if ((directedEdges.get(reverseKey) ?? 0) > 0) {
      pairedEdges += count;
    }
  }
  const isClosedSolid =
    totalEdges >= 12 &&
    pairedEdges / totalEdges >= 0.95 &&
    signedVol6 > 1e-6;

  const optimizedGeo = new THREE.BufferGeometry();
  optimizedGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  if (hasUv && outUvs.length === keptTriangles * 6) {
    optimizedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  }
  optimizedGeo.computeVertexNormals();
  optimizedGeo.computeBoundingBox();
  optimizedGeo.computeBoundingSphere();

  return {
    geometry: optimizedGeo,
    originalTriangles,
    optimizedTriangles: keptTriangles,
    removedDegenerate,
    removedHiddenInterior,
    removedDecimated,
    isClosedSolid,
  };
}

/**
 * Checks whether innerBox is strictly contained inside outerBox (with a small tolerance margin),
 * meaning the inner opaque mesh is completely hidden inside an enclosing solid shell.
 */
export function isBoxStrictlyEnclosed(
  inner: THREE.Box3,
  outer: THREE.Box3,
  margin = 0.002
): boolean {
  return (
    inner.min.x >= outer.min.x + margin &&
    inner.max.x <= outer.max.x - margin &&
    inner.min.y >= outer.min.y + margin &&
    inner.max.y <= outer.max.y - margin &&
    inner.min.z >= outer.min.z + margin &&
    inner.max.z <= outer.max.z - margin
  );
}

/**
 * Applies full non-visible triangle & mesh optimization to a loaded Three.js Object3D tree.
 * Clones/replaces geometries non-destructively (keeping original geometry stashed on mesh.userData
 * so the user can switch between Original / Balanceado / Turbo instantaneously without re-uploading!).
 */
export function applyMeshOptimizationToGroup(
  root: THREE.Object3D,
  level: MeshOptimizationLevel,
  clippingPlanes: THREE.Plane[]
): MeshOptimizationStats {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  root.updateMatrixWorld(true);
  const overallBox = new THREE.Box3().setFromObject(root);
  const overallSize = overallBox.getSize(new THREE.Vector3());
  const overallSpan = Math.max(overallSize.x, overallSize.y, overallSize.z, 0.001);

  const meshes: THREE.Mesh[] = [];
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      const pos = m.geometry?.getAttribute('position');
      if (pos && pos.count >= 3) {
        meshes.push(m);
      }
    }
  });

  // Stash pristine original BufferGeometry on first optimization pass so level switching is lossless
  for (const m of meshes) {
    if (!m.userData.__origGeometry) {
      m.userData.__origGeometry = m.geometry;
    }
    if (m.userData.__origVisible === undefined) {
      m.userData.__origVisible = m.visible;
    }
  }

  let originalTriangles = 0;
  let optimizedTriangles = 0;
  let removedDegenerate = 0;
  let removedHiddenInterior = 0;
  let removedDecimated = 0;
  let culledMicroMeshes = 0;
  let culledOccludedMeshes = 0;
  let backfaceCulledMeshes = 0;

  // Compute world-space bounding boxes for scene-level micro-detail & interior-occlusion culling
  const meshInfos = meshes.map((m) => {
    const origGeo = m.userData.__origGeometry as THREE.BufferGeometry;
    const origTris = origGeo.index
      ? Math.floor(origGeo.index.count / 3)
      : Math.floor((origGeo.getAttribute('position')?.count ?? 0) / 3);
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3());
    const diag = size.length();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const isTransparent = mats.some((mt) => mt && (mt.transparent || mt.opacity < 0.98));
    return { mesh: m, origGeo, origTris, box, diag, isTransparent };
  });

  const preset = level === 'off' ? null : PRESETS[level];

  for (let i = 0; i < meshInfos.length; i++) {
    const info = meshInfos[i];
    const m = info.mesh;
    originalTriangles += info.origTris;

    // Dispose any previously generated optimized geometry before replacing
    if (m.geometry && m.geometry !== info.origGeo) {
      m.geometry.dispose();
    }

    if (!preset) {
      // Restore 100% original geometry & visibility
      m.geometry = info.origGeo;
      m.visible = Boolean(m.userData.__origVisible);
      m.frustumCulled = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat) {
          mat.side = THREE.DoubleSide;
          mat.clippingPlanes = clippingPlanes;
          mat.needsUpdate = true;
        }
      }
      optimizedTriangles += info.origTris;
      continue;
    }

    // 1. Micro-detail sub-mesh culling (only when model has multiple meshes so a single-mesh model is never hidden)
    const isMicroMesh =
      meshInfos.length > 1 && info.diag < overallSpan * preset.microMeshRatio;
    if (isMicroMesh) {
      m.geometry = info.origGeo;
      m.visible = false;
      culledMicroMeshes++;
      continue;
    }

    // 2. Interior strictly-enclosed mesh occlusion culling
    let isOccluded = false;
    if (preset.cullEnclosedMeshes && meshInfos.length > 1) {
      for (let j = 0; j < meshInfos.length; j++) {
        if (i === j) continue;
        const other = meshInfos[j];
        if (other.isTransparent || other.diag <= info.diag * 1.05) continue;
        if (isBoxStrictlyEnclosed(info.box, other.box, overallSpan * 0.001)) {
          isOccluded = true;
          break;
        }
      }
    }
    if (isOccluded) {
      m.geometry = info.origGeo;
      m.visible = false;
      culledOccludedMeshes++;
      continue;
    }

    // 3. Per-mesh triangle pruning (degenerate + duplicate/opposing hidden interior faces + clustering)
    const res = optimizeBufferGeometry(info.origGeo, level);
    m.geometry = res.geometry;
    m.visible = Boolean(m.userData.__origVisible);
    m.frustumCulled = true;

    removedDegenerate += res.removedDegenerate;
    removedHiddenInterior += res.removedHiddenInterior;
    removedDecimated += res.removedDecimated;
    optimizedTriangles += res.optimizedTriangles;

    // 4. Enable hardware GPU Back-Face Culling strictly on outward-wound watertight closed solids
    const enableFrontSide = res.isClosedSolid;
    if (enableFrontSide) {
      backfaceCulledMeshes++;
    }
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (mat) {
        mat.side = enableFrontSide ? THREE.FrontSide : THREE.DoubleSide;
        mat.clippingPlanes = clippingPlanes;
        mat.needsUpdate = true;
      }
    }
  }

  const reductionPct =
    originalTriangles > 0
      ? Math.max(0, Math.round(((originalTriangles - optimizedTriangles) / originalTriangles) * 100))
      : 0;
  const processingMs = Number(
    ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1)
  );

  return {
    level,
    originalTriangles,
    optimizedTriangles,
    removedDegenerate,
    removedHiddenInterior,
    removedDecimated,
    culledMicroMeshes,
    culledOccludedMeshes,
    backfaceCulledMeshes,
    reductionPct,
    processingMs,
  };
}

/**
 * Computes triangle & non-visible culling reduction stats for procedural SmartCota / IFC scenes
 * (which adjust LOD cylinder segments, sub-detail clamps/bolts, and backface culling directly).
 */
export function countSceneTriangles(root: THREE.Object3D): { visibleTriangles: number; meshCount: number } {
  let visibleTriangles = 0;
  let meshCount = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.visible) {
      const m = obj as THREE.Mesh;
      const pos = m.geometry?.getAttribute('position');
      if (pos && pos.count >= 3) {
        meshCount++;
        visibleTriangles += m.geometry.index
          ? Math.floor(m.geometry.index.count / 3)
          : Math.floor(pos.count / 3);
      }
    }
  });
  return { visibleTriangles, meshCount };
}
