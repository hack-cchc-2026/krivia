import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Compass, Eye, Layers, RotateCcw } from 'lucide-react';
import type { ParsedDxfEntity3D } from '../types/kriviaAudit';

interface DxfExtrusionViewer3DProps {
  entities: ParsedDxfEntity3D[];
  primaryLabel: string;
  mergeLabel?: string | null;
  clearHeightMinM?: number;
}

type Preset = 'iso' | 'top' | 'elevation';

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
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

export function DxfExtrusionViewer3D({
  entities,
  primaryLabel,
  mergeLabel,
  clearHeightMinM = 2.45,
}: DxfExtrusionViewer3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const [preset, setPreset] = useState<Preset>('iso');
  const [showOgucPlane, setShowOgucPlane] = useState(true);

  const bounds = useMemo(() => {
    if (entities.length === 0) {
      return { cx: 5, cy: 1.5, cz: 3.2, span: 10 };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxZ = 3.0;
    for (const e of entities) {
      minX = Math.min(minX, e.x);
      maxX = Math.max(maxX, e.x + e.width);
      minY = Math.min(minY, e.y);
      maxY = Math.max(maxY, e.y + e.depth);
      maxZ = Math.max(maxZ, e.zBase + e.height);
    }
    const span = Math.max(4, Math.hypot(maxX - minX, maxY - minY));
    return {
      cx: (minX + maxX) / 2,
      cy: maxZ * 0.45,
      cz: (minY + maxY) / 2,
      span,
    };
  }, [entities]);

  const applyPreset = (next: Preset) => {
    setPreset(next);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const { cx, cy, cz, span } = bounds;
    if (next === 'iso') {
      cam.position.set(cx + span * 0.72, cy + span * 0.56, cz + span * 0.72);
      ctrl.target.set(cx, cy, cz);
    } else if (next === 'top') {
      cam.position.set(cx, cy + span * 1.25, cz + 0.05);
      ctrl.target.set(cx, cy, cz);
    } else {
      cam.position.set(cx, cy + 0.6, cz + span * 1.05);
      ctrl.target.set(cx, cy, cz);
    }
    ctrl.update();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B1324');

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 250);
    camera.position.set(
      bounds.cx + bounds.span * 0.72,
      bounds.cy + bounds.span * 0.56,
      bounds.cz + bounds.span * 0.72
    );
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(bounds.cx, bounds.cy, bounds.cz);
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.update();
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#E0F2FE', '#0F172A', 1.0));
    const dir = new THREE.DirectionalLight('#FFFFFF', 1.3);
    dir.position.set(bounds.cx + bounds.span, bounds.span * 1.4, bounds.cz + bounds.span);
    scene.add(dir);

    const rim = new THREE.DirectionalLight('#08B6CE', 0.5);
    rim.position.set(bounds.cx - bounds.span, bounds.span * 0.8, bounds.cz - bounds.span);
    scene.add(rim);

    const gridSize = Math.ceil(bounds.span * 1.5);
    const grid = new THREE.GridHelper(gridSize, 16, '#1E3A5F', '#15233E');
    grid.position.set(bounds.cx, -0.01, bounds.cz);
    scene.add(grid);

    if (showOgucPlane) {
      const planeGeo = new THREE.PlaneGeometry(bounds.span * 1.05, bounds.span * 0.7);
      const planeMat = new THREE.MeshBasicMaterial({
        color: '#08B6CE',
        transparent: true,
        opacity: 0.06,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ogucPlane = new THREE.Mesh(planeGeo, planeMat);
      ogucPlane.rotation.x = -Math.PI / 2;
      ogucPlane.position.set(bounds.cx, clearHeightMinM, bounds.cz);
      scene.add(ogucPlane);
    }

    // Extrude every parsed DXF entity into 3D with CAD wireframe outline
    for (const ent of entities) {
      const isSlab = ent.layer.toUpperCase().includes('LOSA') || ent.height <= 0.18 && ent.width > 5;
      const isMerge = ent.sourceSlot === 'merge';
      const geo = new THREE.BoxGeometry(ent.width, ent.height, ent.depth);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(ent.colorHex),
        roughness: isSlab ? 0.85 : isMerge ? 0.32 : 0.62,
        metalness: isMerge ? 0.55 : 0.15,
        transparent: isSlab,
        opacity: isSlab ? 0.72 : 0.96,
        emissive: isMerge ? new THREE.Color(ent.colorHex).multiplyScalar(0.18) : new THREE.Color('#000000'),
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(ent.x + ent.width / 2, ent.zBase + ent.height / 2, ent.y + ent.depth / 2);
      scene.add(mesh);

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({
          color: isMerge ? '#FFFFFF' : '#93C5FD',
          transparent: true,
          opacity: isMerge ? 0.9 : 0.45,
        })
      );
      edges.position.copy(mesh.position);
      scene.add(edges);
    }

    // Highlight pairwise 3D overlaps between primary and merge DXF files
    const primaryEnts = entities.filter((e) => e.sourceSlot === 'primary' && !e.layer.toUpperCase().includes('LOSA'));
    const mergeEnts = entities.filter((e) => e.sourceSlot === 'merge');
    const clashMeshes: THREE.Mesh[] = [];
    for (const a of primaryEnts) {
      for (const b of mergeEnts) {
        const x1 = Math.max(a.x, b.x);
        const x2 = Math.min(a.x + a.width, b.x + b.width);
        const y1 = Math.max(a.y, b.y);
        const y2 = Math.min(a.y + a.depth, b.y + b.depth);
        const z1 = Math.max(a.zBase, b.zBase);
        const z2 = Math.min(a.zBase + a.height, b.zBase + b.height);
        if (x2 - x1 > 0.01 && y2 - y1 > 0.01 && z2 - z1 > 0.01) {
          const cGeo = new THREE.BoxGeometry(
            Math.max(0.28, x2 - x1 + 0.12),
            Math.max(0.28, z2 - z1 + 0.12),
            Math.max(0.28, y2 - y1 + 0.12)
          );
          const cMat = new THREE.MeshStandardMaterial({
            color: '#EF4444',
            emissive: '#DC2626',
            emissiveIntensity: 0.85,
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
          });
          const cMesh = new THREE.Mesh(cGeo, cMat);
          cMesh.position.set((x1 + x2) / 2, (z1 + z2) / 2, (y1 + y2) / 2);
          scene.add(cMesh);
          clashMeshes.push(cMesh);
        }
      }
    }

    const observer = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(300, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    observer.observe(container);

    let raf = 0;
    const startedAt = performance.now();
    const tick = () => {
      raf = window.requestAnimationFrame(tick);
      const t = (performance.now() - startedAt) / 1000;
      for (const cm of clashMeshes) {
        (cm.material as THREE.MeshStandardMaterial).opacity = 0.36 + Math.sin(t * 4) * 0.16;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
      controls.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else if (m) m.dispose();
      });
      renderer.dispose();
    };
  }, [entities, bounds, showOgucPlane, clearHeightMinM]);

  return (
    <div className="bg-[#0B1324] border border-[#1E2C4D] rounded-lg overflow-hidden">
      <div className="px-3.5 py-2 bg-[#0E162B] border-b border-[#1E2C4D] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-mono text-[11px] text-slate-200 truncate">
          <span className="text-[#08B6CE] font-bold">EXTRUSIÓN 3D DXF</span> · {primaryLabel}
          {mergeLabel ? ` + ${mergeLabel}` : ''}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'iso', label: 'Iso 3D', icon: Compass },
              { id: 'top', label: 'Planta', icon: Layers },
              { id: 'elevation', label: 'Corte Z', icon: Eye },
            ] as const
          ).map((p) => {
            const Icon = p.icon;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                  preset === p.id
                    ? 'bg-[#08B6CE]/20 border-[#08B6CE] text-[#08B6CE]'
                    : 'bg-[#14203E] border-[#243459] text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{p.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowOgucPlane((v) => !v)}
            className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
              showOgucPlane
                ? 'bg-[#08B6CE]/15 border-[#08B6CE]/60 text-[#08B6CE]'
                : 'bg-[#14203E] border-[#243459] text-slate-400'
            }`}
          >
            OGUC {clearHeightMinM}m
          </button>
        </div>
      </div>

      <div className="relative h-[380px] w-full">
        <div
          ref={mountRef}
          data-testid="dxf-extrusion-3d-canvas"
          className="w-full h-full cursor-grab active:cursor-grabbing"
        />
        <button
          type="button"
          onClick={() => applyPreset('iso')}
          aria-label="Restablecer cámara 3D"
          className="absolute bottom-3 right-3 p-2 rounded bg-[#0E162B]/90 border border-[#243459] text-slate-300 hover:text-white hover:border-[#08B6CE]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
