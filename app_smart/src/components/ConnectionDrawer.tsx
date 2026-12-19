import { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Network,
  RotateCcw,
  Server,
  X,
  XCircle,
} from 'lucide-react';
import type { HealthStatus, LatencyMode, OperationMode, RuntimeConfig } from '../types/smartcota';

interface ConnectionDrawerProps {
  open: boolean;
  onClose: () => void;
  config: RuntimeConfig;
  health: HealthStatus | null;
  onUpdateConfig: (patch: Partial<RuntimeConfig>) => void;
  onTestHealth: () => Promise<void>;
  onResetDemo: () => void;
}

export function ConnectionDrawer({
  open,
  onClose,
  config,
  health,
  onUpdateConfig,
  onTestHealth,
  onResetDemo,
}: ConnectionDrawerProps) {
  const [testing, setTesting] = useState(false);
  const [urlDraft, setUrlDraft] = useState(config.apiBaseUrl);

  if (!open) return null;

  const handleApplyUrl = () => {
    const clean = urlDraft.trim() || 'http://127.0.0.1:8000';
    onUpdateConfig({ apiBaseUrl: clean });
  };

  const handleTest = async () => {
    handleApplyUrl();
    setTesting(true);
    try {
      await onTestHealth();
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Configuración de conexión y modo de ejecución"
    >
      <div className="w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col shadow-xl">
        <div className="px-5 py-4 bg-[#0E162B] text-white flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight">Conexión y Runtime Dual-Mode</h2>
            <p className="text-xs text-slate-300 mt-0.5">
              SMART v0.9.0 · Backend FastAPI o Emulador Local
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de conexión"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Operation Mode */}
          <section className="space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Modo de Operación
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['EMULATED', 'LIVE'] as OperationMode[]).map((mode) => {
                const selected = config.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateConfig({ mode })}
                    className={`p-3 rounded border text-left transition-colors ${
                      selected
                        ? 'border-sky-600 bg-sky-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-mono text-xs font-semibold">
                      {mode === 'EMULATED' ? 'EMULATED (Offline)' : 'LIVE (FastAPI)'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 leading-snug">
                      {mode === 'EMULATED'
                        ? 'Motor determinista + SSE paralelo local en navegador.'
                        : 'Conecta directo a FastAPI, Postgres, Neo4j y Bedrock.'}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Latency Speed (Emulated) */}
          <section className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Velocidad de Simulación SSE (Modo Emulado)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'FAST', label: 'Rápido 0.4×', sub: '~1.2 s por corrida' },
                  { id: 'REALISTIC', label: 'Realista 1.0×', sub: '~3.2 s por corrida' },
                ] as Array<{ id: LatencyMode; label: string; sub: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ latencyMode: opt.id })}
                  className={`px-3 py-2 rounded border text-left transition-colors ${
                    config.latencyMode === opt.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-medium">{opt.label}</div>
                  <div
                    className={`text-[11px] font-mono ${
                      config.latencyMode === opt.id ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {opt.sub}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Editable API Base URL */}
          <section className="space-y-2">
            <label htmlFor="api-base-url" className="block text-xs font-semibold text-slate-700">
              API Base URL (FastAPI v0.9.0 / ngrok / Cloudflare Tunnel)
            </label>
            <div className="flex gap-2">
              <input
                id="api-base-url"
                type="url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                onBlur={handleApplyUrl}
                placeholder="http://127.0.0.1:8000"
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="button"
                onClick={handleApplyUrl}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-700 whitespace-nowrap"
              >
                Guardar
              </button>
            </div>
          </section>

          {/* 1-Click Diagnostics */}
          <section className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Diagnóstico 1-Clic</span>
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-medium transition-colors"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>{testing ? 'Probando...' : 'Probar /health'}</span>
              </button>
            </div>

            {health && (
              <div className="border border-slate-200 rounded bg-slate-50 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                    {health.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600" />
                    )}
                    {health.ok ? 'Servicio Operativo' : 'Sin Respuesta'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    v{health.version} · {health.latency_ms} ms
                  </span>
                </div>

                {health.error && (
                  <p className="text-red-700 bg-red-50 border border-red-200 rounded p-2 font-mono text-[11px]">
                    {health.error}
                  </p>
                )}

                <div className="space-y-1.5 font-mono text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5" /> postgres.dialect
                    </span>
                    <span className={health.postgres.connected ? 'text-emerald-700 font-medium' : 'text-red-600'}>
                      {health.postgres.dialect}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <Network className="w-3.5 h-3.5" /> graph.connected
                    </span>
                    <span className={health.graph.connected ? 'text-emerald-700 font-medium' : 'text-red-600'}>
                      {health.graph.connected ? 'true' : 'false'} ({health.graph.engine})
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <Server className="w-3.5 h-3.5" /> llm.model_id
                    </span>
                    <span className="text-slate-800 truncate max-w-[205px]" title={health.llm.model_id}>
                      {health.llm.model_id}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">hierarchical_rag</span>
                    <span className="text-slate-800 tabular-nums">
                      {health.hierarchical_rag.enabled ? 'activo' : 'inactivo'} · {health.hierarchical_rag.indexed_docs} docs
                    </span>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Reset Demo */}
          <section className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-800">Restablecer Estado Demo</div>
              <p className="text-[11px] text-slate-500">
                Vuelve revisiones a Rev-A, limpia PRs y restaura semillas iniciales.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onResetDemo();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Demo</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
