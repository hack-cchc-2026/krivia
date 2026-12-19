import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FileWarning,
  Layers,
  Ruler,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import { computeBudgetConfidence } from '../engine/bimGovernance';
import { getSpecialtyPalette } from '../engine/colors';
import {
  computeUnifiedCanonicalSummary,
  normalizeUploadedFileToCanonical,
} from '../engine/enterpriseHub';
import type {
  BcfTicket,
  CanonicalDataLayer,
  CdeDeliverableAudit,
  SpecialtyCode,
} from '../types/smartcota';

interface FormatUnifierViewProps {
  deliverables: CdeDeliverableAudit[];
  onUpdateDeliverables: (next: CdeDeliverableAudit[]) => void;
  bcfTickets: BcfTicket[];
  onValidateDeliverable: (id: string) => void;
  onRejectDeliverable: (id: string) => void;
}

const LAYER_META: Array<{
  layer: CanonicalDataLayer;
  title: string;
  formats: string;
  target: string;
  icon: typeof Box;
}> = [
  {
    layer: '3D_FEDERATED',
    title: 'Modelo Federado 3D',
    formats: '.RVT · .IFC · .NWF · .FBX · .GLB',
    target: 'Geometría 3D + Clashes + LOD',
    icon: Box,
  },
  {
    layer: '2D_CAD',
    title: 'Planos 2D y Ejes',
    formats: '.DXF · .DWG',
    target: 'Ejes A-C / 1-3, Cotas y Recintos',
    icon: Ruler,
  },
  {
    layer: 'BUDGET_MATRIX',
    title: 'Presupuesto y Plazos',
    formats: '.XLSX · .CSV',
    target: 'Partidas USD + Curva MacLeamy',
    icon: FileSpreadsheet,
  },
  {
    layer: 'CONTRACT_REGULATORY',
    title: 'Contratos y Normativa',
    formats: '.PDF · .DOCX',
    target: 'Cláusulas BEP + OGUC / NCh / RIC',
    icon: FileText,
  },
  {
    layer: 'FIELD_EVIDENCE',
    title: 'Terreno / RDI',
    formats: '.PNG · .JPG',
    target: 'Evidencia de obra por elemento',
    icon: Camera,
  },
];

export function FormatUnifierView({
  deliverables,
  onUpdateDeliverables,
  bcfTickets,
  onValidateDeliverable,
  onRejectDeliverable,
}: FormatUnifierViewProps) {
  const [uploadDiscipline, setUploadDiscipline] = useState<SpecialtyCode>('ELEC');
  const [layerFilter, setLayerFilter] = useState<CanonicalDataLayer | 'ALL'>('ALL');
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(() => computeUnifiedCanonicalSummary(deliverables), [deliverables]);
  const confidence = useMemo(() => computeBudgetConfidence(deliverables), [deliverables]);

  const filteredDeliverables = useMemo(() => {
    if (layerFilter === 'ALL') return deliverables;
    return deliverables.filter((d) => d.canonical_layer === layerFilter);
  }, [deliverables, layerFilter]);

  const ingestFile = (filename: string, sizeBytes: number, discipline: SpecialtyCode) => {
    const normalized = normalizeUploadedFileToCanonical(filename, sizeBytes, discipline);
    const others = deliverables.filter(
      (d) => !(d.discipline === discipline && d.filename === filename)
    );
    onUpdateDeliverables([normalized, ...others]);
    setNotice(
      normalized.status === 'APROBADO'
        ? `Unificado ${filename} (${normalized.source_format}) al Punto Común CDE · LOD ${normalized.detected_lod} · ${normalized.loi_completeness_pct}% LOI.`
        : `Bloqueado ${filename} (${normalized.source_format}): alerta anti-"Ctrl+C / Ctrl+V" (LOD ${normalized.detected_lod}/${normalized.required_lod}).`
    );
  };

  const gateTone =
    confidence.gate_status === 'APROBADO'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
      : confidence.gate_status === 'CONDICIONAL'
        ? 'bg-amber-50 border-amber-200 text-amber-950'
        : 'bg-red-50 border-red-200 text-red-950';

  const gateBarColor =
    confidence.gate_status === 'APROBADO'
      ? 'bg-emerald-600'
      : confidence.gate_status === 'CONDICIONAL'
        ? 'bg-amber-500'
        : 'bg-red-600';

  return (
    <div className="space-y-4">
      {/* Header + Single Multi-Format Drop Bar */}
      <section className="bg-white border border-slate-200 rounded p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-sky-700 font-semibold">
              <Layers className="w-3.5 h-3.5" />
              <span>Punto Común CDE · Normalización Multi-Especialidad</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
              Unificador Multi-Formato (CDE)
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Cada especialidad sube su formato nativo (.rvt, .ifc, .nwf, .dxf, .xlsx, .pdf, fotos) y SMART lo normaliza al modelo canónico común con filtro anti-&quot;Ctrl+C / Ctrl+V&quot;.
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
            <select
              aria-label="Especialidad a unificar"
              value={uploadDiscipline}
              onChange={(e) => setUploadDiscipline(e.target.value as SpecialtyCode)}
              className="px-2.5 py-2 min-h-[42px] text-xs font-mono font-semibold border border-slate-300 rounded bg-white text-slate-900"
            >
              <option value="ELEC">ELEC</option>
              <option value="SAN">SAN</option>
              <option value="HVAC">HVAC</option>
              <option value="EST">EST</option>
              <option value="ARQ">ARQ</option>
              <option value="PCI">PCI</option>
              <option value="COSTO">COSTO</option>
              <option value="REG">REG</option>
            </select>

            <input
              ref={fileInputRef}
              type="file"
              accept=".rvt,.rfa,.ifc,.nwf,.nwd,.fbx,.glb,.gltf,.dxf,.dwg,.xlsx,.xls,.csv,.pdf,.docx,.png,.jpg,.jpeg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) ingestFile(f.name, f.size, uploadDiscipline);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded"
            >
              <Upload className="w-4 h-4" />
              <span>Ingestar cualquier formato</span>
            </button>

            <button
              type="button"
              data-testid="simulate-unify-rvt"
              onClick={() =>
                ingestFile(
                  `SMART_${uploadDiscipline}_P2_LOD350_R06.rvt`,
                  48200,
                  uploadDiscipline
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] text-xs font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-300 rounded"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Simular ingesta .RVT</span>
            </button>
          </div>
        </div>

        {/* Visual Unification Bridge: 5 Canonical Layers converging into 1 Common Point */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-900">
              Puente de Unificación al Modelo Canónico Común
            </span>
            <span
              data-testid="unifier-canonical-ratio"
              className="font-mono text-sky-800 font-bold tabular-nums"
            >
              {summary.approved_sources}/{summary.total_sources} fuentes unificadas ({summary.unified_pct}%)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {LAYER_META.map((meta) => {
              const Icon = meta.icon;
              const count = summary.layers[meta.layer];
              const active = layerFilter === meta.layer;
              return (
                <button
                  key={meta.layer}
                  type="button"
                  onClick={() => setLayerFilter(active ? 'ALL' : meta.layer)}
                  className={`p-3 rounded border text-left transition-colors ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50/80 hover:bg-slate-100 text-slate-900 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <Icon
                      className={`w-4 h-4 ${active ? 'text-sky-300' : 'text-sky-700'}`}
                    />
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        active ? 'text-sky-300' : 'text-slate-900'
                      }`}
                    >
                      {count} {count === 1 ? 'fuente' : 'fuentes'}
                    </span>
                  </div>
                  <div className="text-xs font-bold mt-2">{meta.title}</div>
                  <div
                    className={`font-mono text-[10px] mt-0.5 ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {meta.formats}
                  </div>
                  <div
                    className={`text-[11px] mt-1 leading-snug ${
                      active ? 'text-slate-200' : 'text-slate-600'
                    }`}
                  >
                    → {meta.target}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {notice && (
        <div
          data-testid="unifier-notice"
          className="bg-sky-50 border border-sky-200 rounded px-4 py-2.5 text-xs text-sky-950 flex items-center justify-between gap-2"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-sky-800 font-semibold hover:underline shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Budget Confidence Gate */}
      <section data-testid="cde-budget-gate" className={`border rounded p-4 space-y-2.5 ${gateTone}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            {confidence.gate_status === 'APROBADO' ? (
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="text-sm font-bold">{confidence.headline}</div>
              <div className="text-xs font-mono opacity-85 tabular-nums">
                {confidence.approved_count} aprobadas · {confidence.observed_count} observadas ·{' '}
                {confidence.rejected_count} rechazadas
              </div>
            </div>
          </div>

          <div className="font-mono text-base font-bold tabular-nums shrink-0">
            {confidence.confidence_pct}% · {confidence.gate_status}
          </div>
        </div>

        <div className="h-2 w-full bg-white/70 rounded overflow-hidden border border-black/5">
          <div
            className={`h-full transition-all duration-300 ${gateBarColor}`}
            style={{ width: `${confidence.confidence_pct}%` }}
          />
        </div>

        {confidence.blocking_reasons.length > 0 && (
          <ul className="space-y-1 text-xs pt-0.5">
            {confidence.blocking_reasons.map((r) => (
              <li key={r} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Matrix of Normalized Sources + BCF Tickets Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Fuentes Normalizadas en el Punto Común ({filteredDeliverables.length})
            </h2>
            {layerFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setLayerFilter('ALL')}
                className="text-xs font-semibold text-sky-700 hover:underline"
              >
                Ver todas las capas
              </button>
            )}
          </div>

          {filteredDeliverables.map((item) => {
            const pal = getSpecialtyPalette(item.discipline);
            const isRejected = item.status === 'RECHAZADO';
            const isObserved = item.status === 'OBSERVADO';

            return (
              <article
                key={item.id}
                data-testid={`cde-deliverable-${item.discipline}`}
                className="bg-white border border-slate-200 rounded p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold" style={{ color: pal.hex }}>
                        {item.discipline}
                      </span>
                      <span className="font-mono text-[10.5px] font-bold px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                        {item.source_format ?? 'BIM'}
                      </span>
                      <span className="text-xs font-bold text-slate-900 break-all">
                        {item.filename}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {item.subcontractor} · LOD {item.detected_lod}/{item.required_lod} · LOI{' '}
                      {item.loi_completeness_pct}% · Ctrl+C/V:{' '}
                      <span
                        className={
                          item.copy_paste_risk === 'ALTO'
                            ? 'text-red-700 font-semibold'
                            : item.copy_paste_risk === 'MEDIO'
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700 font-semibold'
                        }
                      >
                        {item.copy_paste_risk}
                      </span>
                    </div>
                  </div>

                  <div className="font-mono text-[11px] font-bold shrink-0">
                    {isRejected ? (
                      <span className="inline-flex items-center gap-1 text-red-700">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>RECHAZADO</span>
                      </span>
                    ) : isObserved ? (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <FileWarning className="w-3.5 h-3.5" />
                        <span>OBSERVADO</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>APROBADO</span>
                      </span>
                    )}
                  </div>
                </div>

                <ul className="space-y-1 text-xs text-slate-700">
                  {item.findings.map((f) => (
                    <li key={f} className="leading-relaxed">
                      — {f}
                    </li>
                  ))}
                </ul>

                {item.status !== 'APROBADO' && (
                  <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onRejectDeliverable(item.id);
                        setNotice(
                          `Notificación de rechazo enviada a ${item.subcontractor} (${item.filename}).`
                        );
                      }}
                      className="px-3 py-2 min-h-[40px] text-xs font-semibold border border-red-300 text-red-700 hover:bg-red-50 rounded"
                    >
                      Notificar rechazo CDE
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onValidateDeliverable(item.id);
                        setNotice(
                          `Entrega ${item.discipline} (${item.filename}) validada con LOD ${item.required_lod} y unificada al modelo común.`
                        );
                      }}
                      className="px-3.5 py-2 min-h-[40px] text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                    >
                      Validar y unificar ({item.discipline})
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {/* BCF Traceability Sidebar */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900">Registro BCF Unificado (CDE)</h2>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {bcfTickets.length} {bcfTickets.length === 1 ? 'ticket' : 'tickets'}
            </span>
          </div>
          <div className="p-3.5 space-y-2.5">
            {bcfTickets.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Aún no se han emitido tickets BCF en esta sesión. Firma una decisión en{' '}
                <strong>Aprobar</strong> o ejecuta una orden MCP en <strong>Mesa IA</strong> para registrar trazabilidad aquí.
              </p>
            ) : (
              bcfTickets.map((t) => (
                <div
                  key={t.id}
                  className="p-2.5 rounded border border-slate-200 bg-slate-50/70 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="font-bold text-slate-900">{t.id}</span>
                    <span
                      className={
                        t.status === 'RESOLVED'
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {t.status}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-800">{t.title}</div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {t.element_id} · {t.assigned_specialty} · US$
                    {t.savings_usd.toLocaleString('en-US')}
                  </div>
                  <div className="text-[10.5px] text-slate-500 truncate">{t.bep_clause}</div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
