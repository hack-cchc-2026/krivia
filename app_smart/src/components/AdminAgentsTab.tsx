import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Container,
  Link2,
  Plus,
  RefreshCw,
  Server,
  WifiOff,
} from 'lucide-react';
import { getSpecialtyPalette } from '../engine/colors';
import { validateAgentHttpUrl } from '../engine/liveRadar';
import { smartcotaService } from '../services/smartcotaService';
import type { DistributedAgent } from '../types/smartcota';

interface AdminAgentsTabProps {
  onNotify: (message: string) => void;
  onAgentsMutated?: () => Promise<void> | void;
}

export function AdminAgentsTab({ onNotify, onAgentsMutated }: AdminAgentsTabProps) {
  const [agents, setAgents] = useState<DistributedAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [syncingCode, setSyncingCode] = useState<string | null>(null);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Attach New Specialty form (POST /admin/agents)
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [serviceUrl, setServiceUrl] = useState('http://agent-gas:8016');
  const [mcpUrl, setMcpUrl] = useState('http://mcp-rag:8100/gas');
  const [ragScopesRaw, setRagScopesRaw] = useState('cl/sec/ds-66/gas, eett/gas/shafts');
  const [triggersRaw, setTriggersRaw] = useState('gas, ventilacion, shaft, ducto');

  const loadAgents = async () => {
    setLoading(true);
    try {
      const list = await smartcotaService.active.listAgents();
      setAgents(list);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo cargar el registro de agentes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgents();
  }, []);

  const handleAttachSpecialty = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode || !name.trim()) {
      setFormError('Ingrese un código y nombre válidos para la nueva especialidad.');
      return;
    }
    if (!validateAgentHttpUrl(serviceUrl) || !validateAgentHttpUrl(mcpUrl)) {
      setFormError('service_url y mcp_url deben ser URLs válidas con esquema http:// o https://.');
      return;
    }

    const ragScopes = ragScopesRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const triggers = triggersRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      const created = await smartcotaService.active.createAgent({
        code: cleanCode,
        name: name.trim(),
        service_url: serviceUrl.trim(),
        mcp_url: mcpUrl.trim(),
        rag_scopes: ragScopes,
        triggers,
      });
      setCode('');
      setName('');
      onNotify(
        `Especialidad ${created.code} (${created.name}) adjuntada. Core consultó GET ${created.service_url}/agent/card y la activó en mesa.`
      );
      await loadAgents();
      await onAgentsMutated?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error al adjuntar especialidad.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncCard = async (agentCode: string) => {
    setSyncingCode(agentCode);
    setFormError(null);
    try {
      const updated = await smartcotaService.active.syncAgentCard(agentCode);
      setAgents((prev) => prev.map((a) => (a.code === updated.code ? updated : a)));
      onNotify(`Agent Card de ${updated.code} sincronizada desde ${updated.service_url}/agent/card.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : `Error sincronizando Agent Card de ${agentCode}.`);
    } finally {
      setSyncingCode(null);
    }
  };

  const handleHealthCheckMesh = async () => {
    setCheckingHealth(true);
    setFormError(null);
    try {
      const updatedList = await smartcotaService.active.healthCheckAgents();
      setAgents(updatedList);
      const healthyCount = updatedList.filter((a) => a.health_status === 'HEALTHY').length;
      onNotify(
        `Verificación paralela de malla completada: ${healthyCount}/${updatedList.length} contenedores saludables (HEALTHY).`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error ejecutando health-check de la malla.');
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleToggleEnabled = async (agent: DistributedAgent) => {
    setTogglingCode(agent.code);
    setFormError(null);
    try {
      const updated = await smartcotaService.active.patchAgent(agent.code, {
        enabled: !agent.enabled,
      });
      setAgents((prev) => prev.map((a) => (a.code === updated.code ? updated : a)));
      onNotify(
        `Especialidad ${updated.code} ${updated.enabled ? 'habilitada en la mesa' : 'pausada en mesa (contenedor sigue activo)'}.`
      );
      await onAgentsMutated?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : `Error actualizando estado de ${agent.code}.`);
    } finally {
      setTogglingCode(null);
    }
  };

  const healthyCount = agents.filter((a) => a.health_status === 'HEALTHY').length;
  const dockerCount = agents.filter((a) => a.mode === 'DOCKER REMOTE').length;
  const activeCount = agents.filter((a) => a.enabled).length;

  return (
    <div className="space-y-4" data-testid="admin-agents-tab">
      {/* Mesh Status Bar + Health-Check Action */}
      <div className="bg-white border border-slate-200 rounded p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Container className="w-4 h-4 text-sky-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Agentes Especialistas (Docker + MCP)
            </h2>
          </div>
          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span>{agents.length} registrados</span>
            <span aria-hidden="true">·</span>
            <span>{activeCount} habilitados en mesa</span>
            <span aria-hidden="true">·</span>
            <span>{dockerCount} DOCKER REMOTE</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 font-semibold">{healthyCount} HEALTHY</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleHealthCheckMesh}
          disabled={checkingHealth}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded transition-colors whitespace-nowrap"
        >
          <Activity className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-pulse' : ''}`} />
          <span>{checkingHealth ? 'Sondeando contenedores...' : 'Verificar Salud de la Malla'}</span>
        </button>
      </div>

      {formError && (
        <div
          role="alert"
          className="px-4 py-2.5 text-xs bg-red-50 border border-red-200 text-red-900 rounded flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN: Form "Adjuntar Nueva Especialidad" (POST /admin/agents) */}
        <form
          onSubmit={handleAttachSpecialty}
          className="lg:col-span-4 bg-white border border-slate-200 rounded p-4 space-y-3"
        >
          <div className="pb-2 border-b border-slate-100">
            <h3 className="text-xs font-bold text-slate-900">Adjuntar Nueva Especialidad</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              POST /admin/agents · El Core consulta automáticamente GET {'{service_url}'}/agent/card.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-1">
              <label htmlFor="agent-code" className="block text-[11px] font-medium text-slate-600 mb-1">
                Código
              </label>
              <input
                id="agent-code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="GAS"
                className="w-full px-2.5 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="agent-name" className="block text-[11px] font-medium text-slate-600 mb-1">
                Nombre Especialidad
              </label>
              <input
                id="agent-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Gas y Combustibles SEC"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="agent-service-url" className="block text-[11px] font-medium text-slate-600 mb-1">
              service_url (Contenedor Agente)
            </label>
            <input
              id="agent-service-url"
              type="url"
              required
              value={serviceUrl}
              onChange={(e) => setServiceUrl(e.target.value)}
              placeholder="http://agent-gas:8016"
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label htmlFor="agent-mcp-url" className="block text-[11px] font-medium text-slate-600 mb-1">
              mcp_url (Servidor MCP RAG)
            </label>
            <input
              id="agent-mcp-url"
              type="url"
              required
              value={mcpUrl}
              onChange={(e) => setMcpUrl(e.target.value)}
              placeholder="http://mcp-rag:8100/gas"
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label htmlFor="agent-rag-scopes" className="block text-[11px] font-medium text-slate-600 mb-1">
              Dominios / Subdominios RAG (separados por coma)
            </label>
            <input
              id="agent-rag-scopes"
              type="text"
              value={ragScopesRaw}
              onChange={(e) => setRagScopesRaw(e.target.value)}
              placeholder="cl/sec/ds-66/gas, eett/gas/shafts"
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label htmlFor="agent-triggers" className="block text-[11px] font-medium text-slate-600 mb-1">
              Triggers de Convocatoria (separados por coma)
            </label>
            <input
              id="agent-triggers"
              type="text"
              value={triggersRaw}
              onChange={(e) => setTriggersRaw(e.target.value)}
              placeholder="gas, ventilacion, shaft, ducto"
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{submitting ? 'Consultando Agent Card...' : 'Guardar y Activar en Mesa'}</span>
          </button>
        </form>

        {/* RIGHT COLUMN: Registered Distributed Agent Cards (GET /admin/agents) */}
        <div className="lg:col-span-8 space-y-3">
          {loading ? (
            <div className="bg-white border border-slate-200 rounded p-6 text-xs text-slate-500">
              Cargando especialistas desde GET /admin/agents...
            </div>
          ) : agents.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded p-6 text-xs text-slate-500">
              No hay agentes especialistas registrados. Utilice el formulario para adjuntar el primer contenedor Docker + MCP.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {agents.map((agent) => {
                const pal = getSpecialtyPalette(agent.code);
                const isHealthy = agent.health_status === 'HEALTHY';
                const isSyncing = syncingCode === agent.code;
                const isToggling = togglingCode === agent.code;

                return (
                  <div
                    key={agent.code}
                    data-testid={`admin-agent-card-${agent.code}`}
                    className={`bg-white border rounded p-4 space-y-3 transition-opacity ${
                      agent.enabled ? 'border-slate-200' : 'border-slate-200 opacity-70 bg-slate-50/70'
                    }`}
                  >
                    {/* Header: Code + Name + Health + Quick Enable Switch */}
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="font-mono text-xs font-bold"
                            style={{ color: pal.hex }}
                          >
                            {agent.code}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {agent.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 font-mono text-[10.5px] tabular-nums">
                          <span className={agent.mode === 'DOCKER REMOTE' ? 'text-sky-700 font-semibold' : 'text-slate-500 font-semibold'}>
                            {agent.mode}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              isHealthy ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {isHealthy ? (
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                            ) : (
                              <WifiOff className="w-3 h-3 shrink-0" />
                            )}
                            {agent.health_status}
                          </span>
                          {agent.latency_ms !== undefined && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-slate-500">{agent.latency_ms} ms</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Quick Enable / Disable Switch (PATCH /admin/agents/{code}) */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={agent.enabled}
                        aria-label={`${agent.enabled ? 'Deshabilitar' : 'Habilitar'} especialidad ${agent.code}`}
                        disabled={isToggling}
                        onClick={() => handleToggleEnabled(agent)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                          agent.enabled ? 'bg-sky-600' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            agent.enabled ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {/* capabilities_summary */}
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {agent.capabilities_summary}
                    </p>

                    {/* service_url & mcp_url */}
                    <div className="space-y-1 text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-100 rounded p-2.5">
                      <div className="flex items-center gap-1.5 truncate" title={agent.service_url}>
                        <Server className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="text-slate-500 shrink-0">service_url:</span>
                        <span className="text-slate-800 truncate">{agent.service_url}</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate" title={agent.mcp_url}>
                        <Link2 className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="text-slate-500 shrink-0">mcp_url:</span>
                        <span className="text-slate-800 truncate">{agent.mcp_url}</span>
                      </div>
                    </div>

                    {/* RAG Scopes & Triggers */}
                    <div className="space-y-1 text-[11px]">
                      <div className="font-mono text-slate-600">
                        <span className="text-slate-400">rag_scopes: </span>
                        <span className="text-indigo-700 font-medium">
                          {agent.rag_scopes.join(' · ') || 'sin scopes'}
                        </span>
                      </div>
                      {agent.triggers.length > 0 && (
                        <div className="font-mono text-[10.5px] text-slate-500">
                          <span className="text-slate-400">triggers: </span>
                          {agent.triggers.join(', ')}
                        </div>
                      )}
                    </div>

                    {/* Footer: Sync Agent Card action (POST /admin/agents/{code}/sync-card) */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {agent.last_synced_at ? `Card: ${agent.last_synced_at}` : 'Sin sincronizar'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSyncCard(agent.code)}
                        disabled={isSyncing}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                        <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar Agent Card'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
