import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { ApprovalInboxView } from './components/ApprovalInboxView';
import { CommsHubView } from './components/CommsHubView';
import { ConnectionDrawer } from './components/ConnectionDrawer';
import { ContractsEditor } from './components/ContractsEditor';
import { CoordinationRoom } from './components/CoordinationRoom';
import { DxfAuditWorkspaceView } from './components/DxfAuditWorkspaceView';
import { type GovernanceSubTab, Header } from './components/Header';
import { LoginModal } from './components/LoginModal';
import { LoginScreen } from './components/LoginScreen';
import { MemoryAndAskView } from './components/MemoryAndAskView';
import { ProjectsMilestonesView } from './components/ProjectsMilestonesView';
import { SemanticGraphView } from './components/SemanticGraphView';
import { createBcfTicketFromDecision } from './engine/bimGovernance';
import { runDeterministicAudit } from './engine/deterministic';
import {
  applyApprovalDecision,
  createInitialApprovalQueue,
  createInitialUnifiedDeliverables,
} from './engine/enterpriseHub';
import {
  buildLiveWsUrl,
  createEmptyLiveRadarState,
  normalizeIncomingWsEvent,
  reduceLiveRadarEvent,
  replayLiveRadarEvents,
} from './engine/liveRadar';
import { createInitialSpecialties, createProjectState, SCENARIOS } from './engine/seedData';
import { smartcotaService } from './services/smartcotaService';
import type {
  ApprovalQueueItem,
  AuthContext,
  BcfTicket,
  CdeDeliverableAudit,
  ChangeProposalRequest,
  DeterministicReport,
  ElementDependencyView,
  EngineeringPR,
  HealthStatus,
  InterfaceContract,
  LiveRadarState,
  LiveWsConnectionState,
  MainView,
  OrchestratorSynthesis,
  ProjectState,
  RuntimeConfig,
  ScenarioSummary,
  SpecialistVerdict,
  SpecialtyCode,
  SpecialtyManifest,
  TraceEvent,
} from './types/smartcota';

const LAST_RUN_STORAGE_KEY = 'smartcota_last_run_id_v1';

const ANON_AUTH: AuthContext = {
  authenticated: false,
  email: '',
  full_name: 'Invitado',
  active_tenant_id: 'TEN-CONSTRUCTORA-ANDES',
  active_role: 'VIEWER',
  memberships: [],
  permissions: [],
};

function isAdminUrlPath(): boolean {
  if (typeof window === 'undefined') return false;
  const normalized = window.location.pathname.replace(/\/+$/, '');
  return normalized === '/admin' || normalized.startsWith('/admin/');
}

export default function App() {
  const [activeView, setActiveView] = useState<MainView>(() =>
    isAdminUrlPath() ? 'governance' : 'unifier'
  );
  const [governanceTab, setGovernanceTab] = useState<GovernanceSubTab>(() =>
    isAdminUrlPath() ? 'webhooks' : 'agents'
  );
  const [contractsSubTab, setContractsSubTab] = useState<'contracts' | 'memory'>('contracts');

  useEffect(() => {
    const syncFromPath = () => {
      if (isAdminUrlPath()) {
        setActiveView('governance');
        setGovernanceTab('webhooks');
      }
    };
    window.addEventListener('popstate', syncFromPath);
    return () => window.removeEventListener('popstate', syncFromPath);
  }, []);
  const [commsIntent, setCommsIntent] = useState<{
    groupId: string;
    openClashModal: boolean;
  } | null>(null);

  const [config, setConfig] = useState<RuntimeConfig>(() => smartcotaService.getConfig());
  const [cdeDeliverables, setCdeDeliverables] = useState<CdeDeliverableAudit[]>(() =>
    createInitialUnifiedDeliverables()
  );
  const [approvalQueue, setApprovalQueue] = useState<ApprovalQueueItem[]>(() =>
    createInitialApprovalQueue()
  );
  const [bcfTickets, setBcfTickets] = useState<BcfTicket[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [liveFallbackBanner, setLiveFallbackBanner] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  const [auth, setAuth] = useState<AuthContext>(ANON_AUTH);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>(SCENARIOS);
  const [projectState, setProjectState] = useState<ProjectState>(() =>
    createProjectState('shaft_s2')
  );
  const [specialties, setSpecialties] = useState<SpecialtyManifest[]>(() =>
    createInitialSpecialties()
  );
  const [proposal, setProposal] = useState<ChangeProposalRequest>(SCENARIOS[0].default_proposal);
  const [selectedElementId, setSelectedElementId] = useState<string>('SHAFT_S2');
  const [dependencies, setDependencies] = useState<ElementDependencyView | null>(null);

  // Live WebSocket / SSE streaming state
  const [isRunning, setIsRunning] = useState(false);
  const [traces, setTraces] = useState<TraceEvent[]>([]);
  const [streamReport, setStreamReport] = useState<DeterministicReport | null>(null);
  const [convenedSpecialties, setConvenedSpecialties] = useState<SpecialtyCode[]>([]);
  const [round1Verdicts, setRound1Verdicts] = useState<SpecialistVerdict[]>([]);
  const [round2Verdicts, setRound2Verdicts] = useState<SpecialistVerdict[]>([]);
  const [synthesis, setSynthesis] = useState<OrchestratorSynthesis | null>(null);
  const [activePr, setActivePr] = useState<EngineeringPR | null>(null);
  const [radarState, setRadarState] = useState<LiveRadarState>(() =>
    createEmptyLiveRadarState()
  );
  const [wsState, setWsState] = useState<LiveWsConnectionState>(() =>
    smartcotaService.getConfig().mode === 'LIVE' ? 'DISCONNECTED' : 'EMULATED'
  );

  const abortRef = useRef<AbortController | null>(null);
  const activeRunIdRef = useRef<string | null>(null);

  const pendingApprovalCount = useMemo(
    () => approvalQueue.filter((a) => a.status === 'PENDING').length,
    [approvalQueue]
  );
  const pendingDeliverableCount = useMemo(
    () => cdeDeliverables.filter((d) => d.status !== 'APROBADO').length,
    [cdeDeliverables]
  );

  // Always-fresh client deterministic report for immediate visual feedback on canvas & Z-cut
  const liveReport = useMemo(
    () => runDeterministicAudit(projectState, proposal),
    [projectState, proposal]
  );

  const loadWorkspaceData = async () => {
    try {
      const [h, me, sc, st, sp] = await Promise.all([
        smartcotaService.active.checkHealth(),
        smartcotaService.active.getMe().catch(() => ANON_AUTH),
        smartcotaService.active.getScenarios().catch(() => SCENARIOS),
        smartcotaService.active.getProjectState(),
        smartcotaService.active.getSpecialties(),
      ]);
      setHealth(h);
      if (config.mode === 'LIVE' && !h.ok) {
        setLiveFallbackBanner(
          h.error || 'No se pudo conectar al backend FastAPI en la URL configurada.'
        );
      } else {
        setLiveFallbackBanner(null);
      }

      let resolvedAuth = me;
      // Optional ?autostart=1 convenience for automated verification of inner workspace
      if (
        !resolvedAuth.authenticated &&
        config.mode === 'EMULATED' &&
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('autostart') === '1'
      ) {
        const auto = await smartcotaService.active.login('admin@smart.cl', 'smart2026');
        smartcotaService.setSession(auto.access_token, auto.context.email);
        resolvedAuth = auto.context;
      }

      setAuth(resolvedAuth);
      setScenarios(sc);
      setProjectState(st);
      setSpecialties(sp);
      const dep = await smartcotaService.active.getElementDependencies(selectedElementId);
      setDependencies(dep);
    } catch (err) {
      if (config.mode === 'LIVE') {
        setLiveFallbackBanner(
          err instanceof Error ? err.message : 'Fallo de conexión con backend FastAPI.'
        );
      }
    }
  };

  useEffect(() => {
    loadWorkspaceData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.mode, config.apiBaseUrl]);

  useEffect(() => {
    let cancelled = false;
    smartcotaService.active
      .getElementDependencies(selectedElementId)
      .then((dep) => {
        if (!cancelled) setDependencies(dep);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedElementId, projectState, config.mode]);

  // Ambient WebSocket connection on entering the app in LIVE mode
  useEffect(() => {
    if (!auth.authenticated) {
      setWsState(config.mode === 'LIVE' ? 'DISCONNECTED' : 'EMULATED');
      return;
    }
    if (config.mode !== 'LIVE') {
      setWsState('EMULATED');
      return;
    }
    if (typeof WebSocket === 'undefined') {
      setWsState('DISCONNECTED');
      return;
    }

    let closed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let socket: WebSocket | null = null;

    const connect = () => {
      if (closed) return;
      setWsState(attempt === 0 ? 'CONNECTING' : 'RECONNECTING');
      const wsUrl = buildLiveWsUrl(
        config.apiBaseUrl,
        smartcotaService.getToken(),
        auth.active_tenant_id
      );

      try {
        socket = new WebSocket(wsUrl);
      } catch {
        setWsState('DISCONNECTED');
        return;
      }

      socket.onopen = () => {
        if (closed) return;
        attempt = 0;
        setWsState('CONNECTED');
      };

      socket.onmessage = (msg) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(String(msg.data)) as Record<string, unknown>;
          const normalized = normalizeIncomingWsEvent(parsed);
          if (!normalized) return;
          if (normalized.run_id && activeRunIdRef.current === null) {
            activeRunIdRef.current = normalized.run_id;
          }
          setRadarState((prev) => reduceLiveRadarEvent(prev, normalized));
        } catch {
          // Ignore keepalive frames
        }
      };

      socket.onerror = () => {
        // Handled by onclose backoff
      };

      socket.onclose = () => {
        if (closed) return;
        attempt += 1;
        if (attempt > 5) {
          setWsState('DISCONNECTED');
          return;
        }
        setWsState('RECONNECTING');
        const delayMs = Math.min(8000, 1200 * attempt);
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (
        socket &&
        (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
      ) {
        socket.close();
      }
    };
  }, [auth.authenticated, auth.active_tenant_id, config.mode, config.apiBaseUrl]);

  // Diagnostic reload recovery: reconstruct last run timeline via GET /runs/{run_id}/events
  useEffect(() => {
    if (!auth.authenticated || typeof window === 'undefined') return;
    if (activeRunIdRef.current || radarState.run_id) return;
    let savedRunId: string | null = null;
    try {
      savedRunId = window.sessionStorage.getItem(LAST_RUN_STORAGE_KEY);
    } catch {
      return;
    }
    if (!savedRunId) return;

    let cancelled = false;
    smartcotaService.active
      .getRunEvents(savedRunId)
      .then((events) => {
        if (cancelled || events.length === 0) return;
        activeRunIdRef.current = savedRunId;
        setRadarState(replayLiveRadarEvents(savedRunId, events));
        const prEvent = [...events].reverse().find((ev) => ev.type === 'pr.ready');
        const maybePr = prEvent?.payload.pr as EngineeringPR | undefined;
        if (maybePr && typeof maybePr === 'object' && typeof maybePr.pr_id === 'string') {
          setActivePr(maybePr);
        }
      })
      .catch(() => {
        // Ignore if run expired on server
      });

    return () => {
      cancelled = true;
    };
  }, [auth.authenticated, config.mode, config.apiBaseUrl, radarState.run_id]);

  const clearRunOutputs = () => {
    activeRunIdRef.current = null;
    setTraces([]);
    setStreamReport(null);
    setConvenedSpecialties([]);
    setRound1Verdicts([]);
    setRound2Verdicts([]);
    setSynthesis(null);
    setActivePr(null);
    setRadarState(createEmptyLiveRadarState());
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(LAST_RUN_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleLoadScenario = async (scenarioId: ProjectState['scenario_id']) => {
    abortRef.current?.abort();
    setIsRunning(false);
    clearRunOutputs();
    const st = await smartcotaService.active.loadScenario(scenarioId, true);
    const sc = scenarios.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
    setProjectState(st);
    setProposal(sc.default_proposal);
    setSelectedElementId(sc.default_proposal.element_id);
  };

  const handleOpenScenarioInMesa = async (scenarioId: ProjectState['scenario_id']) => {
    await handleLoadScenario(scenarioId);
    setActiveView('decision');
  };

  const handleNotifyClashFromScenario = (scenarioId: ProjectState['scenario_id']) => {
    const groupMap: Record<ProjectState['scenario_id'], string> = {
      sobrecarga_v14: 'PG-VIGA-V14',
      shaft_s2: 'PG-SHAFT-S2',
      cielo_p2: 'PG-CIELO-P2',
    };
    setCommsIntent({
      groupId: groupMap[scenarioId] || 'PG-SHAFT-S2',
      openClashModal: true,
    });
    setActiveView('comms');
  };

  const handleRunEvaluation = () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    clearRunOutputs();
    setIsRunning(true);

    smartcotaService.active
      .evaluateProposalStream(
        proposal,
        {
          onRunLaunched: (launch) => {
            activeRunIdRef.current = launch.run_id;
            setRadarState(createEmptyLiveRadarState(launch.run_id));
            if (typeof window !== 'undefined') {
              try {
                window.sessionStorage.setItem(LAST_RUN_STORAGE_KEY, launch.run_id);
              } catch {
                // ignore storage errors
              }
            }
          },
          onLiveRadarEvent: (ev) => {
            if (ev.run_id && !activeRunIdRef.current) {
              activeRunIdRef.current = ev.run_id;
            }
            setRadarState((prev) => reduceLiveRadarEvent(prev, ev));
          },
          onTrace: (ev) => setTraces((prev) => [...prev, ev]),
          onDeterministicReport: (rep) => setStreamReport(rep),
          onConvenedSpecialties: (specs) => setConvenedSpecialties(specs),
          onRound1Verdict: (v) => setRound1Verdicts((prev) => [...prev, v]),
          onRound2Verdict: (v) => setRound2Verdicts((prev) => [...prev, v]),
          onOrchestratorSynthesis: (syn) => setSynthesis(syn),
          onPrReady: (pr) => {
            setActivePr(pr);
            setIsRunning(false);
          },
          onError: (err) => {
            setTraces((prev) => [
              ...prev,
              {
                id: `ERR-${Date.now()}`,
                timestamp: new Date().toTimeString().slice(0, 8),
                stage: 'PR_READY',
                thread: 'ERROR',
                message: err.message,
              },
            ]);
            setIsRunning(false);
          },
        },
        controller.signal,
        config.latencyMode
      )
      .finally(() => {
        setIsRunning(false);
      });
  };

  const handleReplayRunEvents = async (runId: string) => {
    const events = await smartcotaService.active.getRunEvents(runId);
    if (events.length === 0) return;
    activeRunIdRef.current = runId;
    setRadarState(replayLiveRadarEvents(runId, events));
    const prEvent = [...events].reverse().find((ev) => ev.type === 'pr.ready');
    const maybePr = prEvent?.payload.pr as EngineeringPR | undefined;
    if (maybePr && typeof maybePr === 'object' && typeof maybePr.pr_id === 'string') {
      setActivePr(maybePr);
    }
  };

  const handleAgentsMutated = async () => {
    const sp = await smartcotaService.active.getSpecialties();
    setSpecialties(sp);
  };

  const handleStopEvaluation = () => {
    abortRef.current?.abort();
    setIsRunning(false);
  };

  const handleUpdateConfig = (patch: Partial<RuntimeConfig>) => {
    const next = smartcotaService.updateConfig(patch);
    setConfig(next);
    if (next.mode === 'EMULATED') {
      setLiveFallbackBanner(null);
    }
  };

  const handleTestHealth = async () => {
    const h = await smartcotaService.active.checkHealth();
    setHealth(h);
    if (config.mode === 'LIVE' && !h.ok) {
      setLiveFallbackBanner(h.error || 'No se pudo conectar al backend FastAPI.');
    } else {
      setLiveFallbackBanner(null);
    }
  };

  const handleResetDemo = () => {
    abortRef.current?.abort();
    setIsRunning(false);
    smartcotaService.mockProvider.resetDemo();
    clearRunOutputs();
    setCdeDeliverables(createInitialUnifiedDeliverables());
    setApprovalQueue(createInitialApprovalQueue());
    setBcfTickets([]);
    setProposal(SCENARIOS[0].default_proposal);
    setSelectedElementId('SHAFT_S2');
    loadWorkspaceData();
  };

  const handleLogin = async (email: string, password: string) => {
    const res = await smartcotaService.active.login(email, password);
    smartcotaService.setSession(res.access_token, res.context.email);
    smartcotaService.setTenantId(res.context.active_tenant_id);
    setAuth(res.context);
    setActiveView(isAdminUrlPath() ? 'governance' : 'unifier');
  };

  const handleLogout = () => {
    abortRef.current?.abort();
    setIsRunning(false);
    smartcotaService.setSession(null, null);
    setAuth(ANON_AUTH);
  };

  const handleSwitchTenant = async (tenantId: string) => {
    smartcotaService.setTenantId(tenantId);
    const me = await smartcotaService.active.getMe().catch(() => ({
      ...auth,
      active_tenant_id: tenantId,
    }));
    setAuth(me);
    const dep = await smartcotaService.active.getElementDependencies(selectedElementId);
    setDependencies(dep);
  };

  const handleIngestText = async (text: string) => {
    const res = await smartcotaService.active.ingestText(text, auth.full_name);
    if (res.status === 'EXTRACTED' && res.extracted_proposal) {
      setProposal(res.extracted_proposal);
      setSelectedElementId(res.extracted_proposal.element_id);
      setStreamReport(null);
    }
    return res;
  };

  const handleIngestFile = async (file: File, notes?: string) => {
    const res = await smartcotaService.active.ingestFile(file, notes, auth.full_name);
    if (res.status === 'EXTRACTED' && res.extracted_proposal) {
      setProposal(res.extracted_proposal);
      setSelectedElementId(res.extracted_proposal.element_id);
      setStreamReport(null);
    }
    return res;
  };

  const handleBootstrapDxf = async (file: File) => {
    const { state, dxf_summary } = await smartcotaService.active.bootstrapDxf(file);
    setProjectState(state);
    return dxf_summary;
  };

  const handlePlugPci = async () => {
    await smartcotaService.active.plugSpecialty({
      code: 'PCI',
      name: 'Protección Contra Incendio (PCI)',
      lead_role: 'Especialista NFPA 13',
      active: true,
      docs: [
        {
          id: 'DOC-PCI-01',
          title: 'EETT Red Húmeda y Rociadores NFPA 13 P2',
          filename: 'NFPA13_Rociadores_P2.pdf',
          uploaded_at: new Date().toISOString().slice(0, 10),
          chunks: 26,
          category: 'REGULATORY',
        },
      ],
    });
    const [sp, st] = await Promise.all([
      smartcotaService.active.getSpecialties(),
      smartcotaService.active.getProjectState(),
    ]);
    setSpecialties(sp);
    setProjectState(st);
  };

  const handleUploadSpecialtyDoc = async (code: SpecialtyCode, file: File) => {
    await smartcotaService.active.uploadSpecialtyDoc(code, file);
    const sp = await smartcotaService.active.getSpecialties();
    setSpecialties(sp);
  };

  const handleCreateContract = async (contract: InterfaceContract) => {
    await smartcotaService.active.createContract(contract);
    const st = await smartcotaService.active.getProjectState();
    setProjectState(st);
  };

  const handleUpdateContract = async (id: string, patch: Partial<InterfaceContract>) => {
    await smartcotaService.active.updateContract(id, patch);
    const st = await smartcotaService.active.getProjectState();
    setProjectState(st);
  };

  const handleApprovePr = async (payload: {
    selected_option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
    approver_name: string;
    approver_role: string;
    justification: string;
  }) => {
    if (!activePr) return;
    const { pr, state } = await smartcotaService.active.approveProposal(activePr.pr_id, payload);
    setActivePr(pr);
    setProjectState(state);
    setProposal((prev) => ({
      ...prev,
      delta_x_m: 0,
      delta_y_m: 0,
      delta_z_m: 0,
      delta_load_kn: 0,
    }));
    setStreamReport(null);
  };

  const handleRejectPr = async (payload: {
    reviewer_name: string;
    reviewer_role: string;
    reason: string;
  }) => {
    if (!activePr) return;
    const pr = await smartcotaService.active.rejectProposal(activePr.pr_id, payload);
    setActivePr(pr);
  };

  const handleActivateFromAdmin = async (projectId: string, workstreamId?: string) => {
    clearRunOutputs();
    const { state, tenant_id } = await smartcotaService.active.activateProjectWorkstream(
      projectId,
      workstreamId
    );
    smartcotaService.setTenantId(tenant_id);
    setProjectState(state);
    const sc = scenarios.find((s) => s.id === state.scenario_id) ?? SCENARIOS[0];
    setProposal(sc.default_proposal);
    setSelectedElementId(sc.default_proposal.element_id);
    setActiveView('decision');
  };

  const handleRegisterBcfTicket = (params: {
    scenarioId: ProjectState['scenario_id'];
    elementId: string;
    title: string;
    assignedSpecialty: SpecialtyCode;
    bepClause: string;
    status: 'OPEN' | 'RESOLVED';
    savingsUsd: number;
    source: 'PR_APPROVAL' | 'MCP_COMMAND';
  }) => {
    const ticket = createBcfTicketFromDecision(params);
    setBcfTickets((prev) => [ticket, ...prev]);
  };

  const handleDecideApprovalItem = (
    itemId: string,
    decision: 'APPROVED' | 'REJECTED',
    note?: string
  ) => {
    const item = approvalQueue.find((a) => a.id === itemId);
    setApprovalQueue((prev) =>
      applyApprovalDecision(prev, itemId, decision, auth.full_name, auth.active_role, note)
    );
    if (item && decision === 'APPROVED') {
      handleRegisterBcfTicket({
        scenarioId: item.scenario_id,
        elementId: item.element_id,
        title: `${item.id}: ${item.recommended_option_id} firmada (${item.element_id})`,
        assignedSpecialty: item.responsible_specialty,
        bepClause: item.bep_clause,
        status: 'RESOLVED',
        savingsUsd: item.savings_usd,
        source: 'PR_APPROVAL',
      });
    }
  };

  const handleValidateDeliverable = (deliverableId: string) => {
    setCdeDeliverables((prev) =>
      prev.map((d) =>
        d.id === deliverableId
          ? {
              ...d,
              detected_lod: d.required_lod,
              loi_completeness_pct: 96,
              copy_paste_risk: 'BAJO',
              status: 'APROBADO',
              uploaded_at: new Date().toISOString().replace('T', ' ').slice(0, 16),
              findings: [
                `Entrega validada y unificada al Punto Común CDE (LOD ${d.required_lod} · 96% LOI).`,
                'Habilitada para cubicación presupuestaria y cierre del Hito M3.',
              ],
            }
          : d
      )
    );
  };

  const handleRejectDeliverable = (deliverableId: string) => {
    setCdeDeliverables((prev) =>
      prev.map((d) =>
        d.id === deliverableId
          ? {
              ...d,
              status: 'RECHAZADO',
              findings: [
                ...d.findings.slice(0, 1),
                `Notificación formal de devolución despachada por ${auth.full_name} (${auth.active_role}).`,
              ],
            }
          : d
      )
    );
  };

  if (!auth.authenticated) {
    return (
      <>
        <LoginScreen
          config={config}
          onLogin={handleLogin}
          onOpenConnection={() => setDrawerOpen(true)}
        />
        <ConnectionDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          config={config}
          health={health}
          onUpdateConfig={handleUpdateConfig}
          onTestHealth={handleTestHealth}
          onResetDemo={handleResetDemo}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F8FC] text-[#0E162B]">
      <Header
        activeView={activeView}
        onSelectView={(view) => {
          setActiveView(view);
          if (view !== 'governance' && isAdminUrlPath()) {
            window.history.replaceState(null, '', '/');
          }
        }}
        onSelectGovernanceTab={setGovernanceTab}
        pendingApprovalCount={pendingApprovalCount}
        pendingDeliverableCount={pendingDeliverableCount}
        projectState={projectState}
        config={config}
        health={health}
        auth={auth}
        onOpenConnection={() => setDrawerOpen(true)}
        onOpenLogin={() => setLoginOpen(true)}
        onLogout={handleLogout}
        onSwitchTenant={handleSwitchTenant}
      />

      {/* Smart Auto-Fallback Banner if LIVE backend fails */}
      {liveFallbackBanner && config.mode === 'LIVE' && (
        <div className="bg-amber-50 border-b border-amber-300 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>Backend LIVE no disponible ({config.apiBaseUrl}):</strong> {liveFallbackBanner}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleUpdateConfig({ mode: 'EMULATED' })}
            className="px-3 py-1 text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white rounded whitespace-nowrap"
          >
            Activar Modo Emulado
          </button>
        </div>
      )}

      {/* Main Content Container (pb-20 on mobile so fixed Bottom Bar never obscures content) */}
      <main className="flex-1 max-w-[1680px] w-full mx-auto px-3 sm:px-4 lg:px-6 pt-4 pb-24 md:pb-6">
        {activeView === 'approvals' && (
          <ApprovalInboxView
            approvals={approvalQueue}
            deliverables={cdeDeliverables}
            bcfTickets={bcfTickets}
            auth={auth}
            onDecideApproval={handleDecideApprovalItem}
            onOpenInMesa={handleOpenScenarioInMesa}
            onNotifyClash={handleNotifyClashFromScenario}
            onValidateDeliverable={handleValidateDeliverable}
            onRejectDeliverable={handleRejectDeliverable}
            onOpenUnifier={() => setActiveView('unifier')}
            onOpenProjects={() => setActiveView('projects')}
          />
        )}

        {activeView === 'projects' && (
          <ProjectsMilestonesView
            auth={auth}
            deliverables={cdeDeliverables}
            approvals={approvalQueue}
            onNavigate={setActiveView}
            onOpenScenario={handleOpenScenarioInMesa}
          />
        )}

        {activeView === 'unifier' && (
          <DxfAuditWorkspaceView
            auth={auth}
            deliverables={cdeDeliverables}
            onUpdateDeliverables={setCdeDeliverables}
            bcfTickets={bcfTickets}
            onValidateDeliverable={handleValidateDeliverable}
            onRejectDeliverable={handleRejectDeliverable}
          />
        )}

        {activeView === 'comms' && (
          <CommsHubView
            auth={auth}
            initialClashGroupId={commsIntent?.groupId ?? null}
            initialOpenClashModal={commsIntent?.openClashModal ?? false}
            onConsumedInitialIntent={() => setCommsIntent(null)}
          />
        )}

        {activeView === 'decision' && (
          <CoordinationRoom
            projectState={projectState}
            scenarios={scenarios}
            specialties={specialties}
            proposal={proposal}
            liveReport={liveReport}
            streamReport={streamReport}
            convenedSpecialties={convenedSpecialties}
            round1Verdicts={round1Verdicts}
            round2Verdicts={round2Verdicts}
            synthesis={synthesis}
            activePr={activePr}
            traces={traces}
            radarState={radarState}
            wsState={wsState}
            isRunning={isRunning}
            selectedElementId={selectedElementId}
            dependencies={dependencies}
            auth={auth}
            bcfTickets={bcfTickets}
            onRegisterBcfTicket={handleRegisterBcfTicket}
            onLoadScenario={handleLoadScenario}
            onUpdateProposal={(patch) => {
              setProposal((prev) => ({ ...prev, ...patch }));
              setStreamReport(null);
            }}
            onSelectElement={setSelectedElementId}
            onRunEvaluation={handleRunEvaluation}
            onStopEvaluation={handleStopEvaluation}
            onReplayRunEvents={handleReplayRunEvents}
            onIngestText={handleIngestText}
            onIngestFile={handleIngestFile}
            onBootstrapDxf={handleBootstrapDxf}
            onPlugPci={handlePlugPci}
            onUploadSpecialtyDoc={handleUploadSpecialtyDoc}
            onCreateContract={handleCreateContract}
            onUpdateContract={handleUpdateContract}
            onApprovePr={handleApprovePr}
            onRejectPr={handleRejectPr}
          />
        )}

        {activeView === 'contracts' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-base font-bold text-slate-900">
                  Contratos BEP, Grafo Neo4j y Memoria Institucional
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reglas contractuales &quot;Papelito Manda&quot;, dependencias semánticas y precedentes firmados.
                </p>
              </div>
              <div className="inline-flex bg-slate-100 p-1 rounded gap-1 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setContractsSubTab('contracts')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded ${
                    contractsSubTab === 'contracts'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Contratos BEP y Grafo
                </button>
                <button
                  type="button"
                  onClick={() => setContractsSubTab('memory')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded ${
                    contractsSubTab === 'memory'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Memoria y Precedentes
                </button>
              </div>
            </div>

            {contractsSubTab === 'contracts' ? (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <div className="xl:col-span-6">
                  <ContractsEditor
                    contracts={projectState.contracts}
                    violatedContractIds={liveReport.violated_contract_ids}
                    canWrite={auth.authenticated && auth.permissions.includes('contract:write')}
                    onCreateContract={handleCreateContract}
                    onUpdateContract={handleUpdateContract}
                  />
                </div>
                <div className="xl:col-span-6">
                  <SemanticGraphView
                    elements={projectState.elements}
                    selectedElementId={selectedElementId}
                    dependencies={dependencies}
                    onSelectElement={setSelectedElementId}
                    expanded
                  />
                </div>
              </div>
            ) : (
              <MemoryAndAskView />
            )}
          </div>
        )}

        {activeView === 'governance' && (
          <AdminPanel
            key={auth.active_tenant_id}
            activeTenantId={auth.active_tenant_id}
            initialTab={governanceTab}
            onActivateInRoom={handleActivateFromAdmin}
            onAgentsMutated={handleAgentsMutated}
          />
        )}
      </main>

      <ConnectionDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        config={config}
        health={health}
        onUpdateConfig={handleUpdateConfig}
        onTestHealth={handleTestHealth}
        onResetDemo={handleResetDemo}
      />

      <LoginModal
        open={loginOpen}
        mode={config.mode}
        onClose={() => setLoginOpen(false)}
        onSubmit={handleLogin}
      />
    </div>
  );
}
