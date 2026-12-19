import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import type { SpecialtyCode } from '../types/smartcota';
import type { Bim3DElement, BimClashMarker, BimFileFormat } from './bimFileParser';
import {
  applyMeshOptimizationToGroup,
  type MeshOptimizationLevel,
  type MeshOptimizationStats,
} from './bimMeshOptimizer';

export type BimDisplayMode = 'solid' | 'xray' | 'wireframe';

export const SPECIALTY_3D_PALETTE: Record<
  string,
  { color: number; accent: number; roughness: number; metalness: number }
> = {
  ARQ: { color: 0xd8dee9, accent: 0x94a3b8, roughness: 0.82, metalness: 0.05 },
  EST: { color: 0x8b95a5, accent: 0x475569, roughness: 0.88, metalness: 0.08 },
  SAN: { color: 0x10b981, accent: 0x047857, roughness: 0.36, metalness: 0.18 },
  HVAC: { color: 0x38bdf8, accent: 0x0284c7, roughness: 0.32, metalness: 0.65 },
  PCI: { color: 0xef4444, accent: 0x991b1b, roughness: 0.3, metalness: 0.55 },
  REG: { color: 0x8b5cf6, accent: 0x6d28d9, roughness: 0.5, metalness: 0.15 },
  COSTO: { color: 0xf59e0b, accent: 0xb45309, roughness: 0.45, metalness: 0.25 },
  ELEC: { color: 0xeab308, accent: 0xa16207, roughness: 0.4, metalness: 0.45 },
};

export interface ProceduralBimTextures {
  concreteAlbedo: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  metalAlbedo: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates deterministic procedural textures via offscreen 2D Canvas (zero external URLs / 404s).
 */
export function createProceduralBimTextures(maxAnisotropy: number): ProceduralBimTextures {
  // 1. Concrete formwork subtle grain texture
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 256;
  cCanvas.height = 256;
  const cCtx = cCanvas.getContext('2d');
  if (cCtx) {
    cCtx.fillStyle = '#c8cfd8';
    cCtx.fillRect(0, 0, 256, 256);
    // Subtle formwork panel seams
    cCtx.strokeStyle = 'rgba(71, 85, 105, 0.22)';
    cCtx.lineWidth = 2;
    cCtx.strokeRect(2, 2, 124, 124);
    cCtx.strokeRect(130, 2, 124, 124);
    cCtx.strokeRect(2, 130, 124, 124);
    cCtx.strokeRect(130, 130, 124, 124);
    // Deterministic fine aggregate speckles
    for (let i = 0; i < 900; i++) {
      const x = (i * 73) % 256;
      const y = (i * 139 + Math.floor(i / 7) * 19) % 256;
      const shade = i % 3 === 0 ? 'rgba(51,65,85,0.12)' : 'rgba(255,255,255,0.14)';
      cCtx.fillStyle = shade;
      cCtx.fillRect(x, y, 2, 2);
    }
  }
  const concreteAlbedo = new THREE.CanvasTexture(cCanvas);
  concreteAlbedo.colorSpace = THREE.SRGBColorSpace;
  concreteAlbedo.wrapS = THREE.RepeatWrapping;
  concreteAlbedo.wrapT = THREE.RepeatWrapping;
  concreteAlbedo.repeat.set(2, 2);
  concreteAlbedo.anisotropy = maxAnisotropy;

  // 2. Concrete grayscale bump map (linear color space)
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 128;
  bCanvas.height = 128;
  const bCtx = bCanvas.getContext('2d');
  if (bCtx) {
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 600; i++) {
      const x = (i * 47) % 128;
      const y = (i * 89) % 128;
      bCtx.fillStyle = i % 2 === 0 ? '#969696' : '#686868';
      bCtx.fillRect(x, y, 2, 2);
    }
  }
  const concreteBump = new THREE.CanvasTexture(bCanvas);
  concreteBump.wrapS = THREE.RepeatWrapping;
  concreteBump.wrapT = THREE.RepeatWrapping;
  concreteBump.repeat.set(3, 3);

  // 3. Brushed galvanized sheet metal texture for HVAC ducts
  const mCanvas = document.createElement('canvas');
  mCanvas.width = 256;
  mCanvas.height = 256;
  const mCtx = mCanvas.getContext('2d');
  if (mCtx) {
    mCtx.fillStyle = '#bae6fd';
    mCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 3) {
      mCtx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(14,116,144,0.09)';
      mCtx.fillRect(0, y, 256, 1);
    }
    // Cross-break diagonal lines characteristic of HVAC ducts
    mCtx.strokeStyle = 'rgba(12, 74, 110, 0.2)';
    mCtx.lineWidth = 1.5;
    mCtx.beginPath();
    mCtx.moveTo(0, 0);
    mCtx.lineTo(256, 256);
    mCtx.moveTo(256, 0);
    mCtx.lineTo(0, 256);
    mCtx.stroke();
  }
  const metalAlbedo = new THREE.CanvasTexture(mCanvas);
  metalAlbedo.colorSpace = THREE.SRGBColorSpace;
  metalAlbedo.wrapS = THREE.RepeatWrapping;
  metalAlbedo.wrapT = THREE.RepeatWrapping;
  metalAlbedo.repeat.set(2, 1);
  metalAlbedo.anisotropy = maxAnisotropy;

  return {
    concreteAlbedo,
    concreteBump,
    metalAlbedo,
    dispose: () => {
      concreteAlbedo.dispose();
      concreteBump.dispose();
      metalAlbedo.dispose();
    },
  };
}

function tagInteractable(
  mesh: THREE.Mesh,
  element: Bim3DElement,
  interactables: THREE.Object3D[]
) {
  mesh.userData = {
    bimElementId: element.id,
    bimElement: element,
    specialty: element.specialty,
    sourceFile: element.sourceFile,
  };
  interactables.push(mesh);
}

/**
 * Builds a composite multi-part THREE.Group (3-10 parts) for each BIM element
 * so architectural, structural, and MEP systems read with crisp engineering detail.
 */
export function buildBimElementGroup(
  element: Bim3DElement,
  textures: ProceduralBimTextures,
  clippingPlanes: THREE.Plane[],
  displayMode: BimDisplayMode,
  isSelected: boolean,
  interactables: THREE.Object3D[],
  optimizationLevel: MeshOptimizationLevel = 'balanced'
): THREE.Group {
  const group = new THREE.Group();
  group.name = element.id;
  group.userData = {
    bimElementId: element.id,
    specialty: element.specialty,
    sourceFile: element.sourceFile,
  };
  const isTurbo = optimizationLevel === 'aggressive';
  const cylSegs = isTurbo ? 6 : optimizationLevel === 'balanced' ? 12 : 16;

  const palette = SPECIALTY_3D_PALETTE[element.specialty] ?? SPECIALTY_3D_PALETTE.ARQ;
  const isArchitecturalShell = element.specialty === 'ARQ' || element.shape === 'slab';
  const isXray = displayMode === 'xray';
  const isWire = displayMode === 'wireframe';

  const baseColor =
    element.status === 'CLASH' && element.specialty !== 'ARQ'
      ? palette.color
      : palette.color;

  const emissiveHex = isSelected
    ? 0x0ea5e9
    : element.status === 'CLASH'
    ? 0x7f1d1d
    : element.status === 'WARNING'
    ? 0x78350f
    : 0x000000;
  const emissiveIntensity = isSelected ? 0.42 : element.status === 'CLASH' ? 0.25 : 0.08;

  const makeMat = (opts: {
    color?: number;
    roughness?: number;
    metalness?: number;
    map?: THREE.Texture;
    bumpMap?: THREE.Texture;
    opacity?: number;
    transparent?: boolean;
  }) => {
    const xrayOpacity = isArchitecturalShell ? 0.16 : 0.72;
    const effectiveTransparent = isXray || Boolean(opts.transparent);
    const effectiveOpacity = isXray
      ? Math.min(opts.opacity ?? 1, xrayOpacity)
      : opts.opacity ?? 1;

    return new THREE.MeshStandardMaterial({
      color: opts.map ? 0xffffff : opts.color ?? baseColor,
      map: opts.map ?? null,
      bumpMap: opts.bumpMap ?? null,
      bumpScale: opts.bumpMap ? 0.015 : 0,
      roughness: opts.roughness ?? palette.roughness,
      metalness: opts.metalness ?? palette.metalness,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity,
      wireframe: isWire,
      transparent: effectiveTransparent,
      opacity: effectiveOpacity,
      depthWrite: !isXray || !isArchitecturalShell,
      side: optimizationLevel === 'off' ? THREE.DoubleSide : THREE.FrontSide,
      clippingPlanes,
      clipShadows: true,
    });
  };

  const { w, h, d } = element.dimensions;
  const { x, y, z } = element.position;
  // Pivot every element cleanly at bottom-center (x, y, z)
  group.position.set(x, y, z);

  if (element.shape === 'beam_i') {
    // Structural reinforced concrete girder with chamfered bottom flange, shear collars, and end bearing plates
    const mainMat = makeMat({
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      roughness: 0.85,
      metalness: 0.06,
    });
    const steelMat = makeMat({
      color: 0x334155,
      roughness: 0.28,
      metalness: 0.78,
    });
    const shearMat = makeMat({
      color: element.status === 'CLASH' ? 0xdc2626 : 0xd97706,
      roughness: 0.42,
      metalness: 0.25,
    });

    const core = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.86, d), mainMat);
    core.position.set(0, h * 0.5, 0);
    core.castShadow = true;
    core.receiveShadow = true;
    tagInteractable(core, element, interactables);
    group.add(core);

    // Bottom flange lip + top slab-tie crown
    const bottomFlange = new THREE.Mesh(new THREE.BoxGeometry(w * 1.06, h * 0.14, d), mainMat);
    bottomFlange.position.set(0, h * 0.07, 0);
    tagInteractable(bottomFlange, element, interactables);
    group.add(bottomFlange);

    // Shear-zone indicator bands near column supports (critical zone NCh 430)
    for (const sign of [-1, 1]) {
      const collar = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.03, h * 0.92, Math.min(0.85, d * 0.2)),
        shearMat
      );
      collar.position.set(0, h * 0.5, sign * (d * 0.36));
      tagInteractable(collar, element, interactables);
      group.add(collar);

      const plate = new THREE.Mesh(new THREE.BoxGeometry(w * 1.12, 0.04, 0.28), steelMat);
      plate.position.set(0, 0.02, sign * (d * 0.47));
      group.add(plate);
    }
  } else if (element.shape === 'shaft_mep') {
    // Multi-part MEP Shaft: structural perimeter framing, Ø110 discharge riser, Ø75 vent pipe, clamps, slab sleeves
    const frameMat = makeMat({
      color: 0x0f766e,
      roughness: 0.65,
      metalness: 0.2,
      transparent: true,
      opacity: isXray ? 0.2 : 0.34,
    });
    const pvcMat = makeMat({
      color: 0x10b981,
      roughness: 0.32,
      metalness: 0.12,
    });
    const ventMat = makeMat({
      color: 0x34d399,
      roughness: 0.38,
      metalness: 0.15,
    });
    const clampMat = makeMat({
      color: 0x334155,
      roughness: 0.25,
      metalness: 0.85,
    });

    // Translucent fire-rated shaft enclosure volume
    const enclosure = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat);
    enclosure.position.set(0, h / 2, 0);
    tagInteractable(enclosure, element, interactables);
    group.add(enclosure);

    // Corner framing posts (4 steel angles — omitted in Turbo LOD for faster rendering)
    if (!isTurbo) {
      const postGeo = new THREE.BoxGeometry(0.05, h, 0.05);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(postGeo, clampMat);
          post.position.set(sx * (w / 2 - 0.025), h / 2, sz * (d / 2 - 0.025));
          group.add(post);
        }
      }
    }

    // Main Ø110mm vertical discharge stack + secondary Ø75mm vent riser
    const mainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, h + 0.15, cylSegs), pvcMat);
    mainPipe.position.set(-w * 0.18, h / 2, 0);
    mainPipe.castShadow = true;
    tagInteractable(mainPipe, element, interactables);
    group.add(mainPipe);

    const ventPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, h + 0.15, cylSegs), ventMat);
    ventPipe.position.set(w * 0.2, h / 2, 0.04);
    tagInteractable(ventPipe, element, interactables);
    group.add(ventPipe);

    // Pipe collar clamps at floor, mid, and top levels (omitted in Turbo LOD)
    if (!isTurbo) {
      for (const cy of [0.22, h * 0.5, h - 0.25]) {
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, cylSegs), clampMat);
        collar.position.set(-w * 0.18, cy, 0);
        group.add(collar);
      }
    }
  } else if (element.shape === 'duct_rect') {
    // Galvanized HVAC trunk duct with cross-break brushed texture, stiffener flanges, and threaded hanger rods
    const ductMat = makeMat({
      map: textures.metalAlbedo,
      roughness: 0.34,
      metalness: 0.68,
    });
    const flangeMat = makeMat({
      color: 0x0369a1,
      roughness: 0.28,
      metalness: 0.82,
    });
    const rodMat = makeMat({
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.85,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ductMat);
    body.position.set(0, h / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    tagInteractable(body, element, interactables);
    group.add(body);

    // Flanged joint collars + ceiling suspension trapeze rods (simplified in Turbo LOD)
    if (!isTurbo) {
      const flangeCount = Math.max(2, Math.floor(w / 1.15));
      const flangeGeo = new THREE.BoxGeometry(0.05, h + 0.05, d + 0.05);
      const rodHeight = Math.max(0.18, 3.2 - (y + h));
      const rodGeo = new THREE.CylinderGeometry(0.012, 0.012, rodHeight, Math.max(5, Math.floor(cylSegs / 2)));

      for (let i = 0; i <= flangeCount; i++) {
        const fx = -w / 2 + (w / flangeCount) * i;
        const flange = new THREE.Mesh(flangeGeo, flangeMat);
        flange.position.set(fx, h / 2, 0);
        group.add(flange);

        if (i > 0 && i < flangeCount) {
          for (const sz of [-1, 1]) {
            const rod = new THREE.Mesh(rodGeo, rodMat);
            rod.position.set(fx, h + rodHeight / 2, sz * (d / 2 + 0.03));
            group.add(rod);
          }
        }
      }
    }
  } else if (element.shape === 'pipe_run') {
    // Sloped 2% PVC sanitary collector branch + elbows + hanger rings
    const pipeMat = makeMat({
      color: 0x10b981,
      roughness: 0.3,
      metalness: 0.14,
    });
    const clampMat = makeMat({
      color: 0x475569,
      roughness: 0.25,
      metalness: 0.85,
    });

    const mainRun = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w, cylSegs), pipeMat);
    mainRun.rotation.z = Math.PI / 2 - 0.02; // 2% real RIDAA slope
    mainRun.position.set(0, h / 2, 0);
    mainRun.castShadow = true;
    tagInteractable(mainRun, element, interactables);
    group.add(mainRun);

    // Fitting collars along pipe run (omitted in Turbo LOD)
    if (!isTurbo) {
      for (const ratio of [-0.4, 0, 0.4]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, cylSegs), clampMat);
        ring.rotation.z = Math.PI / 2;
        ring.position.set(w * ratio, h / 2 - ratio * w * 0.02, 0);
        group.add(ring);
      }
    }

    // End 90-degree drop fitting
    const dropElbow = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.22, cylSegs), pipeMat);
    dropElbow.position.set(w / 2, h / 2 - 0.08, 0);
    group.add(dropElbow);
  } else if (element.shape === 'column') {
    const colMat = makeMat({
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      roughness: 0.86,
      metalness: 0.05,
    });
    const baseMat = makeMat({
      color: 0x475569,
      roughness: 0.4,
      metalness: 0.55,
    });

    const shaftMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), colMat);
    shaftMesh.position.set(0, h / 2, 0);
    shaftMesh.castShadow = true;
    shaftMesh.receiveShadow = true;
    tagInteractable(shaftMesh, element, interactables);
    group.add(shaftMesh);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.14, d + 0.08), baseMat);
    plinth.position.set(0, 0.07, 0);
    group.add(plinth);

    const capital = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.12, d + 0.08), colMat);
    capital.position.set(0, h - 0.06, 0);
    group.add(capital);
  } else if (element.shape === 'slab') {
    const slabMat = makeMat({
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      roughness: 0.9,
      metalness: 0.04,
    });
    const edgeMat = makeMat({
      color: 0x475569,
      roughness: 0.65,
      metalness: 0.15,
    });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), slabMat);
    deck.position.set(0, h / 2, 0);
    deck.receiveShadow = true;
    tagInteractable(deck, element, interactables);
    group.add(deck);

    // Subtle perimeter edge fascia trim
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h * 0.55, d + 0.04), edgeMat);
    trim.position.set(0, h * 0.275, 0);
    group.add(trim);
  } else if (element.shape === 'ceiling_grid') {
    // Suspended acoustic ceiling tile plane + aluminum T-bar rails + suspension wires
    const tileMat = makeMat({
      color: element.status === 'CLASH' ? 0xfca5a5 : 0xf1f5f9,
      roughness: 0.84,
      metalness: 0.04,
      transparent: true,
      opacity: isXray ? 0.14 : 0.72,
    });
    const railMat = makeMat({
      color: 0x64748b,
      roughness: 0.35,
      metalness: 0.7,
    });

    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), tileMat);
    panel.position.set(0, h / 2, 0);
    panel.receiveShadow = true;
    tagInteractable(panel, element, interactables);
    group.add(panel);

    // Perimeter aluminum shadow molding rails
    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, 0.04), railMat);
    frontRail.position.set(0, h / 2, d / 2);
    group.add(frontRail);

    const backRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, 0.04), railMat);
    backRail.position.set(0, h / 2, -d / 2);
    group.add(backRail);

    // Cross T-bar ribs
    const ribs = 4;
    for (let i = 1; i < ribs; i++) {
      const rx = -w / 2 + (w / ribs) * i;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, d), railMat);
      rib.position.set(rx, 0.01, 0);
      group.add(rib);
    }
  } else if (element.shape === 'wall') {
    const wallMat = makeMat({
      color: 0xe2e8f0,
      bumpMap: textures.concreteBump,
      roughness: 0.85,
      metalness: 0.03,
      transparent: true,
      opacity: isXray ? 0.14 : 0.86,
    });
    const skirtMat = makeMat({
      color: 0x64748b,
      roughness: 0.5,
      metalness: 0.25,
    });

    const wallBody = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    wallBody.position.set(0, h / 2, 0);
    wallBody.castShadow = true;
    wallBody.receiveShadow = true;
    tagInteractable(wallBody, element, interactables);
    group.add(wallBody);

    const skirting = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, 0.12, d + 0.02), skirtMat);
    skirting.position.set(0, 0.06, 0);
    group.add(skirting);

    const topTrack = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, 0.06, d + 0.02), skirtMat);
    topTrack.position.set(0, h - 0.03, 0);
    group.add(topTrack);
  } else if (element.shape === 'sprinkler_line') {
    const redMat = makeMat({
      color: 0xef4444,
      roughness: 0.28,
      metalness: 0.62,
    });
    const brassMat = makeMat({
      color: 0xd97706,
      roughness: 0.22,
      metalness: 0.85,
    });

    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, w, 12), redMat);
    branch.rotation.z = Math.PI / 2;
    branch.position.set(0, h / 2, 0);
    tagInteractable(branch, element, interactables);
    group.add(branch);

    for (const ratio of [-0.35, 0, 0.35]) {
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.09, 10), brassMat);
      head.position.set(w * ratio, h / 2 - 0.055, 0);
      group.add(head);
    }
  } else {
    // Generic multi-part BIM equipment / module assembly
    const bodyMat = makeMat({ roughness: 0.65, metalness: 0.22 });
    const trimMat = makeMat({ color: palette.accent, roughness: 0.32, metalness: 0.6 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
    body.position.set(0, h / 2, 0);
    tagInteractable(body, element, interactables);
    group.add(body);

    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.04, d + 0.06), trimMat);
    basePlate.position.set(0, 0.02, 0);
    group.add(basePlate);

    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.04, d * 0.92), trimMat);
    topFrame.position.set(0, h + 0.02, 0);
    group.add(topFrame);
  }

  // Crisp selection wireframe outline when selected
  if (isSelected) {
    const selGeo = new THREE.BoxGeometry(w + 0.08, h + 0.08, d + 0.08);
    const edges = new THREE.EdgesGeometry(selGeo);
    const line = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x38bdf8 })
    );
    line.position.set(0, h / 2, 0);
    group.add(line);
    selGeo.dispose();
  }

  return group;
}

/**
 * Builds high-visibility 3D clash bounding volumes with wireframe edges (Navisworks Clash Detective style).
 */
export function buildClashMarkerGroup(
  clash: BimClashMarker,
  clippingPlanes: THREE.Plane[]
): THREE.Group {
  const group = new THREE.Group();
  group.name = clash.id;
  group.position.set(clash.center.x, clash.center.y, clash.center.z);

  const colorHex =
    clash.severity === 'HARD_CLASH'
      ? 0xef4444
      : clash.severity === 'LOAD'
      ? 0xf97316
      : 0xf59e0b;

  const boxGeo = new THREE.BoxGeometry(clash.size.w, clash.size.h, clash.size.d);
  const fillMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    clippingPlanes,
  });
  const fillMesh = new THREE.Mesh(boxGeo, fillMat);
  fillMesh.renderOrder = 8;
  group.add(fillMesh);

  const edges = new THREE.EdgesGeometry(boxGeo);
  const edgeLines = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color: colorHex, clippingPlanes })
  );
  edgeLines.renderOrder = 9;
  group.add(edgeLines);

  return group;
}

/**
 * Minimal pure-TypeScript DXF 2D/3D entity parser supporting LINE, LWPOLYLINE,
 * POLYLINE/VERTEX, CIRCLE, and 3DFACE entities for instant CAD preview in Three.js.
 */
function buildDxfGroup(text: string, clippingPlanes: THREE.Plane[]): {
  group: THREE.Group;
  lineCount: number;
  faceCount: number;
} {
  const lines = text.split(/\r?\n/);
  const linePositions: number[] = [];
  const facePositions: number[] = [];
  let lineCount = 0;
  let faceCount = 0;

  let i = 0;
  let inEntities = false;

  const readPair = (): { code: number; val: string } | null => {
    if (i + 1 >= lines.length) return null;
    const code = Number(lines[i].trim());
    const val = lines[i + 1].trim();
    i += 2;
    return Number.isFinite(code) ? { code, val } : null;
  };

  while (i + 1 < lines.length) {
    const pair = readPair();
    if (!pair) break;
    if (pair.code === 2 && pair.val.toUpperCase() === 'ENTITIES') {
      inEntities = true;
      continue;
    }
    if (inEntities && pair.code === 0 && pair.val.toUpperCase() === 'ENDSEC') {
      break;
    }
    if (!inEntities) continue;

    if (pair.code === 0) {
      const entityType = pair.val.toUpperCase();
      if (entityType === 'LINE') {
        let x1 = 0, y1 = 0, z1 = 0, x2 = 0, y2 = 0, z2 = 0;
        while (i + 1 < lines.length) {
          const nextCode = Number(lines[i].trim());
          if (nextCode === 0) break;
          const p = readPair();
          if (!p) break;
          const v = Number(p.val);
          if (!Number.isFinite(v)) continue;
          if (p.code === 10) x1 = v;
          else if (p.code === 20) y1 = v;
          else if (p.code === 30) z1 = v;
          else if (p.code === 11) x2 = v;
          else if (p.code === 21) y2 = v;
          else if (p.code === 31) z2 = v;
        }
        // Map CAD (X, Y, Z) -> Three.js (X, Z, -Y)
        linePositions.push(x1, z1, -y1, x2, z2, -y2);
        lineCount++;
      } else if (entityType === 'LWPOLYLINE') {
        const verts: Array<{ x: number; y: number }> = [];
        let elev = 0;
        let closed = false;
        let curX: number | null = null;
        while (i + 1 < lines.length) {
          const nextCode = Number(lines[i].trim());
          if (nextCode === 0) break;
          const p = readPair();
          if (!p) break;
          const v = Number(p.val);
          if (!Number.isFinite(v)) continue;
          if (p.code === 38) elev = v;
          else if (p.code === 70) closed = (v & 1) === 1;
          else if (p.code === 10) curX = v;
          else if (p.code === 20 && curX !== null) {
            verts.push({ x: curX, y: v });
            curX = null;
          }
        }
        for (let k = 0; k + 1 < verts.length; k++) {
          linePositions.push(
            verts[k].x, elev, -verts[k].y,
            verts[k + 1].x, elev, -verts[k + 1].y
          );
          lineCount++;
        }
        if (closed && verts.length > 2) {
          const last = verts[verts.length - 1];
          const first = verts[0];
          linePositions.push(last.x, elev, -last.y, first.x, elev, -first.y);
          lineCount++;
        }
      } else if (entityType === 'CIRCLE') {
        let cx = 0, cy = 0, cz = 0, r = 0;
        while (i + 1 < lines.length) {
          const nextCode = Number(lines[i].trim());
          if (nextCode === 0) break;
          const p = readPair();
          if (!p) break;
          const v = Number(p.val);
          if (!Number.isFinite(v)) continue;
          if (p.code === 10) cx = v;
          else if (p.code === 20) cy = v;
          else if (p.code === 30) cz = v;
          else if (p.code === 40) r = v;
        }
        if (r > 0) {
          const segs = 24;
          for (let s = 0; s < segs; s++) {
            const a0 = (s / segs) * Math.PI * 2;
            const a1 = ((s + 1) / segs) * Math.PI * 2;
            linePositions.push(
              cx + Math.cos(a0) * r, cz, -(cy + Math.sin(a0) * r),
              cx + Math.cos(a1) * r, cz, -(cy + Math.sin(a1) * r)
            );
            lineCount++;
          }
        }
      } else if (entityType === '3DFACE') {
        const pts: Array<[number, number, number]> = [
          [0, 0, 0],
          [0, 0, 0],
          [0, 0, 0],
          [0, 0, 0],
        ];
        while (i + 1 < lines.length) {
          const nextCode = Number(lines[i].trim());
          if (nextCode === 0) break;
          const p = readPair();
          if (!p) break;
          const v = Number(p.val);
          if (!Number.isFinite(v)) continue;
          const idx = p.code % 10;
          if (idx >= 0 && idx <= 3) {
            if (p.code >= 10 && p.code <= 13) pts[idx][0] = v;
            else if (p.code >= 20 && p.code <= 23) pts[idx][2] = -v;
            else if (p.code >= 30 && p.code <= 33) pts[idx][1] = v;
          }
        }
        facePositions.push(...pts[0], ...pts[1], ...pts[2]);
        faceCount++;
        const same34 =
          pts[2][0] === pts[3][0] && pts[2][1] === pts[3][1] && pts[2][2] === pts[3][2];
        if (!same34) {
          facePositions.push(...pts[0], ...pts[2], ...pts[3]);
          faceCount++;
        }
      }
    }
  }

  const group = new THREE.Group();
  if (linePositions.length >= 6) {
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      clippingPlanes,
    });
    group.add(new THREE.LineSegments(lineGeo, lineMat));
  }
  if (facePositions.length >= 9) {
    const faceGeo = new THREE.BufferGeometry();
    faceGeo.setAttribute('position', new THREE.Float32BufferAttribute(facePositions, 3));
    faceGeo.computeVertexNormals();
    const faceMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.65,
      metalness: 0.15,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
    group.add(new THREE.Mesh(faceGeo, faceMat));
  }

  return { group, lineCount, faceCount };
}

/**
 * Loads an external 3D mesh/CAD file (.fbx, .glb, .gltf, .obj, .stl, .dxf) from a browser File
 * into a normalized THREE.Group with verified non-empty geometry and exact post-normalization bounds.
 */
export async function loadExternal3DFileGroup(
  file: File,
  format: BimFileFormat,
  clippingPlanes: THREE.Plane[],
  optimizationLevel: MeshOptimizationLevel = 'balanced'
): Promise<{
  group: THREE.Group;
  meshCount: number;
  lineCount: number;
  triangleCount: number;
  optimizationStats: MeshOptimizationStats;
  bounds: { center: { x: number; y: number; z: number }; size: { x: number; y: number; z: number } };
}> {
  let root: THREE.Object3D;
  let lineCount = 0;

  if (format === 'GLB' || format === 'GLTF') {
    const buffer = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buffer, '', resolve, reject);
    });
    root = gltf.scene;
  } else if (format === 'FBX') {
    const buffer = await file.arrayBuffer();
    const loader = new FBXLoader();
    root = loader.parse(buffer, '');
  } else if (format === 'OBJ') {
    const text = await file.text();
    const loader = new OBJLoader();
    root = loader.parse(text);
  } else if (format === 'STL') {
    const buffer = await file.arrayBuffer();
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.52,
      metalness: 0.28,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
    root = new THREE.Mesh(geometry, mat);
  } else if (format === 'DXF') {
    const text = await file.text();
    const dxfRes = buildDxfGroup(text, clippingPlanes);
    root = dxfRes.group;
    lineCount = dxfRes.lineCount;
  } else {
    throw new Error(`El formato ${format} no utiliza cargador de malla directa.`);
  }

  let meshCount = 0;
  let triangleCount = 0;

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      const pos = m.geometry?.getAttribute('position');
      if (!pos || pos.count === 0) return;

      const hadNormals = Boolean(m.geometry.getAttribute('normal'));
      if (!hadNormals) {
        m.geometry.computeVertexNormals();
      }

      const meshTris = m.geometry.index
        ? Math.floor(m.geometry.index.count / 3)
        : Math.floor(pos.count / 3);
      meshCount++;
      triangleCount += meshTris;

      // Replace OBJLoader's stark white default MeshPhongMaterial with calibrated architectural PBR shading
      const isDefaultObjPhong =
        format === 'OBJ' &&
        !Array.isArray(m.material) &&
        m.material instanceof THREE.MeshPhongMaterial &&
        !m.material.map;

      if (!m.material || isDefaultObjPhong) {
        if (isDefaultObjPhong && m.material instanceof THREE.Material) {
          m.material.dispose();
        }
        m.material = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          roughness: 0.62,
          metalness: 0.14,
          flatShading: !hadNormals,
          side: THREE.DoubleSide,
          clippingPlanes,
          clipShadows: true,
        });
      }

      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat) {
          mat.side = THREE.DoubleSide;
          mat.clippingPlanes = clippingPlanes;
          mat.clipShadows = true;
        }
      }

      // Add subtle architectural edge creases on OBJ/STL meshes so faces read cleanly at any angle
      if ((format === 'OBJ' || format === 'STL') && meshTris > 0 && meshTris <= 15000) {
        const edgeGeo = new THREE.EdgesGeometry(m.geometry, 25);
        const edgeMat = new THREE.LineBasicMaterial({
          color: 0x334155,
          transparent: true,
          opacity: 0.55,
          clippingPlanes,
        });
        const edges = new THREE.LineSegments(edgeGeo, edgeMat);
        edges.userData.__isCreaseOverlay = true;
        edges.visible = optimizationLevel !== 'aggressive';
        m.add(edges);
      }
    } else if ((child as THREE.LineSegments).isLineSegments || (child as THREE.Line).isLine) {
      const l = child as THREE.LineSegments;
      const pos = l.geometry?.getAttribute('position');
      if (pos && pos.count >= 2) {
        if (lineCount === 0) lineCount += Math.floor(pos.count / 2);
      }
    }
  });

  if (meshCount === 0 && lineCount === 0) {
    throw new Error(
      `El archivo "${file.name}" no contiene geometría 3D visible (0 mallas y 0 líneas detectadas). Verifica que el archivo no esté vacío o exportado sin sólidos 3D.`
    );
  }

  // Normalize scale and pivot bottom-center cleanly onto y = 0 at local origin (0, 0, 0)
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    throw new Error(
      `La geometría de "${file.name}" tiene una caja envolvente vacía o coordenadas no válidas (NaN).`
    );
  }

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(maxDim) || maxDim < 1e-6) {
    throw new Error(
      `Las dimensiones 3D de "${file.name}" son nulas o inválidas. Revisa las unidades de exportación.`
    );
  }

  const wrapper = new THREE.Group();
  wrapper.name = `EXTERNAL_${file.name}`;

  const targetSpan = 9.0;
  const scale = targetSpan / maxDim;

  root.scale.multiplyScalar(scale);
  root.position.set(
    -center.x * scale,
    -box.min.y * scale,
    -center.z * scale
  );
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);

  // Run non-visible triangle & mesh optimization pass before GPU upload
  const optimizationStats = applyMeshOptimizationToGroup(
    wrapper,
    optimizationLevel,
    clippingPlanes
  );

  const normBox = new THREE.Box3().setFromObject(wrapper);
  const normSize = normBox.getSize(new THREE.Vector3());
  const normCenter = normBox.getCenter(new THREE.Vector3());

  return {
    group: wrapper,
    meshCount,
    lineCount,
    triangleCount: optimizationStats.optimizedTriangles || triangleCount,
    optimizationStats,
    bounds: {
      center: { x: normCenter.x, y: normCenter.y, z: normCenter.z },
      size: {
        x: Math.max(1.5, normSize.x),
        y: Math.max(1.5, normSize.y),
        z: Math.max(1.5, normSize.z),
      },
    },
  };
}

/**
 * Recursively disposes geometries (including stashed original geometries) and materials inside a Three.js container group.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (
      (obj as THREE.Mesh).isMesh ||
      (obj as THREE.LineSegments).isLineSegments ||
      (obj as THREE.Line).isLine
    ) {
      const renderable = obj as THREE.Mesh | THREE.LineSegments | THREE.Line;
      const origGeo = renderable.userData?.__origGeometry as THREE.BufferGeometry | undefined;
      if (origGeo && origGeo !== renderable.geometry) {
        origGeo.dispose();
      }
      if (renderable.geometry) {
        renderable.geometry.dispose();
      }
      const mat = renderable.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    }
  });
}
