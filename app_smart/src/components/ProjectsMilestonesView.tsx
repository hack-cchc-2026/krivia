import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Cpu,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { buildTenantPortfolio } from '../engine/enterpriseHub';
import type {
  ApprovalQueueItem,
  AuthContext,
  CdeDeliverableAudit,
  MainView,
  ProjectState,
} from '../types/smartcota';

interface ProjectsMilestonesViewProps {
  auth: AuthContext;
  deliverables: CdeDeliverableAudit[];
  approvals: ApprovalQueueItem[];
  onNavigate: (view: MainView) => void;
  onOpenScenario: (scenarioId: ProjectState['scenario_id']) => void;
}

export function ProjectsMilestonesView({
  auth,
  deliverables,
  approvals,
  onNavigate,
  onOpenScenario,
}: ProjectsMilestonesViewProps) {
  const { projects, milestones } = useMemo(
    () => buildTenantPortfolio(auth.active_tenant_id, deliverables, approvals),
    [auth.active_tenant_id, deliverables, approvals]
  );

  const activeTenantName =
    auth.memberships.find((m) => m.tenant_id === auth.active_tenant_id)?.tenant_name ??
    auth.active_tenant_id;

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="bg-white border border-slate-200 rounded p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-sky-700 font-semibold">
            <Building2 className="w-3.5 h-3.5" />
            <span>Cartera Multi-Tenant · {activeTenantName}</span>
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
            Proyectos y Plazos Entregables (MIDP)
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Control de fechas límite por especialidad y bloqueos activos que impiden cerrar cada hito contractual.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('approvals')}
            className="px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded"
          >
            Ir a Aprobaciones
          </button>
          <button
            type="button"
            onClick={() => onNavigate('unifier')}
            className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded"
          >
            Unificador CDE
          </button>
        </div>
      </section>

      {/* Tenant Project Portfolio */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {projects.map((project, idx) => {
          const isRisk = project.status !== 'EN_PLAZO';
          return (
            <article
              key={project.id}
              data-testid={`portfolio-project-${project.id}`}
              className={`bg-white border border-slate-200 border-t-4 ${
                isRisk ? 'border-t-amber-500' : 'border-t-emerald-600'
              } rounded p-4 sm:p-5 space-y-4`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {project.code} · {project.tenant_id}
                  </div>
                  <h2 className="text-base font-bold text-slate-900 mt-0.5">{project.name}</h2>
                </div>
                <span
                  className={`font-mono text-[11px] font-bold whitespace-nowrap ${
                    isRisk ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {project.status === 'EN_RIESGO' ? 'EN RIESGO' : 'EN PLAZO'}
                </span>
              </div>

              {/* Progress bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">{project.next_milestone}</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {project.progress_pct}% · vence en {project.due_in_days} días
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      isRisk ? 'bg-amber-500' : 'bg-emerald-600'
                    }`}
                    style={{ width: `${project.progress_pct}%` }}
                  />
                </div>
              </div>

              {/* Metrics row */}
              <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-slate-100">
                <div>
                  <div className="text-[10.5px] text-slate-500">Firmas pend.</div>
                  <div className="font-mono font-bold text-slate-900 tabular-nums">
                    {project.pending_approvals}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-slate-500">Entregas CDE</div>
                  <div className="font-mono font-bold text-slate-900 tabular-nums">
                    {project.pending_deliverables} obs.
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-slate-500">Exposición obra</div>
                  <div className="font-mono font-bold text-red-700 tabular-nums">
                    US$ {project.at_risk_usd.toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {idx === 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('approvals')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                  >
                    <span>Destrabar Hito</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenScenario(project.active_scenario_id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded"
                >
                  <Cpu className="w-3.5 h-3.5 text-sky-700" />
                  <span>Abrir Mesa 3D / IA</span>
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {/* MIDP Milestones Timeline */}
      <section className="bg-white border border-slate-200 rounded overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-sky-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Calendario de Hitos Entregables (MIDP — ISO 19650)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            Se actualiza en vivo al firmar aprobaciones y recibir archivos CDE
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {milestones.map((m) => {
            const done = m.status === 'COMPLETADO';
            const risk = m.status === 'EN_RIESGO';

            return (
              <div
                key={m.id}
                data-testid={`midp-milestone-${m.code}`}
                className="p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                      <span className="px-1.5 py-0.5 font-bold bg-slate-900 text-white rounded">
                        {m.code}
                      </span>
                      <span className="font-semibold text-slate-900 font-sans text-sm">
                        {m.title}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 tabular-nums">
                      Fecha límite: {m.due_date} · Disciplinas requeridas:{' '}
                      {m.required_disciplines.join(' · ')}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {m.progress_pct}%
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-xs font-bold ${
                        done ? 'text-emerald-700' : risk ? 'text-amber-700' : 'text-sky-700'
                      }`}
                    >
                      {done ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : risk ? (
                        <ShieldAlert className="w-4 h-4" />
                      ) : (
                        <Clock className="w-4 h-4" />
                      )}
                      <span>
                        {done
                          ? 'COMPLETADO'
                          : risk
                            ? `EN RIESGO (${m.due_in_days}d)`
                            : `EN PLAZO (${m.due_in_days}d)`}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-1.5 w-full bg-slate-100 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      done ? 'bg-emerald-600' : risk ? 'bg-amber-500' : 'bg-sky-600'
                    }`}
                    style={{ width: `${m.progress_pct}%` }}
                  />
                </div>

                {/* Blocking Items + Action */}
                {m.blocking_items.length > 0 && (
                  <div className="p-3 bg-amber-50/70 border border-amber-200 rounded flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <ul className="space-y-1 text-xs text-amber-950">
                      {m.blocking_items.map((item) => (
                        <li key={item} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      data-testid={`unblock-milestone-${m.code}`}
                      onClick={() => onNavigate(m.recommended_action)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-bold bg-amber-700 hover:bg-amber-800 text-white rounded shrink-0"
                    >
                      {m.recommended_action === 'unifier' ? (
                        <Layers className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowRight className="w-3.5 h-3.5" />
                      )}
                      <span>Destrabar ahora</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
