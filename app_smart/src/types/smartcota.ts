export type KnownSpecialtyCode = 'ARQ' | 'EST' | 'SAN' | 'HVAC' | 'PCI' | 'REG' | 'COSTO' | 'ELEC';
export type SpecialtyCode = KnownSpecialtyCode | (string & {});

export type OperationMode = 'EMULATED' | 'LIVE';
export type LatencyMode = 'FAST' | 'REALISTIC';
export type MainView =
  | 'approvals'
  | 'projects'
  | 'unifier'
  | 'comms'
  | 'decision'
  | 'contracts'
  | 'governance';

export interface BBox2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ProjectElement {
  id: string;
  name: string;
  specialty: SpecialtyCode;
  kind: 'shaft' | 'beam' | 'ceiling' | 'duct' | 'room' | 'wall' | 'sprinkler';
  level: string;
  axes_ref: string;
  bbox_2d: BBox2D;
  elevation_z_m: number;
  height_m: number;
  critical_shear_zone?: boolean;
  current_load_kn?: number;
  max_load_kn?: number;
  clear_height_min_m?: number;
  plenum_bottom_m?: number;
  plenum_top_m?: number;
  description: string;
}

export interface InterfaceContract {
  id: string;
  title: string;
  owner_specialty: SpecialtyCode;
  bound_specialties: SpecialtyCode[];
  element_ids: string[];
  level: string;
  parameter: string;
  rule_expression: string;
  min_value?: number;
  max_value?: number;
  unit: string;
  norm_reference: string;
  status: 'ACTIVE' | 'AT_RISK' | 'VIOLATED';
  notes: string;
}

export interface BudgetLineItem {
  code: string;
  specialty: SpecialtyCode;
  description: string;
  unit_cost_usd: number;
  schedule_days: number;
}

export interface RevisionEntry {
  revision: string;
  timestamp: string;
  summary: string;
  pr_id?: string;
  approver?: string;
}

export interface ProjectState {
  project_id: string;
  project_name: string;
  scenario_id: 'shaft_s2' | 'cielo_p2' | 'sobrecarga_v14';
  revision: string;
  slab_top_z_m: number;
  oguc_clear_height_min_m: number;
  elements: ProjectElement[];
  contracts: InterfaceContract[];
  budget_items: BudgetLineItem[];
  revision_history: RevisionEntry[];
  active_workstream?: {
    id: string;
    name: string;
    tenant_id: string;
    allowed_specialties: SpecialtyCode[];
  };
}

export interface ScenarioSummary {
  id: 'shaft_s2' | 'cielo_p2' | 'sobrecarga_v14';
  code: string;
  title: string;
  short_label: string;
  description: string;
  default_proposal: ChangeProposalRequest;
}

export interface ChangeProposalRequest {
  element_id: string;
  delta_x_m: number;
  delta_y_m: number;
  delta_z_m: number;
  delta_load_kn: number;
  reason: string;
  requested_by?: string;
  source_rdi?: string;
}

export interface ShapelyClash {
  target_element_id: string;
  colliding_element_id: string;
  colliding_specialty: SpecialtyCode;
  overlaps: boolean;
  overlap_x_cm: number;
  overlap_y_cm: number;
  clearance_cm: number;
  overlap_bbox: BBox2D | null;
  violates_critical_shear: boolean;
}

export interface PlenumCheck {
  evaluated: boolean;
  slope_pct: number;
  pipe_diameter_m: number;
  fitting_allowance_m: number;
  vertical_drop_cm: number;
  resulting_clear_height_m: number;
  min_clear_height_m: number;
  hvac_plenum_range_m: [number, number];
  invades_hvac_plenum: boolean;
  violates_oguc_height: boolean;
  invasion_band_z_m: [number, number] | null;
}

export interface LoadCheck {
  evaluated: boolean;
  element_id: string;
  current_load_kn: number;
  delta_load_kn: number;
  resulting_load_kn: number;
  max_load_kn: number;
  utilization_pct: number;
  limit_pct: number;
  exceeds_limit: boolean;
}

export interface DeterministicReport {
  verdict: 'CONFLICTO FÍSICO' | 'SIN CHOQUE DURO';
  has_hard_conflict: boolean;
  clashes: ShapelyClash[];
  plenum: PlenumCheck;
  load: LoadCheck;
  violated_contract_ids: string[];
  conflict_svg: string;
  summary_text: string;
}

export interface RagCitation {
  doc_id: string;
  source: string;
  section: string;
  category: 'TECHNICAL' | 'REGULATORY';
  question_asked: string;
  excerpt: string;
}

export interface SpecialistVerdict {
  round: 1 | 2;
  thread_id: string;
  specialty: SpecialtyCode;
  stance: 'APPROVE' | 'CONDITIONAL' | 'REJECT';
  summary: string;
  findings: string[];
  concession?: string;
  duration_ms: number;
  rag_calls: number;
  citations: RagCitation[];
}

export interface RankedOption {
  option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
  rank: number;
  title: string;
  technical_description: string;
  technical_viability: 'ALTA' | 'MEDIA' | 'BAJA';
  regulatory_status: 'COMPLIANT' | 'CONDITIONAL' | 'NON_COMPLIANT';
  cost_usd: number;
  delay_days: number;
  recommended_delta_x_m: number;
  recommended_delta_y_m: number;
  recommended_delta_z_m: number;
  recommended_delta_load_kn: number;
  score: number;
  partidas_afectadas: string[];
}

export interface RegulatorySummary {
  status: 'COMPLIANT' | 'CONDITIONAL' | 'NON_COMPLIANT';
  norms_evaluated: string[];
  violations: string[];
  requires_building_permit_mod: boolean;
  permit_rationale: string;
}

export interface OrchestratorSynthesis {
  regulatory: RegulatorySummary;
  options: RankedOption[];
  recommended_option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
  consistency_alerts: string[];
  executive_summary: string;
}

export interface DispatchedNotification {
  id: string;
  channel: 'EMAIL' | 'WHATSAPP';
  recipient_name: string;
  recipient_contact: string;
  specialty: SpecialtyCode | 'DIRECCION';
  status: 'SENT' | 'DELIVERED' | 'QUEUED';
  message: string;
  timestamp: string;
}

export interface EngineeringPR {
  pr_id: string;
  created_at: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  scenario_id: string;
  proposal: ChangeProposalRequest;
  deterministic_report: DeterministicReport;
  synthesis: OrchestratorSynthesis;
  selected_option_id?: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
  approver_name?: string;
  approver_role?: string;
  decision_notes?: string;
  decided_at?: string;
  conflict_svg: string;
  rdi_markdown: string;
  notifications_dispatched: DispatchedNotification[];
}

export interface TraceEvent {
  id: string;
  timestamp: string;
  thread?: string;
  stage:
    | 'DETERMINISTIC_AUDIT'
    | 'CONVENING'
    | 'ROUND_1'
    | 'ROUND_2'
    | 'ORCHESTRATOR'
    | 'PR_READY';
  specialty?: SpecialtyCode;
  message: string;
  duration_ms?: number;
  rag_calls?: number;
  status?: 'running' | 'done';
}

export interface SpecialtyDoc {
  id: string;
  title: string;
  filename: string;
  uploaded_at: string;
  chunks: number;
  category: 'TECHNICAL' | 'REGULATORY';
}

export interface SpecialtyManifest {
  code: SpecialtyCode;
  name: string;
  lead_role: string;
  active: boolean;
  docs: SpecialtyDoc[];
}

export interface IngestionResult {
  status: 'EXTRACTED' | 'NEEDS_CLARIFICATION';
  confidence_pct: number;
  source_label: string;
  extracted_entities: {
    element_id?: string;
    level?: string;
    axes_ref?: string;
    discipline?: SpecialtyCode;
  };
  extracted_proposal?: ChangeProposalRequest;
  clarification_questions?: string[];
  raw_excerpt: string;
}

export interface DependencyEdge {
  id: string;
  from: string;
  to: string;
  relation: 'location' | 'elevation' | 'capacity' | 'contract';
  label: string;
  critical: boolean;
}

export interface ElementDependencyView {
  backend: 'neo4j' | 'in_memory';
  element_id: string;
  tenant_id: string;
  nodes: Array<{
    id: string;
    label: string;
    kind: 'element' | 'contract' | 'room' | 'budget';
    specialty: SpecialtyCode;
    detail: string;
  }>;
  edges: DependencyEdge[];
}

export type RbacRole =
  | 'SUPER_ADMIN'
  | 'TENANT_ADMIN'
  | 'PROJECT_DIRECTOR'
  | 'SPECIALIST_LEAD'
  | 'REGULATORY_AUDITOR'
  | 'FIELD_ENGINEER'
  | 'VIEWER';

export interface TenantMembership {
  tenant_id: string;
  tenant_name: string;
  role: RbacRole;
}

export interface AuthContext {
  authenticated: boolean;
  email: string;
  full_name: string;
  active_tenant_id: string;
  active_role: RbacRole;
  memberships: TenantMembership[];
  permissions: string[];
}

export interface HealthStatus {
  ok: boolean;
  mode: OperationMode;
  version: string;
  postgres: { connected: boolean; dialect: string };
  graph: { connected: boolean; engine: string };
  llm: { model_id: string; provider: string };
  hierarchical_rag: { enabled: boolean; indexed_docs: number };
  latency_ms: number;
  error?: string;
}

export interface RuntimeConfig {
  mode: OperationMode;
  apiBaseUrl: string;
  latencyMode: LatencyMode;
}

// Admin Multi-Tenant types
export interface AdminTenant {
  id: string;
  name: string;
  type: 'Constructora' | 'Inmobiliaria' | 'Ingeniería' | 'Subcontratista' | 'Inspección';
  rut: string;
  specialties: SpecialtyCode[];
  created_at: string;
}

export interface AdminUser {
  id: string;
  full_name: string;
  email: string;
  whatsapp: string;
  memberships: TenantMembership[];
}

export interface WorkstreamAssignment {
  user_id: string;
  user_name: string;
  specialty: SpecialtyCode;
  notify_email: boolean;
  notify_whatsapp: boolean;
}

export interface AdminWorkstream {
  id: string;
  name: string;
  allowed_specialties: SpecialtyCode[];
  assignments: WorkstreamAssignment[];
}

export interface AdminProject {
  id: string;
  tenant_id: string;
  name: string;
  code: string;
  template: 'shaft_s2' | 'cielo_p2' | 'sobrecarga_v14';
  revision: string;
  workstreams: AdminWorkstream[];
}

export interface PrecedentItem {
  id: string;
  title: string;
  discipline: SpecialtyCode;
  element_type: string;
  rule_learned: string;
  norm_ref: string;
  cost_saved_usd: number;
  created_at: string;
  author: string;
}

export interface TelemetrySummary {
  total_runs: number;
  avg_latency_ms: number;
  validation_pass_rate_pct: number;
  active_traces: number;
  avg_rag_calls_per_run: number;
  prevented_rework_usd: number;
}

// --- Anexo v1.0.0: Distributed Docker + MCP Agents & Live WebSocket Radar ---

export type AgentExecutionMode = 'DOCKER REMOTE' | 'LOCAL';
export type AgentHealthStatus = 'HEALTHY' | 'UNREACHABLE' | 'UNKNOWN';

export interface DistributedAgent {
  code: string;
  name: string;
  mode: AgentExecutionMode;
  enabled: boolean;
  health_status: AgentHealthStatus;
  capabilities_summary: string;
  service_url: string;
  mcp_url: string;
  rag_scopes: string[];
  triggers: string[];
  latency_ms?: number;
  last_synced_at?: string;
  last_health_check_at?: string;
}

export interface CreateDistributedAgentPayload {
  code: string;
  name: string;
  service_url: string;
  mcp_url: string;
  rag_scopes: string[];
  triggers: string[];
}

export interface AsyncEvaluationLaunch {
  run_id: string;
  ws_url: string;
}

export type LiveWsConnectionState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'EMULATED';

export type LiveAgentPhase = 'IDLE' | 'THINKING' | 'MCP_CALL' | 'MCP_RESULT' | 'VERDICT';
export type LiveAgentVerdictStatus = 'OK' | 'CONDITIONAL' | 'CONFLICT';

export interface ConvenedAgentDescriptor {
  code: string;
  name: string;
  mode: AgentExecutionMode;
  capabilities_summary: string;
  service_url?: string;
  mcp_url?: string;
}

export interface LiveRadarAgentState {
  code: string;
  name: string;
  mode: AgentExecutionMode;
  capabilities_summary: string;
  service_url?: string;
  mcp_url?: string;
  phase: LiveAgentPhase;
  status_label: string;
  taxonomy_path?: string;
  rag_question?: string;
  retrieved_doc_title?: string;
  retrieved_doc_section?: string;
  verdict_status?: LiveAgentVerdictStatus;
  verdict_summary?: string;
  duration_ms?: number;
  rag_calls: number;
  updated_at?: string;
}

export type LiveRadarEventType =
  | 'mesa.convened'
  | 'agent.started'
  | 'agent.thinking'
  | 'agent.mcp_call'
  | 'agent.mcp_result'
  | 'agent.verdict'
  | 'orchestrator.synthesizing'
  | 'pr.ready'
  | 'deterministic.report';

export interface LiveRadarEvent {
  event_id: string;
  run_id: string;
  type: LiveRadarEventType;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface LiveRadarState {
  run_id: string | null;
  agents: LiveRadarAgentState[];
  orchestrator_status: 'IDLE' | 'SYNTHESIZING' | 'READY';
  orchestrator_message?: string;
  events: LiveRadarEvent[];
  seen_event_ids: string[];
  pr_ready: boolean;
  replayed: boolean;
}

/* ===========================
 * IT-BIM Governance Models (IT-01 .. IT-04)
 * =========================== */

export interface MacLeamyImpact {
  scenario_id: ProjectState['scenario_id'];
  design_cost_usd: number;
  field_cost_usd: number;
  net_savings_usd: number;
  design_days: number;
  field_days: number;
  days_protected: number;
  cost_multiplier: number;
  stage_label: string;
}

export interface BepContractVerdict {
  bep_clause: string;
  eir_reference: string;
  responsible_party: string;
  responsible_specialty: SpecialtyCode;
  scope_status: 'DENTRO_DE_ALCANCE' | 'RIESGO_ADICIONAL';
  change_order_risk_usd: number;
  violated_contract_refs: string[];
  rationale: string;
  rfi_subject: string;
  rfi_draft_markdown: string;
}

export interface PrioritizedConflictItem {
  scenario_id: ProjectState['scenario_id'];
  rank: number;
  title: string;
  severity: 'CRITICO' | 'ALTO' | 'MEDIO';
  responsible_specialty: SpecialtyCode;
  responsible_party: string;
  scope_status: 'DENTRO_DE_ALCANCE' | 'RIESGO_ADICIONAL';
  field_cost_usd: number;
  field_days: number;
  design_cost_usd: number;
  change_order_risk_usd: number;
  bep_clause: string;
  active: boolean;
}

export interface McpCommandResult {
  command: string;
  target_scenario_id?: ProjectState['scenario_id'];
  focus_element_id?: string;
  switch_viewer_mode?: '3d' | '2d';
  trigger_evaluation: boolean;
  highlight_bep: boolean;
  create_bcf_draft: boolean;
  mcp_tool_calls: string[];
  summary: string;
}

export interface CdeDeliverableAudit {
  id: string;
  discipline: SpecialtyCode;
  subcontractor: string;
  filename: string;
  midp_milestone: string;
  uploaded_at: string;
  required_lod: number;
  detected_lod: number;
  loi_completeness_pct: number;
  copy_paste_risk: 'BAJO' | 'MEDIO' | 'ALTO';
  status: 'APROBADO' | 'OBSERVADO' | 'RECHAZADO';
  findings: string[];
  source_format?: UnifiedSourceFormat;
  canonical_layer?: CanonicalDataLayer;
}

export type UnifiedSourceFormat =
  | 'RVT'
  | 'IFC'
  | 'NWF'
  | 'MESH_3D'
  | 'DXF'
  | 'XLSX'
  | 'PDF'
  | 'DOCX'
  | 'IMG_RDI';

export type CanonicalDataLayer =
  | '3D_FEDERATED'
  | '2D_CAD'
  | 'BUDGET_MATRIX'
  | 'CONTRACT_REGULATORY'
  | 'FIELD_EVIDENCE';

export interface ApprovalQueueItem {
  id: string;
  scenario_id: ProjectState['scenario_id'];
  element_id: string;
  title: string;
  project_name: string;
  milestone_code: string;
  due_in_days: number;
  responsible_specialty: SpecialtyCode;
  responsible_party: string;
  bep_clause: string;
  scope_status: 'DENTRO_DE_ALCANCE' | 'RIESGO_ADICIONAL';
  change_order_risk_usd: number;
  design_cost_usd: number;
  field_cost_usd: number;
  savings_usd: number;
  days_protected: number;
  recommended_option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
  recommended_summary: string;
  agents_consensus: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decided_by?: string;
  decided_at?: string;
  decision_note?: string;
}

export interface MidpMilestone {
  id: string;
  code: string;
  title: string;
  due_date: string;
  due_in_days: number;
  status: 'COMPLETADO' | 'EN_PLAZO' | 'EN_RIESGO';
  progress_pct: number;
  required_disciplines: SpecialtyCode[];
  blocking_items: string[];
  recommended_action: 'approvals' | 'unifier' | 'decision';
}

export interface TenantProjectPortfolioItem {
  id: string;
  tenant_id: string;
  name: string;
  code: string;
  active_scenario_id: ProjectState['scenario_id'];
  next_milestone: string;
  due_in_days: number;
  progress_pct: number;
  pending_approvals: number;
  pending_deliverables: number;
  protected_savings_usd: number;
  at_risk_usd: number;
  status: 'EN_PLAZO' | 'EN_RIESGO';
}

export interface BudgetConfidenceReport {
  confidence_pct: number;
  gate_status: 'APROBADO' | 'CONDICIONAL' | 'BLOQUEADO';
  approved_count: number;
  rejected_count: number;
  observed_count: number;
  headline: string;
  blocking_reasons: string[];
}

export interface BcfTicket {
  id: string;
  created_at: string;
  scenario_id: ProjectState['scenario_id'];
  element_id: string;
  title: string;
  assigned_specialty: SpecialtyCode;
  bep_clause: string;
  status: 'OPEN' | 'RESOLVED';
  savings_usd: number;
  source: 'PR_APPROVAL' | 'MCP_COMMAND';
}

export interface ItBimIterationRecord {
  id: string;
  title: string;
  bim_layer: string;
  pillars: string[];
  hypothesis: string;
  simplification_rule: string;
  acceptance_demo: string;
  gate_status: 'PROPUESTA' | 'EN_CONSTRUCCION' | 'VERIFICADA_EN_DEMO' | 'CONGELADA';
}


