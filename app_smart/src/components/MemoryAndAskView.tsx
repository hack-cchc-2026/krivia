import { useEffect, useState } from 'react';
import { BookOpen, MessageSquareText, Plus, Send } from 'lucide-react';
import { getSpecialtyPalette } from '../engine/colors';
import { smartcotaService } from '../services/smartcotaService';
import type { PrecedentItem, SpecialtyCode, TelemetrySummary } from '../types/smartcota';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  references?: string[];
}

const ALL_SPECS: SpecialtyCode[] = ['ARQ', 'EST', 'SAN', 'HVAC', 'PCI', 'REG', 'COSTO'];

export function MemoryAndAskView() {
  const [precedents, setPrecedents] = useState<PrecedentItem[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetrySummary | null>(null);
  const [filterSpec, setFilterSpec] = useState<SpecialtyCode | 'ALL'>('ALL');

  // New precedent form
  const [title, setTitle] = useState('');
  const [discipline, setDiscipline] = useState<SpecialtyCode>('EST');
  const [elementType, setElementType] = useState('Viga / Shaft');
  const [ruleLearned, setRuleLearned] = useState('');
  const [normRef, setNormRef] = useState('OGUC / NCh 430');
  const [costSaved, setCostSaved] = useState(2500);

  // /ask chat
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'init-1',
      role: 'assistant',
      text: 'Consulte en lenguaje natural sobre cotas vigentes, capacidad estructural de VIGA_V14, contratos OGUC o restricciones del pleno HVAC/SAN en el proyecto activo.',
      references: ['CTR_CIELO_P2', 'CTR_EST_P3', 'CTR_SAN_PEND'],
    },
  ]);

  const loadData = async () => {
    const [p, t] = await Promise.all([
      smartcotaService.active.listPrecedents(),
      smartcotaService.active.getTelemetrySummary(),
    ]);
    setPrecedents(p);
    setTelemetry(t);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddPrecedent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !ruleLearned.trim()) return;
    await smartcotaService.active.createPrecedent({
      title: title.trim(),
      discipline,
      element_type: elementType.trim() || 'Elemento Obra',
      rule_learned: ruleLearned.trim(),
      norm_ref: normRef.trim() || 'Política Interna',
      cost_saved_usd: Number(costSaved) || 0,
      author: 'Coordinación Técnica',
    });
    setTitle('');
    setRuleLearned('');
    await loadData();
  };

  const handleAsk = async (qText?: string) => {
    const query = (qText ?? question).trim();
    if (!query || asking) return;
    setQuestion('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: query }]);
    setAsking(true);
    try {
      const res = await smartcotaService.active.askAssistant(query);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          references: res.references,
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const filtered =
    filterSpec === 'ALL' ? precedents : precedents.filter((p) => p.discipline === filterSpec);

  return (
    <div className="space-y-4">
      {/* Telemetry KPI Strip */}
      {telemetry && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Corridas Totales', value: String(telemetry.total_runs), unit: 'evaluaciones' },
            { label: 'Latencia Promedio', value: `${telemetry.avg_latency_ms} ms`, unit: 'SSE paralelo' },
            {
              label: 'Tasa Validación',
              value: `${telemetry.validation_pass_rate_pct.toFixed(1)}%`,
              unit: 'consistencia Orquestador',
            },
            {
              label: 'Consultas RAG / Corrida',
              value: telemetry.avg_rag_calls_per_run.toFixed(1),
              unit: 'EETT + OGUC/NCh',
            },
            {
              label: 'Retrabajo Evitado',
              value: `US$${telemetry.prevented_rework_usd.toLocaleString('en-US')}`,
              unit: 'ahorro acumulado',
            },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white border border-slate-200 rounded p-3.5">
              <div className="text-[11px] font-medium text-slate-500">{kpi.label}</div>
              <div className="text-lg font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {kpi.value}
              </div>
              <div className="text-[11px] text-slate-400">{kpi.unit}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Precedents Directory + Creation Form */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-slate-700" />
                <h2 className="text-xs font-bold text-slate-900">
                  Memoria Institucional — Precedentes de Obra ({filtered.length})
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setFilterSpec('ALL')}
                  className={`px-2 py-1 text-[11px] font-mono rounded ${
                    filterSpec === 'ALL'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  TODAS
                </button>
                {ALL_SPECS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setFilterSpec(sp)}
                    className={`px-2 py-1 text-[11px] font-mono rounded ${
                      filterSpec === sp
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No hay precedentes registrados para la disciplina seleccionada.
                </div>
              ) : (
                filtered.map((p) => {
                  const pal = getSpecialtyPalette(p.discipline);
                  return (
                    <article key={p.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          <span className="font-bold" style={{ color: pal.hex }}>
                            {p.discipline}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{p.element_type}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500">{p.norm_ref}</span>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-emerald-700 tabular-nums">
                          Ahorro US${p.cost_saved_usd.toLocaleString('en-US')}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900">{p.title}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{p.rule_learned}</p>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {p.id} · {p.author} · {p.created_at}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>

          {/* Register Manual Corporate Precedent */}
          <form
            onSubmit={handleAddPrecedent}
            className="bg-white border border-slate-200 rounded p-4 space-y-3"
          >
            <h3 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
              Registrar Política Corporativa / Precedente Manual
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label htmlFor="prec-title" className="block text-[11px] text-slate-600 mb-1">
                  Título del precedente
                </label>
                <input
                  id="prec-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Holgura mínima 12 cm entre rociadores PCI y vigas"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                />
              </div>
              <div>
                <label htmlFor="prec-disc" className="block text-[11px] text-slate-600 mb-1">
                  Disciplina
                </label>
                <select
                  id="prec-disc"
                  value={discipline}
                  onChange={(e) => setDiscipline(e.target.value as SpecialtyCode)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                >
                  {ALL_SPECS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                aria-label="Tipo de elemento"
                value={elementType}
                onChange={(e) => setElementType(e.target.value)}
                placeholder="Tipo de elemento"
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
              <input
                type="text"
                aria-label="Referencia normativa"
                value={normRef}
                onChange={(e) => setNormRef(e.target.value)}
                placeholder="Norma (OGUC / NCh)"
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
              />
              <input
                type="number"
                aria-label="Ahorro estimado USD"
                value={costSaved}
                onChange={(e) => setCostSaved(Number(e.target.value))}
                placeholder="Ahorro USD"
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded tabular-nums"
              />
            </div>
            <textarea
              rows={2}
              required
              aria-label="Regla técnica aprendida"
              value={ruleLearned}
              onChange={(e) => setRuleLearned(e.target.value)}
              placeholder="Describa el criterio técnico validado para futuras obras..."
              className="w-full p-2 text-xs border border-slate-300 rounded"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Guardar Precedente</span>
              </button>
            </div>
          </form>
        </div>

        {/* Technical Assistant (/ask) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded overflow-hidden flex flex-col h-[560px]">
          <div className="px-4 py-3 bg-[#0F172A] text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquareText className="w-4 h-4 text-sky-400" />
              <h2 className="text-xs font-semibold">Consultas Técnicas del Proyecto (/ask)</h2>
            </div>
            <span className="font-mono text-[10px] text-slate-400">POST /ask</span>
          </div>

          <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1.5">
            {[
              '¿Cuál es la capacidad actual de VIGA_V14?',
              '¿Qué margen libre queda en CIELO_PASILLO_P2 según OGUC?',
              '¿Qué pasa si muevo SHAFT_S2 en +X?',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => handleAsk(sample)}
                className="text-[11px] px-2 py-1 bg-white border border-slate-200 rounded text-slate-700 hover:bg-sky-50 hover:border-sky-300 text-left"
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAFBFD]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-slate-900 text-white ml-8'
                    : 'bg-white border border-slate-200 text-slate-800 mr-4'
                }`}
              >
                <p>{m.text}</p>
                {m.references && m.references.length > 0 && (
                  <div className="mt-2 pt-1.5 border-t border-slate-100 font-mono text-[10px] text-sky-700">
                    Refs: {m.references.join(' · ')}
                  </div>
                )}
              </div>
            ))}
            {asking && (
              <div className="p-3 rounded bg-white border border-slate-200 text-xs font-mono text-slate-500 mr-8">
                Consultando estado vigente del proyecto...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="p-3 border-t border-slate-200 bg-white flex gap-2"
          >
            <input
              type="text"
              aria-label="Pregunta técnica sobre el proyecto"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Pregunte sobre vigas, cotas OGUC, contratos o presupuesto..."
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Consultar</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
