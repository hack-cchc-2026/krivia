import {
  buildAuthContextFromAccount,
  findDemoAccountByEmail,
  ROLE_PERMISSIONS_MAP,
  validateDemoCredentials,
} from '../engine/demoAuth';
import {
  generateRdiMarkdown,
  parseRdiText,
  rankEngineeringOptions,
  runDeterministicAudit,
} from '../engine/deterministic';
import {
  createInitialAdminProjects,
  createInitialAdminUsers,
  createInitialNotifications,
  createInitialPrecedents,
  createInitialSpecialties,
  createInitialTelemetry,
  createInitialTenants,
  createProjectState,
  SCENARIOS,
} from '../engine/seedData';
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
  RankedOption,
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

const RUN_EVENTS_STORAGE_PREFIX = 'smartcota_run_events_v1_';

function createInitialDistributedAgents(): DistributedAgent[] {
  const syncedAt = '2026-12-08 18:10';
  return [
    {
      code: 'ELEC',
      name: 'Electricidad y Corrientes Débiles',
      mode: 'DOCKER REMOTE',
      enabled: true,
      health_status: 'HEALTHY',
      capabilities_summary:
        'Este agente es capaz de auditar canalizaciones, bandejas portaconductores, distancias mínimas a shafts húmedos y cumplimiento de Pliegos RIC N°04 y N°05 (SEC).',
      service_url: 'http://agent-elec:8011',
      mcp_url: 'http://mcp-rag:8100/elec',
      rag_scopes: ['cl/sec/ric-04/canalizaciones', 'cl/sec/ric-05/protecciones', 'eett/elec/bandejas-p2'],
      triggers: ['shaft', 'cielo', 'bandeja', 'tablero', 'electricidad'],
      latency_ms: 42,
      last_synced_at: syncedAt,
      last_health_check_at: syncedAt,
    },
    {
      code: 'REG',
      name: 'Regulatorio OGUC / DOM',
      mode: 'DOCKER REMOTE',
      enabled: true,
      health_status: 'HEALTHY',
      capabilities_summary:
        'Este agente es capaz de verificar cumplimiento OGUC Art. 4.1.1 (alturas libres), Art. 5.1.17 (modificación de permiso) y exigencias de recepción final municipal.',
      service_url: 'http://agent-reg:8012',
      mcp_url: 'http://mcp-rag:8100/reg',
      rag_scopes: ['cl/minvu/oguc/art-4-1-1', 'cl/minvu/oguc/art-5-1-17', 'dom/permisos'],
      triggers: ['altura', 'cielo', 'permiso', 'evacuacion', 'viga'],
      latency_ms: 36,
      last_synced_at: syncedAt,
      last_health_check_at: syncedAt,
    },
    {
      code: 'EST',
      name: 'Estructuras Hormigón y Acero',
      mode: 'DOCKER REMOTE',
      enabled: true,
      health_status: 'HEALTHY',
      capabilities_summary:
        'Este agente es capaz de evaluar zonas críticas de corte en vigas, perforaciones prohibidas, sobrecargas kN y refuerzos CFRP según NCh 430 / ACI 318 y NCh 433.',
      service_url: 'http://agent-est:8013',
      mcp_url: 'http://mcp-rag:8100/est',
      rag_scopes: ['cl/inn/nch-430/corte-vigas', 'cl/inn/nch-433/sismico', 'mc/est/vigas-p2'],
      triggers: ['viga', 'carga', 'corte', 'shaft', 'losa'],
      latency_ms: 51,
      last_synced_at: syncedAt,
      last_health_check_at: syncedAt,
    },
    {
      code: 'ARQ',
      name: 'Arquitectura y Espacialidad',
      mode: 'DOCKER REMOTE',
      enabled: true,
      health_status: 'HEALTHY',
      capabilities_summary:
        'Este agente es capaz de revisar nichos registrables, cielos falsos, tabiques livianos y estándares de terminación espacial en pasillos comunes.',
      service_url: 'http://agent-arq:8014',
      mcp_url: 'http://mcp-rag:8100/arq',
      rag_scopes: ['eett/arq/cielos-p2', 'cl/minvu/oguc/circulaciones'],
      triggers: ['cielo', 'shaft', 'tabique', 'pasillo'],
      latency_ms: 29,
      last_synced_at: syncedAt,
      last_health_check_at: syncedAt,
    },
    {
      code: 'SAN',
      name: 'Instalaciones Sanitarias (RIDAA)',
      mode: 'LOCAL',
      enabled: true,
      health_status: 'HEALTHY',
      capabilities_summary:
        'Este agente es capaz de calcular pendientes mínimas 2%, diámetros PVC Ø110 mm, registros de inspección y holgura de accesorios bajo RIDAA DS N°50.',
      service_url: 'http://core-local:8000/agents/san',
      mcp_url: 'http://mcp-rag:8100/san',
      rag_scopes: ['cl/minsal/ridaa/descargas', 'eett/san/shafts'],
      triggers: ['shaft', 'descarga', 'sanitario', 'pendiente'],
      latency_ms: 14,
      last_synced_at: syncedAt,
      last_health_check_at: syncedAt,
    },
    {
      code: 'HVAC',
      name: 'Climatización y Plenos',
      mode: 'LOCAL',
      enabled: true,
      health_status: 'HEALTHY',
      capabilities_summary:
        'Este agente es capaz de validar transiciones planas de ductos, velocidades acústicas NC-35 y coordinación de pleno superior (2.60–2.90 m).',
      service_url: 'http://core-local:8000/agents/hvac',
      mcp_url: 'http://mcp-rag:8100/hvac',
      rag_scopes: ['eett/hvac/transiciones-p2', 'ashrae/ductos-acustica'],
      triggers: ['ducto', 'cielo', 'pleno', 'hvac'],
      latency_ms: 18,
      last_synced_at: syncedAt,
      last_health_check_at: syncedAt,
    },
    {
      code: 'COSTO',
      name: 'Costos y Programación Obra',
      mode: 'LOCAL',
      enabled: true,
      health_status: 'HEALTHY',
      capabilities_summary:
        'Este agente es capaz de valorizar partidas críticas del Itemizado Oficial Torre A 2026 y cuantificar impacto en días de ruta crítica.',
      service_url: 'http://core-local:8000/agents/costo',
      mcp_url: 'http://mcp-rag:8100/costo',
      rag_scopes: ['presupuesto/itemizado-2026/partidas-criticas'],
      triggers: ['costo', 'plazo', 'partida', 'presupuesto'],
      latency_ms: 11,
      last_synced_at: syncedAt,
      last_health_check_at: syncedAt,
    },
  ];
}

const ROLE_PERMISSIONS: Record<RbacRole, string[]> = {
  SUPER_ADMIN: [
    'pr:approve',
    'pr:reject',
    'contract:write',
    'specialty:docs',
    'ingest:upload',
    'tenant:manage',
    'user:manage',
    'project:manage',
  ],
  TENANT_ADMIN: [
    'pr:approve',
    'pr:reject',
    'contract:write',
    'specialty:docs',
    'ingest:upload',
    'user:manage',
    'project:manage',
  ],
  PROJECT_DIRECTOR: ['pr:approve', 'pr:reject', 'contract:write', 'specialty:docs', 'ingest:upload'],
  SPECIALIST_LEAD: ['contract:write', 'specialty:docs', 'ingest:upload'],
  REGULATORY_AUDITOR: ['pr:reject', 'specialty:docs'],
  FIELD_ENGINEER: ['ingest:upload'],
  VIEWER: [],
};

function nowTime(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function nowStamp(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${d.toTimeString().slice(0, 5)}`;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function nextRevision(current: string): string {
  const match = current.match(/^Rev-([A-Z])$/);
  if (!match) return `${current}.1`;
  const nextChar = String.fromCharCode(match[1].charCodeAt(0) + 1);
  return `Rev-${nextChar}`;
}

const UNAUTH_CONTEXT: AuthContext = {
  authenticated: false,
  email: '',
  full_name: '',
  active_tenant_id: 'TEN-CONSTRUCTORA-ANDES',
  active_role: 'VIEWER',
  memberships: [],
  permissions: [],
};

export class MockEmulatorProvider implements SmartCotaDataProvider {
  private state: ProjectState;
  private specialties: SpecialtyManifest[];
  private proposals: EngineeringPR[];
  private tenants: AdminTenant[];
  private users: AdminUser[];
  private adminProjects: AdminProject[];
  private notifications: DispatchedNotification[];
  private precedents: PrecedentItem[];
  private telemetry: TelemetrySummary;
  private distributedAgents: DistributedAgent[];
  private runEventLog: Map<string, LiveRadarEvent[]>;
  private authContext: AuthContext;
  private prCounter = 41;
  private runCounter = 104;

  constructor() {
    this.state = createProjectState('shaft_s2');
    this.specialties = createInitialSpecialties();
    this.proposals = [];
    this.tenants = createInitialTenants();
    this.users = createInitialAdminUsers();
    this.adminProjects = createInitialAdminProjects();
    this.notifications = createInitialNotifications();
    this.precedents = createInitialPrecedents();
    this.telemetry = createInitialTelemetry();
    this.distributedAgents = createInitialDistributedAgents();
    this.runEventLog = new Map();
    this.authContext = { ...UNAUTH_CONTEXT };
  }

  public restoreSession(email: string | null, tenantId?: string): AuthContext {
    if (!email) {
      this.authContext = { ...UNAUTH_CONTEXT };
      return this.authContext;
    }
    const account = findDemoAccountByEmail(email);
    if (!account) {
      this.authContext = { ...UNAUTH_CONTEXT };
      return this.authContext;
    }
    this.authContext = buildAuthContextFromAccount(account, tenantId);
    return this.authContext;
  }

  public logout(): void {
    this.authContext = { ...UNAUTH_CONTEXT };
  }

  public setActiveTenant(tenantId: string): AuthContext {
    if (!this.authContext.authenticated) return this.authContext;
    const m = this.authContext.memberships.find((item) => item.tenant_id === tenantId);
    if (m) {
      this.authContext = {
        ...this.authContext,
        active_tenant_id: m.tenant_id,
        active_role: m.role,
        permissions: ROLE_PERMISSIONS_MAP[m.role] ?? [],
      };
    } else {
      this.authContext = { ...this.authContext, active_tenant_id: tenantId };
    }
    return this.authContext;
  }

  resetDemo(): void {
    this.state = createProjectState('shaft_s2');
    this.specialties = createInitialSpecialties();
    this.proposals = [];
    this.tenants = createInitialTenants();
    this.users = createInitialAdminUsers();
    this.adminProjects = createInitialAdminProjects();
    this.notifications = createInitialNotifications();
    this.precedents = createInitialPrecedents();
    this.telemetry = createInitialTelemetry();
    this.distributedAgents = createInitialDistributedAgents();
    this.runEventLog.clear();
    this.prCounter = 41;
    this.runCounter = 104;
  }

  async checkHealth(): Promise<HealthStatus> {
    return {
      ok: true,
      mode: 'EMULATED',
      version: '0.9.0-emulated',
      postgres: { connected: true, dialect: 'postgresql+asyncpg (Emulado)' },
      graph: { connected: true, engine: 'Neo4j 5.x (Subgrafo en Memoria)' },
      llm: { model_id: 'us.anthropic.claude-haiku-5-5', provider: 'Motor Agéntico Emulado' },
      hierarchical_rag: {
        enabled: true,
        indexed_docs: this.specialties.reduce((acc, s) => acc + s.docs.length, 0),
      },
      latency_ms: 14,
    };
  }

  async login(
    email: string,
    password: string
  ): Promise<{ access_token: string; context: AuthContext }> {
    const validated = validateDemoCredentials(email, password);
    if (!validated) {
      throw new Error(
        'Credenciales inválidas. Ingrese el correo y contraseña exactos de uno de los 4 perfiles RBAC demo.'
      );
    }
    this.authContext = validated;
    return {
      access_token: `mock-jwt-${validated.active_role}-${Date.now()}`,
      context: this.authContext,
    };
  }

  async getMe(): Promise<AuthContext> {
    return this.authContext;
  }

  async getScenarios(): Promise<ScenarioSummary[]> {
    return SCENARIOS;
  }

  async loadScenario(scenarioId: ProjectState['scenario_id']): Promise<ProjectState> {
    const pciActive = this.specialties.some((s) => s.code === 'PCI' && s.active);
    this.state = createProjectState(scenarioId);
    if (pciActive) {
      this.ensurePciElement();
    }
    return structuredClone(this.state);
  }

  async getProjectState(): Promise<ProjectState> {
    return structuredClone(this.state);
  }

  async getElementDependencies(elementId: string): Promise<ElementDependencyView> {
    const el = this.state.elements.find((e) => e.id === elementId) ?? this.state.elements[1];
    const nodes: ElementDependencyView['nodes'] = [
      {
        id: el.id,
        label: el.name,
        kind: 'element',
        specialty: el.specialty,
        detail: `${el.level} · ${el.axes_ref}`,
      },
    ];
    const edges: ElementDependencyView['edges'] = [];

    const addNode = (node: ElementDependencyView['nodes'][number]) => {
      if (!nodes.some((n) => n.id === node.id)) nodes.push(node);
    };

    for (const other of this.state.elements) {
      if (other.id === el.id) continue;
      if (
        (el.id === 'SHAFT_S2' && ['VIGA_V14', 'DUCTO_HVAC_P2', 'REC_PASILLO_P2', 'ROCIADOR_PCI_P2'].includes(other.id)) ||
        (el.id === 'VIGA_V14' && ['SHAFT_S2', 'REC_PASILLO_P2', 'DUCTO_HVAC_P2'].includes(other.id)) ||
        (el.id === 'CIELO_PASILLO_P2' && ['DUCTO_HVAC_P2', 'REC_PASILLO_P2', 'SHAFT_S2', 'ROCIADOR_PCI_P2'].includes(other.id)) ||
        (el.id === 'DUCTO_HVAC_P2' && ['CIELO_PASILLO_P2', 'SHAFT_S2', 'VIGA_V14'].includes(other.id)) ||
        (el.id === 'ROCIADOR_PCI_P2' && ['CIELO_PASILLO_P2', 'DUCTO_HVAC_P2', 'SHAFT_S2'].includes(other.id)) ||
        (el.id === 'REC_PASILLO_P2' && ['CIELO_PASILLO_P2', 'SHAFT_S2', 'VIGA_V14'].includes(other.id))
      ) {
        addNode({
          id: other.id,
          label: other.name,
          kind: other.kind === 'room' ? 'room' : 'element',
          specialty: other.specialty,
          detail: `${other.level} · Z=${other.elevation_z_m.toFixed(2)}m`,
        });

        let relation: 'location' | 'elevation' | 'capacity' = 'location';
        let label = 'Proximidad 2D (10 cm)';
        let critical = false;

        if (other.kind === 'beam' || el.kind === 'beam') {
          relation = other.max_load_kn || el.max_load_kn ? 'capacity' : 'location';
          label = 'Zona Crítica de Corte / Carga kN';
          critical = true;
        } else if (other.kind === 'ceiling' || other.kind === 'duct' || el.kind === 'ceiling') {
          relation = 'elevation';
          label = 'Pleno Z (2.45–2.90 m)';
          critical = true;
        }

        edges.push({
          id: `E-${el.id}-${other.id}`,
          from: el.id,
          to: other.id,
          relation,
          label,
          critical,
        });
      }
    }

    for (const ctr of this.state.contracts) {
      if (ctr.element_ids.includes(el.id)) {
        addNode({
          id: ctr.id,
          label: ctr.title,
          kind: 'contract',
          specialty: ctr.owner_specialty,
          detail: `${ctr.rule_expression} (${ctr.norm_reference})`,
        });
        edges.push({
          id: `E-${el.id}-${ctr.id}`,
          from: el.id,
          to: ctr.id,
          relation: 'contract',
          label: `Regido por ${ctr.id}`,
          critical: ctr.status !== 'ACTIVE',
        });
      }
    }

    for (const part of this.state.budget_items.slice(0, 2)) {
      addNode({
        id: part.code,
        label: part.description,
        kind: 'budget',
        specialty: part.specialty,
        detail: `US$${part.unit_cost_usd.toLocaleString('en-US')} · ${part.schedule_days}d`,
      });
      edges.push({
        id: `E-${el.id}-${part.code}`,
        from: el.id,
        to: part.code,
        relation: 'capacity',
        label: `Partida ${part.code}`,
        critical: false,
      });
    }

    return {
      backend: 'neo4j',
      element_id: el.id,
      tenant_id: this.authContext.active_tenant_id,
      nodes,
      edges,
    };
  }

  async createContract(contract: InterfaceContract): Promise<InterfaceContract> {
    this.state.contracts = [...this.state.contracts, contract];
    return structuredClone(contract);
  }

  async updateContract(
    contractId: string,
    patch: Partial<InterfaceContract>
  ): Promise<InterfaceContract> {
    let updated: InterfaceContract | null = null;
    this.state.contracts = this.state.contracts.map((c) => {
      if (c.id === contractId) {
        updated = { ...c, ...patch };
        return updated;
      }
      return c;
    });
    if (!updated) throw new Error(`Contrato ${contractId} no encontrado.`);
    return structuredClone(updated);
  }

  async getSpecialties(): Promise<SpecialtyManifest[]> {
    return structuredClone(this.specialties);
  }

  private ensurePciElement(): void {
    if (!this.state.elements.some((e) => e.id === 'ROCIADOR_PCI_P2')) {
      this.state.elements.push({
        id: 'ROCIADOR_PCI_P2',
        name: 'Matriz Rociadores Incendio P2',
        specialty: 'PCI',
        kind: 'sprinkler',
        level: 'Piso 2',
        axes_ref: 'Pasillo Eje B / 2',
        bbox_2d: { x: 11.4, y: 5.15, w: 1.4, h: 0.22 },
        elevation_z_m: 2.58,
        height_m: 0.14,
        description: 'Red húmeda de rociadores automáticos NFPA 13 bajo pleno HVAC (cota +2.58 m).',
      });
    }
  }

  async plugSpecialty(manifest: SpecialtyManifest): Promise<SpecialtyManifest> {
    const exists = this.specialties.find((s) => s.code === manifest.code);
    if (exists) {
      exists.active = true;
      if (manifest.code === 'PCI') this.ensurePciElement();
      return structuredClone(exists);
    }
    this.specialties.push(manifest);
    if (manifest.code === 'PCI') this.ensurePciElement();
    return structuredClone(manifest);
  }

  async uploadSpecialtyDoc(code: SpecialtyCode, file: File, title?: string): Promise<SpecialtyDoc> {
    const spec = this.specialties.find((s) => s.code === code);
    if (!spec) throw new Error(`Especialidad ${code} no encontrada.`);
    const doc: SpecialtyDoc = {
      id: `DOC-${code}-${Date.now().toString().slice(-3)}`,
      title: title?.trim() || file.name.replace(/\.[^.]+$/, ''),
      filename: file.name,
      uploaded_at: new Date().toISOString().slice(0, 10),
      chunks: Math.max(12, Math.round(file.size / 1800) + 14),
      category: file.name.toUpperCase().includes('OGUC') || file.name.toUpperCase().includes('NCH')
        ? 'REGULATORY'
        : 'TECHNICAL',
    };
    spec.docs = [doc, ...spec.docs];
    return structuredClone(doc);
  }

  async ingestText(
    text: string,
    requestedBy = 'Coordinación Obra',
    sourceDocument = 'RDI Texto Directo'
  ): Promise<IngestionResult> {
    return parseRdiText(text, sourceDocument, requestedBy);
  }

  async ingestFile(file: File, notes = '', requestedBy = 'Coordinación Obra'): Promise<IngestionResult> {
    const combined = `${notes} ${file.name}`;
    const upper = combined.toUpperCase();
    if (upper.includes('CIELO') || upper.includes('HVAC')) {
      return parseRdiText(
        notes.trim() || `Archivo ${file.name}: Bajar CIELO_PASILLO_P2 -18 cm por cruce de ducto HVAC.`,
        file.name,
        requestedBy
      );
    }
    if (upper.includes('VIGA') || upper.includes('V14') || upper.includes('CARGA')) {
      return parseRdiText(
        notes.trim() || `Archivo ${file.name}: Agregar carga +25 kN sobre VIGA_V14.`,
        file.name,
        requestedBy
      );
    }
    if (notes.trim()) {
      return parseRdiText(notes, file.name, requestedBy);
    }
    return parseRdiText(
      `Extracción automática desde ${file.name}: Desplazar SHAFT_S2 +35 cm en eje X según plano P2.`,
      file.name,
      requestedBy
    );
  }

  async bootstrapDxf(file: File): Promise<{ state: ProjectState; dxf_summary: string }> {
    const ext = file.name.split('.').pop()?.toUpperCase() || 'DXF';
    this.state.revision_history = [
      {
        revision: this.state.revision,
        timestamp: nowStamp(),
        summary: `Bootstrap geométrico (${ext}): ${file.name} — 5 entidades vectoriales calibradas en metros.`,
        approver: this.authContext.full_name,
      },
      ...this.state.revision_history,
    ];
    return {
      state: structuredClone(this.state),
      dxf_summary: `Archivo ${file.name} procesado: 5 elementos sincronizados (SHAFT_S2, VIGA_V14, CIELO_PASILLO_P2, DUCTO_HVAC_P2, REC_PASILLO_P2) + ejes A-C / 1-3.`,
    };
  }

  private buildOptionsAndSynthesis(
    proposal: ChangeProposalRequest,
    report: DeterministicReport
  ): OrchestratorSynthesis {
    const targetId = proposal.element_id;
    let rawOptions: Omit<RankedOption, 'rank' | 'score'>[];

    if (targetId === 'CIELO_PASILLO_P2' || report.plenum.violates_oguc_height) {
      rawOptions = [
        {
          option_id: 'OPCION_A',
          title: 'Transición plana ducto HVAC (700×180 mm) manteniendo cielo +2.52 m',
          technical_description:
            'Reemplazar tramo recto del DUCTO_HVAC_P2 por pantalón de baja altura en pasillo, bajando el cielo solo -8 cm (cota final 2.52 m ≥ 2.45 m OGUC).',
          technical_viability: 'ALTA',
          regulatory_status: 'COMPLIANT',
          cost_usd: 2850,
          delay_days: 3,
          recommended_delta_x_m: 0,
          recommended_delta_y_m: 0,
          recommended_delta_z_m: -0.08,
          recommended_delta_load_kn: 0,
          partidas_afectadas: ['PART_HVAC_019', 'PART_ARQ_012'],
        },
        {
          option_id: 'OPCION_B',
          title: 'Cenefa parcial localizada sobre ducto + cielo pasillo +2.55 m',
          technical_description:
            'Mantener 80% del pasillo a +2.55 m y ejecutar cenefa lateral de 45 cm de ancho sobre eje A sin comprometer ancho mínimo de evacuación.',
          technical_viability: 'MEDIA',
          regulatory_status: 'CONDITIONAL',
          cost_usd: 1450,
          delay_days: 2,
          recommended_delta_x_m: 0,
          recommended_delta_y_m: 0,
          recommended_delta_z_m: -0.05,
          recommended_delta_load_kn: 0,
          partidas_afectadas: ['PART_ARQ_012'],
        },
        {
          option_id: 'OPCION_C',
          title: 'Ejecutar bajada propuesta (-18 cm a 2.42 m) solicitando modificación OGUC',
          technical_description:
            'Rebaje completo del pasillo a 2.42 m; incumple OGUC Art. 4.1.1 y exige trámite de modificación ante DOM con alto riesgo de rechazo.',
          technical_viability: 'BAJA',
          regulatory_status: 'NON_COMPLIANT',
          cost_usd: 5400,
          delay_days: 18,
          recommended_delta_x_m: 0,
          recommended_delta_y_m: 0,
          recommended_delta_z_m: -0.18,
          recommended_delta_load_kn: 0,
          partidas_afectadas: ['PART_ARQ_012', 'PART_HVAC_019'],
        },
      ];
    } else if (targetId === 'VIGA_V14' || (report.load.exceeds_limit && !report.clashes.some((c) => c.overlaps))) {
      rawOptions = [
        {
          option_id: 'OPCION_A',
          title: 'Redistribuir bancada hacia muro/losa adyacente (+10 kN máx. en V-14)',
          technical_description:
            'Trasladar 60% del peso de la bancada mediante perfiles puente hacia eje estructural A, dejando VIGA_V14 en 160/180 kN (88.9% < límite 90%).',
          technical_viability: 'ALTA',
          regulatory_status: 'COMPLIANT',
          cost_usd: 1650,
          delay_days: 2,
          recommended_delta_x_m: 0,
          recommended_delta_y_m: 0,
          recommended_delta_z_m: 0,
          recommended_delta_load_kn: 10,
          partidas_afectadas: ['PART_ARQ_008'],
        },
        {
          option_id: 'OPCION_B',
          title: 'Refuerzo estructural CFRP en VIGA_V14 para absorber +25 kN',
          technical_description:
            'Instalar láminas de fibra de carbono en cara inferior y estribos U-wrap en zona de corte + memoria revisada NCh 430.',
          technical_viability: 'MEDIA',
          regulatory_status: 'CONDITIONAL',
          cost_usd: 4200,
          delay_days: 7,
          recommended_delta_x_m: 0,
          recommended_delta_y_m: 0,
          recommended_delta_z_m: 0,
          recommended_delta_load_kn: 25,
          partidas_afectadas: ['PART_EST_014'],
        },
        {
          option_id: 'OPCION_C',
          title: 'Anclar carga +25 kN directo sin refuerzo (97.2% uso)',
          technical_description:
            'Supera umbral de seguridad del 90% en contrato CTR_EST_P3; inadmisible bajo NCh 430 / NCh 433.',
          technical_viability: 'BAJA',
          regulatory_status: 'NON_COMPLIANT',
          cost_usd: 6800,
          delay_days: 14,
          recommended_delta_x_m: 0,
          recommended_delta_y_m: 0,
          recommended_delta_z_m: 0,
          recommended_delta_load_kn: 25,
          partidas_afectadas: ['PART_EST_014'],
        },
      ];
    } else {
      // Caso 1: SHAFT_S2 vs VIGA_V14
      rawOptions = [
        {
          option_id: 'OPCION_A',
          title: 'Reorientar SHAFT_S2 en eje Y (-30 cm) y ajustar tabique ARQ sin tocar V-14',
          technical_description:
            'Desplazar SHAFT_S2 en ΔX=-0.10 m, ΔY=-0.30 m liberando completamente VIGA_V14 (holgura 20 cm), con descarga vertical limpia sin invadir pleno HVAC ni alterar altura libre (2.60 m).',
          technical_viability: 'ALTA',
          regulatory_status: 'COMPLIANT',
          cost_usd: 950,
          delay_days: 1,
          recommended_delta_x_m: -0.1,
          recommended_delta_y_m: -0.3,
          recommended_delta_z_m: 0,
          recommended_delta_load_kn: 0,
          partidas_afectadas: ['PART_ARQ_008'],
        },
        {
          option_id: 'OPCION_B',
          title: 'Desvío sanitario codos 45° bajo losa + encamisado acústico (ΔX=+0.05 m)',
          technical_description:
            'Mantener pasada vertical libre de viga (holgura 5 cm) ejecutando quiebre sanitario corto con pendiente 2% RIDAA dentro de cenefa local.',
          technical_viability: 'MEDIA',
          regulatory_status: 'CONDITIONAL',
          cost_usd: 2800,
          delay_days: 4,
          recommended_delta_x_m: 0.05,
          recommended_delta_y_m: 0,
          recommended_delta_z_m: -0.05,
          recommended_delta_load_kn: 0,
          partidas_afectadas: ['PART_SAN_022', 'PART_ARQ_008'],
        },
        {
          option_id: 'OPCION_C',
          title: 'Mantener ΔX=+35 cm ejecutando pasada y refuerzo CFRP en VIGA_V14',
          technical_description:
            'Interviene zona crítica de corte de VIGA_V14 (25×60 cm); requiere recálculo sísmico NCh 433 y modificación de Permiso de Edificación.',
          technical_viability: 'BAJA',
          regulatory_status: 'NON_COMPLIANT',
          cost_usd: 6050,
          delay_days: 10,
          recommended_delta_x_m: 0.35,
          recommended_delta_y_m: 0,
          recommended_delta_z_m: 0,
          recommended_delta_load_kn: 18,
          partidas_afectadas: ['PART_EST_014', 'PART_SAN_022'],
        },
      ];
    }

    const ranked = rankEngineeringOptions(rawOptions);
    const hasHard = report.has_hard_conflict;
    const violations: string[] = [];
    if (report.clashes.some((c) => c.violates_critical_shear)) {
      violations.push('NCh 430 / ACI 318 §11.5: Perforación prohibida en zona crítica de corte de VIGA_V14.');
    }
    if (report.plenum.violates_oguc_height) {
      violations.push(
        `OGUC Art. 4.1.1: Altura libre proyectada (${report.plenum.resulting_clear_height_m.toFixed(2)} m) inferior al mínimo reglamentario (2.45 m).`
      );
    }
    if (report.load.exceeds_limit) {
      violations.push(
        `NCh 430 / CTR_EST_P3: Demanda estructural ${report.load.utilization_pct}% excede el límite operativo de 90%.`
      );
    }
    if (report.plenum.invades_hvac_plenum && !report.plenum.violates_oguc_height) {
      violations.push('RIDAA DS N°50 / Pleno HVAC: Desvío horizontal sanitario interfiere con franja 2.60–2.90 m.');
    }

    const requiresPermit =
      report.clashes.some((c) => c.violates_critical_shear) ||
      report.plenum.violates_oguc_height ||
      report.load.exceeds_limit;

    return {
      regulatory: {
        status: !hasHard ? 'COMPLIANT' : violations.length > 0 ? 'NON_COMPLIANT' : 'CONDITIONAL',
        norms_evaluated: ['OGUC Art. 4.1.1', 'OGUC Art. 5.1.17', 'NCh 430', 'NCh 433', 'RIDAA DS N°50'],
        violations,
        requires_building_permit_mod: requiresPermit,
        permit_rationale: requiresPermit
          ? 'La propuesta original altera estructura resistente o altura libre reglamentaria; adoptar OPCION_A evita modificación de Permiso de Edificación.'
          : 'Propuesta dentro de tolerancias sin impacto en Permiso de Edificación.',
      },
      options: ranked,
      recommended_option_id: ranked[0].option_id,
      consistency_alerts: hasHard
        ? [
            `Orquestador verificó que ${ranked[0].option_id} elimina el conflicto determinista y mantiene contratos ${report.violated_contract_ids.join(', ') || 'activos'} en cumplimiento.`,
            'Costos cruzados contra itemizado oficial vigente sin desviación no justificada.',
          ]
        : ['Todos los agentes convergen sin conflicto geométrico ni normativo.'],
      executive_summary: hasHard
        ? `Se recomienda aprobar ${ranked[0].option_id} (${ranked[0].title}) con un impacto de US$${ranked[0].cost_usd.toLocaleString('en-US')} y ${ranked[0].delay_days} día(s), evitando intervención estructural y modificación de permiso.`
        : `Propuesta viable sin choque físico duro; se sugiere formalizar ${ranked[0].option_id} en revisión siguiente.`,
    };
  }

  private buildVerdict(
    round: 1 | 2,
    threadId: string,
    specialty: SpecialtyCode,
    proposal: ChangeProposalRequest,
    report: DeterministicReport,
    durationMs: number
  ): SpecialistVerdict {
    const hasClash = report.clashes.some((c) => c.overlaps);
    const hasOguc = report.plenum.violates_oguc_height;
    const hasLoad = report.load.exceeds_limit;

    if (round === 1) {
      switch (specialty) {
        case 'EST':
          return {
            round: 1,
            thread_id: threadId,
            specialty: 'EST',
            stance: hasClash || hasLoad ? 'REJECT' : 'APPROVE',
            summary: hasClash
              ? `Rechazo categórico: ${proposal.element_id} intercepta VIGA_V14 (${report.clashes[0]?.overlap_x_cm}×${report.clashes[0]?.overlap_y_cm} cm) en zona crítica de corte.`
              : hasLoad
                ? `Rechazo por capacidad: carga resultante ${report.load.resulting_load_kn}/${report.load.max_load_kn} kN (${report.load.utilization_pct}%) supera el 90%.`
                : 'Sin afectación a elementos estructurales primarios ni capacidad de corte.',
            findings: [
              `Estado VIGA_V14: ${report.load.resulting_load_kn}/${report.load.max_load_kn} kN (${report.load.utilization_pct}%).`,
              hasClash
                ? 'Se requiere mantener holgura libre ≥ 10 cm fuera de zona crítica de apoyo.'
                : 'Condición estructural nominal.',
            ],
            duration_ms: durationMs,
            rag_calls: 2,
            citations: [
              {
                doc_id: 'DOC-EST-01',
                source: 'MC_EST_Vigas_P2.pdf',
                section: '§4.2 Vigas Eje B',
                category: 'TECHNICAL',
                question_asked: '¿Cuál es el límite de corte y capacidad máxima admisible en VIGA_V14?',
                excerpt: 'VIGA_V14 (30×45 cm) opera al 83.3% (150/180 kN); no admite pasadas en franja de apoyo 2h.',
              },
              {
                doc_id: 'DOC-EST-02',
                source: 'NCh430_Corte_Pasadas.pdf',
                section: 'ACI 318 §11.5',
                category: 'REGULATORY',
                question_asked: '¿Se permite perforación en zona crítica de corte sin modificación de cálculo?',
                excerpt: 'Toda abertura en zona de corte máximo exige rediseño y verificación sísmica NCh 433.',
              },
            ],
          };
        case 'ARQ':
          return {
            round: 1,
            thread_id: threadId,
            specialty: 'ARQ',
            stance: hasOguc ? 'REJECT' : hasClash ? 'CONDITIONAL' : 'APPROVE',
            summary: hasOguc
              ? `Incumplimiento de altura libre en pasillo P2: ${report.plenum.resulting_clear_height_m.toFixed(2)} m < 2.45 m reglamentarios.`
              : 'Posible absorber requerimiento funcional ajustando tabique liviano de nicho hacia eje Y sin mover viga.',
            findings: [
              `Altura libre proyectada: ${report.plenum.resulting_clear_height_m.toFixed(2)} m (contrato CTR_CIELO_P2 ≥ 2.45 m).`,
              'Partida PART_ARQ_008 permite reconfigurar nicho en 1 día hábil.',
            ],
            duration_ms: durationMs,
            rag_calls: 2,
            citations: [
              {
                doc_id: 'DOC-ARQ-01',
                source: 'EETT_ARQ_RevA.docx',
                section: '§2.4 Cielos y Tabiques P2',
                category: 'TECHNICAL',
                question_asked: '¿Qué margen constructivo admite el cielo falso registrable del pasillo P2?',
                excerpt: 'Cota de cielo proyectada en +2.60 m sobre NPT con margen máximo de ajuste de 15 cm.',
              },
              {
                doc_id: 'DOC-ARQ-02',
                source: 'OGUC_Art_4_1_1.pdf',
                section: 'Art. 4.1.1',
                category: 'REGULATORY',
                question_asked: '¿Cuál es la altura libre mínima obligatoria en circulaciones comunes?',
                excerpt: 'Las circulaciones y pasillos comunes deberán mantener una altura libre mínima de 2.45 m.',
              },
            ],
          };
        case 'SAN':
          return {
            round: 1,
            thread_id: threadId,
            specialty: 'SAN',
            stance: report.plenum.invades_hvac_plenum ? 'CONDITIONAL' : 'APPROVE',
            summary: report.plenum.invades_hvac_plenum
              ? `Un desvío horizontal obliga pendiente mínima 2% + Ø110 mm + 6 cm codos (bajada ${report.plenum.vertical_drop_cm} cm), invadiendo pleno HVAC.`
              : 'Descarga vertical continua cumple pendiente RIDAA sin registros adicionales.',
            findings: [
              `Bajada sanitaria calculada: ${report.plenum.vertical_drop_cm} cm en pleno.`,
              'Desplazamiento vertical recto en ΔY=-0.30 m evita codos y sobrecosto PART_SAN_022.',
            ],
            duration_ms: durationMs,
            rag_calls: 2,
            citations: [
              {
                doc_id: 'DOC-SAN-01',
                source: 'EETT_SAN_Descargas.docx',
                section: '§3.1 Descargas Verticales',
                category: 'TECHNICAL',
                question_asked: '¿Qué espacio vertical requiere un desvío horizontal en PVC Ø110 mm?',
                excerpt: 'Considerar Ø110 mm + 60 mm de holgura de accesorios + 2% de pendiente por metro.',
              },
              {
                doc_id: 'DOC-SAN-02',
                source: 'RIDAA_DS50_Extracto.pdf',
                section: 'Art. 84 RIDAA',
                category: 'REGULATORY',
                question_asked: '¿Es exigible cámara o registro de inspección ante quiebre horizontal de descarga?',
                excerpt: 'Todo cambio de dirección horizontal en descargas principales exige registro accesible.',
              },
            ],
          };
        case 'REG':
          return {
            round: 1,
            thread_id: threadId,
            specialty: 'REG',
            stance: report.has_hard_conflict ? 'REJECT' : 'APPROVE',
            summary: report.has_hard_conflict
              ? 'Alerta normativa: ejecutar la propuesta original gatilla Modificación de Permiso de Edificación (OGUC Art. 5.1.17).'
              : 'Sin brechas OGUC / NCh / RIDAA; no requiere tramitación ante DOM.',
            findings: [
              `Contratos comprometidos: ${report.violated_contract_ids.join(', ') || 'Ninguno'}.`,
              'Se recomienda priorizar alternativa COMPLIANT para resguardar recepción final municipal.',
            ],
            duration_ms: durationMs,
            rag_calls: 2,
            citations: [
              {
                doc_id: 'DOC-REG-01',
                source: 'OGUC_Mod_Permiso_5_1_17.pdf',
                section: 'Art. 5.1.17',
                category: 'REGULATORY',
                question_asked: '¿Cuándo una modificación de obra obliga ingreso de Modificación de Permiso en DOM?',
                excerpt: 'Alteraciones a elementos estructurales o alturas mínimas de evacuación requieren modificación formal.',
              },
            ],
          };
        case 'HVAC':
          return {
            round: 1,
            thread_id: threadId,
            specialty: 'HVAC',
            stance: report.plenum.invades_hvac_plenum ? 'CONDITIONAL' : 'APPROVE',
            summary:
              'Pleno HVAC (2.60–2.90 m) ocupado por DUCTO_HVAC_P2; viable transición plana 700×180 mm (PART_HVAC_019) para recuperar 10 cm libres.',
            findings: ['Velocidad de aire se mantiene en 5.4 m/s dentro de criterio acústico NC-35.'],
            duration_ms: durationMs,
            rag_calls: 1,
            citations: [
              {
                doc_id: 'DOC-HVAC-01',
                source: 'EETT_HVAC_P2.pdf',
                section: '§5.2 Transiciones en Pasillo',
                category: 'TECHNICAL',
                question_asked: '¿Cuál es la relación de aspecto máxima permitida para reducir altura del ducto P2?',
                excerpt: 'Se autoriza transición plana hasta 3.8:1 manteniendo sección equivalente ≥ 0.12 m².',
              },
            ],
          };
        case 'PCI':
          return {
            round: 1,
            thread_id: threadId,
            specialty: 'PCI',
            stance: 'CONDITIONAL',
            summary:
              'Red de rociadores NFPA 13 (ROCIADOR_PCI_P2 en +2.58 m) requiere resguardar deflector a 2.5–15 cm bajo cielo terminado.',
            findings: ['Si el cielo baja más de 8 cm, corresponde acortar niples de bajada en pasillo P2.'],
            duration_ms: durationMs,
            rag_calls: 1,
            citations: [
              {
                doc_id: 'DOC-PCI-01',
                source: 'NFPA13_Rociadores_P2.pdf',
                section: '§8.6.4 Deflectores',
                category: 'REGULATORY',
                question_asked: '¿Qué distancia mínima debe mantener el deflector de rociadores bajo cielo falso?',
                excerpt: 'Mantener libre de obstrucciones laterales de ductos y vigas según regla 3× profundidad.',
              },
            ],
          };
        case 'ELEC':
          return {
            round: 1,
            thread_id: threadId,
            specialty: 'ELEC',
            stance: report.has_hard_conflict ? 'CONDITIONAL' : 'APPROVE',
            summary:
              'Canalizaciones eléctricas P2 deben resguardar separación mínima de 15 cm respecto a shafts húmedos y ductos según Pliego RIC N°04.',
            findings: [
              'Bandeja portaconductores en pasillo P2 libre si se adopta desplazamiento vertical recto sin quiebre en pleno.',
            ],
            duration_ms: durationMs,
            rag_calls: 1,
            citations: [
              {
                doc_id: 'DOC-ELEC-01',
                source: 'Pliego RIC N°04',
                section: '§5.3 Separación de canalizaciones',
                category: 'REGULATORY',
                question_asked:
                  '¿Qué separación mínima exige el Pliego RIC N°04 entre canalizaciones eléctricas y shafts húmedos?',
                excerpt:
                  'Las canalizaciones eléctricas no podrán compartir ducto con tuberías húmedas sin barrera física o separación ≥ 15 cm.',
              },
            ],
          };
        case 'COSTO':
          return {
            round: 1,
            thread_id: threadId,
            specialty: 'COSTO',
            stance: report.has_hard_conflict ? 'CONDITIONAL' : 'APPROVE',
            summary: hasOguc
              ? 'Opción de transición HVAC (PART_HVAC_019 + PART_ARQ_012) cuesta US$2,850 / 3 días vs US$5,400 / 18 días de atraso municipal.'
              : 'Evitar intervención en VIGA_V14 ahorra US$4,200 (PART_EST_014) y 6 días de ruta crítica frente a refuerzo CFRP.',
            findings: [
              'Presupuesto cruzado con Itemizado Oficial Torre A 2026.',
              'Menor impacto en ruta crítica: Opción #1.',
            ],
            duration_ms: durationMs,
            rag_calls: 1,
            citations: [
              {
                doc_id: 'DOC-COS-01',
                source: 'Itemizado_TorreA_2026.xlsx',
                section: 'Hoja Partidas Críticas',
                category: 'TECHNICAL',
                question_asked: '¿Cuál es el costo y plazo unitario de PART_EST_014, PART_SAN_022 y PART_ARQ_008?',
                excerpt: 'PART_EST_014: US$4,200 (7d) · PART_SAN_022: US$1,850 (3d) · PART_ARQ_008: US$950 (1d).',
              },
            ],
          };
        default: {
          const customAgent = this.distributedAgents.find((a) => a.code === specialty);
          const scope = customAgent?.rag_scopes[0] ?? `normativa/${specialty.toLowerCase()}`;
          return {
            round: 1,
            thread_id: threadId,
            specialty,
            stance: report.has_hard_conflict ? 'CONDITIONAL' : 'APPROVE',
            summary: `${customAgent?.name ?? specialty}: verificación completada sobre ${proposal.element_id} vía MCP (${scope}); viable al adoptar OPCION_A sin interferencias adicionales.`,
            findings: [
              `Dominio RAG consultado: ${scope}.`,
              'Sin obstrucciones críticas bajo solución recomendada.',
            ],
            duration_ms: durationMs,
            rag_calls: 1,
            citations: [
              {
                doc_id: `DOC-${specialty}-01`,
                source: `Normativa ${customAgent?.name ?? specialty}`,
                section: scope,
                category: 'REGULATORY',
                question_asked: `¿Qué restricciones técnicas aplican para ${specialty} ante cambios en ${proposal.element_id}?`,
                excerpt: `Criterios de coordinación validados en contenedor ${customAgent?.service_url ?? 'remoto'}.`,
              },
            ],
          };
        }
      }
    }

    // Round 2 concessions & convergence
    const concessions: Record<string, { summary: string; concession: string }> = {
      EST: {
        summary: 'Valida OPCION_A al preservar íntegramente zona crítica de corte y utilización bajo 90% en VIGA_V14.',
        concession: 'Levanta rechazo condicionado a firma de OPCION_A en PR.',
      },
      ARQ: {
        summary: 'Acepta ajuste de tabique/cenefa de OPCION_A manteniendo pasillo conforme a OGUC Art. 4.1.1.',
        concession: 'Absorbe redibujo de planta P2 Rev-B en 24 horas.',
      },
      SAN: {
        summary: 'Confirma trazado vertical limpio sin invasión al pleno HVAC bajo OPCION_A.',
        concession: 'Renuncia a desvío horizontal PART_SAN_022 si se adopta eje Y.',
      },
      HVAC: {
        summary: 'Aprueba perfil transición plana manteniendo caudal de diseño y nivel sonoro.',
        concession: 'Coordina prefabricado en taller en 72 horas.',
      },
      PCI: {
        summary: 'Aprueba despeje de rociadores NFPA 13 sin obstrucción de patrón de descarga.',
        concession: 'Sin requerimiento de reubicación de matriz principal.',
      },
      ELEC: {
        summary: 'Confirma despeje ≥ 15 cm en bandejas eléctricas conforme a Pliego RIC N°04 bajo OPCION_A.',
        concession: 'Cierra observación SEC sin relocalización de tablero.',
      },
      REG: {
        summary: 'Emite conformidad normativa (COMPLIANT) para OPCION_A sin Modificación de Permiso DOM.',
        concession: 'Cierra observación OGUC Art. 5.1.17.',
      },
      COSTO: {
        summary: 'Ratifica impacto mínimo presupuestario y nulo desvío en ruta crítica global.',
        concession: 'Reserva contingencia cubierta por saldo de coordinación.',
      },
    };

    const item = concessions[specialty] ?? {
      summary: `Confirma convergencia de ${specialty} con OPCION_A sin impactos pendientes.`,
      concession: `Validación remota cerrada para ${specialty}.`,
    };
    return {
      round: 2,
      thread_id: threadId,
      specialty,
      stance: 'APPROVE',
      summary: item.summary,
      concession: item.concession,
      findings: [item.concession],
      duration_ms: durationMs,
      rag_calls: 1,
      citations: [],
    };
  }

  private persistRunEvent(runId: string, ev: LiveRadarEvent): void {
    const existing = this.runEventLog.get(runId) ?? [];
    const next = [...existing, ev];
    this.runEventLog.set(runId, next);
    try {
      sessionStorage.setItem(`${RUN_EVENTS_STORAGE_PREFIX}${runId}`, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }

  async evaluateProposalAsync(_proposal: ChangeProposalRequest): Promise<AsyncEvaluationLaunch> {
    const runId = `RUN-2026-${this.runCounter++}`;
    return {
      run_id: runId,
      ws_url: `/ws/runs/${runId}`,
    };
  }

  async getRunEvents(runId: string): Promise<LiveRadarEvent[]> {
    const inMemory = this.runEventLog.get(runId);
    if (inMemory && inMemory.length > 0) {
      return structuredClone(inMemory);
    }
    try {
      const raw = sessionStorage.getItem(`${RUN_EVENTS_STORAGE_PREFIX}${runId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as LiveRadarEvent[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage parse failures
    }
    return [];
  }

  async evaluateProposalStream(
    proposal: ChangeProposalRequest,
    callbacks: StreamCallbacks,
    signal?: AbortSignal,
    latencyMode: LatencyMode = 'FAST'
  ): Promise<void> {
    const mult = latencyMode === 'FAST' ? 0.35 : 1.0;
    const scale = (ms: number) => Math.max(90, Math.round(ms * mult));

    const launch = await this.evaluateProposalAsync(proposal);
    const runId = launch.run_id;
    let seq = 0;
    callbacks.onRunLaunched?.(launch);

    const emitRadar = (type: LiveRadarEvent['type'], payload: Record<string, unknown>) => {
      const ev: LiveRadarEvent = {
        event_id: `${runId}-ev-${++seq}`,
        run_id: runId,
        type,
        timestamp: nowTime(),
        payload,
      };
      this.persistRunEvent(runId, ev);
      callbacks.onLiveRadarEvent?.(ev);
    };

    const emitTrace = (t: Omit<TraceEvent, 'id' | 'timestamp'>) => {
      const ev: TraceEvent = {
        id: `TR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTime(),
        ...t,
      };
      console.info('[SmartCota WS trace]', ev.stage, ev.thread ?? '', ev.message);
      callbacks.onTrace(ev);
    };

    const mcpLookupMeta = (spec: string, agent?: DistributedAgent) => {
      const map: Record<string, { taxonomy: string; question: string; doc: string; section: string }> = {
        ELEC: {
          taxonomy: 'cl/sec/ric-04/canalizaciones',
          question: `¿Qué separación mínima exige Pliego RIC N°04 entre canalización eléctrica y ${proposal.element_id}?`,
          doc: 'Pliego RIC N°04',
          section: '§5.3 Separación de canalizaciones',
        },
        REG: {
          taxonomy: 'cl/minvu/oguc/art-4-1-1',
          question: `¿La modificación en ${proposal.element_id} afecta altura mínima OGUC Art. 4.1.1 o exige permiso DOM?`,
          doc: 'OGUC Art. 4.1.1 / Art. 5.1.17',
          section: 'Art. 4.1.1 y Art. 5.1.17',
        },
        EST: {
          taxonomy: 'cl/inn/nch-430/corte-vigas',
          question: `¿Admite VIGA_V14 perforación en zona crítica de corte o incremento de demanda sobre 90%?`,
          doc: 'NCh 430 / ACI 318 §11.5',
          section: '§11.5 Zona Crítica de Corte',
        },
        ARQ: {
          taxonomy: 'eett/arq/cielos-p2',
          question: `¿Qué holgura constructiva permite la EETT de arquitectura en pasillo P2 para ${proposal.element_id}?`,
          doc: 'EETT_ARQ_RevA.docx',
          section: '§2.4 Cielos y Tabiques P2',
        },
        SAN: {
          taxonomy: 'cl/minsal/ridaa/descargas',
          question: `¿Qué pérdida vertical exige RIDAA DS N°50 para desvío horizontal PVC Ø110 mm al 2%?`,
          doc: 'RIDAA DS N°50',
          section: 'Art. 84 Descargas Verticales',
        },
        HVAC: {
          taxonomy: 'eett/hvac/transiciones-p2',
          question: `¿Es admisible transición plana 700×180 mm en DUCTO_HVAC_P2 sin superar NC-35?`,
          doc: 'EETT_HVAC_P2.pdf',
          section: '§5.2 Transiciones en Pasillo',
        },
        PCI: {
          taxonomy: 'nfpa/13/rociadores-deflectores',
          question: `¿Cuál es la distancia mínima del deflector NFPA 13 bajo cielo terminado del pasillo P2?`,
          doc: 'NFPA 13 Rociadores',
          section: '§8.6.4 Deflectores',
        },
        COSTO: {
          taxonomy: 'presupuesto/itemizado-2026/partidas-criticas',
          question: `¿Cuál es el costo directo y días de ruta crítica de mitigar ${proposal.element_id} vs refuerzo CFRP?`,
          doc: 'Itemizado Oficial Torre A 2026',
          section: 'Partidas Críticas',
        },
      };
      if (map[spec]) return map[spec];
      const scope = agent?.rag_scopes[0] ?? `cl/normativa/${spec.toLowerCase()}`;
      return {
        taxonomy: scope,
        question: `¿Qué restricciones técnicas de ${agent?.name ?? spec} aplican sobre ${proposal.element_id}?`,
        doc: `Normativa ${agent?.name ?? spec}`,
        section: scope,
      };
    };

    try {
      emitTrace({
        stage: 'DETERMINISTIC_AUDIT',
        thread: 'DET_ENGINE',
        message: `Ejecutando auditoría Shapely 2D + Pleno Z + Carga kN sobre ${proposal.element_id} (${runId})...`,
        status: 'running',
      });
      await sleep(scale(220), signal);

      const report = runDeterministicAudit(this.state, proposal);
      emitTrace({
        stage: 'DETERMINISTIC_AUDIT',
        thread: 'DET_ENGINE',
        message: `Auditoría completada: ${report.verdict} (${report.summary_text})`,
        duration_ms: scale(220),
        status: 'done',
      });
      emitRadar('deterministic.report', { report });
      callbacks.onDeterministicReport(report);

      // Convene enabled distributed agents (always includes ELEC, REG, scenario core specialties, plus any newly registered Admin agents!)
      const enabledAgents = this.distributedAgents.filter((a) => a.enabled);
      const priorityOrder: string[] =
        proposal.element_id === 'CIELO_PASILLO_P2'
          ? ['ELEC', 'REG', 'ARQ', 'HVAC', 'SAN', 'COSTO']
          : ['ELEC', 'REG', 'EST', 'ARQ', 'SAN', 'COSTO'];

      const selectedAgents: DistributedAgent[] = [];
      for (const code of priorityOrder) {
        const found = enabledAgents.find((a) => a.code === code);
        if (found) selectedAgents.push(found);
      }
      // Include PCI if plugged/active and ANY custom agent attached via Admin "Agentes Especialistas (Docker + MCP)"
      const pciActive = this.specialties.some((s) => s.code === 'PCI' && s.active);
      for (const agent of enabledAgents) {
        const already = selectedAgents.some((a) => a.code === agent.code);
        if (already) continue;
        if (agent.code === 'PCI' && !pciActive) continue;
        if (!['ARQ', 'EST', 'SAN', 'HVAC', 'COSTO', 'ELEC', 'REG'].includes(agent.code) || agent.code === 'PCI') {
          selectedAgents.push(agent);
        }
      }

      const convened = selectedAgents.map((a) => a.code as SpecialtyCode);

      emitRadar('mesa.convened', {
        agents: selectedAgents.map((a) => ({
          code: a.code,
          name: a.name,
          mode: a.mode,
          capabilities_summary: a.capabilities_summary,
          service_url: a.service_url,
          mcp_url: a.mcp_url,
        })),
      });

      emitTrace({
        stage: 'CONVENING',
        thread: 'WS_MESA',
        message: `Mesa distribuida convocada (${convened.join(', ')}) vía ${launch.ws_url}`,
        status: 'done',
      });
      callbacks.onConvenedSpecialties(convened);

      // Round 1 parallel wave with authentic step-by-step WS lifecycle:
      // agent.started -> agent.mcp_call -> agent.mcp_result -> agent.verdict
      const r1Delays = [520, 410, 680, 470, 590, 540, 620];

      await Promise.all(
        selectedAgents.map(async (agent, idx) => {
          const spec = agent.code as SpecialtyCode;
          const totalMs = scale(r1Delays[idx % r1Delays.length]);
          const tStart = Math.max(70, Math.round(totalMs * 0.22));
          const tMcp = Math.max(100, Math.round(totalMs * 0.38));
          const tResult = Math.max(90, Math.round(totalMs * 0.4));
          const meta = mcpLookupMeta(spec, agent);

          emitRadar('agent.started', {
            agent_code: spec,
            round: 1,
            mode: agent.mode,
          });
          emitTrace({
            stage: 'ROUND_1',
            thread: `R1_${idx}`,
            specialty: spec,
            message: `[${spec}] (${agent.mode}) iniciando análisis...`,
            status: 'running',
          });
          await sleep(tStart, signal);

          emitRadar('agent.mcp_call', {
            agent_code: spec,
            taxonomy_path: meta.taxonomy,
            question: meta.question,
            mcp_url: agent.mcp_url,
          });
          emitTrace({
            stage: 'ROUND_1',
            thread: `MCP_${spec}`,
            specialty: spec,
            message: `[${spec}] MCP ${meta.taxonomy} -> "${meta.question}"`,
            status: 'running',
          });
          await sleep(tMcp, signal);

          emitRadar('agent.mcp_result', {
            agent_code: spec,
            doc_title: meta.doc,
            section: meta.section,
            taxonomy_path: meta.taxonomy,
          });
          emitTrace({
            stage: 'ROUND_1',
            thread: `RAG_${spec}`,
            specialty: spec,
            message: `[${spec}] Normativa recuperada: ${meta.doc} (${meta.section})`,
            status: 'running',
          });
          await sleep(tResult, signal);

          const verdict = this.buildVerdict(1, `R1_${idx}`, spec, proposal, report, totalMs);
          const radarStatus =
            verdict.stance === 'APPROVE'
              ? 'OK'
              : verdict.stance === 'CONDITIONAL'
                ? 'CONDITIONAL'
                : 'CONFLICT';

          emitRadar('agent.verdict', {
            agent_code: spec,
            status: radarStatus,
            duration_ms: totalMs,
            summary: verdict.summary,
            round: 1,
            rag_calls: verdict.rag_calls,
          });
          emitTrace({
            stage: 'ROUND_1',
            thread: `R1_${idx}`,
            specialty: spec,
            message: `R1_${idx} [${spec}] dictamen ${radarStatus} (${totalMs} ms, ${verdict.rag_calls} MCP)`,
            duration_ms: totalMs,
            rag_calls: verdict.rag_calls,
            status: 'done',
          });
          callbacks.onRound1Verdict(verdict);
        })
      );

      // Round 2 parallel wave when there is conflict
      if (report.has_hard_conflict) {
        const r2Specs = convened.slice(0, Math.min(4, convened.length));
        r2Specs.forEach((spec, idx) => {
          emitTrace({
            stage: 'ROUND_2',
            thread: `R2_${idx}`,
            specialty: spec,
            message: `Hilo R2_${idx} [${spec}] evaluando concesiones cruzadas...`,
            status: 'running',
          });
        });

        await Promise.all(
          r2Specs.map(async (spec, idx) => {
            const d = scale(300 + idx * 100);
            await sleep(d, signal);
            const verdict = this.buildVerdict(2, `R2_${idx}`, spec, proposal, report, d);
            emitTrace({
              stage: 'ROUND_2',
              thread: `R2_${idx}`,
              specialty: spec,
              message: `R2_${idx} [${spec}] converge -> ${verdict.stance} (${d} ms)`,
              duration_ms: d,
              rag_calls: verdict.rag_calls,
              status: 'done',
            });
            callbacks.onRound2Verdict(verdict);
          })
        );
      }

      // Orchestrator synthesis
      emitRadar('orchestrator.synthesizing', {
        message: 'Orquestador Validador consolidando dictámenes distribuidos, normativa y ranking determinista...',
      });
      emitTrace({
        stage: 'ORCHESTRATOR',
        thread: 'ORCHESTRATOR',
        message: 'Orquestador Validador consolidando dictamen regulatorio y ranking de opciones...',
        status: 'running',
      });
      await sleep(scale(380), signal);

      const synthesis = this.buildOptionsAndSynthesis(proposal, report);
      emitTrace({
        stage: 'ORCHESTRATOR',
        thread: 'ORCHESTRATOR',
        message: `Síntesis validada: recomendada ${synthesis.recommended_option_id} (${synthesis.regulatory.status}).`,
        duration_ms: scale(380),
        status: 'done',
      });
      callbacks.onOrchestratorSynthesis(synthesis);

      // Build Engineering PR + dispatched notifications
      const prId = `PR-2026-0${this.prCounter++}`;
      const dispatched: DispatchedNotification[] = [
        {
          id: `NTF-${Date.now()}-1`,
          channel: 'EMAIL',
          recipient_name: 'Mauricio Bustos',
          recipient_contact: 'mbustos@bustosing.cl',
          specialty: 'EST',
          status: 'SENT',
          message: `${prId}: ${report.verdict} en ${proposal.element_id}. Revisar ${synthesis.recommended_option_id}.`,
          timestamp: nowStamp(),
        },
        {
          id: `NTF-${Date.now()}-2`,
          channel: 'WHATSAPP',
          recipient_name: 'Camila Rojas',
          recipient_contact: '+56 9 7731 9045',
          specialty: 'ARQ',
          status: 'DELIVERED',
          message: `SMART ${prId}: Propuesta lista para aprobación en Sala (${synthesis.recommended_option_id}).`,
          timestamp: nowStamp(),
        },
      ];

      this.notifications = [...dispatched, ...this.notifications];

      const rdiMarkdown = generateRdiMarkdown({
        pr_id: prId,
        project_name: this.state.project_name,
        revision: this.state.revision,
        proposal,
        report,
        options: synthesis.options,
        selectedOptionId: synthesis.recommended_option_id,
        status: 'PENDING_APPROVAL',
      });

      const pr: EngineeringPR = {
        pr_id: prId,
        created_at: nowStamp(),
        status: 'PENDING_APPROVAL',
        scenario_id: this.state.scenario_id,
        proposal,
        deterministic_report: report,
        synthesis,
        selected_option_id: synthesis.recommended_option_id,
        conflict_svg: report.conflict_svg,
        rdi_markdown: rdiMarkdown,
        notifications_dispatched: dispatched,
      };

      this.proposals = [pr, ...this.proposals];
      this.telemetry = {
        ...this.telemetry,
        total_runs: this.telemetry.total_runs + 1,
        avg_latency_ms: Math.round((this.telemetry.avg_latency_ms * 4 + scale(1850)) / 5),
      };

      emitRadar('pr.ready', {
        pr_id: prId,
        recommended_option_id: synthesis.recommended_option_id,
        message: `${prId} listo: tabla rankeada de opciones, croquis SVG y compuerta Human-in-the-Loop habilitados.`,
      });
      emitTrace({
        stage: 'PR_READY',
        thread: 'PR_GATE',
        message: `${prId} emitido y ${dispatched.length} alertas despachadas (Email/WhatsApp).`,
        status: 'done',
      });
      callbacks.onPrReady(structuredClone(pr));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  }

  async listProposals(): Promise<EngineeringPR[]> {
    return structuredClone(this.proposals);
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
    if (!this.authContext.permissions.includes('pr:approve')) {
      throw new Error('Permiso insuficiente: se requiere permiso RBAC pr:approve.');
    }
    const pr = this.proposals.find((p) => p.pr_id === prId);
    if (!pr) throw new Error(`PR ${prId} no encontrado.`);

    const chosen =
      pr.synthesis.options.find((o) => o.option_id === payload.selected_option_id) ??
      pr.synthesis.options[0];

    // Mutate project state: bump revision & physically move/update the element on the floorplan
    const newRev = nextRevision(this.state.revision);
    this.state.revision = newRev;
    this.state.elements = this.state.elements.map((el) => {
      if (el.id !== pr.proposal.element_id) return el;
      return {
        ...el,
        bbox_2d: {
          ...el.bbox_2d,
          x: Math.round((el.bbox_2d.x + chosen.recommended_delta_x_m) * 100) / 100,
          y: Math.round((el.bbox_2d.y + chosen.recommended_delta_y_m) * 100) / 100,
        },
        elevation_z_m: Math.round((el.elevation_z_m + chosen.recommended_delta_z_m) * 100) / 100,
        current_load_kn:
          el.current_load_kn !== undefined
            ? Math.round((el.current_load_kn + chosen.recommended_delta_load_kn) * 100) / 100
            : el.current_load_kn,
      };
    });

    this.state.revision_history = [
      {
        revision: newRev,
        timestamp: nowStamp(),
        summary: `Aprobado ${pr.pr_id} (${chosen.option_id}: ${chosen.title}).`,
        pr_id: pr.pr_id,
        approver: `${payload.approver_name} (${payload.approver_role})`,
      },
      ...this.state.revision_history,
    ];

    pr.status = 'APPROVED';
    pr.selected_option_id = chosen.option_id;
    pr.approver_name = payload.approver_name;
    pr.approver_role = payload.approver_role;
    pr.decision_notes = payload.justification;
    pr.decided_at = nowStamp();
    pr.rdi_markdown = generateRdiMarkdown({
      pr_id: pr.pr_id,
      project_name: this.state.project_name,
      revision: newRev,
      proposal: pr.proposal,
      report: pr.deterministic_report,
      options: pr.synthesis.options,
      selectedOptionId: chosen.option_id,
      status: 'APPROVED',
      approver: `${payload.approver_name} (${payload.approver_role})`,
      justification: payload.justification,
    });

    this.telemetry.prevented_rework_usd += Math.max(0, 4200 - chosen.cost_usd);

    return {
      pr: structuredClone(pr),
      state: structuredClone(this.state),
    };
  }

  async rejectProposal(
    prId: string,
    payload: { reviewer_name: string; reviewer_role: string; reason: string }
  ): Promise<EngineeringPR> {
    if (!this.authContext.permissions.includes('pr:reject')) {
      throw new Error('Permiso insuficiente: se requiere permiso RBAC pr:reject.');
    }
    const pr = this.proposals.find((p) => p.pr_id === prId);
    if (!pr) throw new Error(`PR ${prId} no encontrado.`);

    pr.status = 'REJECTED';
    pr.approver_name = payload.reviewer_name;
    pr.approver_role = payload.reviewer_role;
    pr.decision_notes = payload.reason;
    pr.decided_at = nowStamp();
    pr.rdi_markdown = generateRdiMarkdown({
      pr_id: pr.pr_id,
      project_name: this.state.project_name,
      revision: this.state.revision,
      proposal: pr.proposal,
      report: pr.deterministic_report,
      options: pr.synthesis.options,
      selectedOptionId: pr.selected_option_id,
      status: 'REJECTED',
      approver: `${payload.reviewer_name} (${payload.reviewer_role})`,
      justification: payload.reason,
    });

    return structuredClone(pr);
  }

  // --- ADMIN CRUD ---
  async listTenants(): Promise<AdminTenant[]> {
    return structuredClone(this.tenants);
  }

  async createTenant(tenant: Omit<AdminTenant, 'id' | 'created_at'>): Promise<AdminTenant> {
    const created: AdminTenant = {
      ...tenant,
      id: `TEN-${tenant.name.replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase()}-${Date.now().toString().slice(-3)}`,
      created_at: new Date().toISOString().slice(0, 10),
    };
    this.tenants = [created, ...this.tenants];
    return structuredClone(created);
  }

  async listUsers(): Promise<AdminUser[]> {
    return structuredClone(this.users);
  }

  async createUser(payload: {
    full_name: string;
    email: string;
    whatsapp: string;
    password: string;
    tenant_id: string;
    role: RbacRole;
  }): Promise<AdminUser> {
    const tenant = this.tenants.find((t) => t.id === payload.tenant_id);
    const created: AdminUser = {
      id: `USR-${Date.now().toString().slice(-4)}`,
      full_name: payload.full_name,
      email: payload.email,
      whatsapp: payload.whatsapp,
      memberships: [
        {
          tenant_id: payload.tenant_id,
          tenant_name: tenant?.name ?? payload.tenant_id,
          role: payload.role,
        },
      ],
    };
    this.users = [created, ...this.users];
    return structuredClone(created);
  }

  async addUserMembership(userId: string, tenantId: string, role: RbacRole): Promise<AdminUser> {
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new Error('Usuario no encontrado.');
    const tenant = this.tenants.find((t) => t.id === tenantId);
    user.memberships = [
      ...user.memberships.filter((m) => m.tenant_id !== tenantId),
      { tenant_id: tenantId, tenant_name: tenant?.name ?? tenantId, role },
    ];
    return structuredClone(user);
  }

  async listAdminProjects(): Promise<AdminProject[]> {
    return structuredClone(this.adminProjects);
  }

  async createAdminProject(payload: {
    tenant_id: string;
    name: string;
    code: string;
    template: ProjectState['scenario_id'];
  }): Promise<AdminProject> {
    const created: AdminProject = {
      id: `PRJ-${payload.code.toUpperCase()}-${Date.now().toString().slice(-3)}`,
      tenant_id: payload.tenant_id,
      name: payload.name,
      code: payload.code.toUpperCase(),
      template: payload.template,
      revision: 'Rev-A',
      workstreams: [
        {
          id: `WS-${Date.now().toString().slice(-3)}`,
          name: 'Arista Coordinación General P2',
          allowed_specialties: ['ARQ', 'EST', 'SAN', 'HVAC', 'REG', 'COSTO'],
          assignments: [],
        },
      ],
    };
    this.adminProjects = [created, ...this.adminProjects];
    return structuredClone(created);
  }

  async createWorkstream(
    projectId: string,
    payload: { name: string; allowed_specialties: SpecialtyCode[] }
  ): Promise<AdminWorkstream> {
    const proj = this.adminProjects.find((p) => p.id === projectId);
    if (!proj) throw new Error('Proyecto no encontrado.');
    const ws: AdminWorkstream = {
      id: `WS-${Date.now().toString().slice(-4)}`,
      name: payload.name,
      allowed_specialties: payload.allowed_specialties,
      assignments: [],
    };
    proj.workstreams = [...proj.workstreams, ws];
    return structuredClone(ws);
  }

  async assignUserToWorkstream(
    projectId: string,
    workstreamId: string,
    assignment: WorkstreamAssignment
  ): Promise<AdminWorkstream> {
    const proj = this.adminProjects.find((p) => p.id === projectId);
    const ws = proj?.workstreams.find((w) => w.id === workstreamId);
    if (!ws) throw new Error('Arista no encontrada.');
    ws.assignments = [
      ...ws.assignments.filter((a) => !(a.user_id === assignment.user_id && a.specialty === assignment.specialty)),
      assignment,
    ];
    return structuredClone(ws);
  }

  async activateProjectWorkstream(
    projectId: string,
    workstreamId?: string
  ): Promise<{ state: ProjectState; tenant_id: string }> {
    const proj = this.adminProjects.find((p) => p.id === projectId);
    if (!proj) throw new Error('Proyecto no encontrado.');
    const ws = proj.workstreams.find((w) => w.id === workstreamId) ?? proj.workstreams[0];
    this.state = createProjectState(proj.template);
    this.state.project_id = proj.id;
    this.state.project_name = proj.name;
    this.state.revision = proj.revision;
    if (ws) {
      this.state.active_workstream = {
        id: ws.id,
        name: ws.name,
        tenant_id: proj.tenant_id,
        allowed_specialties: ws.allowed_specialties,
      };
    }
    return { state: structuredClone(this.state), tenant_id: proj.tenant_id };
  }

  async listNotifications(): Promise<DispatchedNotification[]> {
    return structuredClone(this.notifications);
  }

  async sendTestNotification(payload: {
    channel: 'EMAIL' | 'WHATSAPP';
    recipient_name: string;
    recipient_contact: string;
    specialty: SpecialtyCode | 'DIRECCION';
    message: string;
  }): Promise<DispatchedNotification> {
    const created: DispatchedNotification = {
      id: `NTF-${Date.now().toString().slice(-5)}`,
      ...payload,
      status: 'DELIVERED',
      timestamp: nowStamp(),
    };
    this.notifications = [created, ...this.notifications];
    return structuredClone(created);
  }

  // --- ADMIN DISTRIBUTED AGENTS (DOCKER + MCP) ---
  async listAgents(): Promise<DistributedAgent[]> {
    return structuredClone(this.distributedAgents);
  }

  async createAgent(payload: CreateDistributedAgentPayload): Promise<DistributedAgent> {
    const code = payload.code.trim().toUpperCase();
    if (!code) throw new Error('Debe ingresar un código de especialidad.');
    if (this.distributedAgents.some((a) => a.code === code)) {
      throw new Error(`El agente especialista "${code}" ya se encuentra registrado.`);
    }
    const stamp = nowStamp();
    const scopes = payload.rag_scopes.length > 0 ? payload.rag_scopes : [`cl/normativa/${code.toLowerCase()}`];
    const triggers = payload.triggers.length > 0 ? payload.triggers : [code.toLowerCase()];
    const created: DistributedAgent = {
      code,
      name: payload.name.trim(),
      mode: 'DOCKER REMOTE',
      enabled: true,
      health_status: 'HEALTHY',
      capabilities_summary: `Este agente es capaz de auditar ${payload.name.trim()} consultando vía MCP (${scopes.join(', ')}) con disparadores [${triggers.join(', ')}] sincronizados desde ${payload.service_url.trim()}/agent/card.`,
      service_url: payload.service_url.trim(),
      mcp_url: payload.mcp_url.trim(),
      rag_scopes: scopes,
      triggers,
      latency_ms: 38,
      last_synced_at: stamp,
      last_health_check_at: stamp,
    };
    this.distributedAgents = [created, ...this.distributedAgents];

    // Activate specialty in workspace manifest so it participates immediately in the mesa
    if (!this.specialties.some((s) => s.code === code)) {
      this.specialties = [
        ...this.specialties,
        {
          code: code as SpecialtyCode,
          name: created.name,
          lead_role: `Contenedor Docker ${code}`,
          active: true,
          docs: [
            {
              id: `DOC-${code}-CARD`,
              title: `Agent Card + MCP (${scopes[0]})`,
              filename: `${code.toLowerCase()}_agent_card.json`,
              uploaded_at: new Date().toISOString().slice(0, 10),
              chunks: 18,
              category: 'REGULATORY',
            },
          ],
        },
      ];
    }

    return structuredClone(created);
  }

  async syncAgentCard(code: string): Promise<DistributedAgent> {
    const upper = code.trim().toUpperCase();
    const found = this.distributedAgents.find((a) => a.code === upper);
    if (!found) throw new Error(`Agente ${upper} no encontrado.`);
    const stamp = nowStamp();
    found.last_synced_at = stamp;
    found.health_status = 'HEALTHY';
    found.latency_ms = 24 + Math.floor(Math.random() * 28);
    if (!found.capabilities_summary.includes('Card sincronizada')) {
      found.capabilities_summary = `${found.capabilities_summary} (Card sincronizada ${stamp}).`;
    }
    return structuredClone(found);
  }

  async healthCheckAgents(): Promise<DistributedAgent[]> {
    const stamp = nowStamp();
    this.distributedAgents = this.distributedAgents.map((agent) => {
      const unreachable = agent.service_url.includes('unreachable') || agent.service_url.includes('offline');
      return {
        ...agent,
        health_status: unreachable ? 'UNREACHABLE' : 'HEALTHY',
        latency_ms: unreachable ? undefined : agent.mode === 'LOCAL' ? 12 + Math.floor(Math.random() * 10) : 28 + Math.floor(Math.random() * 35),
        last_health_check_at: stamp,
      };
    });
    return structuredClone(this.distributedAgents);
  }

  async patchAgent(code: string, patch: { enabled: boolean }): Promise<DistributedAgent> {
    const upper = code.trim().toUpperCase();
    const found = this.distributedAgents.find((a) => a.code === upper);
    if (!found) throw new Error(`Agente ${upper} no encontrado.`);
    found.enabled = patch.enabled;
    const spec = this.specialties.find((s) => s.code === upper);
    if (spec) spec.active = patch.enabled;
    return structuredClone(found);
  }

  // --- MEMORY / TELEMETRY / ASK ---
  async listPrecedents(): Promise<PrecedentItem[]> {
    return structuredClone(this.precedents);
  }

  async createPrecedent(payload: Omit<PrecedentItem, 'id' | 'created_at'>): Promise<PrecedentItem> {
    const created: PrecedentItem = {
      ...payload,
      id: `PREC-0${this.precedents.length + 1}`,
      created_at: new Date().toISOString().slice(0, 10),
    };
    this.precedents = [created, ...this.precedents];
    return structuredClone(created);
  }

  async getTelemetrySummary(): Promise<TelemetrySummary> {
    return structuredClone(this.telemetry);
  }

  async askAssistant(question: string): Promise<{ answer: string; references: string[] }> {
    const q = question.toLowerCase();
    const viga = this.state.elements.find((e) => e.id === 'VIGA_V14');
    const shaft = this.state.elements.find((e) => e.id === 'SHAFT_S2');
    const cielo = this.state.elements.find((e) => e.id === 'CIELO_PASILLO_P2');

    if (q.includes('viga') || q.includes('v14') || q.includes('carga') || q.includes('corte')) {
      return {
        answer: `En ${this.state.project_name} (${this.state.revision}), VIGA_V14 está ubicada en (${viga?.bbox_2d.x} m, ${viga?.bbox_2d.y} m) con zona crítica de corte activa. Su carga actual es ${viga?.current_load_kn}/${viga?.max_load_kn} kN (${Math.round(((viga?.current_load_kn ?? 150) / (viga?.max_load_kn ?? 180)) * 1000) / 10}%). El contrato CTR_EST_P3 prohíbe superar el 90% (162 kN) o perforar la franja de apoyo sin refuerzo CFRP (PART_EST_014, US$4,200).`,
        references: ['VIGA_V14', 'CTR_EST_P3', 'NCh 430', 'PART_EST_014'],
      };
    }
    if (q.includes('cielo') || q.includes('altura') || q.includes('oguc') || q.includes('hvac')) {
      return {
        answer: `CIELO_PASILLO_P2 se encuentra actualmente en cota +${cielo?.elevation_z_m.toFixed(2)} m sobre NPT, con pleno HVAC en 2.60–2.90 m. El mínimo obligatorio por OGUC Art. 4.1.1 y contrato CTR_CIELO_P2 es ${this.state.oguc_clear_height_min_m.toFixed(2)} m; por lo tanto, el margen disponible de rebaje es de solo ${Math.round(((cielo?.elevation_z_m ?? 2.6) - this.state.oguc_clear_height_min_m) * 100)} cm.`,
        references: ['CIELO_PASILLO_P2', 'DUCTO_HVAC_P2', 'CTR_CIELO_P2', 'OGUC Art. 4.1.1'],
      };
    }
    if (q.includes('shaft') || q.includes('s2') || q.includes('sanit')) {
      return {
        answer: `SHAFT_S2 está en (${shaft?.bbox_2d.x} m, ${shaft?.bbox_2d.y} m, ${shaft?.bbox_2d.w}×${shaft?.bbox_2d.h} m), a 10 cm libres de VIGA_V14. Cualquier desplazamiento positivo en +X superior a 10 cm impacta directamente la viga en zona de corte, y todo desvío horizontal sanitario consume 11 cm (Ø110) + 6 cm (accesorios) + 2% pendiente según RIDAA DS N°50.`,
        references: ['SHAFT_S2', 'CTR_SAN_PEND', 'RIDAA DS N°50', 'PART_SAN_022'],
      };
    }
    return {
      answer: `Proyecto activo: ${this.state.project_name} (${this.state.revision}). Cuenta con ${this.state.elements.length} elementos registrados, ${this.state.contracts.length} contratos de interfaz activos (${this.state.contracts.map((c) => c.id).join(', ')}) y ${this.proposals.length} Pull Requests de ingeniería evaluados en la sesión.`,
      references: this.state.contracts.map((c) => c.id),
    };
  }
}
