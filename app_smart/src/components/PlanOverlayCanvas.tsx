import { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  ImagePlus,
  Layers,
  Lock,
  Maximize2,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CLASH_CRIMSON,
  getSpecialtyPalette,
  GHOST_FILL,
  GHOST_STROKE,
  PROPOSAL_AMBER,
} from '../engine/colors';
import type {
  ChangeProposalRequest,
  DeterministicReport,
  ProjectElement,
  ProjectState,
  RankedOption,
} from '../types/smartcota';

interface PlanOverlayCanvasProps {
  projectState: ProjectState;
  proposal: ChangeProposalRequest;
  report: DeterministicReport;
  selectedElementId: string;
  ghostOption: RankedOption | null;
  onSelectElement: (elementId: string) => void;
  onUpdateProposalDelta: (patch: Partial<ChangeProposalRequest>) => void;
}

const WORLD_ORIGIN_X = 10.1;
const WORLD_ORIGIN_Y = 3.1;
const BASE_PX_PER_M = 115; // 1 m = 115 SVG units

const toSvgX = (m: number) => (m - WORLD_ORIGIN_X) * BASE_PX_PER_M;
const toSvgY = (m: number) => (m - WORLD_ORIGIN_Y) * BASE_PX_PER_M;
const toSvgLen = (m: number) => m * BASE_PX_PER_M;

export function PlanOverlayCanvas({
  projectState,
  proposal,
  report,
  selectedElementId,
  ghostOption,
  onSelectElement,
  onUpdateProposalDelta,
}: PlanOverlayCanvasProps) {
  // Layer toggles
  const [showUnderlay, setShowUnderlay] = useState(true);
  const [showBaseline, setShowBaseline] = useState(true);
  const [showProposal, setShowProposal] = useState(true);
  const [showConflict, setShowConflict] = useState(true);
  const [showOfficialSvg, setShowOfficialSvg] = useState(false);

  // Underlay image + calibration
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploadedImageName, setUploadedImageName] = useState<string>('');
  const [showCalibration, setShowCalibration] = useState(false);
  const [underlayOpacity, setUnderlayOpacity] = useState(85);
  const [underlayScale, setUnderlayScale] = useState(115); // px per meter
  const [underlayOffsetX, setUnderlayOffsetX] = useState(0);
  const [underlayOffsetY, setUnderlayOffsetY] = useState(0);
  const [underlayRotation, setUnderlayRotation] = useState(0);
  const [blueprintFilter, setBlueprintFilter] = useState(false);
  const [calibrationLocked, setCalibrationLocked] = useState(false);

  // Before/After curtain comparator
  const [compareMode, setCompareMode] = useState(false);
  const [curtainPct, setCurtainPct] = useState(50);

  // Vertical Z Cut collapsed state
  const [zCutOpen, setZCutOpen] = useState(true);

  // Viewport zoom / pan
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isDraggingProposal, setIsDraggingProposal] = useState(false);
  const [cursorMeters, setCursorMeters] = useState<{ x: number; y: number } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const dragStartRef = useRef<{ clientX: number; clientY: number; dx0: number; dy0: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const targetElement = useMemo(
    () => projectState.elements.find((e) => e.id === proposal.element_id) ?? projectState.elements[1],
    [projectState.elements, proposal.element_id]
  );

  const physicalElements = useMemo(
    () => projectState.elements.filter((e) => e.kind !== 'room' && e.kind !== 'wall'),
    [projectState.elements]
  );

  const handleUploadUnderlay = (file: File | undefined) => {
    if (!file) return;
    if (uploadedImageUrl) URL.revokeObjectURL(uploadedImageUrl);
    const url = URL.createObjectURL(file);
    setUploadedImageUrl(url);
    setUploadedImageName(file.name);
    setShowUnderlay(true);
    setShowCalibration(true);
  };

  const handleFitView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.6, Math.min(2.8, Math.round(z * factor * 100) / 100)));
  };

  const handlePointerDownCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isDraggingProposal) return;
    setIsPanning(true);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    // Update meter coordinates readout
    if (svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const viewX = ((e.clientX - rect.left) / rect.width) * 660;
      const viewY = ((e.clientY - rect.top) / rect.height) * 560;
      const worldSvgX = (viewX - 330 - pan.x) / zoom + 330;
      const worldSvgY = (viewY - 280 - pan.y) / zoom + 280;
      const mx = Math.round((worldSvgX / BASE_PX_PER_M + WORLD_ORIGIN_X) * 100) / 100;
      const my = Math.round((worldSvgY / BASE_PX_PER_M + WORLD_ORIGIN_Y) * 100) / 100;
      setCursorMeters({ x: mx, y: my });
    }

    if (isDraggingProposal && dragStartRef.current && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const pxPerUnit = (rect.width / 660) * zoom;
      const dxSvg = (e.clientX - dragStartRef.current.clientX) / pxPerUnit;
      const dySvg = (e.clientY - dragStartRef.current.clientY) / pxPerUnit;
      const nextDx = Math.round((dragStartRef.current.dx0 + dxSvg / BASE_PX_PER_M) * 20) / 20;
      const nextDy = Math.round((dragStartRef.current.dy0 + dySvg / BASE_PX_PER_M) * 20) / 20;
      onUpdateProposalDelta({
        delta_x_m: Math.max(-1.5, Math.min(1.5, nextDx)),
        delta_y_m: Math.max(-1.5, Math.min(1.5, nextDy)),
      });
      return;
    }

    if (isPanning && panStartRef.current) {
      setPan({
        x: panStartRef.current.panX + (e.clientX - panStartRef.current.clientX),
        y: panStartRef.current.panY + (e.clientY - panStartRef.current.clientY),
      });
    }
  };

  const handlePointerUpCanvas = () => {
    setIsPanning(false);
    setIsDraggingProposal(false);
    panStartRef.current = null;
    dragStartRef.current = null;
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([report.conflict_svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart_${projectState.scenario_id}_${projectState.revision}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Zoomed Vertical Z section coordinates (viewBox 660 x 215):
  // Plenum zone [2.25m .. 3.30m] spans y=162 down to y=22 (133 px per meter) for razor-sharp label spacing,
  // with an architectural break symbol down to NPT 0.00m at y=194.
  const zToY = (z: number) => {
    if (z <= 0.1) return 194;
    const clamped = Math.max(2.2, Math.min(3.32, z));
    return Math.round((22 + (3.3 - clamped) * 134) * 10) / 10;
  };
  const slabY = zToY(projectState.slab_top_z_m);
  const ogucY = zToY(projectState.oguc_clear_height_min_m);
  const hvacTopY = zToY(2.9);
  const hvacBotY = zToY(2.6);
  const resultingClearZ = report.plenum.resulting_clear_height_m;
  const resultingY = zToY(resultingClearZ);
  const ghostClearZ = ghostOption
    ? Math.round((2.6 + ghostOption.recommended_delta_z_m) * 100) / 100
    : null;

  const renderElementRect = (el: ProjectElement) => {
    const pal = getSpecialtyPalette(el.specialty);
    const rx = toSvgX(el.bbox_2d.x);
    const ry = toSvgY(el.bbox_2d.y);
    const rw = toSvgLen(el.bbox_2d.w);
    const rh = toSvgLen(el.bbox_2d.h);
    const isSelected = el.id === selectedElementId;
    const isTarget = el.id === proposal.element_id;

    return (
      <g
        key={el.id}
        onClick={(ev) => {
          ev.stopPropagation();
          onSelectElement(el.id);
        }}
        className="cursor-pointer"
        role="button"
        tabIndex={0}
        aria-label={`Elemento ${el.id} (${pal.label})`}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            onSelectElement(el.id);
          }
        }}
      >
        <rect
          x={rx}
          y={ry}
          width={rw}
          height={rh}
          fill={el.critical_shear_zone ? 'url(#criticalShearHatch)' : pal.softBg}
          stroke={pal.hex}
          strokeWidth={isSelected || isTarget ? 2.5 : 1.75}
        />
        {el.critical_shear_zone && (
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={Math.min(rh, toSvgLen(1.3))}
            fill="rgba(220, 38, 38, 0.14)"
            stroke="none"
          />
        )}
        <text
          x={rx + 5}
          y={ry + 14}
          fontFamily="JetBrains Mono, monospace"
          fontSize="10"
          fontWeight="600"
          fill={blueprintFilter ? '#F8FAFC' : pal.hex}
        >
          {el.id}
        </text>
        <text
          x={rx + 5}
          y={ry + 26}
          fontFamily="JetBrains Mono, monospace"
          fontSize="8.5"
          fill={blueprintFilter ? '#CBD5E1' : '#475569'}
        >
          {el.critical_shear_zone
            ? `CORTE · ${el.current_load_kn}/${el.max_load_kn}kN`
            : `Z+${el.elevation_z_m.toFixed(2)}m`}
        </text>
      </g>
    );
  };

  // Overlay Proposal & Clash group (used directly or inside Before/After clipPath)
  const renderRevBOverlay = () => {
    const px = toSvgX(targetElement.bbox_2d.x + proposal.delta_x_m);
    const py = toSvgY(targetElement.bbox_2d.y + proposal.delta_y_m);
    const pw = toSvgLen(targetElement.bbox_2d.w);
    const ph = toSvgLen(targetElement.bbox_2d.h);
    const c1x = toSvgX(targetElement.bbox_2d.x + targetElement.bbox_2d.w / 2);
    const c1y = toSvgY(targetElement.bbox_2d.y + targetElement.bbox_2d.h / 2);
    const c2x = px + pw / 2;
    const c2y = py + ph / 2;
    const moved2d = Math.abs(proposal.delta_x_m) > 0.001 || Math.abs(proposal.delta_y_m) > 0.001;

    const deltaTag = [
      proposal.delta_x_m !== 0 ? `ΔX ${proposal.delta_x_m > 0 ? '+' : ''}${Math.round(proposal.delta_x_m * 100)} cm` : '',
      proposal.delta_y_m !== 0 ? `ΔY ${proposal.delta_y_m > 0 ? '+' : ''}${Math.round(proposal.delta_y_m * 100)} cm` : '',
      proposal.delta_z_m !== 0 ? `ΔZ ${proposal.delta_z_m > 0 ? '+' : ''}${Math.round(proposal.delta_z_m * 100)} cm` : '',
      proposal.delta_load_kn !== 0 ? `${proposal.delta_load_kn > 0 ? '+' : ''}${proposal.delta_load_kn} kN` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <g>
        {/* Capa 2: Propuesta Delta (Rev-B) */}
        {showProposal && (
          <g
            onPointerDown={(ev) => {
              ev.stopPropagation();
              setIsDraggingProposal(true);
              dragStartRef.current = {
                clientX: ev.clientX,
                clientY: ev.clientY,
                dx0: proposal.delta_x_m,
                dy0: proposal.delta_y_m,
              };
            }}
            className="cursor-grab active:cursor-grabbing"
          >
            <rect
              x={px}
              y={py}
              width={pw}
              height={ph}
              fill="rgba(217, 119, 6, 0.16)"
              stroke={PROPOSAL_AMBER}
              strokeWidth="2.2"
              strokeDasharray="6 4"
            />
            {moved2d && (
              <line
                x1={c1x}
                y1={c1y}
                x2={c2x}
                y2={c2y}
                stroke={PROPOSAL_AMBER}
                strokeWidth="2"
                markerEnd="url(#amberArrow)"
              />
            )}
            {deltaTag && (
              <g transform={`translate(${Math.max(12, px - 42)}, ${py - 22})`}>
                <rect width={Math.max(88, deltaTag.length * 6.5 + 14)} height="17" rx="2" fill="#92400E" />
                <text
                  x="6"
                  y="12"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="9.5"
                  fontWeight="600"
                  fill="#FEF3C7"
                >
                  {deltaTag}
                </text>
              </g>
            )}
          </g>
        )}

        {/* Capa 3: Mapa de Conflicto Shapely */}
        {showConflict &&
          report.clashes
            .filter((c) => c.overlaps && c.overlap_bbox)
            .map((c) => {
              const b = c.overlap_bbox!;
              const cx = toSvgX(b.x);
              const cy = toSvgY(b.y);
              const cw = toSvgLen(b.w);
              const ch = toSvgLen(b.h);
              const label = `CHOQUE ${c.overlap_x_cm}×${c.overlap_y_cm} cm${c.violates_critical_shear ? ' (CORTE)' : ''}`;
              return (
                <g key={`${c.target_element_id}-${c.colliding_element_id}`}>
                  <rect
                    x={cx}
                    y={cy}
                    width={cw}
                    height={ch}
                    fill="url(#clashRedHatch)"
                    stroke={CLASH_CRIMSON}
                    strokeWidth="2.5"
                  />
                  <g transform={`translate(${cx - 6}, ${cy + ch + 6})`}>
                    <rect width={label.length * 6.3 + 14} height="19" rx="2" fill={CLASH_CRIMSON} />
                    <text
                      x="7"
                      y="13"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="9.5"
                      fontWeight="600"
                      fill="#FFFFFF"
                    >
                      {label}
                    </text>
                  </g>
                </g>
              );
            })}

        {/* Capa 4: Preview Fantasma (What-If de Opciones PR) */}
        {ghostOption && (
          <g>
            {(() => {
              const gx = toSvgX(targetElement.bbox_2d.x + ghostOption.recommended_delta_x_m);
              const gy = toSvgY(targetElement.bbox_2d.y + ghostOption.recommended_delta_y_m);
              const gcx = gx + pw / 2;
              const gcy = gy + ph / 2;
              return (
                <>
                  <rect
                    x={gx}
                    y={gy}
                    width={pw}
                    height={ph}
                    fill={GHOST_FILL}
                    stroke={GHOST_STROKE}
                    strokeWidth="2.4"
                  />
                  <line
                    x1={c1x}
                    y1={c1y}
                    x2={gcx}
                    y2={gcy}
                    stroke={GHOST_STROKE}
                    strokeWidth="2"
                    strokeDasharray="4 3"
                    markerEnd="url(#emeraldArrow)"
                  />
                  <g transform={`translate(${gx}, ${gy - 22})`}>
                    <rect width="166" height="18" rx="2" fill="#065F46" />
                    <text
                      x="6"
                      y="12.5"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="9.5"
                      fontWeight="600"
                      fill="#ECFDF5"
                    >
                      PREVIEW {ghostOption.option_id} (LIBRE)
                    </text>
                  </g>
                </>
              );
            })()}
          </g>
        )}
      </g>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded flex flex-col overflow-hidden">
      {/* Top Viewer Toolbar */}
      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        {/* Layer Toggle Buttons */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] font-semibold text-slate-500 mr-1 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5" /> Capas:
          </span>
          {(
            [
              { label: '0 Plano', active: showUnderlay, toggle: () => setShowUnderlay((v) => !v) },
              { label: '1 Rev-A', active: showBaseline, toggle: () => setShowBaseline((v) => !v) },
              { label: '2 Rev-B', active: showProposal, toggle: () => setShowProposal((v) => !v) },
              { label: '3 Choque', active: showConflict, toggle: () => setShowConflict((v) => !v) },
            ] as const
          ).map((l) => (
            <button
              key={l.label}
              type="button"
              onClick={l.toggle}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono rounded border transition-colors whitespace-nowrap ${
                l.active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {l.active ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>{l.label}</span>
            </button>
          ))}
        </div>

        {/* Utility Controls */}
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => handleUploadUnderlay(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            title="Cargar imagen de plano base (PNG/JPG/WEBP)"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Plano Base</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCalibration((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded whitespace-nowrap ${
              showCalibration
                ? 'bg-sky-50 border-sky-400 text-sky-800'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Calibrar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowOfficialSvg(false);
              setCompareMode((v) => !v);
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded whitespace-nowrap ${
              compareMode
                ? 'bg-amber-50 border-amber-400 text-amber-800'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
            title="Comparador Antes (Rev-A) / Después (Rev-B)"
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5" />
            <span>Antes/Después</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOfficialSvg((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded whitespace-nowrap ${
              showOfficialSvg
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
            title="Alternar vista de SVG oficial generado por el motor"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>SVG Oficial</span>
          </button>

          <div className="flex items-center border border-slate-300 rounded bg-white overflow-hidden ml-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100))}
              aria-label="Alejar plano"
              className="p-1 text-slate-600 hover:bg-slate-100"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitView}
              aria-label="Ajustar plano a pantalla"
              title="Ajustar a pantalla"
              className="px-1.5 py-1 text-[10px] font-mono text-slate-700 border-x border-slate-200 hover:bg-slate-100 tabular-nums"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.8, Math.round((z + 0.15) * 100) / 100))}
              aria-label="Acercar plano"
              className="p-1 text-slate-600 hover:bg-slate-100"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitView}
              aria-label="Restablecer encuadre"
              className="p-1 text-slate-600 border-l border-slate-200 hover:bg-slate-100"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Underlay Calibration Panel */}
      {showCalibration && (
        <div className="px-3.5 py-2.5 bg-slate-100/80 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-6 gap-3 text-[11px] items-center">
          <div>
            <label className="flex justify-between text-slate-600 font-medium mb-1">
              <span>Opacidad</span>
              <span className="font-mono tabular-nums">{underlayOpacity}%</span>
            </label>
            <input
              type="range"
              min={0}
              max={100}
              disabled={calibrationLocked}
              value={underlayOpacity}
              onChange={(e) => setUnderlayOpacity(Number(e.target.value))}
              className="w-full accent-slate-900"
            />
          </div>
          <div>
            <label className="flex justify-between text-slate-600 font-medium mb-1">
              <span>Escala</span>
              <span className="font-mono tabular-nums">{underlayScale} px/m</span>
            </label>
            <input
              type="range"
              min={70}
              max={180}
              disabled={calibrationLocked}
              value={underlayScale}
              onChange={(e) => setUnderlayScale(Number(e.target.value))}
              className="w-full accent-slate-900"
            />
          </div>
          <div>
            <label className="flex justify-between text-slate-600 font-medium mb-1">
              <span>Offset X</span>
              <span className="font-mono tabular-nums">{underlayOffsetX} px</span>
            </label>
            <input
              type="range"
              min={-150}
              max={150}
              disabled={calibrationLocked}
              value={underlayOffsetX}
              onChange={(e) => setUnderlayOffsetX(Number(e.target.value))}
              className="w-full accent-slate-900"
            />
          </div>
          <div>
            <label className="flex justify-between text-slate-600 font-medium mb-1">
              <span>Offset Y</span>
              <span className="font-mono tabular-nums">{underlayOffsetY} px</span>
            </label>
            <input
              type="range"
              min={-150}
              max={150}
              disabled={calibrationLocked}
              value={underlayOffsetY}
              onChange={(e) => setUnderlayOffsetY(Number(e.target.value))}
              className="w-full accent-slate-900"
            />
          </div>
          <div>
            <label className="flex justify-between text-slate-600 font-medium mb-1">
              <span>Rotación</span>
              <span className="font-mono tabular-nums">{underlayRotation}°</span>
            </label>
            <input
              type="range"
              min={-15}
              max={15}
              disabled={calibrationLocked}
              value={underlayRotation}
              onChange={(e) => setUnderlayRotation(Number(e.target.value))}
              className="w-full accent-slate-900"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setBlueprintFilter((v) => !v)}
              className={`px-2 py-1 rounded border text-[11px] font-medium ${
                blueprintFilter
                  ? 'bg-blue-900 text-blue-100 border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {blueprintFilter ? 'Blueprint Azul: ON' : 'Modo Blueprint'}
            </button>
            <button
              type="button"
              onClick={() => setCalibrationLocked((v) => !v)}
              className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px]"
            >
              {calibrationLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{calibrationLocked ? 'Bloqueada' : 'Bloquear'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main 2D Overlay Surface */}
      <div
        data-testid="plan-overlay-canvas"
        className={`relative w-full h-[380px] lg:h-[420px] select-none overflow-hidden ${
          blueprintFilter ? 'bg-[#0B2948]' : 'bg-[#FAFBFD]'
        }`}
      >
        {showOfficialSvg ? (
          <div className="w-full h-full flex items-center justify-center p-3 bg-white overflow-auto">
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(report.conflict_svg)}`}
              alt="Croquis oficial SVG de conflicto generado por SMART"
              className="max-w-full max-h-full border border-slate-200"
            />
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox="0 0 660 560"
            className={`w-full h-full ${isPanning ? 'cursor-grabbing' : 'cursor-crosshair'}`}
            onWheel={handleWheel}
            onPointerDown={handlePointerDownCanvas}
            onPointerMove={handlePointerMoveCanvas}
            onPointerUp={handlePointerUpCanvas}
            onPointerLeave={handlePointerUpCanvas}
          >
            <defs>
              <pattern
                id="cadGrid"
                width={BASE_PX_PER_M / 2}
                height={BASE_PX_PER_M / 2}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M ${BASE_PX_PER_M / 2} 0 L 0 0 0 ${BASE_PX_PER_M / 2}`}
                  fill="none"
                  stroke={blueprintFilter ? 'rgba(147,197,253,0.16)' : '#E2E8F0'}
                  strokeWidth="0.75"
                />
              </pattern>
              <pattern
                id="criticalShearHatch"
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="8" height="8" fill="rgba(220,38,38,0.08)" />
                <line x1="0" y1="0" x2="0" y2="8" stroke="#DC2626" strokeWidth="1.5" strokeOpacity="0.45" />
              </pattern>
              <pattern
                id="clashRedHatch"
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(-45)"
              >
                <rect width="6" height="6" fill="rgba(220,38,38,0.28)" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="#DC2626" strokeWidth="2.2" />
              </pattern>
              <marker id="amberArrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
                <path d="M0,0 L8,4 L0,8 Z" fill={PROPOSAL_AMBER} />
              </marker>
              <marker id="emeraldArrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
                <path d="M0,0 L8,4 L0,8 Z" fill={GHOST_STROKE} />
              </marker>
              <clipPath id="afterCurtainClip">
                <rect x={(curtainPct / 100) * 660} y="0" width={660} height="560" />
              </clipPath>
            </defs>

            <rect x="0" y="0" width="660" height="560" fill="url(#cadGrid)" />

            <g transform={`translate(${330 + pan.x}, ${280 + pan.y}) scale(${zoom}) translate(-330, -280)`}>
              {/* Capa 0: Plano Base (Uploaded Image OR Synthetic Architectural Plan) */}
              {showUnderlay && (
                <g
                  opacity={underlayOpacity / 100}
                  transform={`translate(${underlayOffsetX}, ${underlayOffsetY}) rotate(${underlayRotation} 330 280)`}
                >
                  {uploadedImageUrl ? (
                    <image
                      href={uploadedImageUrl}
                      x={40}
                      y={30}
                      width={580 * (underlayScale / BASE_PX_PER_M)}
                      height={500 * (underlayScale / BASE_PX_PER_M)}
                      preserveAspectRatio="xMidYMid meet"
                      style={{
                        filter: blueprintFilter ? 'invert(1) hue-rotate(195deg) saturate(2)' : 'none',
                      }}
                    />
                  ) : (
                    /* Synthetic Architectural Floorplan at exact meter coordinates */
                    <g>
                      {/* Structural Grid Axes A, B, C and 1, 2, 3 */}
                      {[
                        { label: 'A', x: 10.8 },
                        { label: 'B', x: 13.05 },
                        { label: 'C', x: 14.6 },
                      ].map((axis) => (
                        <g key={axis.label}>
                          <line
                            x1={toSvgX(axis.x)}
                            y1={24}
                            x2={toSvgX(axis.x)}
                            y2={535}
                            stroke={blueprintFilter ? '#60A5FA' : '#94A3B8'}
                            strokeWidth="0.9"
                            strokeDasharray="8 4 2 4"
                          />
                          <circle
                            cx={toSvgX(axis.x)}
                            cy={18}
                            r="11"
                            fill={blueprintFilter ? '#1E3A5F' : '#FFFFFF'}
                            stroke={blueprintFilter ? '#93C5FD' : '#475569'}
                            strokeWidth="1.2"
                          />
                          <text
                            x={toSvgX(axis.x)}
                            y={22}
                            textAnchor="middle"
                            fontFamily="JetBrains Mono, monospace"
                            fontSize="10"
                            fontWeight="600"
                            fill={blueprintFilter ? '#E0F2FE' : '#1E293B'}
                          >
                            {axis.label}
                          </text>
                        </g>
                      ))}

                      {[
                        { label: '1', y: 3.6 },
                        { label: '2', y: 5.5 },
                        { label: '3', y: 7.4 },
                      ].map((axis) => (
                        <g key={axis.label}>
                          <line
                            x1={26}
                            y1={toSvgY(axis.y)}
                            x2={635}
                            y2={toSvgY(axis.y)}
                            stroke={blueprintFilter ? '#60A5FA' : '#94A3B8'}
                            strokeWidth="0.9"
                            strokeDasharray="8 4 2 4"
                          />
                          <circle
                            cx={18}
                            cy={toSvgY(axis.y)}
                            r="11"
                            fill={blueprintFilter ? '#1E3A5F' : '#FFFFFF'}
                            stroke={blueprintFilter ? '#93C5FD' : '#475569'}
                            strokeWidth="1.2"
                          />
                          <text
                            x={18}
                            y={toSvgY(axis.y) + 3.5}
                            textAnchor="middle"
                            fontFamily="JetBrains Mono, monospace"
                            fontSize="10"
                            fontWeight="600"
                            fill={blueprintFilter ? '#E0F2FE' : '#1E293B'}
                          >
                            {axis.label}
                          </text>
                        </g>
                      ))}

                      {/* Architectural Corridor & Exterior Walls */}
                      <rect
                        x={toSvgX(10.8)}
                        y={toSvgY(3.6)}
                        width={toSvgLen(3.8)}
                        height={toSvgLen(4.5)}
                        fill={blueprintFilter ? 'rgba(30,64,175,0.12)' : 'rgba(241,245,249,0.55)'}
                        stroke={blueprintFilter ? '#93C5FD' : '#334155'}
                        strokeWidth="4.5"
                      />
                      {/* Partition Wall separating Corridor from Niche */}
                      <line
                        x1={toSvgX(10.8)}
                        y1={toSvgY(5.35)}
                        x2={toSvgX(12.85)}
                        y2={toSvgY(5.35)}
                        stroke={blueprintFilter ? '#93C5FD' : '#475569'}
                        strokeWidth="3"
                      />
                      {/* Door Swing Arc into Corridor */}
                      <path
                        d={`M ${toSvgX(10.85)} ${toSvgY(7.05)} L ${toSvgX(11.65)} ${toSvgY(7.05)} A ${toSvgLen(0.8)} ${toSvgLen(0.8)} 0 0 1 ${toSvgX(10.85)} ${toSvgY(7.85)}`}
                        fill="none"
                        stroke={blueprintFilter ? '#60A5FA' : '#64748B'}
                        strokeWidth="1.2"
                        strokeDasharray="3 2"
                      />
                      {/* Structural Columns at Axis Intersections */}
                      {[
                        [10.8, 3.6],
                        [13.05, 3.6],
                        [14.6, 3.6],
                        [10.8, 7.4],
                        [13.05, 7.4],
                        [14.6, 7.4],
                      ].map(([cx, cy], idx) => (
                        <rect
                          key={idx}
                          x={toSvgX(cx) - 9}
                          y={toSvgY(cy) - 9}
                          width="18"
                          height="18"
                          fill={blueprintFilter ? '#93C5FD' : '#1E293B'}
                        />
                      ))}

                      {/* Room Titles & Architectural Dimension Lines */}
                      <text
                        x={toSvgX(11.0)}
                        y={toSvgY(4.0)}
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="10"
                        fontWeight="600"
                        fill={blueprintFilter ? '#BAE6FD' : '#64748B'}
                      >
                        NICHO MEDIDORES / SHAFT P2
                      </text>
                      <text
                        x={toSvgX(13.32)}
                        y={toSvgY(4.65)}
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="9.5"
                        fill={blueprintFilter ? '#BAE6FD' : '#64748B'}
                      >
                        DEPTO 204
                      </text>
                      <text
                        x={toSvgX(11.05)}
                        y={toSvgY(7.92)}
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="10"
                        fontWeight="600"
                        fill={blueprintFilter ? '#BAE6FD' : '#475569'}
                      >
                        PASILLO CIRCULACIÓN P2 · NPT +3.20 m
                      </text>
                      {/* Scale Dimension 2.25 m between Axis A and B */}
                      <line
                        x1={toSvgX(10.8)}
                        y1={toSvgY(8.35)}
                        x2={toSvgX(13.05)}
                        y2={toSvgY(8.35)}
                        stroke={blueprintFilter ? '#93C5FD' : '#64748B'}
                        strokeWidth="1"
                      />
                      <text
                        x={toSvgX(11.92)}
                        y={toSvgY(8.3)}
                        textAnchor="middle"
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="9"
                        fill={blueprintFilter ? '#E0F2FE' : '#475569'}
                      >
                        2.25 m
                      </text>
                    </g>
                  )}
                </g>
              )}

              {/* Capa 1: Elementos Vigentes Rev-A */}
              {showBaseline && <g>{physicalElements.map(renderElementRect)}</g>}

              {/* Capas 2, 3, 4: Either Full or Clipped by Before/After Curtain */}
              {!compareMode && renderRevBOverlay()}
            </g>

            {/* Clipped Rev-B Overlay when Before/After Curtain is active */}
            {compareMode && (
              <g clipPath="url(#afterCurtainClip)">
                <g transform={`translate(${330 + pan.x}, ${280 + pan.y}) scale(${zoom}) translate(-330, -280)`}>
                  {renderRevBOverlay()}
                </g>
              </g>
            )}

            {/* Curtain Divider Line */}
            {compareMode && (
              <g>
                <line
                  x1={(curtainPct / 100) * 660}
                  y1="0"
                  x2={(curtainPct / 100) * 660}
                  y2="560"
                  stroke="#0F172A"
                  strokeWidth="2"
                />
                <rect x="10" y="10" width="96" height="20" rx="2" fill="#0F172A" fillOpacity="0.85" />
                <text x="18" y="24" fontFamily="JetBrains Mono, monospace" fontSize="10" fill="#F8FAFC">
                  ANTES ({projectState.revision})
                </text>
                <rect x="546" y="10" width="104" height="20" rx="2" fill="#D97706" />
                <text x="554" y="24" fontFamily="JetBrains Mono, monospace" fontSize="10" fill="#FFFFFF">
                  DESPUÉS (REV-B)
                </text>
              </g>
            )}
          </svg>
        )}

        {/* Interactive Curtain Slider when Before/After mode is enabled */}
        {compareMode && !showOfficialSvg && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-white/95 border border-slate-300 rounded px-3 py-1.5 flex items-center gap-3 shadow-sm">
            <span className="text-[11px] font-mono text-slate-600 whitespace-nowrap">Cortina Antes/Después</span>
            <input
              type="range"
              aria-label="Deslizador comparador Antes y Después"
              min={5}
              max={95}
              value={curtainPct}
              onChange={(e) => setCurtainPct(Number(e.target.value))}
              className="w-36 accent-slate-900"
            />
            <span className="text-[11px] font-mono text-slate-800 tabular-nums">{curtainPct}%</span>
          </div>
        )}

        {/* Top-right compact coordinate HUD (never covers bottom corridor labels) */}
        {!showOfficialSvg && (
          <div className="absolute top-2 right-2.5 flex items-center gap-2.5 px-2.5 py-1 rounded bg-slate-900/85 text-slate-200 text-[10px] font-mono tabular-nums pointer-events-none">
            <span>
              {cursorMeters
                ? `X ${cursorMeters.x.toFixed(2)} m · Y ${cursorMeters.y.toFixed(2)} m`
                : 'Arrastra silueta ámbar para ajustar ΔX/ΔY'}
            </span>
            {uploadedImageName && <span className="text-sky-300">Plano: {uploadedImageName}</span>}
          </div>
        )}
      </div>

      {/* Docked Vertical Elevation Cut (Z) */}
      <div className="border-t border-slate-200 bg-slate-50/70">
        <div className="px-3 py-1.5 flex items-center justify-between border-b border-slate-200/80">
          <button
            type="button"
            onClick={() => setZCutOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-slate-950"
          >
            {zCutOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>Corte Vertical (Z) — Pleno e Invasión Normativa OGUC</span>
          </button>
          <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
            <span
              className={
                report.plenum.violates_oguc_height
                  ? 'text-red-700 font-semibold'
                  : 'text-emerald-700 font-semibold'
              }
            >
              Cota Libre: {resultingClearZ.toFixed(2)} m (OGUC ≥ {projectState.oguc_clear_height_min_m.toFixed(2)} m)
            </span>
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-100"
            >
              <Download className="w-3 h-3" />
              <span>.svg</span>
            </button>
          </div>
        </div>

        {zCutOpen && (
          <div className="px-3 py-2 bg-white">
            <svg viewBox="0 0 660 212" className="w-full h-[180px]" aria-label="Corte vertical de elevación Z">
              {/* Upper Structural Slab +3.20 m */}
              <rect x="48" y={slabY - 18} width="596" height="18" fill="#334155" />
              <text x="58" y={slabY - 6} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fontWeight="600" fill="#F8FAFC">
                Losa Superior +3.20 m
              </text>

              {/* Beam VIGA_V14 drop (2.75 - 3.20 m) */}
              <rect
                x="456"
                y={slabY}
                width="176"
                height={zToY(2.75) - slabY}
                fill="rgba(220,38,38,0.14)"
                stroke="#DC2626"
                strokeWidth="1.5"
              />
              <text x="466" y={slabY + 24} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fontWeight="600" fill="#B91C1C">
                VIGA_V14 (Fondo +2.75 m)
              </text>
              <text x="466" y={slabY + 38} fontFamily="JetBrains Mono, monospace" fontSize="8.5" fill="#991B1B">
                Zona Crítica · {report.load.resulting_load_kn}/{report.load.max_load_kn} kN
              </text>

              {/* SAN sanitary band */}
              <rect
                x="56"
                y={zToY(3.12)}
                width="386"
                height={Math.max(20, zToY(3.12 - Math.max(0.17, report.plenum.vertical_drop_cm / 100)) - zToY(3.12))}
                fill="rgba(22,163,74,0.16)"
                stroke="#16A34A"
                strokeWidth="1.35"
              />
              <text x="64" y={zToY(3.12) + 14} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fontWeight="600" fill="#15803D">
                Franja SAN (Ø110 + 2% · bajada {report.plenum.vertical_drop_cm} cm)
              </text>

              {/* HVAC Plenum Band (2.60 - 2.90 m) */}
              <rect
                x="56"
                y={hvacTopY}
                width="386"
                height={hvacBotY - hvacTopY}
                fill="rgba(217,119,6,0.14)"
                stroke="#D97706"
                strokeWidth="1.35"
                strokeDasharray="4 3"
              />
              <text x="64" y={hvacTopY + 15} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fontWeight="600" fill="#B45309">
                Pleno HVAC (2.60–2.90 m)
              </text>

              {/* Red vertical invasion zone when violating OGUC or invading HVAC */}
              {report.plenum.invasion_band_z_m && (
                <g>
                  <rect
                    x="275"
                    y={zToY(report.plenum.invasion_band_z_m[1])}
                    width="167"
                    height={Math.max(
                      16,
                      zToY(report.plenum.invasion_band_z_m[0]) - zToY(report.plenum.invasion_band_z_m[1])
                    )}
                    fill="rgba(220,38,38,0.26)"
                    stroke="#DC2626"
                    strokeWidth="1.5"
                  />
                  <text
                    x="358"
                    y={
                      (zToY(report.plenum.invasion_band_z_m[1]) +
                        Math.max(
                          zToY(report.plenum.invasion_band_z_m[1]) + 16,
                          zToY(report.plenum.invasion_band_z_m[0])
                        )) /
                        2 +
                      3
                    }
                    textAnchor="middle"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="8.5"
                    fontWeight="600"
                    fill="#991B1B"
                  >
                    INVASIÓN VERTICAL
                  </text>
                </g>
              )}

              {/* Resulting Ceiling Level */}
              <line x1="48" y1={resultingY} x2="644" y2={resultingY} stroke="#0284C7" strokeWidth="2.2" />
              <text x="456" y={resultingY - 5} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fontWeight="600" fill="#0369A1">
                Cielo Propuesto: {resultingClearZ.toFixed(2)} m
              </text>

              {/* Ghost Option Ceiling Preview */}
              {ghostClearZ !== null && (
                <g>
                  <line
                    x1="48"
                    y1={zToY(ghostClearZ)}
                    x2="644"
                    y2={zToY(ghostClearZ)}
                    stroke={GHOST_STROKE}
                    strokeWidth="2"
                    strokeDasharray="6 3"
                  />
                  <text
                    x="456"
                    y={zToY(ghostClearZ) + 12}
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="9"
                    fontWeight="600"
                    fill="#047857"
                  >
                    Preview {ghostOption?.option_id}: {ghostClearZ.toFixed(2)} m
                  </text>
                </g>
              )}

              {/* OGUC 2.45 m dashed crimson regulatory threshold */}
              <line
                x1="48"
                y1={ogucY}
                x2="644"
                y2={ogucY}
                stroke="#DC2626"
                strokeWidth="1.6"
                strokeDasharray="6 4"
              />
              <text x="56" y={ogucY + 13} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fontWeight="600" fill="#DC2626">
                Límite Normativo OGUC Art. 4.1.1 — Altura Libre Mínima 2.45 m
              </text>

              {/* Architectural Break Symbol between 2.25m and NPT 0.00m */}
              <path
                d="M 48 175 L 320 175 L 326 169 L 334 181 L 340 175 L 644 175"
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="1"
              />

              {/* Floor NPT 0.00m reference */}
              <line x1="48" y1={zToY(0)} x2="644" y2={zToY(0)} stroke="#334155" strokeWidth="2" />
              <text x="56" y={zToY(0) + 13} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fill="#475569">
                NPT Piso 2 (+0.00 m) · Corte ampliado zona pleno 2.25–3.20 m
              </text>

              {/* Left Elevation Ruler */}
              {[3.2, 2.9, 2.6, 2.45, 0].map((z) => (
                <text
                  key={z}
                  x="42"
                  y={zToY(z) + 3}
                  textAnchor="end"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="8.5"
                  fill="#64748B"
                >
                  {z.toFixed(2)}
                </text>
              ))}
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
