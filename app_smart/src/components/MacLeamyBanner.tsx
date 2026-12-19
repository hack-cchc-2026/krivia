import { ArrowRight, ShieldCheck, TrendingDown } from 'lucide-react';
import type { MacLeamyImpact } from '../types/smartcota';

interface MacLeamyBannerProps {
  impact: MacLeamyImpact;
  bcfCount: number;
}

export function MacLeamyBanner({ impact, bcfCount }: MacLeamyBannerProps) {
  const hasConflict = impact.field_cost_usd > 0;

  return (
    <section
      aria-label="Impacto financiero Curva de MacLeamy"
      data-testid="macleamy-banner"
      className="bg-white border border-slate-200 rounded px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
    >
      {/* Left: Title + inline miniature MacLeamy curve SVG */}
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="hidden sm:block shrink-0" aria-hidden="true">
          <svg width="86" height="44" viewBox="0 0 86 44" fill="none">
            <rect x="0.5" y="0.5" width="85" height="43" rx="3" fill="#F8FAFC" stroke="#E2E8F0" />
            {/* Cost of change curve (rising sharply in construction) */}
            <path
              d="M 6 36 C 24 35, 42 32, 56 22 C 66 14, 74 7, 80 5"
              stroke="#DC2626"
              strokeWidth="1.75"
              fill="none"
            />
            {/* Ability to influence cost (falling) */}
            <path
              d="M 6 8 C 22 10, 38 18, 56 28 C 66 33, 74 36, 80 37"
              stroke="#0284C7"
              strokeWidth="1.5"
              strokeDasharray="2.5 2"
              fill="none"
            />
            {/* Current design gate dot */}
            <circle cx="24" cy="34.5" r="3" fill="#059669" />
            {/* Field cliff dot */}
            <circle cx="72" cy="10" r="2.75" fill="#DC2626" />
          </svg>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <TrendingDown className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Curva de MacLeamy — Decisión Financiera del Mandante</span>
          </div>
          <p className="text-[11.5px] text-slate-500 mt-0.5 truncate">
            {impact.stage_label}
            {bcfCount > 0 && ` · ${bcfCount} incidencia${bcfCount === 1 ? '' : 's'} BCF registrada${bcfCount === 1 ? '' : 's'} en CDE`}
          </p>
        </div>
      </div>

      {/* Right: 3 Executive Financial KPIs (clean typographic dividers, tabular-nums, zero pills) */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t xl:border-t-0 border-slate-100 pt-2.5 xl:pt-0">
        <div>
          <div className="text-[10.5px] font-medium text-slate-500">Resolver hoy en diseño</div>
          <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
            US$ {impact.design_cost_usd.toLocaleString('en-US')}
            <span className="text-[11px] font-normal text-slate-500 ml-1.5">
              · {impact.design_days} {impact.design_days === 1 ? 'día' : 'días'}
            </span>
          </div>
        </div>

        <ArrowRight className="w-3.5 h-3.5 text-slate-300 hidden sm:block shrink-0" aria-hidden="true" />

        <div>
          <div className="text-[10.5px] font-medium text-slate-500">Si pasa sin resolver a obra</div>
          <div className="font-mono text-sm font-bold text-red-700 tabular-nums">
            US$ {impact.field_cost_usd.toLocaleString('en-US')}
            <span className="text-[11px] font-normal text-red-600/80 ml-1.5">
              · {impact.field_days} días
            </span>
          </div>
        </div>

        <div className="pl-0 sm:pl-4 sm:border-l border-slate-200">
          <div className="text-[10.5px] font-medium text-emerald-700 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" />
            <span>Margen protegido hoy</span>
          </div>
          <div className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
            {hasConflict ? (
              <>
                +US$ {impact.net_savings_usd.toLocaleString('en-US')}
                <span className="text-[11px] font-normal text-emerald-700/80 ml-1.5">
                  · {impact.days_protected} días · {impact.cost_multiplier}× menos costo
                </span>
              </>
            ) : (
              <span>US$ 0 en riesgo</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
