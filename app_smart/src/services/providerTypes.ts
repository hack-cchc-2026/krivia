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

export interface StreamCallbacks {
  onTrace: (event: TraceEvent) => void;
  onDeterministicReport: (report: DeterministicReport) => void;
  onConvenedSpecialties: (specialties: SpecialtyCode[]) => void;
  onRound1Verdict: (verdict: SpecialistVerdict) => void;
  onRound2Verdict: (verdict: SpecialistVerdict) => void;
  onOrchestratorSynthesis: (synthesis: OrchestratorSynthesis) => void;
  onPrReady: (pr: EngineeringPR) => void;
  onRunLaunched?: (launch: AsyncEvaluationLaunch) => void;
  onLiveRadarEvent?: (event: LiveRadarEvent) => void;
  onError?: (err: Error) => void;
}

export interface SmartCotaDataProvider {
  checkHealth(): Promise<HealthStatus>;
  login(email: string, password: string, demoRoleOverride?: RbacRole): Promise<{ access_token: string; context: AuthContext }>;
  getMe(): Promise<AuthContext>;
  getScenarios(): Promise<ScenarioSummary[]>;
  loadScenario(scenarioId: ProjectState['scenario_id'], reset?: boolean): Promise<ProjectState>;
  getProjectState(): Promise<ProjectState>;
  getElementDependencies(elementId: string): Promise<ElementDependencyView>;
  createContract(contract: InterfaceContract): Promise<InterfaceContract>;
  updateContract(contractId: string, patch: Partial<InterfaceContract>): Promise<InterfaceContract>;
  getSpecialties(): Promise<SpecialtyManifest[]>;
  plugSpecialty(manifest: SpecialtyManifest): Promise<SpecialtyManifest>;
  uploadSpecialtyDoc(code: SpecialtyCode, file: File, title?: string): Promise<SpecialtyDoc>;
  ingestText(text: string, requestedBy?: string, sourceDocument?: string): Promise<IngestionResult>;
  ingestFile(file: File, notes?: string, requestedBy?: string): Promise<IngestionResult>;
  bootstrapDxf(file: File): Promise<{ state: ProjectState; dxf_summary: string }>;
  evaluateProposalAsync(proposal: ChangeProposalRequest): Promise<AsyncEvaluationLaunch>;
  getRunEvents(runId: string): Promise<LiveRadarEvent[]>;
  evaluateProposalStream(
    proposal: ChangeProposalRequest,
    callbacks: StreamCallbacks,
    signal?: AbortSignal,
    latencyMode?: LatencyMode
  ): Promise<void>;
  listProposals(): Promise<EngineeringPR[]>;
  approveProposal(
    prId: string,
    payload: {
      selected_option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
      approver_name: string;
      approver_role: string;
      justification: string;
    }
  ): Promise<{ pr: EngineeringPR; state: ProjectState }>;
  rejectProposal(
    prId: string,
    payload: { reviewer_name: string; reviewer_role: string; reason: string }
  ): Promise<EngineeringPR>;

  // Admin Multi-Tenant
  listTenants(): Promise<AdminTenant[]>;
  createTenant(tenant: Omit<AdminTenant, 'id' | 'created_at'>): Promise<AdminTenant>;
  listUsers(): Promise<AdminUser[]>;
  createUser(user: {
    full_name: string;
    email: string;
    whatsapp: string;
    password: string;
    tenant_id: string;
    role: RbacRole;
  }): Promise<AdminUser>;
  addUserMembership(userId: string, tenantId: string, role: RbacRole): Promise<AdminUser>;
  listAdminProjects(): Promise<AdminProject[]>;
  createAdminProject(payload: {
    tenant_id: string;
    name: string;
    code: string;
    template: ProjectState['scenario_id'];
  }): Promise<AdminProject>;
  createWorkstream(
    projectId: string,
    payload: { name: string; allowed_specialties: SpecialtyCode[] }
  ): Promise<AdminWorkstream>;
  assignUserToWorkstream(
    projectId: string,
    workstreamId: string,
    assignment: WorkstreamAssignment
  ): Promise<AdminWorkstream>;
  activateProjectWorkstream(
    projectId: string,
    workstreamId?: string
  ): Promise<{ state: ProjectState; tenant_id: string }>;
  listNotifications(): Promise<DispatchedNotification[]>;
  sendTestNotification(payload: {
    channel: 'EMAIL' | 'WHATSAPP';
    recipient_name: string;
    recipient_contact: string;
    specialty: SpecialtyCode | 'DIRECCION';
    message: string;
  }): Promise<DispatchedNotification>;

  // Admin Distributed Agents (Docker + MCP)
  listAgents(): Promise<DistributedAgent[]>;
  createAgent(payload: CreateDistributedAgentPayload): Promise<DistributedAgent>;
  syncAgentCard(code: string): Promise<DistributedAgent>;
  healthCheckAgents(): Promise<DistributedAgent[]>;
  patchAgent(code: string, patch: { enabled: boolean }): Promise<DistributedAgent>;

  // Memory, Telemetry, Ask
  listPrecedents(): Promise<PrecedentItem[]>;
  createPrecedent(payload: Omit<PrecedentItem, 'id' | 'created_at'>): Promise<PrecedentItem>;
  getTelemetrySummary(): Promise<TelemetrySummary>;
  askAssistant(question: string): Promise<{ answer: string; references: string[] }>;

  resetDemo(): void;
}
