import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileWarning,
  MessageSquare,
  Scale,
  ShieldCheck,
  TrendingDown,
  XCircle,
} from 'lucide-react';
import { getSpecialtyPalette } from '../engine/colors';
import type {
  ApprovalQueueItem,
  AuthContext,
  BcfTicket,
  CdeDeliverableAudit,
  ProjectState,
} from '../types/smartcota';

interface ApprovalInboxViewProps {
  approvals: ApprovalQueueItem[];
  deliverables: CdeDeliverableAudit[];
  bcfTickets: BcfTicket[];
  auth: AuthContext;
  onDecideApproval: (
    itemId: string,
    decision: 'APPROVED' | 'REJECTED',
    note?: string
  ) => void;
  onOpenInMesa: (scenarioId: ProjectState['scenario_id']) => void;
  onNotifyClash?: (scenarioId: ProjectState['scenario_id']) => void;
  onValidateDeliverable: (deliverableId: string) => void;
  onRejectDeliverable: (deliverableId: string) => void;
  onOpenUnifier: () => void;
  onOpenProjects: () => void;
}

type InboxTab = 'approve' | 'receive' | 'history';

export function ApprovalInboxView({
  approvals,
  deliverables,
  bcfTickets,
  auth,
  onDecideApproval,
  onOpenInMesa,
  onNotifyClash,
  onValidateDeliverable,
  onRejectDeliverable,
  onOpenUnifier,
  onOpenProjects,
}: ApprovalInboxViewProps) {
  const [tab, setTab] = useState<InboxTab>('approve');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const canApprove = auth.authenticated && auth.permissions.includes('pr:approve');
  const canReject = auth.authenticated && auth.permissions.includes('pr:reject');

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'PENDING'),
    [approvals]
  );
  const decidedApprovals = useMemo(
    () => approvals.filter((a) => a.status !== 'PENDING'),
    [approvals]
  );
  const pendingDeliverables = useMemo(
    () => deliverables.filter((d) => d.status !== 'APROBADO'),
    [deliverables]
  );

  const savingsInPlay = useMemo(
    () => pendingApprovals.reduce((acc, item) => acc + item.savings_usd, 0),
    [pendingApprovals]
  );
  const daysInPlay = useMemo(
    () => pendingApprovals.reduce((acc, item) => acc + item.days_protected, 0),
    [pendingApprovals]
  );
  const savingsLocked = useMemo(
    () =>
      approvals
        .filter((a) => a.status === 'APPROVED')
        .reduce((acc, item) => acc + item.savings_usd, 0),
    [approvals]
  );

  const handleQuickApprove = (item: ApprovalQueueItem) => {
    if (!canApprove) return;
    onDecideApproval(
      item.id,
      'APPROVED',
      `Aprobada ${item.recommended_option_id} en Bandeja Ejecutiva (${item.bep_clause}).`
    );
    setRejectingId(null);
    setFeedback(
      `Firmado ${item.id} (${item.element_id}): +US$ ${item.savings_usd.toLocaleString('en-US')} protegidos y ticket BCF registrado.`
    );
  };

  const handleConfirmReject = (item: ApprovalQueueItem) => {
    if (!canReject) return;
    onDecideApproval(
      item.id,
      'REJECTED',
      rejectNote.trim() || 'Devuelto a especialidad para recalcular respaldo técnico.'
    );
    setRejectingId(null);
    setRejectNote('');
    setFeedback(
      `Observado ${item.id} (${item.element_id}): devuelto a ${item.responsible_specialty} con trazabilidad RBAC.`
    );
  };

  const handleQuickReceive = (del: CdeDeliverableAudit) => {
    onValidateDeliverable(del.id);
    setFeedback(
      `Entrega ${del.discipline} (${del.filename}) recibida y aprobada en el Punto Común CDE (LOD ${del.required_lod}).`
    );
  };

  const handleQuickReturn = (del: CdeDeliverableAudit) => {
    onRejectDeliverable(del.id);
    setFeedback(
      `Notificación de devolución emitida a ${del.subcontractor} por ${del.filename}.`
    );
  };

  return (
    <div className="space-y-4">
      {/* Executive Value Header */}
      <section className="bg-white border border-slate-200 rounded p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#1B5EF2] font-semibold">
              Compuerta Ejecutiva · Decisión y Recepción en 10 Segundos
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0E162B] mt-0.5">
              Bandeja de Aprobación y Recepción
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-600 mt-0.5">
              Cada tarjeta cruza geometría, cláusula BEP e impacto MacLeamy para aprobar o devolver sin abrir modelos pesados.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenProjects}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#0E162B] bg-[#EEF4FF] hover:bg-[#DDE9FF] border border-[#BFD4FF] rounded-lg shrink-0"
          >
            <CalendarClock className="w-4 h-4 text-[#1B5EF2]" />
            <span>Ver Plazos MIDP</span>
          </button>
        </div>

        {/* 4-Metric Executive Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded">
            <div className="text-[11px] font-medium text-slate-500">Pendientes por firmar</div>
            <div
              data-testid="inbox-kpi-pending"
              className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums"
            >
              {pendingApprovals.length}{' '}
              <span className="text-xs font-normal text-slate-500">
                · {pendingDeliverables.length} CDE
              </span>
            </div>
          </div>

          <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded">
            <div className="text-[11px] font-medium text-emerald-900">Ahorro MacLeamy en juego</div>
            <div className="mt-1 font-mono text-lg font-bold text-emerald-800 tabular-nums">
              US$ {savingsInPlay.toLocaleString('en-US')}
            </div>
            <div className="text-[11px] text-emerald-700 font-mono tabular-nums">
              {daysInPlay} días en riesgo · US$ {savingsLocked.toLocaleString('en-US')} asegurados
            </div>
          </div>

          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded">
            <div className="text-[11px] font-medium text-amber-900">Próximo vencimiento MIDP</div>
            <div className="mt-1 font-mono text-lg font-bold text-amber-900 tabular-nums">
              {pendingApprovals.length === 0 && pendingDeliverables.length === 0
                ? 'M3 CERRADO'
                : 'M3 · 2 días'}
            </div>
            <div className="text-[11px] text-amber-800">Cierre pre-presupuesto</div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded">
            <div className="text-[11px] font-medium text-slate-500">Firma RBAC activa</div>
            <div className="mt-1 font-mono text-sm font-bold text-slate-900 truncate">
              {auth.active_role}
            </div>
            <div className="text-[11px] text-slate-600 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{canApprove ? 'Aprobación habilitada' : 'Solo lectura'}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Segmented Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Filtros de bandeja ejecutiva"
          className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto bg-white border border-slate-200 rounded p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'approve'}
            data-testid="inbox-tab-approve"
            onClick={() => setTab('approve')}
            className={`px-3 py-2 min-h-[40px] text-xs font-semibold rounded transition-colors tabular-nums ${
              tab === 'approve'
                ? 'bg-[#0E162B] text-white'
                : 'text-slate-600 hover:text-[#0E162B] hover:bg-[#F5F8FC]'
            }`}
          >
            Por Aprobar ({pendingApprovals.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'receive'}
            data-testid="inbox-tab-receive"
            onClick={() => setTab('receive')}
            className={`px-3 py-2 min-h-[40px] text-xs font-semibold rounded transition-colors tabular-nums ${
              tab === 'receive'
                ? 'bg-[#0E162B] text-white'
                : 'text-slate-600 hover:text-[#0E162B] hover:bg-[#F5F8FC]'
            }`}
          >
            Por Recibir ({pendingDeliverables.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            data-testid="inbox-tab-history"
            onClick={() => setTab('history')}
            className={`px-3 py-2 min-h-[40px] text-xs font-semibold rounded transition-colors tabular-nums ${
              tab === 'history'
                ? 'bg-[#0E162B] text-white'
                : 'text-slate-600 hover:text-[#0E162B] hover:bg-[#F5F8FC]'
            }`}
          >
            Historial ({decidedApprovals.length})
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-slate-500 tabular-nums">
          <span>Tickets BCF emitidos: {bcfTickets.length}</span>
        </div>
      </div>

      {feedback && (
        <div
          data-testid="inbox-feedback"
          className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-950 rounded text-xs flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-medium">{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-800 font-semibold hover:underline shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* TAB 1: POR APROBAR (DECISIONES PRE-NEGOCIADAS) */}
      {tab === 'approve' && (
        <div className="space-y-3">
          {pendingApprovals.length === 0 ? (
            <div className="bg-white border border-emerald-200 rounded p-6 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <h2 className="text-sm font-bold text-slate-900">
                Todas las decisiones críticas del hito M3 están firmadas
              </h2>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Revisa la pestaña &quot;Por Recibir&quot; para cerrar entregas CDE pendientes o consulta el historial auditable.
              </p>
            </div>
          ) : (
            pendingApprovals.map((item) => {
              const pal = getSpecialtyPalette(item.responsible_specialty);
              const isRejecting = rejectingId === item.id;

              return (
                <article
                  key={item.id}
                  data-testid={`approval-card-${item.id}`}
                  className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 space-y-3.5 shadow-xs"
                >
                  {/* Top Meta Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono">
                      <span className="font-bold text-slate-900">{item.id}</span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-bold" style={{ color: pal.hex }}>
                        {item.responsible_specialty}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-800 font-semibold tabular-nums">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {item.milestone_code} · Vence en {item.due_in_days} días
                        </span>
                      </span>
                    </div>

                    <span
                      className={`font-mono text-[11px] font-bold ${
                        item.scope_status === 'RIESGO_ADICIONAL'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {item.scope_status === 'RIESGO_ADICIONAL'
                        ? `Riesgo Adicional US$ ${item.change_order_risk_usd.toLocaleString('en-US')}`
                        : 'Dentro de Alcance Cotizado'}
                    </span>
                  </div>

                  {/* Conflict Headline */}
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                      {item.title}
                    </h2>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {item.project_name} · Responsable: <strong className="text-slate-700">{item.responsible_party}</strong>
                    </div>
                  </div>

                  {/* Papelito Manda + MacLeamy 2-column grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                    {/* Contractual clause */}
                    <div className="lg:col-span-5 p-3 bg-slate-50 border border-slate-200/80 rounded space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        <Scale className="w-3.5 h-3.5 text-slate-700" />
                        <span>Papelito Manda (BEP)</span>
                      </div>
                      <p className="text-xs text-slate-800 font-medium leading-relaxed">
                        {item.bep_clause}
                      </p>
                    </div>

                    {/* MacLeamy financial comparison */}
                    <div className="lg:col-span-7 p-3 bg-emerald-50/50 border border-emerald-200/80 rounded grid grid-cols-3 gap-2 items-center">
                      <div>
                        <div className="text-[10.5px] text-slate-600">Hoy en diseño</div>
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          US$ {item.design_cost_usd.toLocaleString('en-US')}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10.5px] text-slate-600">Si pasa a obra</div>
                        <div className="font-mono text-sm font-bold text-red-700 tabular-nums">
                          US$ {item.field_cost_usd.toLocaleString('en-US')}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10.5px] text-emerald-800 font-semibold flex items-center gap-1">
                          <TrendingDown className="w-3 h-3" />
                          <span>Proteges hoy</span>
                        </div>
                        <div className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                          +US$ {item.savings_usd.toLocaleString('en-US')}
                        </div>
                        <div className="font-mono text-[10.5px] text-emerald-800 tabular-nums">
                          {item.days_protected} días ruta crítica
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pre-negotiated AI Recommendation */}
                  <div className="p-3 bg-[#EEF4FF]/70 border border-[#BFD4FF] rounded-lg space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="font-bold text-[#0E162B]">
                        RECOMENDACIÓN PRE-NEGOCIADA ({item.recommended_option_id})
                      </span>
                      <span className="text-[#1B5EF2] font-semibold">{item.agents_consensus}</span>
                    </div>
                    <p className="text-xs text-slate-800 leading-relaxed">
                      {item.recommended_summary}
                    </p>
                  </div>

                  {/* Inline Rejection Input (no modal, thumb-friendly) */}
                  {isRejecting && (
                    <div className="p-3 bg-red-50/60 border border-red-200 rounded space-y-2">
                      <label
                        htmlFor={`reject-note-${item.id}`}
                        className="block text-xs font-semibold text-red-900"
                      >
                        Motivo de devolución u observación (se registra en bitácora RBAC):
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id={`reject-note-${item.id}`}
                          type="text"
                          value={rejectNote}
                          onChange={(e) => setRejectNote(e.target.value)}
                          placeholder="Ej. Solicitar memoria de cálculo y refuerzo antes de aprobar."
                          className="flex-1 px-3 py-2 min-h-[42px] text-xs bg-white border border-red-300 rounded text-slate-900"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleConfirmReject(item)}
                            className="flex-1 sm:flex-none px-4 py-2 min-h-[42px] text-xs font-semibold bg-red-700 hover:bg-red-800 text-white rounded"
                          >
                            Confirmar devolución
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingId(null);
                              setRejectNote('');
                            }}
                            className="px-3 py-2 min-h-[42px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Thumb-Friendly 1-Tap Action Bar */}
                  <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-col sm:flex-row gap-2 flex-1">
                      <button
                        type="button"
                        data-testid={`approve-btn-${item.id}`}
                        disabled={!canApprove}
                        onClick={() => handleQuickApprove(item)}
                        title={
                          canApprove
                            ? 'Firmar aprobación RBAC y emitir BCF'
                            : 'Tu rol RBAC no tiene permiso pr:approve'
                        }
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-bold bg-[#1B5EF2] hover:bg-[#154BD1] disabled:bg-slate-300 disabled:text-slate-500 text-white rounded-lg transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Aprobar {item.recommended_option_id} (1 toque)</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`reject-btn-${item.id}`}
                        disabled={!canReject}
                        onClick={() => {
                          setRejectingId(isRejecting ? null : item.id);
                          setRejectNote('');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-300 disabled:opacity-50 rounded-lg transition-colors"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Observar / Rechazar</span>
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      {onNotifyClash && (
                        <button
                          type="button"
                          data-testid={`notify-clash-btn-${item.id}`}
                          onClick={() => onNotifyClash(item.scenario_id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-[#0E162B] bg-[#E6F9FC] hover:bg-[#D2F4FA] border border-[#08B6CE]/50 rounded-lg transition-colors"
                        >
                          <MessageSquare className="w-4 h-4 text-[#08B6CE]" />
                          <span>Notificar Choque</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`open-mesa-btn-${item.id}`}
                        onClick={() => onOpenInMesa(item.scenario_id)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-[#0E162B] bg-[#F5F8FC] hover:bg-[#EEF4FF] border border-slate-200 rounded-lg transition-colors"
                      >
                        <span>Abrir en Mesa 3D / IA</span>
                        <ArrowUpRight className="w-4 h-4 text-[#1B5EF2]" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: POR RECIBIR (ENTREGAS CDE DE SUBCONTRATISTAS) */}
      {tab === 'receive' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-slate-900">
                Recepción Rápida de Entregas CDE (Compuerta Anti-&quot;Ctrl+C / Ctrl+V&quot;)
              </h2>
              <p className="text-[11.5px] text-slate-500">
                Valida o devuelve entregas multi-formato antes de liberar cubicación y presupuestos del hito M3.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenUnifier}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded shrink-0"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>Subir / Unificar Archivo</span>
            </button>
          </div>

          {pendingDeliverables.length === 0 ? (
            <div className="bg-white border border-emerald-200 rounded p-6 text-center space-y-1.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <div className="text-sm font-bold text-slate-900">
                100% de las entregas CDE están recibidas y aprobadas
              </div>
              <p className="text-xs text-slate-500">
                Todas las especialidades cumplen LOD 350 y están unificadas al modelo común.
              </p>
            </div>
          ) : (
            pendingDeliverables.map((del) => {
              const pal = getSpecialtyPalette(del.discipline);
              return (
                <article
                  key={del.id}
                  data-testid={`receive-card-${del.discipline}`}
                  className="bg-white border border-slate-200 border-l-4 border-l-red-500 rounded p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold" style={{ color: pal.hex }}>
                          {del.discipline}
                        </span>
                        <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                          {del.source_format ?? 'BIM'}
                        </span>
                        <span className="font-bold text-slate-900">{del.filename}</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {del.subcontractor} · LOD {del.detected_lod}/{del.required_lod} · LOI{' '}
                        {del.loi_completeness_pct}%
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-red-700">
                      {del.status === 'RECHAZADO' ? (
                        <AlertTriangle className="w-4 h-4" />
                      ) : (
                        <FileWarning className="w-4 h-4 text-amber-600" />
                      )}
                      <span>{del.status}</span>
                    </span>
                  </div>

                  <ul className="space-y-1 text-xs text-slate-700">
                    {del.findings.map((f) => (
                      <li key={f}>— {f}</li>
                    ))}
                  </ul>

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <button
                      type="button"
                      data-testid={`receive-validate-${del.discipline}`}
                      onClick={() => handleQuickReceive(del)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Recibir y Aprobar en CDE ({del.discipline})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickReturn(del)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-red-700 border border-red-300 hover:bg-red-50 rounded"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Devolver por faltante LOD/LOI</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: HISTORIAL FIRMADO Y TRAZABILIDAD */}
      {tab === 'history' && (
        <div className="space-y-3">
          {decidedApprovals.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded p-6 text-center text-xs text-slate-500">
              Aún no has firmado ni observado decisiones en esta sesión.
            </div>
          ) : (
            decidedApprovals.map((item) => (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="font-bold text-slate-900">{item.id}</span>
                    <span
                      className={`font-bold ${
                        item.status === 'APPROVED' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {item.status === 'APPROVED' ? 'APROBADO' : 'OBSERVADO'}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600">{item.decided_at}</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                  <div className="text-xs text-slate-600">
                    Firmado por <strong>{item.decided_by}</strong> — {item.decision_note}
                  </div>
                </div>
                <div className="font-mono text-xs font-bold text-emerald-700 tabular-nums shrink-0">
                  +US$ {item.savings_usd.toLocaleString('en-US')}
                </div>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}
