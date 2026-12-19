import { useState } from 'react';
import { CheckCircle2, ClipboardList, Layers, Sparkles } from 'lucide-react';
import { EXTENDED_IT_BIM_ITERATIONS } from '../engine/enterpriseHub';
import type { ItBimIterationRecord } from '../types/smartcota';

const GATE_LABELS: Record<ItBimIterationRecord['gate_status'], { label: string; tone: string }> = {
  PROPUESTA: { label: 'Propuesta', tone: 'text-slate-600' },
  EN_CONSTRUCCION: { label: 'En construcción', tone: 'text-sky-700' },
  VERIFICADA_EN_DEMO: { label: 'Verificada en demo', tone: 'text-emerald-700' },
  CONGELADA: { label: 'Congelada', tone: 'text-violet-700' },
};

const GATE_ORDER: ItBimIterationRecord['gate_status'][] = [
  'PROPUESTA',
  'EN_CONSTRUCCION',
  'VERIFICADA_EN_DEMO',
  'CONGELADA',
];

export function ItBimStandardTab() {
  const [iterations, setIterations] = useState<ItBimIterationRecord[]>(() =>
    structuredClone(EXTENDED_IT_BIM_ITERATIONS)
  );

  const cycleGateStatus = (id: string) => {
    setIterations((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const nextIdx = (GATE_ORDER.indexOf(it.gate_status) + 1) % GATE_ORDER.length;
        return { ...it, gate_status: GATE_ORDER[nextIdx] };
      })
    );
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ClipboardList className="w-4 h-4 text-sky-600" />
            <span>Estándar de Iteración IT-BIM (Control de Alcance y Simplificación)</span>
          </div>
          <p className="text-xs text-slate-500">
            Cada iteración declara capa BIM objetivo, hipótesis de valor, regla &quot;1 entra / 1 sale o se pliega&quot; y evidencia verificable en demo de 30–60 s.
          </p>
        </div>
        <div className="font-mono text-xs text-slate-600 tabular-nums shrink-0">
          {iterations.filter((i) => i.gate_status === 'VERIFICADA_EN_DEMO' || i.gate_status === 'CONGELADA').length}/
          {iterations.length} iteraciones verificadas
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {iterations.map((it) => {
          const gate = GATE_LABELS[it.gate_status];
          return (
            <article
              key={it.id}
              data-testid={`itbim-card-${it.id}`}
              className="bg-white border border-slate-200 rounded p-4 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono text-slate-500">
                      <span className="font-bold text-sky-700 whitespace-nowrap shrink-0">{it.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{it.bim_layer}</span>
                      <span aria-hidden="true">·</span>
                      <span>{it.pillars.join(', ')}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-1">{it.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => cycleGateStatus(it.id)}
                    title="Cambiar estado de compuerta de iteración"
                    className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold shrink-0 px-2 py-1 border border-slate-200 rounded hover:bg-slate-50 ${gate.tone}`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{gate.label}</span>
                  </button>
                </div>

                <div className="space-y-2 text-xs text-slate-700">
                  <div>
                    <span className="font-semibold text-slate-900">Hipótesis de valor: </span>
                    {it.hypothesis}
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 mb-0.5">
                      <Layers className="w-3 h-3 text-slate-500" />
                      <span>Regla de simplificación (1 entra / 1 se pliega)</span>
                    </div>
                    <p className="text-[11.5px] text-slate-600 leading-relaxed">
                      {it.simplification_rule}
                    </p>
                  </div>
                  <div className="flex items-start gap-1.5 text-[11.5px] text-slate-600">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-800">Evidencia en demo:</strong> {it.acceptance_demo}
                    </span>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
