import { useEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Crosshair,
  Eye,
  EyeOff,
  FileCode2,
  FolderTree,
  Info,
  Layers,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Upload,
  Zap,
} from 'lucide-react';
import {
  buildDefaultSmartCotaBimDocument,
  detectBimFormat,
  formatFileSize,
  isProprietaryAutodeskFormat,
  parseIfcText,
  parseNavisworksBinary,
  parseRevitBinary,
  type BimLoadedDocument,
} from '../engine/bimFileParser';
import type {
  MeshOptimizationLevel,
  MeshOptimizationStats,
} from '../engine/bimMeshOptimizer';
import { disposeObject3D, loadExternal3DFileGroup } from '../engine/bimSceneBuilder';
import type {
  ChangeProposalRequest,
  DeterministicReport,
  ProjectState,
  SpecialtyCode,
} from '../types/smartcota';
import { BimViewportCanvas, type CameraTargetCommand } from './BimViewportCanvas';

interface BimViewerViewProps {
  projectState: ProjectState;
  proposal: ChangeProposalRequest;
  report: DeterministicReport;
  selectedElementId: string;
  onSelectElement: (elementId: string) => void;
  embedded?: boolean;
  mcpFocusRequest?: { id: number; elementId: string } | null;
}

interface ViewerAlert {
  level: 'success' | 'warning' | 'error' | 'info';
  title: string;
  message: string;
  hint?: string;
}

const SPECIALTY_DOT_COLOR: Record<string, string> = {
  ARQ: 'text-slate-600',
  EST: 'text-slate-800',
  SAN: 'text-emerald-700',
  HVAC: 'text-sky-700',
  PCI: 'text-red-700',
  REG: 'text-violet-700',
  COSTO: 'text-amber-700',
  ELEC: 'text-yellow-700',
};

const SPECIALTY_LABEL: Record<string, string> = {
  ARQ: 'Arquitectura',
  EST: 'Estructuras',
  SAN: 'Sanitarias',
  HVAC: 'Climatización',
  PCI: 'Incendio (PCI)',
  REG: 'Normativa',
  COSTO: 'Costos',
  ELEC: 'Electricidad (SEC)',
};

function createSyntheticRevitSampleBuffer(): ArrayBuffer {
  const oleHeader = new Uint8Array(512);
  oleHeader.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  const infoText = [
    'Worksharing: Central (LAN)',
    'Username: carolina.valdes@smart.cl',
    'Central Model Path: \\\\BIM-SRV\\CordilleraNorte\\EST_VigaV14_Piso2.rvt',
    'Format: 2024',
    'Revit Build: Autodesk Revit 2024.2 (20240408_1515 x64)',
    'Project Name: Edificio Cordillera Norte — Estructura Piso 2',
    'BasicFileInfo',
    'TransmissionData',
    'ElemTable',
    'Partitions',
    'ARQ_Piso2.rvt',
    'SAN_ShaftS2.rvt',
    'HVAC_PlenoP2.rvt',
  ].join('\n');
  const utf16 = new Uint8Array(infoText.length * 2);
  for (let i = 0; i < infoText.length; i++) {
    const code = infoText.charCodeAt(i);
    utf16[i * 2] = code & 0xff;
    utf16[i * 2 + 1] = (code >> 8) & 0xff;
  }
  const combined = new Uint8Array(oleHeader.length + utf16.length);
  combined.set(oleHeader, 0);
  combined.set(utf16, oleHeader.length);
  return combined.buffer;
}

export function BimViewerView({
  projectState,
  proposal,
  report,
  selectedElementId,
  onSelectElement,
  embedded = false,
  mcpFocusRequest = null,
}: BimViewerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultDoc = useMemo(
    () => buildDefaultSmartCotaBimDocument(projectState, proposal, report),
    [projectState, proposal, report]
  );

  const [customDoc, setCustomDoc] = useState<BimLoadedDocument | null>(null);
  const [externalMeshGroup, setExternalMeshGroup] = useState<THREE.Group | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [loadingFileName, setLoadingFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [viewerAlert, setViewerAlert] = useState<ViewerAlert | null>(null);
  const [showProprietaryOverlay, setShowProprietaryOverlay] = useState(false);
  const [optimizationLevel, setOptimizationLevel] = useState<MeshOptimizationLevel>('balanced');
  const [meshStats, setMeshStats] = useState<MeshOptimizationStats | null>(null);

  const [leftTab, setLeftTab] = useState<'tree' | 'clashes'>('tree');
  const [rightTab, setRightTab] = useState<'properties' | 'binary'>('properties');
  const [leftPanelOpen, setLeftPanelOpen] = useState(!embedded);
  const [rightPanelOpen, setRightPanelOpen] = useState(!embedded);
  const [showClashes, setShowClashes] = useState(true);

  const [hiddenSpecialties, setHiddenSpecialties] = useState<Record<string, boolean>>({
    ARQ: false,
    EST: false,
    SAN: false,
    HVAC: false,
    PCI: false,
    REG: false,
    COSTO: false,
    ELEC: false,
  });
  const [hiddenSourceFiles, setHiddenSourceFiles] = useState<Record<string, boolean>>({});
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(selectedElementId);
  const [cameraCommand, setCameraCommand] = useState<CameraTargetCommand | null>(null);

  const activeDoc = customDoc ?? defaultDoc;

  useEffect(() => {
    setLocalSelectedId(selectedElementId);
  }, [selectedElementId]);

  // Execute MCP focus commands directly on the 3D Three.js camera
  useEffect(() => {
    if (!mcpFocusRequest) return;
    const el = activeDoc.elements.find((e) => e.id === mcpFocusRequest.elementId);
    if (!el) return;
    setLocalSelectedId(el.id);
    setCameraCommand({
      id: mcpFocusRequest.id,
      position: {
        x: el.position.x + Math.max(2.6, el.dimensions.w * 1.4),
        y: el.position.y + Math.max(1.5, el.dimensions.h * 1.2),
        z: el.position.z + Math.max(2.6, el.dimensions.d * 1.4),
      },
      target: { x: el.position.x, y: el.position.y, z: el.position.z },
    });
  }, [mcpFocusRequest, activeDoc.elements]);

  // Cleanup external mesh group on unmount or replacement
  useEffect(() => {
    return () => {
      if (externalMeshGroup) {
        disposeObject3D(externalMeshGroup);
      }
    };
  }, [externalMeshGroup]);

  const selectedElement = useMemo(
    () => activeDoc.elements.find((e) => e.id === localSelectedId) ?? null,
    [activeDoc.elements, localSelectedId]
  );

  const handleSelectBimElement = (id: string | null) => {
    setLocalSelectedId(id);
    if (id && projectState.elements.some((e) => e.id === id)) {
      onSelectElement(id);
    }
  };

  const handleOpenFile = async (file: File) => {
    setViewerAlert(null);
    const format = detectBimFormat(file.name);
    if (!format) {
      setViewerAlert({
        level: 'error',
        title: `Formato no compatible: "${file.name}"`,
        message:
          'Este archivo no corresponde a una extensión BIM/3D admitida por el visor.',
        hint: 'Para ver tu diseño 3D directamente usa .FBX, .IFC, .GLB, .GLTF, .OBJ, .STL o .DXF. También puedes inspeccionar metadatos/vínculos de .RVT, .RFA, .NWF, .NWD y .NWC.',
      });
      return;
    }

    if (file.size === 0) {
      setViewerAlert({
        level: 'error',
        title: `Archivo vacío (0 bytes): "${file.name}"`,
        message: 'El archivo seleccionado no contiene datos para decodificar.',
      });
      return;
    }

    setIsLoadingFile(true);
    setLoadingFileName(file.name);
    try {
      setHiddenSourceFiles({});
      if (format === 'RVT' || format === 'RFA') {
        const buffer = await file.arrayBuffer();
        const parsed = parseRevitBinary(file.name, buffer, projectState, proposal, report, format);
        setExternalMeshGroup(null);
        setCustomDoc(parsed);
        setShowProprietaryOverlay(true);
        setRightTab('binary');
        setRightPanelOpen(true);
        setViewerAlert({
          level: 'warning',
          title: `Formato propietario Autodesk (.${format}) — geometría 3D B-Rep no decodificable directo en navegador`,
          message: `Se inspeccionó "${file.name}" (${formatFileSize(file.size)}, ${parsed.metadata.softwareVersion}, ${parsed.metadata.linkedModels.length} referencia(s)${parsed.metadata.embeddedPreviewDataUrl ? ' + miniatura RevitPreview extraída' : ''}). Los binarios .${format} comprimen la geometría propietaria de Autodesk y no pueden dibujarse 1:1 sin servidor APS SVF2.`,
          hint: 'Para ver tu diseño exacto en 3D aquí al instante: en Revit ve a Archivo → Exportar → FBX (.fbx) o IFC (.ifc), y sube ese archivo.',
        });
      } else if (format === 'NWF' || format === 'NWD' || format === 'NWC') {
        const buffer = await file.arrayBuffer();
        const parsed = parseNavisworksBinary(file.name, format, buffer, projectState, proposal, report);
        setExternalMeshGroup(null);
        setCustomDoc(parsed);
        setShowProprietaryOverlay(true);
        setRightTab('binary');
        setRightPanelOpen(true);
        setViewerAlert({
          level: 'warning',
          title:
            format === 'NWF'
              ? 'Archivo índice .NWF — no contiene geometría 3D incrustada'
              : `Formato binario propietario Navisworks (.${format}) — geometría cifrada/comprimida`,
          message: `Se inspeccionó "${file.name}" (${formatFileSize(file.size)}, ${parsed.metadata.linkedModels.length} referencia(s) detectada(s)). ${
            format === 'NWF'
              ? 'Un .NWF solo guarda enlaces locales a tus .RVT/.NWC/.IFC, por lo que el navegador no puede acceder a las rutas de tu PC ni reconstruir el sólido 3D.'
              : `La malla propietaria de .${format} requiere traducción APS SVF2 en modo LIVE o exportación abierta.`
          }`,
          hint: 'Para ver tu diseño exacto en 3D aquí: en Navisworks ve a Salida → Exportar escena → FBX (.fbx), o sube tus modelos exportados a .IFC / .GLB / .OBJ.',
        });
      } else if (format === 'IFC') {
        const text = await file.text();
        const parsed = parseIfcText(file.name, text);
        setExternalMeshGroup(null);
        setCustomDoc(parsed);
        setShowProprietaryOverlay(false);
        setRightTab('binary');
        setRightPanelOpen(true);
        if (parsed.elements.length === 0) {
          setViewerAlert({
            level: 'error',
            title: `Sin geometría 3D reconocible en "${file.name}"`,
            message:
              'El archivo IFC fue leído pero no se encontraron entidades constructivas 3D compatibles (muros, losas, vigas, pilares, ductos, tuberías o proxies).',
            hint: 'Verifica que la exportación IFC incluya geometría 3D (IFC2x3 / IFC4 Coordination View) o exporta desde Revit/Navisworks a .FBX o .GLB.',
          });
        } else {
          setLocalSelectedId(parsed.elements[0].id);
          setViewerAlert({
            level: 'success',
            title: `Diseño OpenBIM IFC cargado en 3D (${parsed.elements.length} elementos)`,
            message: parsed.metadata.technicalNotice,
            hint: parsed.metadata.warnings?.[0],
          });
        }
      } else {
        // FBX, GLB, GLTF, OBJ, STL, DXF — direct Three.js 3D mesh/CAD loader with non-visible triangle pruning
        const clipStub: THREE.Plane[] = [];
        const { group, meshCount, lineCount, triangleCount, optimizationStats, bounds } =
          await loadExternal3DFileGroup(file, format, clipStub, optimizationLevel);
        setExternalMeshGroup(group);
        setMeshStats(optimizationStats);
        setShowProprietaryOverlay(false);
        const optSuffix =
          optimizationStats.reductionPct > 0
            ? ` (simplificado -${optimizationStats.reductionPct}% desde ${optimizationStats.originalTriangles.toLocaleString('es-CL')} tri.)`
            : '';
        const geomSummary =
          format === 'DXF'
            ? `${lineCount.toLocaleString('es-CL')} trazos CAD${meshCount > 0 ? ` + ${meshCount} malla(s) 3DFACE` : ''}`
            : `${meshCount} malla(s) 3D, ${triangleCount.toLocaleString('es-CL')} triángulos visibles${optSuffix}`;
        setCustomDoc({
          id: `MESH-${Date.now()}`,
          metadata: {
            fileName: file.name,
            fileSizeBytes: file.size,
            format,
            engineMode: 'NATIVE_3D_MESH',
            hasNativeGeometry: true,
            softwareVersion: `Geometría 3D Nativa (${format})`,
            projectTitle: file.name.replace(/\.[^.]+$/, ''),
            detectedStreams: [geomSummary],
            linkedModels: [
              {
                id: 'EXT_MESH_0',
                fileName: file.name,
                filePath: file.name,
                format,
                specialty: 'ARQ',
                elementCount: Math.max(meshCount, lineCount),
                visible: true,
              },
            ],
            clashTestNames: [],
            viewpointNames: ['Isométrica', 'Planta', 'Frente'],
            technicalNotice: `Diseño 3D nativo ${format} renderizado directamente en WebGL (${geomSummary}).`,
          },
          elements: [],
          clashes: [],
          bounds,
        });
        setRightTab('binary');
        setRightPanelOpen(true);
        setViewerAlert({
          level: 'success',
          title: `Diseño 3D nativo cargado: "${file.name}"`,
          message: `Renderizado directo en WebGL con ${geomSummary}. Usa el selector "Malla" (Original / Balanceado / Turbo) para ajustar la simplificación en tiempo real.`,
        });
      }
    } catch (err) {
      setViewerAlert({
        level: 'error',
        title: `Error al abrir "${file.name}"`,
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo decodificar el archivo 3D. Verifica que no esté corrupto o incompleto.',
        hint: 'Si exportaste desde Revit/Navisworks, intenta exportar nuevamente en formato .FBX, .GLB, .OBJ o .IFC4.',
      });
    } finally {
      setIsLoadingFile(false);
      setLoadingFileName(null);
    }
  };

  const handleLoadRevitSample = () => {
    setViewerAlert(null);
    const buf = createSyntheticRevitSampleBuffer();
    const parsed = parseRevitBinary(
      'EST_VigaV14_Piso2.rvt',
      buf,
      projectState,
      proposal,
      report,
      'RVT'
    );
    setExternalMeshGroup(null);
    setCustomDoc(parsed);
    setShowProprietaryOverlay(true);
    setHiddenSourceFiles({});
    setRightTab('binary');
    setRightPanelOpen(true);
    setViewerAlert({
      level: 'warning',
      title: 'Muestra .RVT inspeccionada — metadatos y vínculos extraídos',
      message:
        'Al igual que cualquier archivo .RVT de Autodesk, se decodificó la estructura OLE2 y sus vínculos locales. Para renderizar malla 3D propia usa .FBX / .IFC / .GLB / .OBJ o presiona "Ver referencia 3D coordinada SMART".',
    });
  };

  const handleResetToSeedNwf = () => {
    setViewerAlert({
      level: 'info',
      title: 'Modelo de referencia SMART restaurado',
      message: `Mostrando la escena 3D coordinada del escenario "${projectState.project_name}".`,
    });
    setExternalMeshGroup(null);
    setCustomDoc(null);
    setShowProprietaryOverlay(false);
    setHiddenSourceFiles({});
    setHiddenSpecialties({
      ARQ: false,
      EST: false,
      SAN: false,
      HVAC: false,
      PCI: false,
      REG: false,
      COSTO: false,
      ELEC: false,
    });
  };

  const flyToClash = (center: { x: number; y: number; z: number }) => {
    setCameraCommand({
      id: Date.now(),
      position: { x: center.x + 2.9, y: center.y + 1.45, z: center.z + 2.9 },
      target: center,
    });
  };

  const flyToElement = (elId: string) => {
    handleSelectBimElement(elId);
    const el = activeDoc.elements.find((e) => e.id === elId);
    if (!el) return;
    const center = {
      x: el.position.x,
      y: el.position.y + el.dimensions.h / 2,
      z: el.position.z,
    };
    setCameraCommand({
      id: Date.now(),
      position: { x: center.x + 3.6, y: center.y + 2.1, z: center.z + 3.6 },
      target: center,
    });
  };

  const toggleSpecialty = (code: SpecialtyCode) => {
    setHiddenSpecialties((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const toggleSourceFile = (fileName: string) => {
    setHiddenSourceFiles((prev) => ({ ...prev, [fileName]: !prev[fileName] }));
  };

  const activeSpecialties = useMemo(() => {
    const set = new Set<SpecialtyCode>();
    for (const el of activeDoc.elements) set.add(el.specialty);
    return Array.from(set);
  }, [activeDoc.elements]);

  const viewportColSpan =
    leftPanelOpen && rightPanelOpen
      ? 'xl:col-span-6'
      : leftPanelOpen || rightPanelOpen
      ? 'xl:col-span-9'
      : 'xl:col-span-12';

  return (
    <section
      aria-label="Visor BIM 3D Revit y Navisworks"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const dropped = e.dataTransfer.files?.[0];
        if (dropped) {
          void handleOpenFile(dropped);
        }
      }}
      className="space-y-3"
    >
      {/* Top Action Strip (outside the 3D viewport so canvas stays unobstructed) */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[15px] font-bold text-slate-900 tracking-tight">
              Visor BIM 3D · Revit &amp; Navisworks
            </h1>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono text-xs font-semibold text-sky-700">
              {activeDoc.metadata.format}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-xs text-slate-600 truncate max-w-[260px]">
              {activeDoc.metadata.fileName}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {formatFileSize(activeDoc.metadata.fileSizeBytes)}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Geometría 3D directa:{' '}
            <span className="font-mono text-slate-700">.fbx / .ifc / .glb / .obj / .stl / .dxf</span>{' '}
            · Inspección binaria Autodesk:{' '}
            <span className="font-mono text-slate-700">.rvt / .rfa / .nwf / .nwd / .nwc</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".rvt,.rfa,.nwf,.nwd,.nwc,.ifc,.fbx,.glb,.gltf,.obj,.stl,.dxf"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                void handleOpenFile(f);
              }
              e.target.value = '';
            }}
            aria-label="Seleccionar archivo Revit, Navisworks, IFC, FBX o 3D"
            className="sr-only"
          />

          {/* Mesh Non-Visible Triangle Optimizer Segmented Selector */}
          <div
            role="group"
            aria-label="Nivel de simplificación de malla 3D"
            className="flex items-center bg-slate-100 border border-slate-200 rounded p-0.5 text-[11px]"
          >
            <span className="px-1.5 text-slate-500 font-medium hidden sm:inline-flex items-center gap-1">
              <Zap className="w-3 h-3 text-emerald-600" />
              Malla:
            </span>
            {(
              [
                { id: 'off', label: 'Original' },
                { id: 'balanced', label: 'Balanceado' },
                { id: 'aggressive', label: 'Turbo' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`mesh-opt-${opt.id}`}
                aria-pressed={optimizationLevel === opt.id}
                onClick={() => setOptimizationLevel(opt.id)}
                className={`px-2 py-1 rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  optimizationLevel === opt.id
                    ? opt.id === 'aggressive'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoadingFile}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{isLoadingFile ? 'Procesando...' : 'Abrir archivo BIM / 3D'}</span>
          </button>

          <button
            type="button"
            onClick={handleLoadRevitSample}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded border border-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Box className="w-3.5 h-3.5 text-sky-700" />
            <span>Muestra .RVT</span>
          </button>

          {customDoc && (
            <button
              type="button"
              onClick={handleResetToSeedNwf}
              className="flex items-center gap-1.5 px-2.5 py-2 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded border border-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>NWF Proyecto</span>
            </button>
          )}

          <div className="hidden xl:flex items-center gap-1 pl-1 border-l border-slate-200">
            <button
              type="button"
              onClick={() => setLeftPanelOpen((v) => !v)}
              aria-label={leftPanelOpen ? 'Ocultar árbol del modelo' : 'Mostrar árbol del modelo'}
              title={leftPanelOpen ? 'Ocultar árbol' : 'Mostrar árbol'}
              className="p-2 rounded border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            >
              {leftPanelOpen ? (
                <PanelLeftClose className="w-3.5 h-3.5" />
              ) : (
                <PanelLeftOpen className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setRightPanelOpen((v) => !v)}
              aria-label={rightPanelOpen ? 'Ocultar inspector BIM' : 'Mostrar inspector BIM'}
              title={rightPanelOpen ? 'Ocultar inspector' : 'Mostrar inspector'}
              className="p-2 rounded border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            >
              {rightPanelOpen ? (
                <PanelRightClose className="w-3.5 h-3.5" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Inline File Loading Indicator */}
      {isLoadingFile && (
        <div
          role="status"
          className="bg-sky-50 border border-sky-200 rounded-lg px-4 py-2.5 flex items-center gap-2.5 text-xs text-sky-900"
        >
          <Loader2 className="w-4 h-4 text-sky-600 animate-spin shrink-0" />
          <span className="font-medium">
            Decodificando archivo 3D{loadingFileName ? ` "${loadingFileName}"` : ''} en el navegador...
          </span>
        </div>
      )}

      {/* Prominent Engineering Alert Banner (Success / Warning / Error / Info) */}
      {viewerAlert && (
        <div
          role={viewerAlert.level === 'error' || viewerAlert.level === 'warning' ? 'alert' : 'status'}
          data-testid="bim-viewer-alert"
          data-alert-level={viewerAlert.level}
          className={`rounded-lg px-4 py-3 border flex items-start justify-between gap-3 text-xs ${
            viewerAlert.level === 'error'
              ? 'bg-red-50 border-red-300 text-red-950'
              : viewerAlert.level === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : viewerAlert.level === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : 'bg-sky-50 border-sky-200 text-sky-950'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {viewerAlert.level === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : viewerAlert.level === 'info' ? (
              <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  viewerAlert.level === 'error' ? 'text-red-600' : 'text-amber-600'
                }`}
              />
            )}
            <div className="space-y-0.5 min-w-0">
              <div className="font-bold leading-snug">{viewerAlert.title}</div>
              <p className="leading-relaxed opacity-90">{viewerAlert.message}</p>
              {viewerAlert.hint && (
                <p className="font-medium pt-0.5 leading-relaxed">{viewerAlert.hint}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {viewerAlert.level === 'warning' &&
              customDoc &&
              isProprietaryAutodeskFormat(customDoc.metadata.format) && (
                <button
                  type="button"
                  onClick={() => setShowProprietaryOverlay((v) => !v)}
                  className="px-2.5 py-1 rounded bg-white/80 hover:bg-white border border-amber-300 text-[11px] font-semibold text-amber-900 whitespace-nowrap cursor-pointer"
                >
                  {showProprietaryOverlay ? 'Ver referencia 3D' : 'Ver detalle archivo'}
                </button>
              )}
            <button
              type="button"
              onClick={() => setViewerAlert(null)}
              className="text-xs font-semibold underline opacity-80 hover:opacity-100 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Drag Overlay Feedback */}
      {isDragging && (
        <div className="border-2 border-dashed border-sky-500 bg-sky-50/90 rounded-lg px-4 py-3 text-center text-xs font-semibold text-sky-900">
          Suelta aquí tu archivo .FBX, .IFC, .GLB, .OBJ, .STL, .DXF (3D directo) o .RVT / .NWF / .NWD (inspección)
        </div>
      )}

      {/* Main 12-Column Docked BIM Workspace (Side panels sit beside the canvas, never occluding it) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        {/* LEFT DOCKED PANEL: Selection Tree & Clash Detective */}
        {leftPanelOpen && (
          <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden max-h-[680px]">
            <div className="flex items-center border-b border-slate-200 bg-slate-50 p-1 gap-1">
              <button
                type="button"
                onClick={() => setLeftTab('tree')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  leftTab === 'tree'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FolderTree className="w-3.5 h-3.5" />
                <span>Árbol Federado</span>
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('clashes')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  leftTab === 'clashes'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Choques ({activeDoc.clashes.length})</span>
              </button>
            </div>

            {leftTab === 'tree' ? (
              <div className="p-3 overflow-y-auto space-y-4 flex-1">
                {/* Linked RVT/NWC Models */}
                <div>
                  <h2 className="text-[11px] font-semibold text-slate-500 mb-2">
                    Modelos Anexados ({activeDoc.metadata.linkedModels.length})
                  </h2>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded">
                    {activeDoc.metadata.linkedModels.map((mod) => {
                      const hidden = Boolean(hiddenSourceFiles[mod.fileName]);
                      return (
                        <div
                          key={mod.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate" title={mod.filePath}>
                              {mod.fileName}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                              <span className={`font-mono font-semibold ${SPECIALTY_DOT_COLOR[mod.specialty]}`}>
                                {mod.specialty}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{mod.format}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleSourceFile(mod.fileName)}
                            aria-label={`${hidden ? 'Mostrar' : 'Ocultar'} modelo ${mod.fileName}`}
                            className={`p-1.5 rounded border transition-colors shrink-0 ${
                              hidden
                                ? 'border-slate-200 text-slate-400 bg-slate-50'
                                : 'border-slate-200 text-slate-700 bg-white hover:bg-slate-100'
                            }`}
                          >
                            {hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Discipline Visibility Toggles */}
                {activeSpecialties.length > 0 && (
                  <div>
                    <h2 className="text-[11px] font-semibold text-slate-500 mb-2 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" />
                      <span>Capas por Especialidad</span>
                    </h2>
                    <div className="grid grid-cols-2 gap-1.5">
                      {activeSpecialties.map((sp) => {
                        const hidden = hiddenSpecialties[sp];
                        return (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => toggleSpecialty(sp)}
                            aria-pressed={!hidden}
                            className={`flex items-center justify-between px-2.5 py-1.5 rounded border text-xs font-medium transition-colors ${
                              hidden
                                ? 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate">{sp} · {SPECIALTY_LABEL[sp]}</span>
                            {hidden ? (
                              <EyeOff className="w-3 h-3 shrink-0 ml-1" />
                            ) : (
                              <Eye className="w-3 h-3 shrink-0 ml-1 text-sky-600" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Selectable 3D Elements */}
                <div>
                  <h2 className="text-[11px] font-semibold text-slate-500 mb-2">
                    Elementos 3D ({activeDoc.elements.length})
                  </h2>
                  {activeDoc.elements.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      Malla 3D nativa cargada. Usa el mouse para orbitar, hacer zoom o activar el Corte Z.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {activeDoc.elements.map((el) => {
                        const isSel = localSelectedId === el.id;
                        return (
                          <button
                            key={el.id}
                            type="button"
                            onClick={() => flyToElement(el.id)}
                            className={`w-full text-left px-2.5 py-2 rounded border transition-colors ${
                              isSel
                                ? 'bg-sky-50 border-sky-400 text-slate-900'
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold truncate">{el.name}</span>
                              {el.status !== 'OK' && (
                                <span
                                  className={`font-mono text-[10px] font-bold shrink-0 ${
                                    el.status === 'CLASH' ? 'text-red-600' : 'text-amber-600'
                                  }`}
                                >
                                  {el.status === 'CLASH' ? 'CHOQUE' : 'ALERTA'}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                              <span className="font-mono">{el.specialty}</span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{el.category}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-3 overflow-y-auto space-y-3 flex-1">
                <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-100">
                  <span className="font-medium text-slate-700">Volúmenes 3D de choque</span>
                  <button
                    type="button"
                    onClick={() => setShowClashes((v) => !v)}
                    className={`px-2 py-1 rounded text-[11px] font-semibold border ${
                      showClashes
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    {showClashes ? 'Visibles' : 'Ocultos'}
                  </button>
                </div>

                {activeDoc.clashes.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    Sin interferencias activas registradas en este modelo.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeDoc.clashes.map((clash) => (
                      <div
                        key={clash.id}
                        className="p-2.5 rounded border border-slate-200 bg-slate-50/70 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 leading-snug">
                            {clash.title}
                          </span>
                          <span
                            className={`font-mono text-[10px] font-bold shrink-0 ${
                              clash.severity === 'HARD_CLASH'
                                ? 'text-red-700'
                                : clash.severity === 'LOAD'
                                ? 'text-orange-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {clash.severity === 'HARD_CLASH'
                              ? 'CRÍTICO'
                              : clash.severity === 'LOAD'
                              ? 'CARGA'
                              : 'PLENO'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {clash.description}
                        </p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="font-mono text-[10px] text-slate-500">
                            {clash.normRef}
                          </span>
                          <button
                            type="button"
                            onClick={() => flyToClash(clash.center)}
                            className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 underline"
                          >
                            Enfocar 3D
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activeDoc.metadata.clashTestNames.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <h3 className="text-[11px] font-semibold text-slate-500 mb-1.5">
                      Pruebas Clash Detective detectadas
                    </h3>
                    <ul className="space-y-1 text-xs text-slate-700">
                      {activeDoc.metadata.clashTestNames.map((t, i) => (
                        <li key={i} className="font-mono text-[11px] text-slate-600">
                          • {t}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}

        {/* CENTER 3D VIEWPORT */}
        <div className={`${viewportColSpan} h-[620px] xl:h-[680px]`}>
          <BimViewportCanvas
            document={activeDoc}
            externalMeshGroup={externalMeshGroup}
            hiddenSpecialties={hiddenSpecialties}
            hiddenSourceFiles={hiddenSourceFiles}
            selectedElementId={localSelectedId}
            showClashes={showClashes}
            cameraCommand={cameraCommand}
            optimizationLevel={optimizationLevel}
            showProprietaryOverlay={showProprietaryOverlay}
            onSelectElement={handleSelectBimElement}
            onOptimizationStatsChange={setMeshStats}
            onRequestUpload3D={() => fileInputRef.current?.click()}
            onDismissProprietaryOverlay={() => setShowProprietaryOverlay(false)}
          />
        </div>

        {/* RIGHT DOCKED PANEL: BIM Properties & Binary/Revit/Navisworks Inspector */}
        {rightPanelOpen && (
          <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden max-h-[680px]">
            <div className="flex items-center border-b border-slate-200 bg-slate-50 p-1 gap-1">
              <button
                type="button"
                onClick={() => setRightTab('properties')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  rightTab === 'properties'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Info className="w-3.5 h-3.5" />
                <span>Propiedades BIM</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab('binary')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  rightTab === 'binary'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>Archivo {activeDoc.metadata.format}</span>
              </button>
            </div>

            {rightTab === 'properties' ? (
              <div className="p-3 overflow-y-auto flex-1 space-y-3">
                {selectedElement ? (
                  <>
                    <div>
                      <div className="text-[11px] font-mono text-sky-700 font-semibold">
                        {selectedElement.id} · {selectedElement.specialty}
                      </div>
                      <h2 className="text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                        {selectedElement.name}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {selectedElement.category} · {selectedElement.sourceFile}
                      </p>
                    </div>

                    <div className="border-t border-slate-100 pt-2.5">
                      <dl className="divide-y divide-slate-100 text-xs">
                        <div className="py-1.5 flex justify-between gap-2">
                          <dt className="text-slate-500">Familia Revit</dt>
                          <dd className="font-medium text-slate-900 text-right">
                            {selectedElement.family}
                          </dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-2">
                          <dt className="text-slate-500">Tipo</dt>
                          <dd className="font-mono text-slate-800 text-right">
                            {selectedElement.typeName}
                          </dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-2">
                          <dt className="text-slate-500">Nivel</dt>
                          <dd className="font-medium text-slate-900 text-right">
                            {selectedElement.level}
                          </dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-2">
                          <dt className="text-slate-500">Ejes</dt>
                          <dd className="font-mono text-slate-800 text-right">
                            {selectedElement.axesRef}
                          </dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-2">
                          <dt className="text-slate-500">Material</dt>
                          <dd className="text-slate-800 text-right">{selectedElement.material}</dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-2">
                          <dt className="text-slate-500">Dimensiones</dt>
                          <dd className="font-mono text-slate-800 text-right tabular-nums">
                            {selectedElement.dimensions.w.toFixed(2)} ×{' '}
                            {selectedElement.dimensions.d.toFixed(2)} ×{' '}
                            {selectedElement.dimensions.h.toFixed(2)} m
                          </dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-2">
                          <dt className="text-slate-500">Cota Base Z</dt>
                          <dd className="font-mono text-slate-800 text-right tabular-nums">
                            {selectedElement.position.y >= 0 ? '+' : ''}
                            {selectedElement.position.y.toFixed(2)} m
                          </dd>
                        </div>
                        {Object.entries(selectedElement.properties).map(([k, v]) => (
                          <div key={k} className="py-1.5 flex justify-between gap-2">
                            <dt className="text-slate-500">{k}</dt>
                            <dd className="font-medium text-slate-900 text-right break-words max-w-[160px]">
                              {v}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </>
                ) : (
                  <div className="py-8 text-center space-y-1.5">
                    <p className="text-xs font-semibold text-slate-700">
                      Ningún elemento seleccionado
                    </p>
                    <p className="text-xs text-slate-500">
                      Haz clic sobre cualquier viga, shaft, ducto, losa o muro en la escena 3D para inspeccionar sus parámetros BIM.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 overflow-y-auto flex-1 space-y-3">
                {/* Embedded Revit Preview Thumbnail if extracted from real .rvt bytes */}
                {activeDoc.metadata.embeddedPreviewDataUrl && (
                  <div className="border border-slate-200 rounded overflow-hidden bg-slate-50">
                    <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 border-b border-slate-200">
                      Miniatura embebida (RevitPreview)
                    </div>
                    <img
                      src={activeDoc.metadata.embeddedPreviewDataUrl}
                      alt={`Vista previa embebida de ${activeDoc.metadata.fileName}`}
                      className="w-full h-36 object-contain bg-white"
                    />
                  </div>
                )}

                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="py-1.5 flex justify-between gap-2">
                    <dt className="text-slate-500">Formato</dt>
                    <dd className="font-mono font-semibold text-sky-700">
                      {activeDoc.metadata.format}
                    </dd>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <dt className="text-slate-500">Tamaño</dt>
                    <dd className="font-mono text-slate-800 tabular-nums">
                      {formatFileSize(activeDoc.metadata.fileSizeBytes)}
                    </dd>
                  </div>
                  {activeDoc.metadata.softwareVersion && (
                    <div className="py-1.5 flex justify-between gap-2">
                      <dt className="text-slate-500">Versión</dt>
                      <dd className="font-medium text-slate-900 text-right">
                        {activeDoc.metadata.softwareVersion}
                      </dd>
                    </div>
                  )}
                  {activeDoc.metadata.revitBuild && (
                    <div className="py-1.5 flex justify-between gap-2">
                      <dt className="text-slate-500">Build</dt>
                      <dd className="font-mono text-[11px] text-slate-700 text-right">
                        {activeDoc.metadata.revitBuild}
                      </dd>
                    </div>
                  )}
                  {activeDoc.metadata.isOle2Container !== undefined && (
                    <div className="py-1.5 flex justify-between gap-2">
                      <dt className="text-slate-500">Contenedor OLE2</dt>
                      <dd className="font-mono text-slate-800">
                        {activeDoc.metadata.isOle2Container ? 'Válido (CFBF)' : 'No detectado'}
                      </dd>
                    </div>
                  )}
                  {activeDoc.metadata.worksharing && (
                    <div className="py-1.5 flex justify-between gap-2">
                      <dt className="text-slate-500">Worksharing</dt>
                      <dd className="text-slate-800 text-right">{activeDoc.metadata.worksharing}</dd>
                    </div>
                  )}
                  {activeDoc.metadata.author && (
                    <div className="py-1.5 flex justify-between gap-2">
                      <dt className="text-slate-500">Autor / Usuario</dt>
                      <dd className="text-slate-800 text-right truncate max-w-[155px]">
                        {activeDoc.metadata.author}
                      </dd>
                    </div>
                  )}
                  {activeDoc.metadata.centralPath && (
                    <div className="py-1.5 flex flex-col gap-0.5">
                      <dt className="text-slate-500">Ruta Modelo Central</dt>
                      <dd className="font-mono text-[11px] text-slate-700 break-all">
                        {activeDoc.metadata.centralPath}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Detected Binary Streams */}
                {activeDoc.metadata.detectedStreams.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <h3 className="text-[11px] font-semibold text-slate-500 mb-1.5">
                      Streams / Secciones detectadas
                    </h3>
                    <div className="text-[11px] font-mono text-slate-700 leading-relaxed">
                      {activeDoc.metadata.detectedStreams.join(' · ')}
                    </div>
                  </div>
                )}

                {/* Mesh Non-Visible Triangle Reduction Breakdown */}
                {meshStats && meshStats.originalTriangles > 0 && (
                  <div
                    data-testid="bim-mesh-opt-card"
                    className="p-2.5 rounded border border-emerald-200 bg-emerald-50/60 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-emerald-700" />
                        Simplificación de Malla
                      </span>
                      <span className="font-mono text-[11px] font-bold text-emerald-800 tabular-nums">
                        {meshStats.reductionPct > 0 ? `-${meshStats.reductionPct}%` : '0%'}
                      </span>
                    </div>
                    <dl className="space-y-1 text-[11px] text-slate-700">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Triángulos originales</dt>
                        <dd className="font-mono tabular-nums">
                          {meshStats.originalTriangles.toLocaleString('es-CL')}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Triángulos visibles</dt>
                        <dd className="font-mono font-semibold text-emerald-800 tabular-nums">
                          {meshStats.optimizedTriangles.toLocaleString('es-CL')}
                        </dd>
                      </div>
                      {meshStats.removedHiddenInterior > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Caras internas / dup.</dt>
                          <dd className="font-mono tabular-nums">
                            -{meshStats.removedHiddenInterior.toLocaleString('es-CL')}
                          </dd>
                        </div>
                      )}
                      {meshStats.removedDegenerate > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Slivers / degenerados</dt>
                          <dd className="font-mono tabular-nums">
                            -{meshStats.removedDegenerate.toLocaleString('es-CL')}
                          </dd>
                        </div>
                      )}
                      {meshStats.removedDecimated > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Reducción espacial LOD</dt>
                          <dd className="font-mono tabular-nums">
                            -{meshStats.removedDecimated.toLocaleString('es-CL')}
                          </dd>
                        </div>
                      )}
                      {(meshStats.culledOccludedMeshes > 0 || meshStats.culledMicroMeshes > 0) && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Piezas ocultas / micro</dt>
                          <dd className="font-mono tabular-nums">
                            {meshStats.culledOccludedMeshes + meshStats.culledMicroMeshes} omitidas
                          </dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Back-Face Culling GPU</dt>
                        <dd className="font-mono tabular-nums">
                          {meshStats.backfaceCulledMeshes > 0
                            ? `${meshStats.backfaceCulledMeshes} malla(s)`
                            : 'Desactivado'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

                {/* Transparent Engineering Notice on RVT/NWF vs APS SVF2 */}
                <div className="p-2.5 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-600 leading-relaxed space-y-1.5">
                  <p className="font-semibold text-slate-800">Motor de Decodificación BIM</p>
                  <p>{activeDoc.metadata.technicalNotice}</p>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
