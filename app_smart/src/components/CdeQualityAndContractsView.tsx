import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  FileWarning,
  Network,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  auditUploadedDeliverable,
  computeBudgetConfidence,
} from '../engine/bimGovernance';
import { getSpecialtyPalette } from '../engine/colors';
import type {
  BcfTicket,
  CdeDeliverableAudit,
  ElementDependencyView,
  InterfaceContract,
  ProjectElement,
  SpecialtyCode,
} from '../types/smartcota';
import { ContractsEditor } from './ContractsEditor';
import { MemoryAndAskView } from './MemoryAndAskView';
import { SemanticGraphView } from './SemanticGraphView';

interface CdeQualityAndContractsViewProps {
  deliverables: CdeDeliverableAudit[];
  onUpdateDeliverables: (next: CdeDeliverableAudit[]) => void;
  bcfTickets: BcfTicket[];
  elements: ProjectElement[];
  selectedElementId: string;
  dependencies: ElementDependencyView | null;
  contracts: InterfaceContract[];
  violatedContractIds: string[];
  canWriteContracts: boolean;
  onSelectElement: (id: string) => void;
  onCreateContract: (contract: InterfaceContract) => Promise<void>;
  onUpdateContract: (contractId: string, patch: Partial<InterfaceContract>) => Promise<void>;
}

type CdeSubTab = 'auditor' | 'contracts' | 'memory';

export function CdeQualityAndContractsView({
  deliverables,
  onUpdateDeliverables,
  bcfTickets,
  elements,
  selectedElementId,
  dependencies,
  contracts,
  violatedContractIds,
  canWriteContracts,
  onSelectElement,
  onCreateContract,
  onUpdateContract,
}: CdeQualityAndContractsViewProps) {
  const [subTab, setSubTab] = useState<CdeSubTab>('auditor');
  const [uploadDiscipline, setUploadDiscipline] = useState<SpecialtyCode>('SAN');
  const [auditNotice, setAuditNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const confidence = useMemo(() => computeBudgetConfidence(deliverables), [deliverables]);

  const handleValidateCorrected = (id: string) => {
    const next = deliverables.map((d) =>
      d.id === id
        ? {
            ...d,
            detected_lod: d.required_lod,
            loi_completeness_pct: 96,
            copy_paste_risk: 'BAJO' as const,
            status: 'APROBADO' as const,
            uploaded_at: new Date().toISOString().replace('T', ' ').slice(0, 16),
            findings: [
              `Re-entrega validada contra MIDP (LOD ${d.required_lod} · 96% LOI) sin parámetros reciclados.`,
              'Habilitada para federación 3D y cubicación de presupuesto.',
            ],
          }
        : d
    );
    onUpdateDeliverables(next);
    const updatedItem = next.find((d) => d.id === id);
    if (updatedItem) {
      setAuditNotice(
        `Entrega ${updatedItem.discipline} (${updatedItem.filename}) validada con LOD ${updatedItem.required_lod} y 96% LOI.`
      );
    }
  };

  const handleRejectInCde = (id: string) => {
    const item = deliverables.find((d) => d.id === id);
    if (!item) return;
    setAuditNotice(
      `Rechazo formal emitido en CDE a ${item.subcontractor} por incumplimiento MIDP (${item.filename}). Bloqueo presupuestario mantenido.`
    );
  };

  const handleUploadDeliverable = (file: File) => {
    const audited = auditUploadedDeliverable(file.name, file.size, uploadDiscipline);
    const filtered = deliverables.filter((d) => d.discipline !== uploadDiscipline);
    onUpdateDeliverables([audited, ...filtered]);
    setAuditNotice(
      audited.status === 'APROBADO'
        ? `Archivo ${file.name} (${uploadDiscipline}) aprobado en CDE: LOD ${audited.detected_lod} · ${audited.loi_completeness_pct}% LOI.`
        : `Archivo ${file.name} (${uploadDiscipline}) rechazado por compuerta anti-"Ctrl+C / Ctrl+V" (LOD ${audited.detected_lod}/${audited.required_lod}).`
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
      {/* Header + Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">
            CDE, Calidad de Información y Contratos (ISO 19650)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Compuerta anti-&quot;Ctrl+C / Ctrl+V&quot; (LOD/LOI según MIDP), reglas BEP/EIR y precedentes institucionales.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start md:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('auditor')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              subTab === 'auditor'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Auditor CDE (LOD/LOI)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('contracts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              subTab === 'contracts'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            <span>Contratos BEP y Grafo</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('memory')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              subTab === 'memory'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Memoria y Precedentes</span>
          </button>
        </div>
      </div>

      {subTab === 'auditor' && (
        <div className="space-y-4">
          {auditNotice && (
            <div className="bg-sky-50 border border-sky-200 rounded px-4 py-2.5 text-xs text-sky-950 flex items-center justify-between gap-2">
              <span>{auditNotice}</span>
              <button
                type="button"
                onClick={() => setAuditNotice(null)}
                className="text-sky-700 hover:text-sky-900 font-semibold"
              >
                Ocultar
              </button>
            </div>
          )}

          {/* Budget Confidence Semaphore Banner */}
          <section
            data-testid="cde-budget-gate"
            className={`border rounded p-4 space-y-3 ${gateTone}`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                {confidence.gate_status === 'APROBADO' ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-sm font-bold">{confidence.headline}</div>
                  <div className="text-xs opacity-85 mt-0.5 font-mono tabular-nums">
                    {confidence.approved_count} aprobadas · {confidence.observed_count} observadas ·{' '}
                    {confidence.rejected_count} rechazadas · Hito MIDP: M3 Pre-Presupuesto
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <div className="text-[10.5px] uppercase tracking-wide opacity-75 font-semibold">
                    Compuerta Cliente
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums">
                    {confidence.confidence_pct}% · {confidence.gate_status}
                  </div>
                </div>
              </div>
            </div>

            <div className="h-2 w-full bg-white/70 rounded overflow-hidden border border-black/5">
              <div
                className={`h-full transition-all duration-300 ${gateBarColor}`}
                style={{ width: `${confidence.confidence_pct}%` }}
              />
            </div>

            {confidence.blocking_reasons.length > 0 && (
              <ul className="space-y-1 text-xs pt-1">
                {confidence.blocking_reasons.map((reason) => (
                  <li key={reason} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Upload new delivery to audit + BCF log */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Deliverables Audit Cards */}
            <div className="lg:col-span-8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded px-4 py-3">
                <div>
                  <h2 className="text-xs font-bold text-slate-900">
                    Entregas de Subcontratistas en el CDE (Auditoría LOD / LOI)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Valida cada modelo antes de habilitar cubicación presupuestaria o federación definitiva.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Especialidad de la entrega CDE"
                    value={uploadDiscipline}
                    onChange={(e) => setUploadDiscipline(e.target.value as SpecialtyCode)}
                    className="px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white text-slate-800"
                  >
                    <option value="SAN">SAN</option>
                    <option value="HVAC">HVAC</option>
                    <option value="EST">EST</option>
                    <option value="ARQ">ARQ</option>
                    <option value="ELEC">ELEC</option>
                  </select>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".ifc,.rvt,.nwf,.dxf,.pdf,.xlsx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadDeliverable(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Auditar Archivo CDE</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {deliverables.map((item) => {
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
                            <span className="text-xs font-bold text-slate-900">{item.filename}</span>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-xs text-slate-500">{item.subcontractor}</span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                            LOD {item.detected_lod}/{item.required_lod} · LOI {item.loi_completeness_pct}% · Riesgo Ctrl+C/Ctrl+V:{' '}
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

                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold">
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
                        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleRejectInCde(item.id)}
                            className="px-2.5 py-1.5 text-xs font-medium border border-red-300 text-red-700 hover:bg-red-50 rounded"
                          >
                            Notificar rechazo CDE
                          </button>
                          <button
                            type="button"
                            onClick={() => handleValidateCorrected(item.id)}
                            className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                          >
                            Validar entrega corregida ({item.discipline})
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>

            {/* Right: BCF Tickets closed/open in CDE */}
            <aside className="lg:col-span-4 bg-white border border-slate-200 rounded overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-xs font-bold text-slate-900">
                  Registro de Incidencias BCF (CDE)
                </h2>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {bcfTickets.length} {bcfTickets.length === 1 ? 'ticket' : 'tickets'}
                </span>
              </div>
              <div className="p-3.5 space-y-2.5">
                {bcfTickets.length === 0 ? (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Aún no se han emitido tickets BCF en esta sesión. Apruebe una solución en la{' '}
                    <strong>Mesa de Decisión BIM</strong> o ejecute una orden MCP para registrar trazabilidad BCF aquí.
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
                      <div className="text-[11px] text-slate-500 font-mono">
                        {t.element_id} · {t.assigned_specialty} · Ahorro US${t.savings_usd.toLocaleString('en-US')}
                      </div>
                      <div className="text-[10.5px] text-slate-500 truncate">{t.bep_clause}</div>
                    </div>
                  ))
                )}
              </div>
            </aside>
          </div>
        </div>
      )}

      {subTab === 'contracts' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="xl:col-span-6">
            <ContractsEditor
              contracts={contracts}
              violatedContractIds={violatedContractIds}
              canWrite={canWriteContracts}
              onCreateContract={onCreateContract}
              onUpdateContract={onUpdateContract}
            />
          </div>
          <div className="xl:col-span-6">
            <SemanticGraphView
              elements={elements}
              selectedElementId={selectedElementId}
              dependencies={dependencies}
              onSelectElement={onSelectElement}
              expanded
            />
          </div>
        </div>
      )}

      {subTab === 'memory' && <MemoryAndAskView />}
    </div>
  );
}
