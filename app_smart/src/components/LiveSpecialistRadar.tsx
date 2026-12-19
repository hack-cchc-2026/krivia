import { useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  History,
  Info,
  Loader2,
  Radio,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  AlertTriangle,
} from 'lucide-react';
import { getSpecialtyPalette } from '../engine/colors';
import type {
  LiveRadarAgentState,
  LiveRadarState,
  LiveWsConnectionState,
  TraceEvent,
} from '../types/smartcota';

interface LiveSpecialistRadarProps {
  radarState: LiveRadarState;
  wsState: LiveWsConnectionState;
  isRunning: boolean;
  traces: TraceEvent[];
  onReplayRunEvents: (runId: string) => Promise<void>;
}

function getWsLabel(wsState: LiveWsConnectionState): { label: string; colorClass: string; active: boolean } {
  switch (wsState) {
    case 'CONNECTED':
      return { label: 'WS EN VIVO', colorClass: 'text-emerald-400', active: true };
    case 'CONNECTING':
      return { label: 'CONECTANDO WS...', colorClass: 'text-sky-400', active: true };
    case 'RECONNECTING':
      return { label: 'RECONECTANDO WS...', colorClass: 'text-amber-400', active: true };
    case 'EMULATED':
      return { label: 'WS LOCAL (EMULADO)', colorClass: 'text-sky-300', active: true };
    default:
      return { label: 'WS DESCONECTADO', colorClass: 'text-slate-400', active: false };
  }
}

function renderPhaseBadge(agent: LiveRadarAgentState) {
  if (agent.phase === 'THINKING') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/40 font-mono text-[10.5px] font-semibold animate-pulse whitespace-nowrap">
        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
        <span>Analizando...</span>
      </span>
    );
  }
  if (agent.phase === 'MCP_CALL') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40 font-mono text-[10.5px] font-semibold whitespace-nowrap">
        <Search className="w-3 h-3 shrink-0" />
        <span>Investigando en MCP</span>
      </span>
    );
  }
  if (agent.phase === 'MCP_RESULT') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-indigo-500/25 text-indigo-200 border border-indigo-400/40 font-mono text-[10.5px] font-semibold whitespace-nowrap">
        <BookOpenCheck className="w-3 h-3 shrink-0" />
        <span>Normativa recuperada</span>
      </span>
    );
  }
  if (agent.phase === 'VERDICT') {
    const v = agent.verdict_status ?? 'CONDITIONAL';
    if (v === 'OK') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 font-mono text-[10.5px] font-bold whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>OK</span>
        </span>
      );
    }
    if (v === 'CONDITIONAL') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40 font-mono text-[10.5px] font-bold whitespace-nowrap">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>CONDITIONAL</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/25 text-red-200 border border-red-400/40 font-mono text-[10.5px] font-bold whitespace-nowrap">
        <ShieldAlert className="w-3 h-3 shrink-0" />
        <span>CONFLICT</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-mono text-[10.5px] whitespace-nowrap">
      <span>Convocado</span>
    </span>
  );
}

export function LiveSpecialistRadar({
  radarState,
  wsState,
  isRunning,
  traces,
  onReplayRunEvents,
}: LiveSpecialistRadarProps) {
  const [expandedCapCode, setExpandedCapCode] = useState<string | null>(null);
  const [showRawConsole, setShowRawConsole] = useState(false);
  const [replaying, setReplaying] = useState(false);

  const wsInfo = getWsLabel(wsState);

  const handleReplay = async () => {
    if (!radarState.run_id || replaying) return;
    setReplaying(true);
    try {
      await onReplayRunEvents(radarState.run_id);
    } finally {
      setReplaying(false);
    }
  };

  return (
    <div
      data-testid="live-specialist-radar"
      className="bg-[#0F172A] text-slate-100 border border-slate-800 rounded overflow-hidden"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Radio
            className={`w-4 h-4 shrink-0 ${
              isRunning ? 'text-sky-400 animate-pulse' : 'text-sky-400'
            }`}
          />
          <h2 className="text-xs font-semibold text-white truncate">
            Radar de Especialistas en Vivo
          </h2>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span className={`inline-flex items-center gap-1.5 font-semibold ${wsInfo.colorClass}`}>
            {wsInfo.active && (
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isRunning ? 'bg-sky-400 animate-ping' : 'bg-emerald-400'
                }`}
              />
            )}
            <span>{wsInfo.label}</span>
          </span>
          {radarState.run_id && (
            <button
              type="button"
              onClick={handleReplay}
              disabled={replaying || isRunning}
              title={`Reconstruir línea de tiempo vía GET /runs/${radarState.run_id}/events`}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap"
            >
              <History className="w-3 h-3" />
              <span>{replaying ? 'Replay...' : 'Replay'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Run metadata bar */}
      {radarState.run_id && (
        <div className="px-3.5 py-1.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 text-[10.5px] font-mono text-slate-400 tabular-nums">
          <span className="truncate">
            run_id: <strong className="text-slate-200">{radarState.run_id}</strong>
            {radarState.replayed ? ' · Reconstruido (GET /events)' : ''}
          </span>
          <span className="shrink-0">
            {radarState.agents.length} agentes · {radarState.events.length} ev.
          </span>
        </div>
      )}

      {/* Specialist Cards */}
      <div className="p-3 space-y-2 max-h-[370px] overflow-y-auto console-scroll">
        {radarState.agents.length === 0 ? (
          <div className="py-4 px-2 text-center space-y-1.5">
            <p className="text-xs text-slate-300 font-medium">
              {isRunning
                ? 'Convocando mesa distribuida vía WebSocket...'
                : 'Radar listo para recibir eventos WebSocket en tiempo real.'}
            </p>
            <p className="text-[11px] text-slate-400 leading-snug">
              Presione <strong>Ejecutar Coordinación Agéntica</strong> para ver qué contenedor Docker está analizando, qué ruta MCP consulta y su dictamen en vivo.
            </p>
          </div>
        ) : (
          radarState.agents.map((agent) => {
            const pal = getSpecialtyPalette(agent.code);
            const showCap = expandedCapCode === agent.code;
            return (
              <div
                key={agent.code}
                data-testid={`radar-agent-card-${agent.code}`}
                className="p-2.5 rounded bg-slate-900/90 border border-slate-800 space-y-2 transition-colors"
              >
                {/* Top row: identity + execution mode + traffic-light state */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="font-mono text-xs font-bold"
                        style={{ color: pal.hex }}
                      >
                        {agent.code}
                      </span>
                      <span className="text-xs font-semibold text-white truncate">
                        {agent.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedCapCode(showCap ? null : agent.code)}
                        title={agent.capabilities_summary}
                        aria-label={`Ver capacidades de ${agent.code}`}
                        className="p-0.5 text-slate-400 hover:text-sky-300 rounded focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      <span
                        className={
                          agent.mode === 'DOCKER REMOTE'
                            ? 'text-sky-300 font-semibold'
                            : 'text-slate-400 font-semibold'
                        }
                      >
                        {agent.mode}
                      </span>
                      {agent.duration_ms !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-300">{agent.duration_ms} ms</span>
                        </>
                      )}
                      {agent.rag_calls > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{agent.rag_calls} MCP</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0">{renderPhaseBadge(agent)}</div>
                </div>

                {/* Expandable capabilities_summary tooltip/drawer */}
                {showCap && (
                  <div className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700/80 text-[11px] text-slate-300 leading-snug">
                    {agent.capabilities_summary}
                  </div>
                )}

                {/* Live MCP taxonomy_path chip + exact RAG question */}
                {agent.taxonomy_path && (
                  <div className="px-2 py-1.5 rounded bg-slate-950/90 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="text-amber-300 truncate" title={agent.taxonomy_path}>
                        MCP: {agent.taxonomy_path}
                      </span>
                      {agent.retrieved_doc_title && (
                        <span className="text-indigo-300 font-semibold shrink-0 truncate max-w-[140px]">
                          {agent.retrieved_doc_title}
                        </span>
                      )}
                    </div>
                    {agent.rag_question && (
                      <p className="text-[10.5px] text-slate-300 leading-snug italic">
                        “{agent.rag_question}”
                      </p>
                    )}
                  </div>
                )}

                {/* Final verdict summary once agent.verdict arrives */}
                {agent.phase === 'VERDICT' && agent.verdict_summary && (
                  <p className="text-[11px] text-slate-200 leading-snug">
                    {agent.verdict_summary}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Pinned Orchestrator Validator Card (always visible once synthesizing / PR ready) */}
      {radarState.orchestrator_status !== 'IDLE' && (
        <div className="px-3 py-2.5 border-t border-slate-800 bg-slate-900/70">
          <div
            data-testid="radar-orchestrator-card"
            className={`p-2.5 rounded border space-y-1 transition-colors ${
              radarState.orchestrator_status === 'READY'
                ? 'bg-emerald-950/40 border-emerald-500/40'
                : 'bg-sky-950/50 border-sky-500/50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                {radarState.orchestrator_status === 'READY' ? (
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Cpu className="w-3.5 h-3.5 text-sky-400 animate-pulse shrink-0" />
                )}
                <span>Orquestador Validador</span>
              </div>
              <span
                className={`font-mono text-[10px] font-bold ${
                  radarState.orchestrator_status === 'READY'
                    ? 'text-emerald-300'
                    : 'text-sky-300 animate-pulse'
                }`}
              >
                {radarState.orchestrator_status === 'READY' ? 'PR LISTO' : 'SINTETIZANDO...'}
              </span>
            </div>
            {radarState.orchestrator_message && (
              <p className="text-[11px] text-slate-300 leading-snug">
                {radarState.orchestrator_message}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Raw WS / Trace Event Stream */}
      <div className="border-t border-slate-800">
        <button
          type="button"
          onClick={() => setShowRawConsole((v) => !v)}
          aria-expanded={showRawConsole}
          className="w-full px-3.5 py-2 flex items-center justify-between text-[11px] font-mono text-slate-400 hover:text-slate-200 hover:bg-slate-900/70 transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <Terminal className="w-3 h-3 text-sky-400" />
            <span>Trazas WebSocket / Stream ({traces.length})</span>
          </span>
          {showRawConsole ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {showRawConsole && (
          <div className="px-3 pb-2.5 max-h-36 overflow-y-auto console-scroll font-mono text-[10.5px] space-y-1 bg-slate-950/70">
            {traces.length === 0 ? (
              <div className="py-1 text-slate-500">Sin trazas recibidas aún.</div>
            ) : (
              traces.map((tr) => (
                <div key={tr.id} className="leading-snug flex gap-2">
                  <span className="text-slate-500 shrink-0 tabular-nums">{tr.timestamp}</span>
                  <span className="text-sky-400 shrink-0">[{tr.thread ?? tr.stage}]</span>
                  <span className="text-slate-200">{tr.message}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
