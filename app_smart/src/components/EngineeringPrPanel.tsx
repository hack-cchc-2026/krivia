import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Mail,
  MessageSquare,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import type { AuthContext, EngineeringPR, RankedOption } from '../types/smartcota';

interface EngineeringPrPanelProps {
  pr: EngineeringPR | null;
  auth: AuthContext;
  selectedOptionId: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
  onSelectOption: (optionId: 'OPCION_A' | 'OPCION_B' | 'OPCION_C') => void;
  onHoverOption: (opt: RankedOption | null) => void;
  onApprove: (payload: {
    selected_option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
    approver_name: string;
    approver_role: string;
    justification: string;
  }) => Promise<void>;
  onReject: (payload: {
    reviewer_name: string;
    reviewer_role: string;
    reason: string;
  }) => Promise<void>;
}

export function EngineeringPrPanel({
  pr,
  auth,
  selectedOptionId,
  onSelectOption,
  onHoverOption,
  onApprove,
  onReject,
}: EngineeringPrPanelProps) {
  const [approverName, setApproverName] = useState<string>(auth.full_name || 'Rodrigo Tobar');
  const [approverRole, setApproverRole] = useState<string>(auth.active_role || 'PROJECT_DIRECTOR');
  const [justification, setJustification] = useState(
    'Se adopta solución de menor impacto económico y cumplimiento íntegro OGUC/NCh sin intervención estructural.'
  );
  const [submitting, setSubmitting] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [showRdiModal, setShowRdiModal] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (auth.authenticated) {
      setApproverName(auth.full_name || auth.email);
      setApproverRole(auth.active_role);
    }
  }, [auth.authenticated, auth.full_name, auth.email, auth.active_role]);

  const canApprove = auth.authenticated && auth.permissions.includes('pr:approve');
  const canReject = auth.authenticated && auth.permissions.includes('pr:reject');

  if (!pr) {
    return (
      <section className="bg-white border border-slate-200 rounded p-5 text-center">
        <div className="text-sm font-semibold text-slate-800">
          Compuerta de Decisión y Cierre BCF / RFI — Sin corrida activa
        </div>
        <p className="text-xs text-slate-500 mt-1 max-w-xl mx-auto">
          Seleccione un conflicto priorizado o ejecute una orden MCP y presione{' '}
          <span className="font-semibold text-slate-700">Ejecutar Coordinación Agéntica</span> para
          evaluar alternativas pre-negociadas con ahorro MacLeamy, registrar ticket BCF en el CDE y emitir el borrador RFI.
        </p>
      </section>
    );
  }

  const isDecided = pr.status !== 'PENDING_APPROVAL';

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApproveClick = async () => {
    setGateError(null);
    if (!approverName.trim() || !justification.trim()) {
      setGateError('Indique nombre del aprobador y justificación técnica.');
      return;
    }
    setSubmitting(true);
    try {
      await onApprove({
        selected_option_id: selectedOptionId,
        approver_name: approverName.trim(),
        approver_role: approverRole.trim() || auth.active_role,
        justification: justification.trim(),
      });
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Error al aprobar PR');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectClick = async () => {
    setGateError(null);
    if (!approverName.trim() || !justification.trim()) {
      setGateError('Indique nombre del revisor y motivo de rechazo.');
      return;
    }
    setSubmitting(true);
    try {
      await onReject({
        reviewer_name: approverName.trim(),
        reviewer_role: approverRole.trim() || auth.active_role,
        reason: justification.trim(),
      });
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Error al rechazar PR');
    } finally {
      setSubmitting(false);
    }
  };

  const statusTone =
    pr.status === 'APPROVED'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : pr.status === 'REJECTED'
        ? 'text-red-700 bg-red-50 border-red-200'
        : 'text-amber-800 bg-amber-50 border-amber-200';

  return (
    <section
      aria-label="Pull Request de Ingeniería"
      className="bg-white border border-slate-200 rounded overflow-hidden"
    >
      {/* PR Header */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold text-slate-900">
            Decisión de Coordinación y Cierre BCF / RFI
          </h2>
          <span className="font-mono text-xs font-semibold text-slate-700">{pr.pr_id}</span>
          <span className={`px-2 py-0.5 text-[11px] font-mono font-semibold border rounded ${statusTone}`}>
            {pr.status}
          </span>
          <span className="text-xs text-slate-500 font-mono">
            {pr.created_at} · Elemento {pr.proposal.element_id}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadFile(pr.conflict_svg, `${pr.pr_id}_croquis.svg`, 'image/svg+xml;charset=utf-8')
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Croquis .svg</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(pr.rdi_markdown, `${pr.pr_id}_RDI.md`, 'text/markdown;charset=utf-8')
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>RDI .md</span>
          </button>
          <button
            type="button"
            onClick={() => setShowRdiModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Ver Borrador RDI</span>
          </button>
        </div>
      </div>

      {/* Ranked Options Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <th className="py-2.5 px-4 w-16">Rank</th>
              <th className="py-2.5 px-3 w-28">Opción</th>
              <th className="py-2.5 px-3">Descripción Técnica (hover para Preview Fantasma en plano)</th>
              <th className="py-2.5 px-3 w-24">Viabilidad</th>
              <th className="py-2.5 px-3 w-32">Regulatorio</th>
              <th className="py-2.5 px-3 text-right w-28">Impacto USD</th>
              <th className="py-2.5 px-3 text-right w-24">Atraso</th>
              <th className="py-2.5 px-4 text-right w-28">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs">
            {pr.synthesis.options.map((opt) => {
              const isSelected = selectedOptionId === opt.option_id;
              const isRecommended = pr.synthesis.recommended_option_id === opt.option_id;
              const regColor =
                opt.regulatory_status === 'COMPLIANT'
                  ? 'text-emerald-700'
                  : opt.regulatory_status === 'CONDITIONAL'
                    ? 'text-amber-700'
                    : 'text-red-700';

              return (
                <tr
                  key={opt.option_id}
                  onMouseEnter={() => onHoverOption(opt)}
                  onMouseLeave={() => onHoverOption(null)}
                  className={`transition-colors ${
                    isSelected ? 'bg-emerald-50/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-3 px-4 font-mono font-bold text-slate-900 tabular-nums">
                    #{opt.rank}
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    <div>{opt.option_id}</div>
                    {isRecommended && (
                      <div className="text-[10px] font-sans font-semibold text-emerald-700">
                        Recomendada
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">{opt.title}</div>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      {opt.technical_description}
                    </p>
                    <div className="mt-1 font-mono text-[10px] text-slate-500">
                      Partidas: {opt.partidas_afectadas.join(', ')} · ΔX={opt.recommended_delta_x_m}m · ΔY={opt.recommended_delta_y_m}m · ΔZ={opt.recommended_delta_z_m}m
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold text-slate-800">
                    {opt.technical_viability}
                  </td>
                  <td className={`py-3 px-3 font-mono font-semibold ${regColor}`}>
                    {opt.regulatory_status}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    US${opt.cost_usd.toLocaleString('en-US')}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                    {opt.delay_days} d
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      disabled={isDecided}
                      onClick={() => onSelectOption(opt.option_id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                        isSelected
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 disabled:opacity-50'
                      }`}
                    >
                      {isSelected ? 'Elegida' : 'Elegir'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Dispatched Notifications Strip */}
      {pr.notifications_dispatched.length > 0 && (
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px]">
          <span className="font-semibold text-slate-700">Notificaciones despachadas:</span>
          {pr.notifications_dispatched.map((n) => (
            <span key={n.id} className="inline-flex items-center gap-1.5 font-mono text-slate-600">
              {n.channel === 'EMAIL' ? (
                <Mail className="w-3.5 h-3.5 text-sky-600" />
              ) : (
                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <strong className="text-slate-900">[{n.channel}]</strong>
              <span>{n.recipient_name}</span>
              <span className="text-slate-400">({n.specialty})</span>
              <span className="text-emerald-700 font-semibold">· {n.status}</span>
            </span>
          ))}
        </div>
      )}

      {/* Human-in-the-Loop Approval Gate */}
      <div className="p-4 border-t border-slate-200 bg-white">
        {isDecided ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              {pr.status === 'APPROVED' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span className="font-semibold text-slate-900">
                {pr.status === 'APPROVED'
                  ? `PR aprobado con ${pr.selected_option_id} — plano actualizado a nueva revisión.`
                  : 'PR rechazado por revisión técnica.'}
              </span>
              <span className="text-slate-500">
                Firmado por {pr.approver_name} ({pr.approver_role}) · {pr.decided_at}
              </span>
            </div>
            {pr.decision_notes && (
              <p className="text-slate-600 italic">“{pr.decision_notes}”</p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-2">
              <label htmlFor="pr-approver" className="block text-[11px] font-medium text-slate-600 mb-1">
                Aprobador
              </label>
              <input
                id="pr-approver"
                type="text"
                value={approverName}
                onChange={(e) => setApproverName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="pr-role" className="block text-[11px] font-medium text-slate-600 mb-1">
                Rol
              </label>
              <input
                id="pr-role"
                type="text"
                value={approverRole}
                onChange={(e) => setApproverRole(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
              />
            </div>
            <div className="lg:col-span-5">
              <label htmlFor="pr-justification" className="block text-[11px] font-medium text-slate-600 mb-1">
                Justificación Human-in-the-Loop (Opción activa: <span className="font-mono font-semibold text-emerald-700">{selectedOptionId}</span>)
              </label>
              <input
                id="pr-justification"
                type="text"
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
            </div>
            <div className="lg:col-span-3 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={!canReject || submitting}
                onClick={handleRejectClick}
                title={
                  !canReject
                    ? 'Permiso RBAC requerido: pr:reject (inicie sesión con rol autorizado)'
                    : 'Rechazar este Pull Request'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-red-300 text-red-700 bg-white hover:bg-red-50 disabled:opacity-45 rounded whitespace-nowrap"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Rechazar PR</span>
              </button>
              <button
                type="button"
                disabled={!canApprove || submitting}
                onClick={handleApproveClick}
                title={
                  !canApprove
                    ? 'Permiso RBAC requerido: pr:approve (inicie sesión con rol autorizado)'
                    : `Aprobar ${selectedOptionId} y emitir nueva revisión`
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 rounded whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Aprobar Opción</span>
              </button>
            </div>
          </div>
        )}

        {(!canApprove || !canReject) && !isDecided && (
          <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>
              Su sesión actual ({auth.active_role}) no cuenta con permisos completos{' '}
              <span className="font-mono">pr:approve / pr:reject</span>. Cambie de perfil en{' '}
              <strong>Sesión JWT</strong> para firmar el PR.
            </span>
          </div>
        )}

        {gateError && (
          <p className="mt-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
            {gateError}
          </p>
        )}
      </div>

      {/* RDI Markdown Viewer Modal */}
      {showRdiModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Borrador RDI Markdown"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-4 py-3 bg-[#0F172A] text-white flex items-center justify-between">
              <span className="text-xs font-mono font-semibold">
                {pr.pr_id}_RDI.md · Resolución Técnica
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(pr.rdi_markdown);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 rounded text-slate-100"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowRdiModal(false)}
                  aria-label="Cerrar visor RDI"
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-800 whitespace-pre-wrap overflow-y-auto bg-slate-50 flex-1 leading-relaxed">
              {pr.rdi_markdown}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}
