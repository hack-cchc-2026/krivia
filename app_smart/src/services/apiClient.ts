import { buildRunWsUrl, normalizeIncomingWsEvent } from '../engine/liveRadar';
import type {
  AdminProject,
  AdminTenant,
  AdminUser,
  AdminWorkstream,
  AsyncEvaluationLaunch,
  AuthContext,
  ChangeProposalRequest,
  CreateDistributedAgentPayload,
  DeterministicReport,
  DispatchedNotification,
  DistributedAgent,
  ElementDependencyView,
  EngineeringPR,
  HealthStatus,
  IngestionResult,
  InterfaceContract,
  LatencyMode,
  LiveRadarEvent,
  OrchestratorSynthesis,
  PrecedentItem,
  ProjectState,
  RbacRole,
  ScenarioSummary,
  SpecialistVerdict,
  SpecialtyCode,
  SpecialtyDoc,
  SpecialtyManifest,
  TelemetrySummary,
  TraceEvent,
  WorkstreamAssignment,
} from '../types/smartcota';
import type { SmartCotaDataProvider, StreamCallbacks } from './providerTypes';

export class LiveApiProvider implements SmartCotaDataProvider {
  private getBaseUrl: () => string;
  private getToken: () => string | null;
  private getTenantId: () => string;

  constructor(opts: {
    getBaseUrl: () => string;
    getToken: () => string | null;
    getTenantId: () => string;
  }) {
    this.getBaseUrl = opts.getBaseUrl;
    this.getToken = opts.getToken;
    this.getTenantId = opts.getTenantId;
  }

  private headers(extra: Record<string, string> = {}): HeadersInit {
    const h: Record<string, string> = { ...extra };
    const token = this.getToken();
    if (token) h['Authorization'] = `Bearer ${token}`;
    const tenant = this.getTenantId();
    if (tenant) h['X-Tenant-Id'] = tenant;
    return h;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const base = this.getBaseUrl().replace(/\/+$/, '');
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: this.headers(
        init?.body instanceof FormData
          ? (init.headers as Record<string, string>) || {}
          : { 'Content-Type': 'application/json', ...((init?.headers as Record<string, string>) || {}) }
      ),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => res.statusText);
      throw new Error(`HTTP ${res.status}: ${txt || res.statusText}`);
    }
    return (await res.json()) as T;
  }

  async checkHealth(): Promise<HealthStatus> {
    const t0 = performance.now();
    try {
      const data = await this.request<Record<string, unknown>>('/health');
      const latency = Math.round(performance.now() - t0);
      const pg = (data.postgres as Record<string, unknown>) || {};
      const gr = (data.graph as Record<string, unknown>) || {};
      const llm = (data.llm as Record<string, unknown>) || {};
      const rag = (data.hierarchical_rag as Record<string, unknown>) || {};
      return {
        ok: true,
        mode: 'LIVE',
        version: String(data.version ?? '0.9.0'),
        postgres: {
          connected: Boolean(pg.connected ?? true),
          dialect: String(pg.dialect ?? 'postgresql'),
        },
        graph: {
          connected: Boolean(gr.connected ?? false),
          engine: String(gr.engine ?? 'Neo4j'),
        },
        llm: {
          model_id: String(llm.model_id ?? 'us.anthropic.claude-haiku-5-5'),
          provider: String(llm.provider ?? 'Amazon Bedrock'),
        },
        hierarchical_rag: {
          enabled: Boolean(rag.enabled ?? true),
          indexed_docs: Number(rag.indexed_docs ?? 0),
        },
        latency_ms: latency,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        version: 'desconectado',
        postgres: { connected: false, dialect: 'N/D' },
        graph: { connected: false, engine: 'Neo4j' },
        llm: { model_id: 'N/D', provider: 'N/D' },
        hierarchical_rag: { enabled: false, indexed_docs: 0 },
        latency_ms: Math.round(performance.now() - t0),
        error: err instanceof Error ? err.message : 'No se pudo conectar al backend FastAPI',
      };
    }
  }

  async login(email: string, password: string): Promise<{ access_token: string; context: AuthContext }> {
    return this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  async getMe(): Promise<AuthContext> {
    return this.request('/auth/me');
  }

  async getScenarios(): Promise<ScenarioSummary[]> {
    return this.request('/scenarios');
  }

  async loadScenario(scenarioId: ProjectState['scenario_id'], reset = true): Promise<ProjectState> {
    const res = await this.request<{ state: ProjectState }>(
      `/scenarios/${scenarioId}/load?reset=${reset}`,
      { method: 'POST' }
    );
    return res.state;
  }

  async getProjectState(): Promise<ProjectState> {
    const res = await this.request<{ state: ProjectState }>('/project/state');
    return res.state;
  }

  async getElementDependencies(elementId: string): Promise<ElementDependencyView> {
    return this.request(`/graph/elements/${encodeURIComponent(elementId)}/dependencies`);
  }

  async createContract(contract: InterfaceContract): Promise<InterfaceContract> {
    return this.request('/contracts', { method: 'POST', body: JSON.stringify(contract) });
  }

  async updateContract(
    contractId: string,
    patch: Partial<InterfaceContract>
  ): Promise<InterfaceContract> {
    return this.request(`/contracts/${encodeURIComponent(contractId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  }

  async getSpecialties(): Promise<SpecialtyManifest[]> {
    return this.request('/specialties');
  }

  async plugSpecialty(manifest: SpecialtyManifest): Promise<SpecialtyManifest> {
    return this.request('/specialties', { method: 'POST', body: JSON.stringify(manifest) });
  }

  async uploadSpecialtyDoc(code: SpecialtyCode, file: File, title?: string): Promise<SpecialtyDoc> {
    const fd = new FormData();
    fd.append('file', file);
    if (title) fd.append('title', title);
    return this.request(`/specialties/${encodeURIComponent(code)}/docs/file`, {
      method: 'POST',
      body: fd,
    });
  }

  async ingestText(
    text: string,
    requestedBy = 'Coordinación Obra',
    sourceDocument?: string
  ): Promise<IngestionResult> {
    return this.request('/ingest/text', {
      method: 'POST',
      body: JSON.stringify({
        text,
        requested_by: requestedBy,
        source_document: sourceDocument,
      }),
    });
  }

  async ingestFile(file: File, notes?: string, requestedBy?: string): Promise<IngestionResult> {
    const fd = new FormData();
    fd.append('file', file);
    if (notes) fd.append('notes', notes);
    if (requestedBy) fd.append('requested_by', requestedBy);
    return this.request('/ingest/file', { method: 'POST', body: fd });
  }

  async bootstrapDxf(file: File): Promise<{ state: ProjectState; dxf_summary: string }> {
    const fd = new FormData();
    fd.append('file', file);
    return this.request('/ingest/dxf/bootstrap', { method: 'POST', body: fd });
  }

  async evaluateProposalAsync(proposal: ChangeProposalRequest): Promise<AsyncEvaluationLaunch> {
    return this.request<AsyncEvaluationLaunch>('/proposals/evaluate/async', {
      method: 'POST',
      body: JSON.stringify(proposal),
    });
  }

  async getRunEvents(runId: string): Promise<LiveRadarEvent[]> {
    const raw = await this.request<unknown>(`/runs/${encodeURIComponent(runId)}/events`);
    const list = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).events)
        ? ((raw as Record<string, unknown>).events as unknown[])
        : [];
    return list
      .map(normalizeIncomingWsEvent)
      .filter((ev): ev is LiveRadarEvent => ev !== null);
  }

  private async evaluateViaWebSocket(
    launch: AsyncEvaluationLaunch,
    callbacks: StreamCallbacks,
    signal?: AbortSignal
  ): Promise<void> {
    const wsUrl = buildRunWsUrl(
      this.getBaseUrl(),
      launch.ws_url,
      this.getToken(),
      this.getTenantId()
    );

    callbacks.onRunLaunched?.(launch);

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      let settled = false;

      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        try {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close();
          }
        } catch {
          // ignore close errors
        }
        if (err) reject(err);
        else resolve();
      };

      const onAbort = () => finish();
      if (signal?.aborted) {
        finish();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data));
          const ev = normalizeIncomingWsEvent(parsed);
          if (!ev) return;

          callbacks.onLiveRadarEvent?.(ev);
          const p = ev.payload;

          if (ev.type === 'deterministic.report' && p.report) {
            callbacks.onDeterministicReport(p.report as DeterministicReport);
          } else if (ev.type === 'mesa.convened') {
            const rawAgents = Array.isArray(p.agents)
              ? p.agents
              : Array.isArray(p.specialties)
                ? p.specialties
                : [];
            const codes = rawAgents
              .map((a) =>
                typeof a === 'string'
                  ? a
                  : String((a as Record<string, unknown>).code ?? (a as Record<string, unknown>).agent_code ?? '')
              )
              .filter(Boolean) as SpecialtyCode[];
            if (codes.length) callbacks.onConvenedSpecialties(codes);
            callbacks.onTrace({
              id: ev.event_id,
              timestamp: ev.timestamp,
              stage: 'CONVENING',
              thread: 'WS_MESA',
              message: `Mesa distribuida convocada (${codes.join(', ')}) vía WebSocket run ${launch.run_id}.`,
              status: 'done',
            });
          } else if (ev.type === 'agent.mcp_call') {
            const code = String(p.agent_code ?? p.code ?? 'AGENT') as SpecialtyCode;
            callbacks.onTrace({
              id: ev.event_id,
              timestamp: ev.timestamp,
              stage: 'ROUND_1',
              thread: `MCP_${code}`,
              specialty: code,
              message: `[${code}] MCP ${String(p.taxonomy_path ?? '')}: ${String(p.question ?? '')}`,
              status: 'running',
            });
          } else if (ev.type === 'agent.mcp_result') {
            const code = String(p.agent_code ?? p.code ?? 'AGENT') as SpecialtyCode;
            callbacks.onTrace({
              id: ev.event_id,
              timestamp: ev.timestamp,
              stage: 'ROUND_1',
              thread: `RAG_${code}`,
              specialty: code,
              message: `[${code}] Normativa recuperada: ${String(p.doc_title ?? p.title ?? '')}`,
              status: 'done',
            });
          } else if (ev.type === 'agent.verdict') {
            const code = String(p.agent_code ?? p.code ?? 'AGENT') as SpecialtyCode;
            const rawStance = String(p.status ?? p.stance ?? 'CONDITIONAL').toUpperCase();
            const stance: SpecialistVerdict['stance'] =
              rawStance === 'OK' || rawStance === 'APPROVE'
                ? 'APPROVE'
                : rawStance === 'CONDITIONAL'
                  ? 'CONDITIONAL'
                  : 'REJECT';
            const verdict: SpecialistVerdict = {
              round: Number(p.round) === 2 ? 2 : 1,
              thread_id: String(p.thread_id ?? `WS_${code}`),
              specialty: code,
              stance,
              summary: String(p.summary ?? p.verdict_summary ?? ''),
              findings: Array.isArray(p.findings) ? (p.findings as string[]) : [],
              duration_ms: Number(p.duration_ms ?? 0),
              rag_calls: Number(p.rag_calls ?? 1),
              citations: Array.isArray(p.citations) ? (p.citations as SpecialistVerdict['citations']) : [],
            };
            if (verdict.round === 2) callbacks.onRound2Verdict(verdict);
            else callbacks.onRound1Verdict(verdict);
          } else if (ev.type === 'orchestrator.synthesizing') {
            callbacks.onTrace({
              id: ev.event_id,
              timestamp: ev.timestamp,
              stage: 'ORCHESTRATOR',
              thread: 'ORCHESTRATOR',
              message: String(p.message ?? 'Orquestador Validador sintetizando opciones rankeadas...'),
              status: 'running',
            });
          } else if (ev.type === 'pr.ready') {
            if (p.synthesis) {
              callbacks.onOrchestratorSynthesis(p.synthesis as OrchestratorSynthesis);
            }
            if (p.pr) {
              callbacks.onPrReady(p.pr as EngineeringPR);
            } else if (p.pr_id && p.deterministic_report && p.synthesis) {
              callbacks.onPrReady(p as unknown as EngineeringPR);
            }
            finish();
          }
        } catch (parseErr) {
          console.warn('Error parseando evento WS:', parseErr);
        }
      };

      ws.onerror = () => {
        finish(new Error(`Error en WebSocket ${launch.ws_url}`));
      };

      ws.onclose = () => {
        finish();
      };
    });
  }

  async evaluateProposalStream(
    proposal: ChangeProposalRequest,
    callbacks: StreamCallbacks,
    signal?: AbortSignal,
    _latencyMode?: LatencyMode
  ): Promise<void> {
    // Prefer Anexo v1.0.0 async WebSocket flow: POST /proposals/evaluate/async -> { run_id, ws_url }
    try {
      const launch = await this.evaluateProposalAsync(proposal);
      if (launch?.run_id && launch?.ws_url) {
        await this.evaluateViaWebSocket(launch, callbacks, signal);
        return;
      }
    } catch (asyncErr) {
      if (signal?.aborted) return;
      // Gracefully fall back to SSE stream if backend is v0.9.0 without /evaluate/async
      console.info('[SmartCota LIVE] Fallback a SSE /proposals/evaluate/stream:', asyncErr);
    }

    const base = this.getBaseUrl().replace(/\/+$/, '');
    const res = await fetch(`${base}/proposals/evaluate/stream`, {
      method: 'POST',
      headers: this.headers({
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      }),
      body: JSON.stringify(proposal),
      signal,
    });

    if (!res.ok || !res.body) {
      const msg = await res.text().catch(() => res.statusText);
      throw new Error(`Error SSE (${res.status}): ${msg}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    const runId = `SSE-${Date.now()}`;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        const lines = block.split('\n');
        let eventName = '';
        const dataLines: string[] = [];
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        const raw = dataLines.join('\n');
        try {
          const parsed = JSON.parse(raw);
          const ts = new Date().toTimeString().slice(0, 8);
          switch (eventName) {
            case 'trace':
              console.info('[SmartCota LIVE trace]', parsed);
              callbacks.onTrace({
                id: parsed.id ?? `TR-${Date.now()}-${Math.random()}`,
                timestamp: parsed.timestamp ?? ts,
                thread: parsed.thread,
                stage: parsed.stage ?? 'DETERMINISTIC_AUDIT',
                specialty: parsed.specialty,
                message: parsed.message ?? JSON.stringify(parsed),
                duration_ms: parsed.duration_ms,
                rag_calls: parsed.rag_calls,
                status: parsed.status ?? 'done',
              } as TraceEvent);
              if (parsed.specialty && parsed.status === 'running') {
                callbacks.onLiveRadarEvent?.({
                  event_id: `sse-start-${parsed.id ?? Date.now()}`,
                  run_id: runId,
                  type: 'agent.thinking',
                  timestamp: ts,
                  payload: { agent_code: parsed.specialty },
                });
              }
              break;
            case 'deterministic_report':
              callbacks.onDeterministicReport(parsed as DeterministicReport);
              break;
            case 'convened_specialties': {
              const specs = (parsed.specialties ?? []) as SpecialtyCode[];
              callbacks.onConvenedSpecialties(specs);
              callbacks.onLiveRadarEvent?.({
                event_id: `sse-conv-${runId}`,
                run_id: runId,
                type: 'mesa.convened',
                timestamp: ts,
                payload: { agents: specs },
              });
              break;
            }
            case 'round_1_verdict': {
              const v = parsed as SpecialistVerdict;
              callbacks.onRound1Verdict(v);
              callbacks.onLiveRadarEvent?.({
                event_id: `sse-v1-${v.specialty}-${Date.now()}`,
                run_id: runId,
                type: 'agent.verdict',
                timestamp: ts,
                payload: {
                  agent_code: v.specialty,
                  status: v.stance === 'APPROVE' ? 'OK' : v.stance === 'CONDITIONAL' ? 'CONDITIONAL' : 'CONFLICT',
                  duration_ms: v.duration_ms,
                  summary: v.summary,
                },
              });
              break;
            }
            case 'round_2_verdict':
              callbacks.onRound2Verdict(parsed as SpecialistVerdict);
              break;
            case 'orchestrator_synthesis':
              callbacks.onOrchestratorSynthesis(parsed as OrchestratorSynthesis);
              callbacks.onLiveRadarEvent?.({
                event_id: `sse-orch-${runId}`,
                run_id: runId,
                type: 'orchestrator.synthesizing',
                timestamp: ts,
                payload: { message: 'Orquestador Validador consolidando opciones rankeadas...' },
              });
              break;
            case 'pr_ready':
              callbacks.onPrReady(parsed as EngineeringPR);
              callbacks.onLiveRadarEvent?.({
                event_id: `sse-pr-${runId}`,
                run_id: runId,
                type: 'pr.ready',
                timestamp: ts,
                payload: { pr: parsed },
              });
              break;
          }
        } catch (parseErr) {
          console.warn('Error parseando evento SSE:', eventName, parseErr);
        }
      }
    }
  }

  async listProposals(): Promise<EngineeringPR[]> {
    return this.request('/proposals');
  }

  async approveProposal(
    prId: string,
    payload: {
      selected_option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
      approver_name: string;
      approver_role: string;
      justification: string;
    }
  ): Promise<{ pr: EngineeringPR; state: ProjectState }> {
    const pr = await this.request<EngineeringPR>(`/proposals/${encodeURIComponent(prId)}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const state = await this.getProjectState();
    return { pr, state };
  }

  async rejectProposal(
    prId: string,
    payload: { reviewer_name: string; reviewer_role: string; reason: string }
  ): Promise<EngineeringPR> {
    return this.request(`/proposals/${encodeURIComponent(prId)}/reject`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async listTenants(): Promise<AdminTenant[]> {
    return this.request('/admin/tenants');
  }

  async createTenant(tenant: Omit<AdminTenant, 'id' | 'created_at'>): Promise<AdminTenant> {
    return this.request('/admin/tenants', { method: 'POST', body: JSON.stringify(tenant) });
  }

  async listUsers(): Promise<AdminUser[]> {
    return this.request('/admin/users');
  }

  async createUser(payload: {
    full_name: string;
    email: string;
    whatsapp: string;
    password: string;
    tenant_id: string;
    role: RbacRole;
  }): Promise<AdminUser> {
    return this.request('/admin/users', { method: 'POST', body: JSON.stringify(payload) });
  }

  async addUserMembership(userId: string, tenantId: string, role: RbacRole): Promise<AdminUser> {
    return this.request(`/admin/users/${encodeURIComponent(userId)}/memberships`, {
      method: 'POST',
      body: JSON.stringify({ tenant_id: tenantId, role }),
    });
  }

  async listAdminProjects(): Promise<AdminProject[]> {
    return this.request('/admin/projects');
  }

  async createAdminProject(payload: {
    tenant_id: string;
    name: string;
    code: string;
    template: ProjectState['scenario_id'];
  }): Promise<AdminProject> {
    return this.request('/admin/projects', { method: 'POST', body: JSON.stringify(payload) });
  }

  async createWorkstream(
    projectId: string,
    payload: { name: string; allowed_specialties: SpecialtyCode[] }
  ): Promise<AdminWorkstream> {
    return this.request(`/admin/projects/${encodeURIComponent(projectId)}/workstreams`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async assignUserToWorkstream(
    projectId: string,
    workstreamId: string,
    assignment: WorkstreamAssignment
  ): Promise<AdminWorkstream> {
    return this.request(
      `/admin/projects/${encodeURIComponent(projectId)}/workstreams/${encodeURIComponent(workstreamId)}/assignments`,
      { method: 'POST', body: JSON.stringify(assignment) }
    );
  }

  async activateProjectWorkstream(
    projectId: string,
    workstreamId?: string
  ): Promise<{ state: ProjectState; tenant_id: string }> {
    return this.request(`/admin/projects/${encodeURIComponent(projectId)}/activate`, {
      method: 'POST',
      body: JSON.stringify({ workstream_id: workstreamId }),
    });
  }

  async listNotifications(): Promise<DispatchedNotification[]> {
    return this.request('/admin/notifications');
  }

  async sendTestNotification(payload: {
    channel: 'EMAIL' | 'WHATSAPP';
    recipient_name: string;
    recipient_contact: string;
    specialty: SpecialtyCode | 'DIRECCION';
    message: string;
  }): Promise<DispatchedNotification> {
    return this.request('/admin/notifications/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  private normalizeAgentList(raw: unknown): DistributedAgent[] {
    if (Array.isArray(raw)) return raw as DistributedAgent[];
    if (raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).agents)) {
      return (raw as Record<string, unknown>).agents as DistributedAgent[];
    }
    return [];
  }

  async listAgents(): Promise<DistributedAgent[]> {
    const raw = await this.request<unknown>('/admin/agents');
    return this.normalizeAgentList(raw);
  }

  async createAgent(payload: CreateDistributedAgentPayload): Promise<DistributedAgent> {
    return this.request<DistributedAgent>('/admin/agents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async syncAgentCard(code: string): Promise<DistributedAgent> {
    return this.request<DistributedAgent>(`/admin/agents/${encodeURIComponent(code)}/sync-card`, {
      method: 'POST',
    });
  }

  async healthCheckAgents(): Promise<DistributedAgent[]> {
    const raw = await this.request<unknown>('/admin/agents/health-check', {
      method: 'POST',
    });
    return this.normalizeAgentList(raw);
  }

  async patchAgent(code: string, patch: { enabled: boolean }): Promise<DistributedAgent> {
    return this.request<DistributedAgent>(`/admin/agents/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }

  async listPrecedents(): Promise<PrecedentItem[]> {
    return this.request('/memory/precedents');
  }

  async createPrecedent(payload: Omit<PrecedentItem, 'id' | 'created_at'>): Promise<PrecedentItem> {
    return this.request('/memory/precedents', { method: 'POST', body: JSON.stringify(payload) });
  }

  async getTelemetrySummary(): Promise<TelemetrySummary> {
    return this.request('/telemetry/summary');
  }

  async askAssistant(question: string): Promise<{ answer: string; references: string[] }> {
    return this.request('/ask', { method: 'POST', body: JSON.stringify({ question }) });
  }

  resetDemo(): void {
    // No-op in LIVE mode
  }
}
