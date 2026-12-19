import type {
  AgentExecutionMode,
  ConvenedAgentDescriptor,
  LiveAgentVerdictStatus,
  LiveRadarAgentState,
  LiveRadarEvent,
  LiveRadarEventType,
  LiveRadarState,
} from '../types/smartcota';

/**
 * Validates that a user-supplied base/service/MCP URL uses http: or https: only.
 */
export function validateAgentHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Builds the ambient WebSocket URL per Anexo v1.0.0:
 * const wsProtocol = baseUrl.startsWith('https') ? 'wss' : 'ws'
 * const wsBase = baseUrl.replace(/^https?/, wsProtocol)
 * `${wsBase}/ws/live?token=${jwt}&tenant_id=${tenantId}`
 */
export function buildLiveWsUrl(
  baseUrl: string,
  token: string | null,
  tenantId: string
): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!validateAgentHttpUrl(trimmed)) {
    throw new Error('La URL base del backend debe comenzar con http:// o https://');
  }
  const wsProtocol = trimmed.startsWith('https') ? 'wss' : 'ws';
  const wsBase = trimmed.replace(/^https?/, wsProtocol);
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  if (tenantId) params.set('tenant_id', tenantId);
  const qs = params.toString();
  return `${wsBase}/ws/live${qs ? `?${qs}` : ''}`;
}

/**
 * Builds a run-scoped WebSocket URL from POST /proposals/evaluate/async -> { run_id, ws_url }:
 * `${wsBase}${ws_url}` (preserving any existing query params and appending token/tenant_id).
 */
export function buildRunWsUrl(
  baseUrl: string,
  wsUrlPath: string,
  token: string | null,
  tenantId: string
): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!validateAgentHttpUrl(trimmed)) {
    throw new Error('La URL base del backend debe comenzar con http:// o https://');
  }
  const wsProtocol = trimmed.startsWith('https') ? 'wss' : 'ws';
  const wsBase = trimmed.replace(/^https?/, wsProtocol);

  const normalizedPath = wsUrlPath.startsWith('ws://') || wsUrlPath.startsWith('wss://')
    ? wsUrlPath
    : `${wsBase}${wsUrlPath.startsWith('/') ? '' : '/'}${wsUrlPath}`;

  const parsed = new URL(normalizedPath);
  if (token && !parsed.searchParams.has('token')) {
    parsed.searchParams.set('token', token);
  }
  if (tenantId && !parsed.searchParams.has('tenant_id')) {
    parsed.searchParams.set('tenant_id', tenantId);
  }
  return parsed.toString();
}

export function createEmptyLiveRadarState(runId: string | null = null): LiveRadarState {
  return {
    run_id: runId,
    agents: [],
    orchestrator_status: 'IDLE',
    orchestrator_message: undefined,
    events: [],
    seen_event_ids: [],
    pr_ready: false,
    replayed: false,
  };
}

function normalizeMode(raw: unknown): AgentExecutionMode {
  const s = String(raw ?? '').toUpperCase();
  if (s.includes('DOCKER') || s.includes('REMOTE') || s.includes('CONTAINER')) {
    return 'DOCKER REMOTE';
  }
  return 'LOCAL';
}

export function mapVerdictToRadarStatus(raw: unknown): LiveAgentVerdictStatus {
  const s = String(raw ?? '').toUpperCase();
  if (s === 'OK' || s === 'APPROVE' || s === 'APPROVED' || s === 'COMPLIANT') {
    return 'OK';
  }
  if (s === 'CONDITIONAL' || s === 'WARN' || s === 'WARNING') {
    return 'CONDITIONAL';
  }
  return 'CONFLICT';
}

function parseConvenedAgent(raw: unknown): ConvenedAgentDescriptor | null {
  if (typeof raw === 'string') {
    const code = raw.toUpperCase();
    return {
      code,
      name: `Especialista ${code}`,
      mode: 'LOCAL',
      capabilities_summary: `Este agente es capaz de auditar criterios técnicos y normativos de ${code}.`,
    };
  }
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const code = String(obj.code ?? obj.agent_code ?? obj.specialty ?? '').trim().toUpperCase();
  if (!code) return null;
  return {
    code,
    name: String(obj.name ?? obj.label ?? `Especialista ${code}`),
    mode: normalizeMode(obj.mode ?? obj.execution_mode ?? (obj.service_url ? 'DOCKER REMOTE' : 'LOCAL')),
    capabilities_summary: String(
      obj.capabilities_summary ??
        obj.capabilities ??
        `Este agente es capaz de analizar interferencias y normativa vigente para ${code}.`
    ),
    service_url: obj.service_url ? String(obj.service_url) : undefined,
    mcp_url: obj.mcp_url ? String(obj.mcp_url) : undefined,
  };
}

const VALID_EVENT_TYPES = new Set<LiveRadarEventType>([
  'mesa.convened',
  'agent.started',
  'agent.thinking',
  'agent.mcp_call',
  'agent.mcp_result',
  'agent.verdict',
  'orchestrator.synthesizing',
  'pr.ready',
  'deterministic.report',
]);

/**
 * Normalizes raw WebSocket JSON frames or GET /runs/{run_id}/events records into LiveRadarEvent.
 */
export function normalizeIncomingWsEvent(raw: unknown): LiveRadarEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawType = String(obj.type ?? obj.event ?? obj.event_type ?? '').trim() as LiveRadarEventType;
  if (!VALID_EVENT_TYPES.has(rawType)) return null;

  const payloadObj =
    obj.payload && typeof obj.payload === 'object'
      ? (obj.payload as Record<string, unknown>)
      : obj.data && typeof obj.data === 'object'
        ? (obj.data as Record<string, unknown>)
        : { ...obj };

  const runId = String(obj.run_id ?? payloadObj.run_id ?? 'live-session');
  const timestamp = String(obj.timestamp ?? obj.created_at ?? new Date().toTimeString().slice(0, 8));
  const eventId = String(
    obj.event_id ??
      obj.id ??
      `${runId}:${rawType}:${String(payloadObj.agent_code ?? payloadObj.code ?? '')}:${timestamp}:${JSON.stringify(payloadObj).slice(0, 40)}`
  );

  return {
    event_id: eventId,
    run_id: runId,
    type: rawType,
    timestamp,
    payload: payloadObj,
  };
}

function upsertAgent(
  agents: LiveRadarAgentState[],
  code: string,
  updater: (current: LiveRadarAgentState) => LiveRadarAgentState
): LiveRadarAgentState[] {
  const upper = code.toUpperCase();
  const idx = agents.findIndex((a) => a.code === upper);
  if (idx === -1) {
    const base: LiveRadarAgentState = {
      code: upper,
      name: `Especialista ${upper}`,
      mode: 'LOCAL',
      capabilities_summary: `Este agente es capaz de auditar criterios técnicos y normativos de ${upper}.`,
      phase: 'IDLE',
      status_label: 'En espera',
      rag_calls: 0,
    };
    return [...agents, updater(base)];
  }
  return agents.map((item, i) => (i === idx ? updater(item) : item));
}

/**
 * Pure, idempotent reducer for Live WebSocket & Replay events.
 * Applying the same event twice (e.g., on WS reconnect or GET /runs/{run_id}/events replay)
 * is a safe no-op.
 */
export function reduceLiveRadarEvent(
  state: LiveRadarState,
  event: LiveRadarEvent
): LiveRadarState {
  if (state.seen_event_ids.includes(event.event_id)) {
    return state;
  }

  const nextSeen = [...state.seen_event_ids, event.event_id];
  const nextEvents = [...state.events, event];
  const runId = event.run_id || state.run_id;
  const p = event.payload;

  switch (event.type) {
    case 'mesa.convened': {
      const rawList = Array.isArray(p.agents)
        ? p.agents
        : Array.isArray(p.specialties)
          ? p.specialties
          : [];
      const parsed = rawList
        .map(parseConvenedAgent)
        .filter((x): x is ConvenedAgentDescriptor => x !== null);

      const mergedAgents: LiveRadarAgentState[] = parsed.map((desc) => {
        const existing = state.agents.find((a) => a.code === desc.code);
        return existing
          ? {
              ...existing,
              name: desc.name,
              mode: desc.mode,
              capabilities_summary: desc.capabilities_summary,
              service_url: desc.service_url ?? existing.service_url,
              mcp_url: desc.mcp_url ?? existing.mcp_url,
            }
          : {
              code: desc.code,
              name: desc.name,
              mode: desc.mode,
              capabilities_summary: desc.capabilities_summary,
              service_url: desc.service_url,
              mcp_url: desc.mcp_url,
              phase: 'IDLE',
              status_label: 'Convocado en mesa',
              rag_calls: 0,
              updated_at: event.timestamp,
            };
      });

      return {
        ...state,
        run_id: runId,
        agents: mergedAgents.length > 0 ? mergedAgents : state.agents,
        events: nextEvents,
        seen_event_ids: nextSeen,
      };
    }

    case 'agent.started':
    case 'agent.thinking': {
      const code = String(p.agent_code ?? p.code ?? p.specialty ?? '').trim();
      if (!code) {
        return { ...state, run_id: runId, events: nextEvents, seen_event_ids: nextSeen };
      }
      return {
        ...state,
        run_id: runId,
        agents: upsertAgent(state.agents, code, (curr) => ({
          ...curr,
          phase: 'THINKING',
          status_label: 'Analizando...',
          updated_at: event.timestamp,
        })),
        events: nextEvents,
        seen_event_ids: nextSeen,
      };
    }

    case 'agent.mcp_call': {
      const code = String(p.agent_code ?? p.code ?? p.specialty ?? '').trim();
      if (!code) {
        return { ...state, run_id: runId, events: nextEvents, seen_event_ids: nextSeen };
      }
      const taxonomyPath = String(p.taxonomy_path ?? p.scope ?? 'rag/general');
      const question = String(p.question ?? p.query ?? '');
      return {
        ...state,
        run_id: runId,
        agents: upsertAgent(state.agents, code, (curr) => ({
          ...curr,
          phase: 'MCP_CALL',
          status_label: 'Investigando en MCP',
          taxonomy_path: taxonomyPath,
          rag_question: question,
          rag_calls: curr.rag_calls + 1,
          updated_at: event.timestamp,
        })),
        events: nextEvents,
        seen_event_ids: nextSeen,
      };
    }

    case 'agent.mcp_result': {
      const code = String(p.agent_code ?? p.code ?? p.specialty ?? '').trim();
      if (!code) {
        return { ...state, run_id: runId, events: nextEvents, seen_event_ids: nextSeen };
      }
      const docTitle = String(p.doc_title ?? p.document_title ?? p.title ?? p.source ?? 'Normativa vigente');
      const section = p.section ? String(p.section) : undefined;
      return {
        ...state,
        run_id: runId,
        agents: upsertAgent(state.agents, code, (curr) => ({
          ...curr,
          phase: 'MCP_RESULT',
          status_label: 'Normativa recuperada',
          retrieved_doc_title: docTitle,
          retrieved_doc_section: section,
          taxonomy_path: p.taxonomy_path ? String(p.taxonomy_path) : curr.taxonomy_path,
          updated_at: event.timestamp,
        })),
        events: nextEvents,
        seen_event_ids: nextSeen,
      };
    }

    case 'agent.verdict': {
      const code = String(p.agent_code ?? p.code ?? p.specialty ?? '').trim();
      if (!code) {
        return { ...state, run_id: runId, events: nextEvents, seen_event_ids: nextSeen };
      }
      const verdictStatus = mapVerdictToRadarStatus(p.status ?? p.verdict ?? p.stance);
      const durationMs = typeof p.duration_ms === 'number' ? p.duration_ms : Number(p.duration_ms ?? 0);
      const summary = String(p.summary ?? p.verdict_summary ?? p.message ?? '');
      return {
        ...state,
        run_id: runId,
        agents: upsertAgent(state.agents, code, (curr) => ({
          ...curr,
          phase: 'VERDICT',
          status_label: verdictStatus,
          verdict_status: verdictStatus,
          verdict_summary: summary || curr.verdict_summary,
          duration_ms: Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : curr.duration_ms,
          updated_at: event.timestamp,
        })),
        events: nextEvents,
        seen_event_ids: nextSeen,
      };
    }

    case 'orchestrator.synthesizing': {
      return {
        ...state,
        run_id: runId,
        orchestrator_status: 'SYNTHESIZING',
        orchestrator_message: String(
          p.message ?? 'Orquestador Validador consolidando dictámenes, normativa y ranking de opciones...'
        ),
        events: nextEvents,
        seen_event_ids: nextSeen,
      };
    }

    case 'pr.ready': {
      return {
        ...state,
        run_id: runId,
        orchestrator_status: 'READY',
        orchestrator_message: String(
          p.message ?? 'Pull Request de Ingeniería listo con tabla rankeada, croquis SVG y compuerta Human-in-the-Loop.'
        ),
        pr_ready: true,
        events: nextEvents,
        seen_event_ids: nextSeen,
      };
    }

    case 'deterministic.report':
    default:
      return {
        ...state,
        run_id: runId,
        events: nextEvents,
        seen_event_ids: nextSeen,
      };
  }
}

/**
 * Reconstructs complete radar state from GET /runs/{run_id}/events (page reload fallback).
 */
export function replayLiveRadarEvents(runId: string, events: LiveRadarEvent[]): LiveRadarState {
  let state = createEmptyLiveRadarState(runId);
  for (const ev of events) {
    state = reduceLiveRadarEvent(state, ev);
  }
  return {
    ...state,
    replayed: true,
  };
}
