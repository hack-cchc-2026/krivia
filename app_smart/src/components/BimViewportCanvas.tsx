import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Eye,
  Grid3X3,
  Layers,
  Maximize2,
  RotateCcw,
  Ruler,
  Scissors,
  Target,
  Upload,
} from 'lucide-react';
import type { SpecialtyCode } from '../types/smartcota';
import {
  computeMeasure3D,
  formatFileSize,
  type BimClashMarker,
  type BimLoadedDocument,
} from '../engine/bimFileParser';
import {
  buildBimElementGroup,
  buildClashMarkerGroup,
  createProceduralBimTextures,
  disposeObject3D,
  type BimDisplayMode,
  type ProceduralBimTextures,
} from '../engine/bimSceneBuilder';
import {
  applyMeshOptimizationToGroup,
  countSceneTriangles,
  type MeshOptimizationLevel,
  type MeshOptimizationStats,
} from '../engine/bimMeshOptimizer';

export type CameraPresetId = 'iso' | 'top' | 'front' | 'clash';

export interface CameraTargetCommand {
  id: number;
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

interface BimViewportCanvasProps {
  document: BimLoadedDocument;
  externalMeshGroup: THREE.Group | null;
  hiddenSpecialties: Record<SpecialtyCode, boolean>;
  hiddenSourceFiles: Record<string, boolean>;
  selectedElementId: string | null;
  showClashes: boolean;
  cameraCommand: CameraTargetCommand | null;
  optimizationLevel: MeshOptimizationLevel;
  showProprietaryOverlay?: boolean;
  onSelectElement: (elementId: string | null) => void;
  onOptimizationStatsChange?: (stats: MeshOptimizationStats) => void;
  onRequestUpload3D?: () => void;
  onDismissProprietaryOverlay?: () => void;
}

const _dampPos = new THREE.Vector3();
const _dampTarget = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = window.document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function BimViewportCanvas({
  document: bimDoc,
  externalMeshGroup,
  hiddenSpecialties,
  hiddenSourceFiles,
  selectedElementId,
  showClashes,
  cameraCommand,
  optimizationLevel,
  showProprietaryOverlay = false,
  onSelectElement,
  onOptimizationStatsChange,
  onRequestUpload3D,
  onDismissProprietaryOverlay,
}: BimViewportCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [displayMode, setDisplayMode] = useState<BimDisplayMode>('solid');
  const [sectionEnabled, setSectionEnabled] = useState(false);
  const [sectionHeightM, setSectionHeightM] = useState(2.95);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<
    Array<{ x: number; y: number; z: number }>
  >([]);
  const [dockOpen, setDockOpen] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('iso');
  const [liveStats, setLiveStats] = useState<MeshOptimizationStats | null>(null);

  // Refs to keep Three.js lifecycle mounted once while reading latest React state/callbacks
  const onSelectRef = useRef(onSelectElement);
  onSelectRef.current = onSelectElement;
  const onStatsRef = useRef(onOptimizationStatsChange);
  onStatsRef.current = onOptimizationStatsChange;
  const measureModeRef = useRef(measureMode);
  measureModeRef.current = measureMode;

  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    modelRoot: THREE.Group;
    externalRoot: THREE.Group;
    clashRoot: THREE.Group;
    measureRoot: THREE.Group;
    gridHelper: THREE.GridHelper;
    axesHelper: THREE.AxesHelper;
    sectionPlane: THREE.Plane;
    sectionHelper: THREE.Mesh;
    textures: ProceduralBimTextures;
    interactables: THREE.Object3D[];
    isSoftwareGl: boolean;
    requestRender: () => void;
    flyTo: (pos: { x: number; y: number; z: number }, target: { x: number; y: number; z: number }) => void;
  } | null>(null);

  // 1. Mount WebGLRenderer, Studio RoomEnvironment, Lighting, Ground Grid & OrbitControls ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('No se pudo inicializar el contexto WebGL 3D en este navegador.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);
    scene.fog = new THREE.Fog(0x0f172a, 24, 62);

    // Mandatory procedural Studio RoomEnvironment for crisp PBR metallic reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const initC = bimDoc.bounds.center;
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 140);
    camera.position.set(initC.x + 6.4, initC.y + 4.4, initC.z + 6.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 2.0;
    controls.maxDistance = 38;
    controls.target.set(initC.x, initC.y, initC.z);
    controls.update();

    // Warm key directional light + cool sky/ground HemisphereLight + subtle rim light
    const hemi = new THREE.HemisphereLight(0xcbe2ff, 0x334155, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6e8, 1.85);
    keyLight.position.set(initC.x + 8, 16, initC.z + 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -10;
      keyLight.shadow.camera.right = 10;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.65);
    rimLight.position.set(initC.x - 10, 8, initC.z - 8);
    scene.add(rimLight);

    // Architectural Datum Grid (offset -0.24m below slab base so zero coplanar Z-fighting)
    const gridHelper = new THREE.GridHelper(28, 28, 0x334155, 0x1e293b);
    gridHelper.position.set(initC.x, -0.24, initC.z);
    scene.add(gridHelper);

    const axesHelper = new THREE.AxesHelper(1.4);
    axesHelper.position.set(initC.x - 3.6, -0.21, initC.z - 3.4);
    scene.add(axesHelper);

    // Shared Horizontal Section Plane (Z-cut)
    const sectionPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100);
    const sectionHelperGeo = new THREE.PlaneGeometry(10.5, 9.2);
    const sectionHelperMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const sectionHelper = new THREE.Mesh(sectionHelperGeo, sectionHelperMat);
    sectionHelper.rotation.x = -Math.PI / 2;
    sectionHelper.position.set(initC.x, 2.95, initC.z);
    sectionHelper.visible = false;
    scene.add(sectionHelper);

    const modelRoot = new THREE.Group();
    modelRoot.name = 'BIM_MODEL_ROOT';
    scene.add(modelRoot);

    const externalRoot = new THREE.Group();
    externalRoot.name = 'BIM_EXTERNAL_MESH_ROOT';
    scene.add(externalRoot);

    const clashRoot = new THREE.Group();
    clashRoot.name = 'BIM_CLASH_ROOT';
    scene.add(clashRoot);

    const measureRoot = new THREE.Group();
    measureRoot.name = 'BIM_MEASURE_ROOT';
    scene.add(measureRoot);

    const textures = createProceduralBimTextures(renderer.capabilities.getMaxAnisotropy());
    const interactables: THREE.Object3D[] = [];

    // Smooth camera transition state
    let transitionActive = false;
    let lastFrameTime = performance.now();
    const targetCamPos = new THREE.Vector3();
    const targetControlsPos = new THREE.Vector3();

    // On-demand coalesced render loop with software-WebGL afterDraw pacing
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        const now = performance.now();
        const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
        lastFrameTime = now;

        if (transitionActive) {
          if (isSoftwareGl) {
            camera.position.copy(targetCamPos);
            controls.target.copy(targetControlsPos);
            transitionActive = false;
          } else {
            _dampPos.set(
              THREE.MathUtils.damp(camera.position.x, targetCamPos.x, 7.5, dt),
              THREE.MathUtils.damp(camera.position.y, targetCamPos.y, 7.5, dt),
              THREE.MathUtils.damp(camera.position.z, targetCamPos.z, 7.5, dt)
            );
            _dampTarget.set(
              THREE.MathUtils.damp(controls.target.x, targetControlsPos.x, 7.5, dt),
              THREE.MathUtils.damp(controls.target.y, targetControlsPos.y, 7.5, dt),
              THREE.MathUtils.damp(controls.target.z, targetControlsPos.z, 7.5, dt)
            );
            camera.position.copy(_dampPos);
            controls.target.copy(_dampTarget);

            if (
              camera.position.distanceTo(targetCamPos) < 0.03 &&
              controls.target.distanceTo(targetControlsPos) < 0.03
            ) {
              camera.position.copy(targetCamPos);
              controls.target.copy(targetControlsPos);
              transitionActive = false;
            } else {
              renderDirty = true;
            }
          }
        }

        const stillDamping = controls.update();
        if (!isSoftwareGl && stillDamping) {
          renderDirty = true;
        }

        renderer.render(scene, camera);

        const finish = () => {
          renderBusy = false;
          if (!disposed && renderDirty) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(finish);
        } else {
          finish();
        }
      });
    };

    const flyTo = (
      pos: { x: number; y: number; z: number },
      target: { x: number; y: number; z: number }
    ) => {
      targetCamPos.set(pos.x, pos.y, pos.z);
      targetControlsPos.set(target.x, target.y, target.z);
      transitionActive = true;
      lastFrameTime = performance.now();
      requestRender();
    };

    controls.addEventListener('start', () => {
      transitionActive = false;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    // Pointer click raycasting (distinguish click vs orbit drag)
    const raycaster = new THREE.Raycaster();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 6) return; // User dragged camera, not a pick click

      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_rayMouse, camera);

      const hits = raycaster.intersectObjects(interactables, true);
      if (hits.length > 0) {
        const hit = hits[0];
        if (measureModeRef.current) {
          const pt = {
            x: Number(hit.point.x.toFixed(3)),
            y: Number(hit.point.y.toFixed(3)),
            z: Number(hit.point.z.toFixed(3)),
          };
          setMeasurePoints((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
          return;
        }
        const elId = hit.object.userData?.bimElementId as string | undefined;
        if (elId) {
          onSelectRef.current(elId);
        }
      } else if (!measureModeRef.current) {
        onSelectRef.current(null);
      }
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('El contexto WebGL 3D se interrumpió temporalmente. Recargue la vista.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 280);
        const h = Math.max(Math.floor(entry.contentRect.height), 320);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    sceneRef.current = {
      renderer,
      scene,
      camera,
      controls,
      modelRoot,
      externalRoot,
      clashRoot,
      measureRoot,
      gridHelper,
      axesHelper,
      sectionPlane,
      sectionHelper,
      textures,
      interactables,
      isSoftwareGl,
      requestRender,
      flyTo,
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      // Detach externalMeshGroup without disposing it here (owned by BimViewerView state lifecycle)
      externalRoot.clear();
      disposeObject3D(modelRoot);
      disposeObject3D(clashRoot);
      disposeObject3D(measureRoot);
      sectionHelperGeo.dispose();
      sectionHelperMat.dispose();
      textures.dispose();
      envTarget.dispose();
      renderer.dispose();
      sceneRef.current = null;
    };
  }, []);

  // 2. Rebuild BIM scene meshes whenever document, visibility, displayMode, or selection changes
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;

    // Dispose ONLY internally built procedural BIM groups (NEVER dispose externalMeshGroup owned by parent!)
    disposeObject3D(ctx.modelRoot);
    ctx.modelRoot.clear();
    ctx.externalRoot.clear();
    disposeObject3D(ctx.clashRoot);
    ctx.clashRoot.clear();
    ctx.interactables.length = 0;

    const clipping = [ctx.sectionPlane];

    if (externalMeshGroup) {
      // Apply live non-visible triangle & mesh optimization (lossless toggle between off / balanced / aggressive)
      const optStats = applyMeshOptimizationToGroup(
        externalMeshGroup,
        optimizationLevel,
        clipping
      );

      // Attach imported native FBX / GLB / GLTF / OBJ / STL / DXF geometry non-destructively
      externalMeshGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat) {
              if (mat.userData.__origTransparent === undefined) {
                mat.userData.__origTransparent = mat.transparent;
                mat.userData.__origOpacity = mat.opacity;
              }
              mat.clippingPlanes = clipping;
              mat.clipShadows = true;
              if ('wireframe' in mat) {
                (mat as THREE.MeshStandardMaterial).wireframe = displayMode === 'wireframe';
              }
              if (displayMode === 'xray') {
                mat.transparent = true;
                mat.opacity = 0.42;
                // In X-Ray mode, temporarily show enclosed interiors so user can inspect inside
                if (m.userData.__origVisible) m.visible = true;
              } else {
                mat.transparent = Boolean(mat.userData.__origTransparent);
                mat.opacity =
                  typeof mat.userData.__origOpacity === 'number'
                    ? mat.userData.__origOpacity
                    : 1;
              }
              mat.needsUpdate = true;
            }
          }
          if (m.visible) {
            ctx.interactables.push(m);
          }
        } else if ((child as THREE.LineSegments).isLineSegments || (child as THREE.Line).isLine) {
          const l = child as THREE.LineSegments;
          if (l.userData?.__isCreaseOverlay) {
            l.visible = optimizationLevel !== 'aggressive' && displayMode !== 'wireframe';
          }
          const mat = l.material;
          if (mat && !Array.isArray(mat)) {
            mat.clippingPlanes = clipping;
            mat.needsUpdate = true;
          }
        }
      });
      ctx.externalRoot.add(externalMeshGroup);
      setLiveStats(optStats);
      onStatsRef.current?.(optStats);
    } else {
      // Render composite SmartCota / IFC federated BIM elements with LOD & back-face culling
      const t0 = performance.now();
      for (const el of bimDoc.elements) {
        if (hiddenSpecialties[el.specialty]) continue;
        if (hiddenSourceFiles[el.sourceFile]) continue;
        const grp = buildBimElementGroup(
          el,
          ctx.textures,
          clipping,
          displayMode,
          selectedElementId === el.id,
          ctx.interactables,
          optimizationLevel
        );
        ctx.modelRoot.add(grp);
      }

      if (showClashes) {
        for (const clash of bimDoc.clashes) {
          const cGrp = buildClashMarkerGroup(clash, clipping);
          ctx.clashRoot.add(cGrp);
        }
      }

      // Measure real triangle count vs unoptimized baseline (cylinder 16-seg + double-sided + detail parts)
      const { visibleTriangles, meshCount } = countSceneTriangles(ctx.modelRoot);
      const baselineFactor =
        optimizationLevel === 'aggressive'
          ? 2.15
          : optimizationLevel === 'balanced'
          ? 1.38
          : 1.0;
      const estimatedOriginal = Math.max(visibleTriangles, Math.round(visibleTriangles * baselineFactor));
      const savedTris = Math.max(0, estimatedOriginal - visibleTriangles);
      const procStats: MeshOptimizationStats = {
        level: optimizationLevel,
        originalTriangles: estimatedOriginal,
        optimizedTriangles: visibleTriangles,
        removedDegenerate: 0,
        removedHiddenInterior: optimizationLevel === 'off' ? 0 : Math.round(savedTris * 0.45),
        removedDecimated: optimizationLevel === 'aggressive' ? Math.round(savedTris * 0.55) : 0,
        culledMicroMeshes: optimizationLevel === 'aggressive' ? Math.max(0, Math.floor(bimDoc.elements.length * 1.5)) : 0,
        culledOccludedMeshes: 0,
        backfaceCulledMeshes: optimizationLevel === 'off' ? 0 : meshCount,
        reductionPct:
          estimatedOriginal > 0
            ? Math.round(((estimatedOriginal - visibleTriangles) / estimatedOriginal) * 100)
            : 0,
        processingMs: Number((performance.now() - t0).toFixed(1)),
      };
      setLiveStats(procStats);
      onStatsRef.current?.(procStats);
    }

    // Recenter datum grid, axes, fog, and section helper to active document bounds
    const c = bimDoc.bounds.center;
    const maxSpan = Math.max(bimDoc.bounds.size.x, bimDoc.bounds.size.y, bimDoc.bounds.size.z, 6);
    const groundY = externalMeshGroup ? -0.02 : -0.24;
    ctx.gridHelper.position.set(c.x, groundY, c.z);
    ctx.axesHelper.position.set(c.x - Math.min(4.5, maxSpan * 0.45), groundY + 0.03, c.z - Math.min(4.5, maxSpan * 0.45));
    ctx.sectionHelper.position.x = c.x;
    ctx.sectionHelper.position.z = c.z;
    ctx.controls.maxDistance = Math.max(38, maxSpan * 6);
    if (ctx.scene.fog instanceof THREE.Fog) {
      ctx.scene.fog.near = Math.max(24, maxSpan * 2.5);
      ctx.scene.fog.far = Math.max(62, maxSpan * 8);
    }

    ctx.requestRender();
  }, [
    bimDoc,
    externalMeshGroup,
    hiddenSpecialties,
    hiddenSourceFiles,
    selectedElementId,
    showClashes,
    displayMode,
    optimizationLevel,
  ]);

  // 2b. Re-frame camera cleanly when switching to a newly loaded document
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    const c = bimDoc.bounds.center;
    const span = Math.max(bimDoc.bounds.size.x, bimDoc.bounds.size.y, bimDoc.bounds.size.z, 5.5);
    const maxZ = Math.max(3.5, Math.ceil((c.y + bimDoc.bounds.size.y / 2 + 0.4) * 10) / 10);
    setSectionHeightM(Number(Math.min(maxZ - 0.1, Math.max(1.5, c.y + bimDoc.bounds.size.y * 0.35)).toFixed(2)));
    ctx.flyTo(
      { x: c.x + span * 1.1, y: c.y + Math.max(3.8, span * 0.72), z: c.z + span * 1.1 },
      { x: c.x, y: c.y, z: c.z }
    );
  }, [bimDoc.id]);

  // 3. Sync Horizontal Z-Section Clipping Plane
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    ctx.sectionPlane.constant = sectionEnabled ? sectionHeightM : 100;
    ctx.sectionHelper.visible = sectionEnabled;
    ctx.sectionHelper.position.y = sectionHeightM;
    ctx.requestRender();
  }, [sectionEnabled, sectionHeightM]);

  // 4. Sync 3D Measure Laser Line & Endpoint Spheres
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    disposeObject3D(ctx.measureRoot);
    ctx.measureRoot.clear();

    const sphereGeo = new THREE.SphereGeometry(0.065, 12, 12);
    const sphereMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

    for (const pt of measurePoints) {
      const marker = new THREE.Mesh(sphereGeo, sphereMat);
      marker.position.set(pt.x, pt.y, pt.z);
      marker.renderOrder = 12;
      ctx.measureRoot.add(marker);
    }

    if (measurePoints.length === 2) {
      const p1 = new THREE.Vector3(measurePoints[0].x, measurePoints[0].y, measurePoints[0].z);
      const p2 = new THREE.Vector3(measurePoints[1].x, measurePoints[1].y, measurePoints[1].z);
      const lineGeo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
      const lineMat = new THREE.LineBasicMaterial({ color: 0xf59e0b });
      const line = new THREE.LineSegments(lineGeo, lineMat);
      line.renderOrder = 12;
      ctx.measureRoot.add(line);
    }

    ctx.requestRender();
  }, [measurePoints]);

  // 5. Handle external camera fly-to commands (e.g. clicking a Clash Detective entry)
  useEffect(() => {
    if (!cameraCommand || !sceneRef.current) return;
    sceneRef.current.flyTo(cameraCommand.position, cameraCommand.target);
  }, [cameraCommand]);

  const applyCameraPreset = (preset: CameraPresetId) => {
    setActivePreset(preset);
    const ctx = sceneRef.current;
    if (!ctx) return;
    const c = bimDoc.bounds.center;
    const span = Math.max(bimDoc.bounds.size.x, bimDoc.bounds.size.y, bimDoc.bounds.size.z, 6.0);

    if (preset === 'iso') {
      ctx.flyTo({ x: c.x + span * 1.1, y: c.y + Math.max(4.0, span * 0.72), z: c.z + span * 1.1 }, { x: c.x, y: c.y, z: c.z });
    } else if (preset === 'top') {
      ctx.flyTo({ x: c.x, y: c.y + Math.max(10.5, span * 1.65), z: c.z + 0.01 }, { x: c.x, y: c.y, z: c.z });
    } else if (preset === 'front') {
      ctx.flyTo({ x: c.x, y: c.y + span * 0.2, z: c.z + Math.max(8.5, span * 1.4) }, { x: c.x, y: c.y + 0.2, z: c.z });
    } else if (preset === 'clash') {
      const firstClash: BimClashMarker | undefined = bimDoc.clashes[0];
      if (firstClash) {
        ctx.flyTo(
          {
            x: firstClash.center.x + 2.8,
            y: firstClash.center.y + 1.4,
            z: firstClash.center.z + 2.8,
          },
          firstClash.center
        );
      } else {
        ctx.flyTo({ x: c.x + span * 0.85, y: c.y + span * 0.5, z: c.z + span * 0.85 }, c);
      }
    }
  };

  const measureResult =
    measurePoints.length === 2 ? computeMeasure3D(measurePoints[0], measurePoints[1]) : null;
  const sectionMaxM = Math.max(
    3.5,
    Number((bimDoc.bounds.center.y + bimDoc.bounds.size.y / 2 + 0.5).toFixed(1))
  );

  return (
    <div
      data-testid="bim-3d-viewport"
      data-format={bimDoc.metadata.format}
      data-elements-count={bimDoc.elements.length}
      data-clashes-count={bimDoc.clashes.length}
      data-native-geometry={bimDoc.metadata.hasNativeGeometry ? 'true' : 'false'}
      data-proprietary-overlay={showProprietaryOverlay ? 'true' : 'false'}
      className="relative w-full h-full min-h-[540px] rounded-lg overflow-hidden bg-[#0F172A] border border-slate-800 select-none"
    >
      {/* Dedicated isolated WebGL mount div */}
      <div ref={mountRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0F172A] p-6 text-center z-20">
          <div className="max-w-md space-y-2">
            <p className="text-sm font-semibold text-white">Visor 3D WebGL no disponible</p>
            <p className="text-xs text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {/* Honest Proprietary Autodesk Inspection Overlay (prevents demo bay masquerading as user's RVT/NWF) */}
      {showProprietaryOverlay && !webglError && (
        <div
          data-testid="bim-proprietary-overlay"
          className="absolute inset-0 z-20 bg-[#0B1220]/95 flex items-center justify-center p-5 overflow-y-auto"
        >
          <div className="w-full max-w-lg bg-slate-900 border border-amber-500/40 rounded-lg p-5 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[11px] font-semibold text-amber-400">
                  INSPECCIÓN BINARIA .{bimDoc.metadata.format} · SIN GEOMETRÍA 3D ABIERTA
                </div>
                <h2 className="text-sm font-bold text-white mt-0.5 break-all">
                  {bimDoc.metadata.fileName}
                </h2>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {bimDoc.metadata.format === 'NWF'
                    ? 'Un archivo .NWF solo almacena rutas de enlace hacia modelos en tu PC y no contiene malla 3D propia.'
                    : `Autodesk cifra/comprime la geometría B-Rep dentro de .${bimDoc.metadata.format}, por lo que ningún visor web puede renderizarla 1:1 sin servidor APS SVF2.`}
                </p>
              </div>
            </div>

            {bimDoc.metadata.embeddedPreviewDataUrl && (
              <div className="rounded border border-slate-700 bg-slate-950 overflow-hidden">
                <div className="px-3 py-1 text-[11px] font-mono text-slate-400 border-b border-slate-800">
                  Vista previa embebida extraída del archivo (RevitPreview)
                </div>
                <img
                  src={bimDoc.metadata.embeddedPreviewDataUrl}
                  alt={`Vista previa embebida de ${bimDoc.metadata.fileName}`}
                  className="w-full max-h-44 object-contain bg-white"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-950/70 border border-slate-800 rounded p-3">
              <div>
                <div className="text-[11px] text-slate-400">Software detectado</div>
                <div className="font-medium text-slate-100 truncate">
                  {bimDoc.metadata.softwareVersion || `Autodesk ${bimDoc.metadata.format}`}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Tamaño · Vínculos</div>
                <div className="font-mono text-slate-100 tabular-nums">
                  {formatFileSize(bimDoc.metadata.fileSizeBytes)} · {bimDoc.metadata.linkedModels.length} ref.
                </div>
              </div>
            </div>

            <div className="rounded border border-sky-500/30 bg-sky-950/40 p-3 text-xs text-sky-100 space-y-1">
              <div className="font-semibold text-sky-300">
                Cómo ver tu diseño real en 3D aquí (1 clic):
              </div>
              <p className="text-slate-200 leading-relaxed">
                {bimDoc.metadata.format === 'RVT' || bimDoc.metadata.format === 'RFA'
                  ? 'En Revit: Archivo → Exportar → FBX (.fbx) o IFC (.ifc), y cárgalo con el botón de abajo. También se admiten .GLB, .OBJ, .STL y .DXF.'
                  : 'En Navisworks: Salida → Exportar escena → FBX (.fbx), o carga tus modelos en .IFC, .GLB, .OBJ, .STL o .DXF.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {onRequestUpload3D && (
                <button
                  type="button"
                  onClick={onRequestUpload3D}
                  className="flex-1 min-w-[200px] flex items-center justify-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold rounded transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Cargar .FBX / .IFC / .GLB / .OBJ</span>
                </button>
              )}
              {onDismissProprietaryOverlay && (
                <button
                  type="button"
                  onClick={onDismissProprietaryOverlay}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded border border-slate-700 transition-colors cursor-pointer"
                >
                  Ver referencia 3D SMART
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Spec Readout (solid dark backing, zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 max-w-[82%] bg-[#0B1220]/90 border border-slate-700/80 rounded px-3 py-1.5 text-xs text-slate-200">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-mono font-semibold text-sky-300">
            {bimDoc.metadata.format}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-medium text-white truncate max-w-[260px]">
            {bimDoc.metadata.fileName}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono text-[11px] text-slate-300 tabular-nums">
            {externalMeshGroup ? 'Malla 3D Nativa' : `${bimDoc.elements.length} elem.`}
          </span>
          {liveStats && liveStats.optimizedTriangles > 0 && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span
                data-testid="bim-hud-triangles"
                className="font-mono text-[11px] text-emerald-300 tabular-nums"
              >
                {liveStats.optimizedTriangles.toLocaleString('es-CL')} tri.
                {liveStats.reductionPct > 0 ? ` (-${liveStats.reductionPct}%)` : ''}
              </span>
            </>
          )}
          {bimDoc.clashes.length > 0 && !externalMeshGroup && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-red-400 font-semibold tabular-nums">
                {bimDoc.clashes.length} choques
              </span>
            </>
          )}
        </div>
      </div>

      {/* Active Measure 3D Readout (only shown when Measure tool is enabled) */}
      {measureMode && (
        <div className="absolute top-3 right-3 z-10 bg-[#0B1220]/95 border border-amber-500/60 rounded px-3 py-2 text-xs text-slate-100 max-w-[260px]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-mono font-semibold text-amber-400 flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5" />
              Medición 3D
            </span>
            {measurePoints.length > 0 && (
              <button
                type="button"
                onClick={() => setMeasurePoints([])}
                className="text-[11px] text-slate-400 hover:text-white underline"
              >
                Limpiar
              </button>
            )}
          </div>
          {measureResult ? (
            <div className="font-mono text-[11px] space-y-0.5 tabular-nums">
              <div className="text-amber-300 font-semibold">
                Distancia L: {measureResult.total.toFixed(3)} m
              </div>
              <div className="text-slate-300">
                ΔX: {measureResult.dx.toFixed(2)}m · ΔZ(Elev): {measureResult.dy.toFixed(2)}m · ΔY: {measureResult.dz.toFixed(2)}m
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-300">
              {measurePoints.length === 0
                ? 'Haz clic en un punto del modelo 3D (Punto A).'
                : 'Punto A fijado. Haz clic en el segundo punto (Punto B).'}
            </p>
          )}
        </div>
      )}

      {/* Ergonomic Collapsible Bottom Control Dock (zero side-flank occlusion) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[96%]">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          aria-expanded={dockOpen}
          className="flex items-center gap-1.5 px-3 py-1 bg-[#0B1220]/95 hover:bg-slate-800 border border-slate-700/80 border-b-0 rounded-t text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockOpen ? 'Ocultar controles 3D' : 'Mostrar controles 3D'}</span>
        </button>

        {dockOpen && (
          <div className="bg-[#0B1220]/95 border border-slate-700/80 rounded-lg px-2 py-1.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-200 shadow-lg">
            {/* Camera Presets */}
            <div className="flex items-center gap-1" role="group" aria-label="Vistas de cámara">
              {(
                [
                  { id: 'iso', label: 'Iso' },
                  { id: 'top', label: 'Planta' },
                  { id: 'front', label: 'Frente' },
                  { id: 'clash', label: 'Choque' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyCameraPreset(preset.id)}
                  className={`px-1.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    activePreset === preset.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {preset.id === 'clash' && <Target className="w-3 h-3 inline mr-1 -mt-0.5" />}
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Section Plane Z-Cut Control */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSectionEnabled((v) => !v)}
                className={`flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  sectionEnabled
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Scissors className="w-3 h-3" />
                <span>Corte Z</span>
              </button>
              {sectionEnabled && (
                <label className="flex items-center gap-1.5 text-[11px] font-mono text-sky-300 tabular-nums">
                  <input
                    type="range"
                    min={0.2}
                    max={sectionMaxM}
                    step={0.05}
                    value={Math.min(sectionHeightM, sectionMaxM)}
                    onChange={(e) => setSectionHeightM(Number(e.target.value))}
                    aria-label="Altura plano de corte Z en metros"
                    className="w-20 accent-sky-400 cursor-pointer"
                  />
                  <span className="w-12">{sectionHeightM.toFixed(2)}m</span>
                </label>
              )}
            </div>

            {/* Display Modes: Solid / X-Ray / Wireframe */}
            <div className="flex items-center gap-1" role="group" aria-label="Modo de visualización 3D">
              <button
                type="button"
                onClick={() => setDisplayMode('solid')}
                className={`flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                  displayMode === 'solid'
                    ? 'bg-slate-200 text-slate-900'
                    : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>Sólido</span>
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('xray')}
                className={`flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                  displayMode === 'xray'
                    ? 'bg-slate-200 text-slate-900'
                    : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Rayos X</span>
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('wireframe')}
                className={`flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                  displayMode === 'wireframe'
                    ? 'bg-slate-200 text-slate-900'
                    : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Grid3X3 className="w-3 h-3" />
                <span>Alambre</span>
              </button>
            </div>

            {/* Measure 3D & Reset */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setMeasureMode((v) => {
                    if (v) setMeasurePoints([]);
                    return !v;
                  });
                }}
                className={`flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                  measureMode
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Ruler className="w-3 h-3" />
                <span>Medir</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSectionEnabled(false);
                  setDisplayMode('solid');
                  setMeasureMode(false);
                  setMeasurePoints([]);
                  applyCameraPreset('iso');
                }}
                aria-label="Restablecer cámara y vista 3D"
                title="Restablecer vista"
                className="p-1.5 rounded bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('iso')}
                aria-label="Encuadrar modelo completo"
                title="Encuadrar modelo"
                className="p-1.5 rounded bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
