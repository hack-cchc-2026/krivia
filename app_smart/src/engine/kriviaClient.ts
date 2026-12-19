import type {
  DxfApprovedCommitEntry,
  KriviaAgentActivity,
  KriviaAgentState,
  KriviaAuditAsyncResponse,
  KriviaAuditReport,
  KriviaInconsistency,
  KriviaProgress,
  KriviaRagCitation,
  KriviaRegulatoryView,
  KriviaRegulatoryViolation,
  KriviaRunStatus,
  KriviaRunStatusResponse,
  KriviaSeverity,
  KriviaSpecialistOpinion,
  KriviaSynthesisOption,
  ParsedDxfEntity3D,
} from '../types/kriviaAudit';

export const KRIVIA_API_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_KRIVIA_API_URL) ||
  'https://agent.krivia.com';

export const KRIVIA_WS_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_KRIVIA_WS_URL) ||
  'wss://agent.krivia.com';

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

export function resolveKriviaHttpUrl(
  pathOrUrl: string,
  apiBase: string = KRIVIA_API_BASE
): string {
  const trimmed = pathOrUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const base = stripTrailingSlash(apiBase);
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${base}${path}`;
}

export function resolveKriviaWsUrl(
  wsPathOrUrl: string,
  wsBase: string = KRIVIA_WS_BASE
): string {
  const trimmed = wsPathOrUrl.trim();
  if (/^wss?:\/\//i.test(trimmed)) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^http/i, 'ws');
  }
  const base = stripTrailingSlash(wsBase);
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${base}${path}`;
}

const VALID_AGENT_STATES = new Set<KriviaAgentState>([
  'QUEUED',
  'ANALYZING',
  'CALLING_MCP',
  'MCP_ANSWERED',
  'RETRYING',
  'COMPLETED',
  'FAILED',
]);

function normalizeAgentState(raw: unknown): KriviaAgentState {
  const upper = String(raw ?? 'QUEUED').trim().toUpperCase() as KriviaAgentState;
  if (VALID_AGENT_STATES.has(upper)) return upper;
  if (upper.includes('MCP') && upper.includes('CALL')) return 'CALLING_MCP';
  if (upper.includes('MCP')) return 'MCP_ANSWERED';
  if (upper.includes('RETRY')) return 'RETRYING';
  if (upper.includes('DONE') || upper.includes('COMPLET')) return 'COMPLETED';
  if (upper.includes('FAIL') || upper.includes('ERR')) return 'FAILED';
  if (upper.includes('ANALY') || upper.includes('RUN')) return 'ANALYZING';
  return 'QUEUED';
}

export function normalizeRunStatus(raw: unknown): KriviaRunStatus {
  const upper = String(raw ?? 'RUNNING').trim().toUpperCase();
  if (upper === 'COMPLETED' || upper === 'SUCCEEDED' || upper === 'DONE') return 'COMPLETED';
  if (upper === 'FAILED' || upper === 'ERROR' || upper === 'CANCELLED') return 'FAILED';
  if (upper === 'QUEUED') return 'QUEUED';
  if (upper === 'PENDING') return 'PENDING';
  return 'RUNNING';
}

export function normalizeAgentsActivity(raw: unknown): KriviaAgentActivity[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const code = String(rec.agent_code ?? rec.code ?? rec.agent ?? `AG_${idx + 1}`).toUpperCase();
      return {
        agent_code: code,
        agent_name: String(rec.agent_name ?? rec.name ?? code),
        state: normalizeAgentState(rec.state ?? rec.status),
        label: String(rec.label ?? rec.message ?? rec.current_task ?? 'En espera de evaluación'),
        progress_pct:
          typeof rec.progress_pct === 'number' ? Math.max(0, Math.min(100, rec.progress_pct)) : undefined,
        updated_at: typeof rec.updated_at === 'string' ? rec.updated_at : undefined,
      };
    });
  }

  if (typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>).map(([key, val]) => {
      const rec = (val && typeof val === 'object' ? val : {}) as Record<string, unknown>;
      const code = String(rec.agent_code ?? key).toUpperCase();
      return {
        agent_code: code,
        agent_name: String(rec.agent_name ?? rec.name ?? code),
        state: normalizeAgentState(rec.state ?? rec.status),
        label: String(rec.label ?? rec.message ?? rec.current_task ?? 'Evaluando especialidad'),
        progress_pct:
          typeof rec.progress_pct === 'number' ? Math.max(0, Math.min(100, rec.progress_pct)) : undefined,
        updated_at: typeof rec.updated_at === 'string' ? rec.updated_at : undefined,
      };
    });
  }

  return [];
}

export function normalizeKriviaProgress(raw: unknown): KriviaProgress {
  const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pctNum = Number(rec.progress_pct ?? rec.percent ?? 0);
  const elapsedNum = Number(rec.elapsed_seconds ?? rec.elapsed ?? 0);
  const etaRaw = rec.eta_seconds ?? rec.eta;
  const etaNum =
    etaRaw === null || etaRaw === undefined || etaRaw === ''
      ? null
      : Number.isFinite(Number(etaRaw))
        ? Math.max(0, Math.round(Number(etaRaw)))
        : null;

  return {
    progress_pct: Number.isFinite(pctNum) ? Math.max(0, Math.min(100, Math.round(pctNum))) : 0,
    elapsed_seconds: Number.isFinite(elapsedNum) ? Math.max(0, Math.round(elapsedNum * 10) / 10) : 0,
    eta_seconds: etaNum,
    status_message: String(
      rec.status_message ?? rec.message ?? 'Procesando geometría DXF y agentes especialistas...'
    ),
    stage: String(rec.stage ?? rec.phase ?? 'INITIALIZING'),
    agents_activity: normalizeAgentsActivity(rec.agents_activity ?? rec.agents),
  };
}

function normalizeSeverity(raw: unknown): KriviaSeverity {
  const upper = String(raw ?? 'MEDIUM').trim().toUpperCase();
  if (upper === 'CRITICAL' || upper === 'CRITICO' || upper === 'CRÍTICO') return 'CRITICAL';
  if (upper === 'HIGH' || upper === 'ALTO' || upper === 'ALTA') return 'HIGH';
  if (upper === 'LOW' || upper === 'BAJO' || upper === 'BAJA') return 'LOW';
  return 'MEDIUM';
}

export function normalizeKriviaReport(raw: unknown, fallbackAuditId = ''): KriviaAuditReport {
  const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawInconsistencies = Array.isArray(rec.inconsistencies)
    ? rec.inconsistencies
    : Array.isArray(rec.conflicts)
      ? rec.conflicts
      : [];

  const inconsistencies: KriviaInconsistency[] = rawInconsistencies.map((item, idx) => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: String(r.id ?? `INC-${idx + 1}`),
      severity: normalizeSeverity(r.severity),
      issue_type: String(r.issue_type ?? r.type ?? 'GEOMETRIC_CONFLICT'),
      element_id: String(r.element_id ?? r.source_element_id ?? 'N/A'),
      discipline: String(r.discipline ?? r.specialty ?? r.element_discipline ?? 'DXF'),
      other_element_id: String(r.other_element_id ?? r.target_element_id ?? '—'),
      summary: String(r.summary ?? r.description ?? r.message ?? 'Sin descripción'),
    };
  });

  const derivedBySeverity: Record<KriviaSeverity, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
  };
  for (const inc of inconsistencies) {
    derivedBySeverity[inc.severity] += 1;
  }

  const rawMetrics = (rec.metrics && typeof rec.metrics === 'object'
    ? rec.metrics
    : {}) as Record<string, unknown>;
  const rawBySev = (rawMetrics.by_severity && typeof rawMetrics.by_severity === 'object'
    ? rawMetrics.by_severity
    : rawMetrics.severity_counts && typeof rawMetrics.severity_counts === 'object'
      ? rawMetrics.severity_counts
      : null) as Record<string, unknown> | null;

  const by_severity: Record<KriviaSeverity, number> = {
    CRITICAL: Number(rawBySev?.CRITICAL ?? rawMetrics.critical_count ?? derivedBySeverity.CRITICAL) || 0,
    HIGH: Number(rawBySev?.HIGH ?? rawMetrics.high_count ?? derivedBySeverity.HIGH) || 0,
    MEDIUM: Number(rawBySev?.MEDIUM ?? rawMetrics.medium_count ?? derivedBySeverity.MEDIUM) || 0,
    LOW: Number(rawBySev?.LOW ?? rawMetrics.low_count ?? derivedBySeverity.LOW) || 0,
  };

  const topConsolidated = (rec.consolidated_compliance &&
  typeof rec.consolidated_compliance === 'object'
    ? rec.consolidated_compliance
    : {}) as Record<string, unknown>;
  const rawReg = (rec.regulatory_view && typeof rec.regulatory_view === 'object'
    ? rec.regulatory_view
    : topConsolidated) as Record<string, unknown>;
  const rawConsolidated = (rawReg.consolidated_compliance &&
  typeof rawReg.consolidated_compliance === 'object'
    ? rawReg.consolidated_compliance
    : topConsolidated) as Record<string, unknown>;
  const rawComplianceStatus = String(
    rawConsolidated.status ?? rawReg.status ?? rawMetrics.regulatory_status ?? 'CONDITIONAL'
  )
    .trim()
    .toUpperCase();
  const normalizedComplianceStatus: 'COMPLIANT' | 'CONDITIONAL' | 'NON_COMPLIANT' =
    rawComplianceStatus === 'COMPLIANT'
      ? 'COMPLIANT'
      : rawComplianceStatus === 'NON_COMPLIANT' || rawComplianceStatus === 'REJECTED'
        ? 'NON_COMPLIANT'
        : 'CONDITIONAL';

  const rawViolationsList = Array.isArray(rawReg.violations)
    ? rawReg.violations
    : Array.isArray(rawConsolidated.violations)
      ? rawConsolidated.violations
      : [];
  const violations: KriviaRegulatoryViolation[] = rawViolationsList.map((v) => {
    if (typeof v === 'string') return { norm: 'NORMA', description: v };
    const vr = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return {
      norm: String(vr.norm ?? vr.code ?? vr.rule ?? 'NORMA'),
      description: String(vr.description ?? vr.summary ?? vr.message ?? JSON.stringify(vr)),
      severity: typeof vr.severity === 'string' ? vr.severity : undefined,
    };
  });

  const rawNormsList = Array.isArray(rawReg.norms_evaluated)
    ? rawReg.norms_evaluated
    : Array.isArray(rawConsolidated.norms_evaluated)
      ? rawConsolidated.norms_evaluated
      : [];
  const rawMandatoryList = Array.isArray(rawReg.mandatory_actions)
    ? rawReg.mandatory_actions
    : Array.isArray(rawConsolidated.mandatory_actions)
      ? rawConsolidated.mandatory_actions
      : [];

  const regulatory_view: KriviaRegulatoryView = {
    consolidated_compliance: {
      status: normalizedComplianceStatus,
      summary:
        typeof rawConsolidated.summary === 'string' ? rawConsolidated.summary : undefined,
    },
    norms_evaluated: rawNormsList.map((n) => String(n)),
    violations,
    mandatory_actions: rawMandatoryList.map((a) =>
      typeof a === 'string'
        ? a
        : String(
            (a as Record<string, unknown>)?.action ??
              (a as Record<string, unknown>)?.description ??
              a
          )
    ),
    requires_permit_modification: Boolean(
      rawReg.requires_permit_modification ??
        rawConsolidated.requires_permit_modification ??
        rec.requires_permit_modification
    ),
  };

  const rawOpinions = Array.isArray(rec.specialist_opinions) ? rec.specialist_opinions : [];
  const specialist_opinions: KriviaSpecialistOpinion[] = rawOpinions.map((op, idx) => {
    const o = (op && typeof op === 'object' ? op : {}) as Record<string, unknown>;
    const rawCites = Array.isArray(o.rag_citations) ? o.rag_citations : [];
    const rag_citations: KriviaRagCitation[] = rawCites.map((c) => {
      if (typeof c === 'string') return { taxonomy_path: 'GraphRAG', document_title: c };
      const cr = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
      return {
        taxonomy_path: String(cr.taxonomy_path ?? cr.category ?? cr.norm ?? 'Normativa'),
        document_title: String(cr.document_title ?? cr.title ?? cr.source ?? 'Documento Técnico'),
        snippet:
          typeof cr.snippet === 'string'
            ? cr.snippet
            : typeof cr.excerpt === 'string'
              ? cr.excerpt
              : undefined,
      };
    });

    const concessions: string[] = Array.isArray(o.concessions)
      ? o.concessions.map((c) => String(c))
      : typeof o.concessions === 'string' && o.concessions.trim()
        ? [o.concessions.trim()]
        : [];

    return {
      agent_code: String(o.agent_code ?? o.specialty ?? `AG_${idx + 1}`).toUpperCase(),
      agent_name: String(o.agent_name ?? o.name ?? o.agent_code ?? `Agente ${idx + 1}`),
      final_status: String(o.final_status ?? o.status ?? 'OBSERVED').toUpperCase(),
      rule_violated:
        typeof o.rule_violated === 'string' && o.rule_violated.trim()
          ? o.rule_violated.trim()
          : undefined,
      technical_rationale: String(
        o.technical_rationale ?? o.rationale ?? o.summary ?? 'Evaluación completada.'
      ),
      proposed_adjustment:
        typeof o.proposed_adjustment === 'string' && o.proposed_adjustment.trim()
          ? o.proposed_adjustment.trim()
          : undefined,
      concessions,
      rag_citations,
    };
  });

  const rawSynth = (rec.orchestrator_synthesis && typeof rec.orchestrator_synthesis === 'object'
    ? rec.orchestrator_synthesis
    : {}) as Record<string, unknown>;
  const rawOptions = Array.isArray(rawSynth.options) ? rawSynth.options : [];
  const options: KriviaSynthesisOption[] = rawOptions.map((opt, idx) => {
    const o = (opt && typeof opt === 'object' ? opt : {}) as Record<string, unknown>;
    const optionId = String(o.option_id ?? o.id ?? `OPCION_${String.fromCharCode(65 + idx)}`);
    return {
      option_id: optionId,
      rank: Number(o.rank ?? idx + 1) || idx + 1,
      title: String(o.title ?? optionId),
      description: String(o.technical_description ?? o.description ?? ''),
      cost_usd: Number(o.cost_usd ?? o.cost_impact_usd ?? 0) || 0,
      delay_days: Number(o.delay_days ?? o.schedule_impact_days ?? 0) || 0,
      technical_viability: String(o.technical_viability ?? o.viability ?? 'ALTA'),
      regulatory_status: String(
        o.regulatory_status ?? o.compliance_status ?? 'COMPLIANT'
      ).toUpperCase(),
    };
  });

  const auditId = String(rec.audit_id ?? fallbackAuditId ?? '');
  const prId = String(
    rec.pr_id ??
      (rawSynth.pr_id as string | undefined) ??
      (auditId ? `PR-${auditId.slice(-6).toUpperCase()}` : 'PR-DXF-001')
  );

  return {
    audit_id: auditId,
    run_id: typeof rec.run_id === 'string' ? rec.run_id : undefined,
    pr_id: prId,
    status: String(rec.status ?? 'COMPLETED').toUpperCase(),
    duration_ms: Number(rec.duration_ms ?? rawMetrics.duration_ms ?? 0) || 0,
    master_conflict_svg_url:
      typeof rec.master_conflict_svg_url === 'string'
        ? rec.master_conflict_svg_url
        : typeof rec.master_svg_url === 'string'
          ? rec.master_svg_url
          : undefined,
    master_conflict_svg:
      typeof rec.master_conflict_svg === 'string' ? rec.master_conflict_svg : undefined,
    metrics: {
      elements_analyzed: Number(rawMetrics.elements_analyzed ?? 0) || 0,
      inconsistencies_total:
        Number(rawMetrics.inconsistencies_total ?? inconsistencies.length) ||
        inconsistencies.length,
      by_severity,
      regulatory_status: String(
        rawMetrics.regulatory_status ?? regulatory_view.consolidated_compliance.status
      ).toUpperCase(),
    },
    inconsistencies,
    regulatory_view,
    specialist_opinions,
    orchestrator_synthesis: {
      recommended_option_id: String(
        rawSynth.recommended_option_id ?? options[0]?.option_id ?? 'OPCION_A'
      ),
      summary: typeof rawSynth.summary === 'string' ? rawSynth.summary : undefined,
      options,
      rdi_draft_markdown: String(
        rawSynth.rdi_draft_markdown ?? rawSynth.rdi_markdown ?? ''
      ),
    },
  };
}

/**
 * Sanitizes external SVG markup from the API before rendering/downloading:
 * removes <script>, <foreignObject>, <iframe>, <object>, inline on* handlers, and javascript: URLs.
 */
export function sanitizeExternalSvg(rawSvg: string): string {
  if (!rawSvg || !rawSvg.trim()) return '';
  let clean = rawSvg.trim();
  clean = clean.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  clean = clean.replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '');
  clean = clean.replace(/<(iframe|object|embed|applet)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  clean = clean.replace(/<(iframe|object|embed|applet)\b[^>]*\/?>/gi, '');
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(/(href|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  clean = clean.replace(/(href|xlink:href)\s*=\s*(["'])\s*data:text\/html[^"']*\2/gi, '$1="#"');
  return clean;
}

/**
 * Generates a unique 5-digit PR authorization code (10000..99999) when a decision is approved.
 */
export function generateFiveDigitPrCode(
  seedInput: string,
  existingCodes: Iterable<string> = []
): string {
  const used = new Set(existingCodes);
  let hash = 2166136261;
  for (let i = 0; i < seedInput.length; i += 1) {
    hash ^= seedInput.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let num = 10000 + (Math.abs(hash) % 90000);
  let tries = 0;
  while (used.has(String(num)) && tries < 90000) {
    num = 10000 + ((num - 10000 + 7919) % 90000);
    tries += 1;
  }
  return String(num).padStart(5, '0');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

async function readErrorMessage(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  if (!text) return `HTTP ${res.status} ${res.statusText}`.trim();
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    const detail = json.detail ?? json.message ?? json.error;
    if (typeof detail === 'string') return `${detail} (HTTP ${res.status})`;
    if (Array.isArray(detail)) {
      return `${detail.map((d) => (typeof d === 'object' && d ? JSON.stringify(d) : String(d))).join('; ')} (HTTP ${res.status})`;
    }
  } catch {
    // plain text fallback
  }
  return `${text.slice(0, 220)} (HTTP ${res.status})`;
}

export interface StartDxfAuditParams {
  primaryFile: File;
  mergeFile?: File | null;
  clearHeightMinM: number;
  defaultLevel: string;
  requestedBy: string;
  runAgents: boolean;
  useBase64?: boolean;
  apiBase?: string;
}

export async function startKriviaDxfAuditAsync(
  params: StartDxfAuditParams
): Promise<KriviaAuditAsyncResponse> {
  const apiBase = params.apiBase || KRIVIA_API_BASE;

  if (params.useBase64) {
    const primaryBuf = await params.primaryFile.arrayBuffer();
    const additional_files: Array<{ filename: string; content_base64: string }> = [];
    if (params.mergeFile) {
      const mergeBuf = await params.mergeFile.arrayBuffer();
      additional_files.push({
        filename: params.mergeFile.name,
        content_base64: arrayBufferToBase64(mergeBuf),
      });
    }

    const res = await fetch(resolveKriviaHttpUrl('/dxf/audit/base64/async', apiBase), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: params.primaryFile.name,
        content_base64: arrayBufferToBase64(primaryBuf),
        additional_files,
        run_agents: params.runAgents,
        clear_height_min_m: params.clearHeightMinM,
        default_level: params.defaultLevel.trim() || 'P2',
        requested_by: params.requestedBy.trim() || 'Revisor Obra',
      }),
    });

    if (!res.ok) {
      throw new Error(await readErrorMessage(res));
    }
    const data = (await res.json()) as Record<string, unknown>;
    return normalizeAsyncAuditResponse(data);
  }

  const form = new FormData();
  form.append('file', params.primaryFile, params.primaryFile.name);
  if (params.mergeFile) {
    form.append('merge_file', params.mergeFile, params.mergeFile.name);
  }
  form.append('run_agents', params.runAgents ? 'true' : 'false');
  form.append('clear_height_min_m', String(params.clearHeightMinM));
  form.append('default_level', params.defaultLevel.trim() || 'P2');
  form.append('requested_by', params.requestedBy.trim() || 'Revisor Obra');

  const res = await fetch(resolveKriviaHttpUrl('/dxf/audit/file/async', apiBase), {
    method: 'POST',
    body: form,
  });

  // Seamless automatic fallback to Base64 JSON if an intermediate proxy rejects multipart
  if (res.status === 415) {
    return startKriviaDxfAuditAsync({ ...params, useBase64: true });
  }

  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }

  const data = (await res.json()) as Record<string, unknown>;
  return normalizeAsyncAuditResponse(data);
}

function normalizeAsyncAuditResponse(data: Record<string, unknown>): KriviaAuditAsyncResponse {
  const auditId = String(data.audit_id ?? '');
  const runId = String(data.run_id ?? '');
  return {
    audit_id: auditId,
    run_id: runId,
    status: normalizeRunStatus(data.status ?? 'RUNNING'),
    ws_url: String(data.ws_url ?? `/ws/runs/${runId}`),
    status_url: String(data.status_url ?? `/runs/${runId}/status`),
    audit_status_url:
      typeof data.audit_status_url === 'string' ? data.audit_status_url : undefined,
    result_url: String(data.result_url ?? `/dxf/audits/${auditId}`),
    master_svg_url: typeof data.master_svg_url === 'string' ? data.master_svg_url : undefined,
    progress: data.progress ? normalizeKriviaProgress(data.progress) : undefined,
  };
}

export async function pollKriviaRunStatus(
  statusUrl: string,
  apiBase: string = KRIVIA_API_BASE
): Promise<KriviaRunStatusResponse> {
  const res = await fetch(resolveKriviaHttpUrl(statusUrl, apiBase), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }
  const data = (await res.json()) as Record<string, unknown>;
  return {
    run_id: String(data.run_id ?? ''),
    audit_id: typeof data.audit_id === 'string' ? data.audit_id : undefined,
    status: normalizeRunStatus(data.status),
    result_url: typeof data.result_url === 'string' ? data.result_url : undefined,
    master_svg_url: typeof data.master_svg_url === 'string' ? data.master_svg_url : undefined,
    error: typeof data.error === 'string' ? data.error : undefined,
    detail: typeof data.detail === 'string' ? data.detail : undefined,
    progress: normalizeKriviaProgress(data.progress ?? data),
  };
}

export async function fetchKriviaAuditResult(
  resultUrl: string,
  fallbackAuditId = '',
  apiBase: string = KRIVIA_API_BASE
): Promise<KriviaAuditReport> {
  const res = await fetch(resolveKriviaHttpUrl(resultUrl, apiBase), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }
  const data = (await res.json()) as unknown;
  return normalizeKriviaReport(data, fallbackAuditId);
}

export async function fetchKriviaConflictSvg(
  svgUrl: string,
  apiBase: string = KRIVIA_API_BASE
): Promise<string> {
  const res = await fetch(resolveKriviaHttpUrl(svgUrl, apiBase), {
    method: 'GET',
    headers: { Accept: 'image/svg+xml, text/plain, */*' },
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }
  const raw = await res.text();
  return sanitizeExternalSvg(raw);
}

export async function approveKriviaProposal(
  prId: string,
  payload: {
    selected_option_id: string;
    approver_name: string;
    approver_role: string;
    justification: string;
  },
  apiBase: string = KRIVIA_API_BASE
): Promise<Record<string, unknown>> {
  const res = await fetch(
    resolveKriviaHttpUrl(`/proposals/${encodeURIComponent(prId)}/approve`, apiBase),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }
  return (await res.json().catch(() => ({ status: 'APPROVED' }))) as Record<string, unknown>;
}

export async function rejectKriviaProposal(
  prId: string,
  payload: {
    reviewer_name: string;
    reviewer_role: string;
    reason: string;
  },
  apiBase: string = KRIVIA_API_BASE
): Promise<Record<string, unknown>> {
  const res = await fetch(
    resolveKriviaHttpUrl(`/proposals/${encodeURIComponent(prId)}/reject`, apiBase),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }
  return (await res.json().catch(() => ({ status: 'REJECTED' }))) as Record<string, unknown>;
}

/**
 * Parses any uploaded ASCII .DXF text into 3D-extrudable entities for instant 3D preview.
 */
export function parseDxfTextFor3D(
  dxfText: string,
  sourceSlot: 'primary' | 'merge'
): ParsedDxfEntity3D[] {
  const lines = dxfText.split(/\r?\n/).map((l) => l.trim());
  const entities: ParsedDxfEntity3D[] = [];

  const colorForLayer = (layer: string, slot: 'primary' | 'merge'): string => {
    const up = layer.toUpperCase();
    if (up.includes('EST') || up.includes('VIGA') || up.includes('PILAR')) return '#1B5EF2';
    if (up.includes('SAN') || up.includes('SHAFT')) return '#08B6CE';
    if (up.includes('HVAC') || up.includes('CLIMA') || up.includes('DUCT')) return '#EA580C';
    if (up.includes('ELEC') || up.includes('BANDEJA')) return '#D97706';
    if (up.includes('PCI')) return '#DC2626';
    if (up.includes('ARQ') || up.includes('MURO') || up.includes('LOSA')) return '#64748B';
    return slot === 'primary' ? '#1B5EF2' : '#08B6CE';
  };

  let i = 0;
  let idx = 1;
  while (i < lines.length - 1) {
    if (
      lines[i] === '0' &&
      (lines[i + 1] === 'LWPOLYLINE' || lines[i + 1] === 'LINE' || lines[i + 1] === 'CIRCLE')
    ) {
      const etype = lines[i + 1];
      let layer = sourceSlot === 'primary' ? 'BASE_DXF' : 'MERGE_DXF';
      let elev = sourceSlot === 'primary' ? 0.2 : 2.4;
      let thickness = 0.45;
      let radius = 0.3;
      const xs: number[] = [];
      const ys: number[] = [];

      i += 2;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8' && v) layer = v;
        if (c === '38' || c === '30') {
          const n = Number.parseFloat(v);
          if (Number.isFinite(n)) elev = n;
        }
        if (c === '39') {
          const n = Number.parseFloat(v);
          if (Number.isFinite(n) && n > 0.02) thickness = n;
        }
        if (c === '10' || c === '11') {
          const n = Number.parseFloat(v);
          if (Number.isFinite(n)) xs.push(n);
        }
        if (c === '20' || c === '21') {
          const n = Number.parseFloat(v);
          if (Number.isFinite(n)) ys.push(n);
        }
        if (c === '40') {
          const n = Number.parseFloat(v);
          if (Number.isFinite(n) && n > 0.05) radius = n;
        }
        i += 2;
      }

      if (xs.length > 0 && ys.length > 0) {
        const minX = etype === 'CIRCLE' ? xs[0] - radius : Math.min(...xs);
        const maxX = etype === 'CIRCLE' ? xs[0] + radius : Math.max(...xs);
        const minY = etype === 'CIRCLE' ? ys[0] - radius : Math.min(...ys);
        const maxY = etype === 'CIRCLE' ? ys[0] + radius : Math.max(...ys);

        entities.push({
          id: `${layer}_${idx}`,
          layer,
          specialty: layer.split(/[-_]/)[0] || (sourceSlot === 'primary' ? 'BASE' : 'MERGE'),
          sourceSlot,
          x: minX,
          y: minY,
          width: Math.max(0.2, maxX - minX),
          depth: Math.max(0.2, maxY - minY),
          zBase: elev,
          height: Math.max(0.12, thickness),
          colorHex: colorForLayer(layer, sourceSlot),
        });
        idx += 1;
      }
      continue;
    }
    i += 2;
  }

  return entities;
}

function buildDxfAscii(
  rects: Array<{
    layer: string;
    x: number;
    y: number;
    w: number;
    d: number;
    z: number;
    h: number;
    label: string;
  }>
): string {
  const layers = Array.from(new Set(rects.map((r) => r.layer)));
  const out = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1015',
    '9',
    '$INSUNITS',
    '70',
    '6',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    String(layers.length),
  ];
  layers.forEach((l, i) => {
    out.push('0', 'LAYER', '2', l, '70', '0', '62', String((i % 7) + 1), '6', 'CONTINUOUS');
  });
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

  for (const r of rects) {
    out.push(
      '0',
      'LWPOLYLINE',
      '8',
      r.layer,
      '90',
      '4',
      '70',
      '1',
      '38',
      r.z.toFixed(3),
      '39',
      r.h.toFixed(3),
      '10',
      r.x.toFixed(3),
      '20',
      r.y.toFixed(3),
      '10',
      (r.x + r.w).toFixed(3),
      '20',
      r.y.toFixed(3),
      '10',
      (r.x + r.w).toFixed(3),
      '20',
      (r.y + r.d).toFixed(3),
      '10',
      r.x.toFixed(3),
      '20',
      (r.y + r.d).toFixed(3)
    );
    out.push(
      '0',
      'TEXT',
      '8',
      r.layer,
      '10',
      (r.x + 0.1).toFixed(3),
      '20',
      (r.y + r.d / 2).toFixed(3),
      '30',
      (r.z + r.h).toFixed(3),
      '40',
      '0.18',
      '1',
      r.label
    );
  }
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

export type SampleDxfPresetId = 'est_base' | 'san_merge' | 'hvac_merge' | 'elec_merge';

export const SAMPLE_DXF_PRESETS: Array<{
  id: SampleDxfPresetId;
  filename: string;
  specialty: string;
  slot: 'primary' | 'merge';
  description: string;
  content: string;
}> = [
  {
    id: 'est_base',
    filename: 'EST_PISO2_VIGA_V14_BASE.dxf',
    specialty: 'EST',
    slot: 'primary',
    description: 'Plano base estructural P2 (Losa, Pilares C1-C3, Viga V14 en zona crítica de corte)',
    content: buildDxfAscii([
      { layer: 'ARQ-LOSA-P2', x: 0, y: 0, w: 10, d: 6.4, z: 0, h: 0.16, label: 'LOSA_P2' },
      { layer: 'EST-PILAR', x: 0.3, y: 2.55, w: 0.45, d: 0.45, z: 0.16, h: 2.79, label: 'PILAR_C1' },
      { layer: 'EST-PILAR', x: 4.8, y: 2.55, w: 0.45, d: 0.45, z: 0.16, h: 2.79, label: 'PILAR_C2' },
      { layer: 'EST-PILAR', x: 9.25, y: 2.55, w: 0.45, d: 0.45, z: 0.16, h: 2.79, label: 'PILAR_C3' },
      { layer: 'EST-VIGA-V14', x: 0.75, y: 2.62, w: 8.5, d: 0.32, z: 2.35, h: 0.6, label: 'VIGA_V14' },
    ]),
  },
  {
    id: 'san_merge',
    filename: 'SAN_PISO2_SHAFT_S2_MERGE.dxf',
    specialty: 'SAN',
    slot: 'merge',
    description: 'Especialidad Sanitarias: Shaft S2 cruzando VIGA_V14 + colector sur',
    content: buildDxfAscii([
      { layer: 'SAN-SHAFT-S2', x: 3.15, y: 2.52, w: 0.72, d: 0.72, z: 0.16, h: 2.79, label: 'SHAFT_S2' },
      { layer: 'SAN-COLECTOR', x: 3.15, y: 3.24, w: 0.28, d: 2.1, z: 2.56, h: 0.22, label: 'COLECTOR_SAN' },
    ]),
  },
  {
    id: 'hvac_merge',
    filename: 'HVAC_PISO2_DUCTO_OGUC_MERGE.dxf',
    specialty: 'HVAC',
    slot: 'merge',
    description: 'Especialidad Clima/HVAC: Ducto troncal bajo 2.45m OGUC + bancada UMA',
    content: buildDxfAscii([
      { layer: 'HVAC-DUCTO-P2', x: 1.2, y: 4.15, w: 6.8, d: 0.65, z: 2.38, h: 0.42, label: 'DUCTO_HVAC_P2' },
      { layer: 'HVAC-UMA', x: 5.8, y: 1.55, w: 1.5, d: 0.9, z: 2.48, h: 0.42, label: 'EQUIPO_UMA_01' },
    ]),
  },
  {
    id: 'elec_merge',
    filename: 'ELEC_PISO2_BANDEJA_LIMPIA_MERGE.dxf',
    specialty: 'ELEC',
    slot: 'merge',
    description: 'Especialidad Eléctrica: Bandeja portaconductores en corredor libre (Z=2.66m)',
    content: buildDxfAscii([
      { layer: 'ELEC-BANDEJA-P2', x: 1.0, y: 5.25, w: 7.8, d: 0.38, z: 2.66, h: 0.14, label: 'BANDEJA_ELEC_P2' },
      { layer: 'ELEC-TABLERO', x: 8.1, y: 0.35, w: 0.6, d: 0.28, z: 1.15, h: 0.95, label: 'TABLERO_TD_P2' },
    ]),
  },
];

export function createSampleDxfFile(presetId: SampleDxfPresetId): File {
  const preset = SAMPLE_DXF_PRESETS.find((p) => p.id === presetId) ?? SAMPLE_DXF_PRESETS[0];
  return new File([preset.content], preset.filename, { type: 'application/dxf' });
}

export function createSeedApprovedDxfCommits(): DxfApprovedCommitEntry[] {
  return [
    {
      id: 'CMT-003',
      sha: '8f4c21a',
      prCode: '38107',
      revision: 'Rev-B',
      filename: 'EST_PISO2_VIGA_V14_BASE.dxf',
      mergeFilename: 'ELEC_PISO2_BANDEJA_LIMPIA_MERGE.dxf',
      optionId: 'OPCION_A',
      approverName: 'Rodrigo Tobar (SUPER_ADMIN)',
      timestamp: '2026-12-13 17:30',
      summary: 'Merge aprobado EST + ELEC Piso 2 (0 choques · cumplimiento RIC/OGUC)',
      dxfContent: SAMPLE_DXF_PRESETS[0].content,
    },
    {
      id: 'CMT-002',
      sha: '4d9a70e',
      prCode: '24915',
      revision: 'Rev-A.1',
      filename: 'EST_PISO2_VIGA_V14_BASE.dxf',
      optionId: 'OPCION_A',
      approverName: 'Carolina Valdés (PROJECT_DIRECTOR)',
      timestamp: '2026-12-12 14:40',
      summary: 'Consolidación estructural VIGA_V14 y pilares C1-C3 en formato primario .DXF',
      dxfContent: SAMPLE_DXF_PRESETS[0].content,
    },
    {
      id: 'CMT-001',
      sha: '1a0e55b',
      prCode: '10482',
      revision: 'Rev-A',
      filename: 'ARQ_PISO2_EJES_BASE.dxf',
      optionId: 'CLEAN_MERGE',
      approverName: 'Rodrigo Tobar (SUPER_ADMIN)',
      timestamp: '2026-12-10 09:15',
      summary: 'Commit inicial DXF Arquitectura Piso 2 (ejes A-C / 1-3)',
      dxfContent: SAMPLE_DXF_PRESETS[0].content,
    },
  ];
}
