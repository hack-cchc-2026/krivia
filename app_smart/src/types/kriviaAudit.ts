export type KriviaRunStatus = 'QUEUED' | 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export type KriviaAgentState =
  | 'QUEUED'
  | 'ANALYZING'
  | 'CALLING_MCP'
  | 'MCP_ANSWERED'
  | 'RETRYING'
  | 'COMPLETED'
  | 'FAILED';

export interface KriviaAgentActivity {
  agent_code: string;
  agent_name: string;
  state: KriviaAgentState;
  label: string;
  progress_pct?: number;
  updated_at?: string;
}

export interface KriviaProgress {
  progress_pct: number;
  elapsed_seconds: number;
  eta_seconds: number | null;
  status_message: string;
  stage: string;
  agents_activity: KriviaAgentActivity[];
}

export interface KriviaAuditAsyncResponse {
  audit_id: string;
  run_id: string;
  status: KriviaRunStatus;
  ws_url: string;
  status_url: string;
  audit_status_url?: string;
  result_url: string;
  master_svg_url?: string;
  progress?: KriviaProgress;
}

export interface KriviaRunStatusResponse {
  run_id: string;
  audit_id?: string;
  status: KriviaRunStatus;
  result_url?: string;
  master_svg_url?: string;
  error?: string;
  detail?: string;
  progress: KriviaProgress;
}

export interface KriviaLiveEvent {
  id: string;
  timestamp: string;
  event: string;
  actor: string;
  summary: string;
  status?: KriviaRunStatus;
  payload?: Record<string, unknown>;
  progress?: KriviaProgress;
}

export type KriviaSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface KriviaInconsistency {
  id: string;
  severity: KriviaSeverity;
  issue_type: string;
  element_id: string;
  discipline: string;
  other_element_id: string;
  summary: string;
}

export interface KriviaRegulatoryViolation {
  norm: string;
  description: string;
  severity?: string;
}

export interface KriviaRegulatoryView {
  consolidated_compliance: {
    status: 'COMPLIANT' | 'CONDITIONAL' | 'NON_COMPLIANT';
    summary?: string;
  };
  norms_evaluated: string[];
  violations: KriviaRegulatoryViolation[];
  mandatory_actions: string[];
  requires_permit_modification: boolean;
}

export interface KriviaRagCitation {
  taxonomy_path: string;
  document_title: string;
  snippet?: string;
}

export interface KriviaSpecialistOpinion {
  agent_code: string;
  agent_name: string;
  final_status: string;
  rule_violated?: string;
  technical_rationale: string;
  proposed_adjustment?: string;
  concessions: string[];
  rag_citations: KriviaRagCitation[];
}

export interface KriviaSynthesisOption {
  option_id: string;
  rank: number;
  title: string;
  description: string;
  cost_usd: number;
  delay_days: number;
  technical_viability: string;
  regulatory_status: string;
}

export interface KriviaOrchestratorSynthesis {
  recommended_option_id: string;
  summary?: string;
  options: KriviaSynthesisOption[];
  rdi_draft_markdown: string;
}

export interface KriviaAuditMetrics {
  elements_analyzed: number;
  inconsistencies_total: number;
  by_severity: Record<KriviaSeverity, number>;
  regulatory_status: string;
}

export interface KriviaAuditReport {
  audit_id: string;
  run_id?: string;
  pr_id: string;
  status: string;
  duration_ms: number;
  master_conflict_svg_url?: string;
  master_conflict_svg?: string;
  metrics: KriviaAuditMetrics;
  inconsistencies: KriviaInconsistency[];
  regulatory_view: KriviaRegulatoryView;
  specialist_opinions: KriviaSpecialistOpinion[];
  orchestrator_synthesis: KriviaOrchestratorSynthesis;
}

export interface ParsedDxfEntity3D {
  id: string;
  layer: string;
  specialty: string;
  sourceSlot: 'primary' | 'merge';
  x: number;
  y: number;
  width: number;
  depth: number;
  zBase: number;
  height: number;
  colorHex: string;
}

export interface DxfApprovedCommitEntry {
  id: string;
  sha: string;
  prCode: string;
  revision: string;
  filename: string;
  mergeFilename?: string;
  optionId: string;
  approverName: string;
  timestamp: string;
  summary: string;
  dxfContent: string;
}
