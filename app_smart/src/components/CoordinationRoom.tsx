import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileSpreadsheet,
  FileUp,
  Filter,
  Layers,
  Map as MapIcon,
  Play,
  Plus,
  Send,
  SlidersHorizontal,
  Square,
  Terminal,
  Upload,
} from 'lucide-react';
import {
  buildPrioritizedConflicts,
  computeMacLeamyImpact,
  evaluateBepContractResponsibility,
  parseMcpCommand,
} from '../engine/bimGovernance';
import { getSpecialtyPalette } from '../engine/colors';
import type {
  AuthContext,
  BcfTicket,
  ChangeProposalRequest,
  DeterministicReport,
  ElementDependencyView,
  EngineeringPR,
  IngestionResult,
  InterfaceContract,
  LiveRadarState,
  LiveWsConnectionState,
  McpCommandResult,
  OrchestratorSynthesis,
  ProjectState,
  RankedOption,
  ScenarioSummary,
  SpecialistVerdict,
  SpecialtyCode,
  SpecialtyManifest,
  TraceEvent,
} from '../types/smartcota';
import { BimViewerView } from './BimViewerView';
import { EngineeringPrPanel } from './EngineeringPrPanel';
import { LiveSpecialistRadar } from './LiveSpecialistRadar';
import { MacLeamyBanner } from './MacLeamyBanner';
import { PapelitoMandaCard } from './PapelitoMandaCard';
import { PlanOverlayCanvas } from './PlanOverlayCanvas';

interface CoordinationRoomProps {
  projectState: ProjectState;
  scenarios: ScenarioSummary[];
  specialties: SpecialtyManifest[];
  proposal: ChangeProposalRequest;
  liveReport: DeterministicReport;
  streamReport: DeterministicReport | null;
  convenedSpecialties: SpecialtyCode[];
  round1Verdicts: SpecialistVerdict[];
  round2Verdicts: SpecialistVerdict[];
  synthesis: OrchestratorSynthesis | null;
  activePr: EngineeringPR | null;
  traces: TraceEvent[];
  radarState: LiveRadarState;
  wsState: LiveWsConnectionState;
  isRunning: boolean;
  selectedElementId: string;
  dependencies: ElementDependencyView | null;
  auth: AuthContext;
  bcfTickets: BcfTicket[];
  onRegisterBcfTicket: (ticket: {
    scenarioId: ProjectState['scenario_id'];
    elementId: string;
    title: string;
    assignedSpecialty: SpecialtyCode;
    bepClause: string;
    status: 'OPEN' | 'RESOLVED';
    savingsUsd: number;
    source: 'PR_APPROVAL' | 'MCP_COMMAND';
  }) => void;
  onLoadScenario: (id: ProjectState['scenario_id']) => Promise<void>;
  onUpdateProposal: (patch: Partial<ChangeProposalRequest>) => void;
  onSelectElement: (id: string) => void;
  onRunEvaluation: () => void;
  onStopEvaluation: () => void;
  onReplayRunEvents: (runId: string) => Promise<void>;
  onIngestText: (text: string) => Promise<IngestionResult>;
  onIngestFile: (file: File, notes?: string) => Promise<IngestionResult>;
  onBootstrapDxf: (file: File) => Promise<string>;
  onPlugPci: () => Promise<void>;
  onUploadSpecialtyDoc: (code: SpecialtyCode, file: File) => Promise<void>;
  onCreateContract: (contract: InterfaceContract) => Promise<void>;
  onUpdateContract: (id: string, patch: Partial<InterfaceContract>) => Promise<void>;
  onApprovePr: (payload: {
    selected_option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
    approver_name: string;
    approver_role: string;
    justification: string;
  }) => Promise<void>;
  onRejectPr: (payload: {
    reviewer_name: string;
    reviewer_role: string;
    reason: string;
  }) => Promise<void>;
}

const QUICK_MCP_PROMPTS = [
  'Aísla el choque más caro en 3D y cita el BEP',
  'Enfoca SHAFT_S2 en 3D y convoca agentes',
  'Revisa cielo pasillo P2 contra OGUC y crea ticket BCF',
];

export function CoordinationRoom({
  projectState,
  specialties,
  proposal,
  liveReport,
  streamReport,
  convenedSpecialties,
  round1Verdicts,
  round2Verdicts,
  activePr,
  traces,
  radarState,
  wsState,
  isRunning,
  selectedElementId,
  auth,
  bcfTickets,
  onRegisterBcfTicket,
  onLoadScenario,
  onUpdateProposal,
  onSelectElement,
  onRunEvaluation,
  onStopEvaluation,
  onReplayRunEvents,
  onIngestText,
  onIngestFile,
  onBootstrapDxf,
  onPlugPci,
  onUploadSpecialtyDoc,
  onApprovePr,
  onRejectPr,
}: CoordinationRoomProps) {
  const [viewerMode, setViewerMode] = useState<'2d' | '3d'>('2d');
  const [mcpInput, setMcpInput] = useState('');
  const [lastMcpResult, setLastMcpResult] = useState<McpCommandResult | null>(null);
  const [mcpFocusRequest, setMcpFocusRequest] = useState<{ id: number; elementId: string } | null>(
    null
  );
  const [highlightBep, setHighlightBep] = useState(false);

  const [selectedOptionId, setSelectedOptionId] = useState<'OPCION_A' | 'OPCION_B' | 'OPCION_C'>(
    'OPCION_A'
  );
  const [ghostOption, setGhostOption] = useState<RankedOption | null>(null);

  // Collapsible technical drawers (Simplification rule IT-01: keep advanced controls folded by default)
  const [showSimDrawer, setShowSimDrawer] = useState(false);
  const [showIngestDrawer, setShowIngestDrawer] = useState(false);
  const [showSpecialtiesDrawer, setShowSpecialtiesDrawer] = useState(false);

  // Multi-document ingestion states
  const [rdiText, setRdiText] = useState('');
  const [ingestFeedback, setIngestFeedback] = useState<IngestionResult | null>(null);
  const [dxfNotice, setDxfNotice] = useState<string | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [activeDebateRound, setActiveDebateRound] = useState<1 | 2>(1);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dxfInputRef = useRef<HTMLInputElement | null>(null);
  const specFileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingSpec, setUploadingSpec] = useState<SpecialtyCode | null>(null);

  const effectiveReport = streamReport ?? liveReport;
  const activeSelectedOption = useMemo(() => {
    if (!activePr) return null;
    return activePr.synthesis.options.find((o) => o.option_id === selectedOptionId) ?? null;
  }, [activePr, selectedOptionId]);

  const macLeamy = useMemo(
    () => computeMacLeamyImpact(projectState.scenario_id, effectiveReport, activeSelectedOption),
    [projectState.scenario_id, effectiveReport, activeSelectedOption]
  );

  const bepVerdict = useMemo(
    () => evaluateBepContractResponsibility(projectState, proposal, effectiveReport),
    [projectState, proposal, effectiveReport]
  );

  const conflictInbox = useMemo(
    () => buildPrioritizedConflicts(projectState.scenario_id),
    [projectState.scenario_id]
  );

  const hasPci = specialties.some((s) => s.code === 'PCI');
  const visibleVerdicts = activeDebateRound === 1 ? round1Verdicts : round2Verdicts;

  const executeMcpCommand = async (rawCommand: string) => {
    const trimmed = rawCommand.trim();
    if (!trimmed) return;
    const result = parseMcpCommand(trimmed, projectState.scenario_id);
    setLastMcpResult(result);
    setHighlightBep(result.highlight_bep);

    if (result.target_scenario_id && result.target_scenario_id !== projectState.scenario_id) {
      await onLoadScenario(result.target_scenario_id);
    }

    if (result.switch_viewer_mode) {
      setViewerMode(result.switch_viewer_mode);
    }

    if (result.focus_element_id) {
      onSelectElement(result.focus_element_id);
      setMcpFocusRequest({ id: Date.now(), elementId: result.focus_element_id });
    }

    if (result.create_bcf_draft) {
      const targetScenario = result.target_scenario_id ?? projectState.scenario_id;
      const targetConflict = conflictInbox.items.find((c) => c.scenario_id === targetScenario);
      onRegisterBcfTicket({
        scenarioId: targetScenario,
        elementId: result.focus_element_id ?? proposal.element_id,
        title: targetConflict?.title ?? `Incidencia en ${proposal.element_id}`,
        assignedSpecialty: targetConflict?.responsible_specialty ?? bepVerdict.responsible_specialty,
        bepClause: targetConflict?.bep_clause ?? bepVerdict.bep_clause,
        status: 'OPEN',
        savingsUsd: macLeamy.net_savings_usd,
        source: 'MCP_COMMAND',
      });
    }

    if (result.trigger_evaluation && !isRunning) {
      setTimeout(() => {
        onRunEvaluation();
      }, 60);
    }
  };

  const handleIngestTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rdiText.trim()) return;
    setIngesting(true);
    try {
      const res = await onIngestText(rdiText.trim());
      setIngestFeedback(res);
    } finally {
      setIngesting(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    setIngesting(true);
    try {
      const res = await onIngestFile(file, rdiText.trim() || undefined);
      setIngestFeedback(res);
    } finally {
      setIngesting(false);
    }
  };

  const handleDxfBootstrap = async (file: File) => {
    setIngesting(true);
    try {
      const msg = await onBootstrapDxf(file);
      setDxfNotice(msg);
    } finally {
      setIngesting(false);
    }
  };

  const handleApproveWithBcf = async (payload: {
    selected_option_id: 'OPCION_A' | 'OPCION_B' | 'OPCION_C';
    approver_name: string;
    approver_role: string;
    justification: string;
  }) => {
    await onApprovePr(payload);
    const chosen = activePr?.synthesis.options.find(
      (o) => o.option_id === payload.selected_option_id
    );
    const finalSavings = computeMacLeamyImpact(
      projectState.scenario_id,
      effectiveReport,
      chosen ?? null
    ).net_savings_usd;

    onRegisterBcfTicket({
      scenarioId: projectState.scenario_id,
      elementId: proposal.element_id,
      title: `${chosen?.title ?? payload.selected_option_id} (${proposal.element_id})`,
      assignedSpecialty: bepVerdict.responsible_specialty,
      bepClause: bepVerdict.bep_clause,
      status: 'RESOLVED',
      savingsUsd: finalSavings,
      source: 'PR_APPROVAL',
    });
    setMcpFocusRequest({ id: Date.now(), elementId: proposal.element_id });
  };

  return (
    <div className="space-y-4">
      {/* 1. Executive MacLeamy Financial Bar (Always visible for client decision gates) */}
      <MacLeamyBanner impact={macLeamy} bcfCount={bcfTickets.length} />

      {/* 2. Primary 3-Column Decision Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT RAIL: Prioritized Conflict Inbox (filtered by BEP) + Folded Technical Drawers */}
        <aside className="lg:col-span-3 space-y-3">
          <section
            aria-label="Conflictos priorizados por contrato BEP"
            className="bg-white border border-slate-200 rounded overflow-hidden"
          >
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Filter className="w-3.5 h-3.5 text-sky-600" />
                <span>Conflictos Priorizados (BEP)</span>
              </div>
              <span className="font-mono text-[10.5px] text-slate-500 tabular-nums">
                Top {conflictInbox.items.length}
              </span>
            </div>

            {/* Filtered Noise Indicator */}
            <div className="px-3.5 py-2 bg-slate-50/70 border-b border-slate-100 text-[11px] text-slate-600 leading-snug">
              <span className="font-mono font-semibold text-emerald-700">
                −{conflictInbox.filtered_noise_count} ruido:
              </span>{' '}
              {conflictInbox.filtered_noise_note}
            </div>

            {/* Ranked Contractual Conflicts */}
            <div className="divide-y divide-slate-100">
              {conflictInbox.items.map((item) => {
                const pal = getSpecialtyPalette(item.responsible_specialty);
                const isAdditional = item.scope_status === 'RIESGO_ADICIONAL';
                return (
                  <button
                    key={item.scenario_id}
                    type="button"
                    data-testid={`conflict-item-${item.scenario_id}`}
                    onClick={() => {
                      void onLoadScenario(item.scenario_id);
                    }}
                    className={`w-full text-left px-3.5 py-3 transition-colors border-l-2 ${
                      item.active
                        ? 'bg-sky-50/80 border-l-sky-600'
                        : 'bg-white border-l-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono">
                      <span className="font-bold text-slate-700">
                        #{item.rank} ·{' '}
                        <span style={{ color: pal.hex }}>{item.responsible_specialty}</span>
                      </span>
                      <span
                        className={`font-bold ${
                          isAdditional ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {isAdditional ? 'RIESGO ADICIONAL' : 'EN ALCANCE'}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-slate-900 mt-1 leading-snug">
                      {item.title}
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                      <span className="text-red-700 font-semibold">
                        Obra: US$ {item.field_cost_usd.toLocaleString('en-US')}
                      </span>
                      <span className="text-slate-500">
                        Hoy: US$ {item.design_cost_usd.toLocaleString('en-US')}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Folded Technical Drawer 1: Multi-Document RDI / DXF Ingestion */}
          <section className="bg-white border border-slate-200 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setShowIngestDrawer((v) => !v)}
              aria-expanded={showIngestDrawer}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <span className="flex items-center gap-1.5">
                <FileUp className="w-3.5 h-3.5 text-slate-500" />
                <span>Ingesta RDI / Planos DXF</span>
              </span>
              {showIngestDrawer ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>

            {showIngestDrawer && (
              <div className="p-3.5 pt-1 border-t border-slate-100 space-y-2.5">
                <form onSubmit={handleIngestTextSubmit} className="space-y-2">
                  <label htmlFor="rdi-input" className="block text-[11px] font-medium text-slate-600">
                    Texto RDI o instrucción de terreno
                  </label>
                  <textarea
                    id="rdi-input"
                    rows={2}
                    value={rdiText}
                    onChange={(e) => setRdiText(e.target.value)}
                    placeholder="Ej: Desplazar SHAFT_S2 +35 cm en eje X..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500 resize-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setRdiText('Correr el shaft un poquito hacia la viga')}
                      className="text-[11px] text-amber-700 hover:underline font-medium"
                    >
                      Probar RDI ambigua
                    </button>
                    <button
                      type="submit"
                      disabled={ingesting || !rdiText.trim()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded"
                    >
                      <Send className="w-3 h-3" />
                      <span>Extraer</span>
                    </button>
                  </div>
                </form>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".dxf,.pdf,.png,.jpg,.jpeg,.xlsx,.xls,.docx,.doc"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={dxfInputRef}
                    type="file"
                    accept=".dxf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleDxfBootstrap(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Subir RDI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => dxfInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="w-3 h-3" />
                    <span>Cargar DXF</span>
                  </button>
                </div>

                {dxfNotice && (
                  <div className="p-2 text-[11px] bg-emerald-50 border border-emerald-200 text-emerald-900 rounded">
                    {dxfNotice}
                  </div>
                )}

                {ingestFeedback && (
                  <div
                    className={`p-2 rounded border text-[11px] ${
                      ingestFeedback.status === 'NEEDS_CLARIFICATION'
                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                        : 'bg-sky-50 border-sky-200 text-sky-950'
                    }`}
                  >
                    <div className="font-semibold">
                      {ingestFeedback.status === 'NEEDS_CLARIFICATION'
                        ? `Se requiere precisión (${ingestFeedback.confidence_pct}%)`
                        : `Extracción confirmada (${ingestFeedback.confidence_pct}%): ${ingestFeedback.source_label}`}
                    </div>
                    {ingestFeedback.clarification_questions && (
                      <ul className="mt-1 list-disc list-inside text-[10.5px]">
                        {ingestFeedback.clarification_questions.map((q) => (
                          <li key={q}>{q}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Folded Technical Drawer 2: Active Specialties & EETT Uploads */}
          <section className="bg-white border border-slate-200 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSpecialtiesDrawer((v) => !v)}
              aria-expanded={showSpecialtiesDrawer}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-500" />
                <span>Especialidades y EETT ({specialties.length})</span>
              </span>
              {showSpecialtiesDrawer ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>

            {showSpecialtiesDrawer && (
              <div className="border-t border-slate-100">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">Documentación normativa RAG</span>
                  {!hasPci && (
                    <button
                      type="button"
                      onClick={onPlugPci}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold text-pink-700 bg-pink-50 border border-pink-200 hover:bg-pink-100 rounded"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Enchufar PCI</span>
                    </button>
                  )}
                </div>

                <input
                  ref={specFileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && uploadingSpec) {
                      onUploadSpecialtyDoc(uploadingSpec, f);
                    }
                    e.target.value = '';
                  }}
                />

                <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {specialties.map((sp) => {
                    const pal = getSpecialtyPalette(sp.code);
                    const isConvened = convenedSpecialties.includes(sp.code);
                    return (
                      <div
                        key={sp.code}
                        className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-[11px]" style={{ color: pal.hex }}>
                              {sp.code}
                            </span>
                            <span className="font-medium text-slate-800 truncate">{sp.name}</span>
                          </div>
                          <div className="text-[10.5px] text-slate-500 font-mono">
                            {sp.docs.length} docs{isConvened ? ' · Convocada' : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setUploadingSpec(sp.code);
                            specFileInputRef.current?.click();
                          }}
                          title={`Cargar EETT / Norma para ${sp.code}`}
                          aria-label={`Cargar documento para ${sp.code}`}
                          className="p-1 text-slate-400 hover:text-sky-600 rounded"
                        >
                          <Upload className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </aside>

        {/* CENTER WORKSPACE: MCP Natural-Language Command Bar + Unified 3D/2D Federated Viewer */}
        <div className="lg:col-span-6 space-y-3">
          {/* MCP Natural-Language Action Bar (IT-03) */}
          <section
            aria-label="Barra de acción directa vía MCP"
            className="bg-slate-900 border border-slate-800 rounded p-3 space-y-2.5 text-slate-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Terminal className="w-3.5 h-3.5 text-sky-400" />
                <span>Acción Directa vía MCP (Visor 3D + BEP + CDE)</span>
              </div>

              <div className="flex items-center gap-2">
                {/* Unified Viewer Mode Switcher: 2D Plan/Z vs 3D Federated BIM */}
                <div
                  role="group"
                  aria-label="Modo de visualización del modelo"
                  className="flex items-center p-0.5 bg-slate-800 rounded border border-slate-700 text-[11px]"
                >
                  <button
                    type="button"
                    data-testid="switch-viewer-2d"
                    onClick={() => setViewerMode('2d')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                      viewerMode === '2d'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <MapIcon className="w-3 h-3" />
                    <span>Planta 2D / Corte Z</span>
                  </button>
                  <button
                    type="button"
                    data-testid="switch-viewer-3d"
                    onClick={() => setViewerMode('3d')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                      viewerMode === '3d'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Box className="w-3 h-3" />
                    <span>Modelo Federado 3D</span>
                  </button>
                </div>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeMcpCommand(mcpInput);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                aria-label="Instrucción en lenguaje natural vía MCP"
                data-testid="mcp-command-input"
                value={mcpInput}
                onChange={(e) => setMcpInput(e.target.value)}
                placeholder='Ej: "Aísla el choque más caro en 3D, cita el BEP y convoca a los especialistas"'
                className="flex-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <button
                type="submit"
                disabled={!mcpInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white rounded whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Ejecutar MCP</span>
              </button>
            </form>

            {/* One-click Demo Prompts */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-400">Órdenes rápidas:</span>
              {QUICK_MCP_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => {
                    setMcpInput(prompt);
                    void executeMcpCommand(prompt);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Executed MCP Tool Call Trace */}
            {lastMcpResult && (
              <div
                data-testid="mcp-execution-trace"
                className="p-2.5 rounded bg-slate-950 border border-sky-800/60 space-y-1 text-[11px]"
              >
                <div className="font-semibold text-sky-300">{lastMcpResult.summary}</div>
                <div className="font-mono text-[10.5px] text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                  {lastMcpResult.mcp_tool_calls.map((call) => (
                    <span key={call}>→ {call}</span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Primary Action Strip: Run Multi-Agent Coordination + Folded Geometric Simulator */}
          <section className="bg-white border border-slate-200 rounded overflow-hidden">
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <span>Conflicto en Mesa: {proposal.element_id}</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span
                    className={`font-mono text-[11px] ${
                      effectiveReport.has_hard_conflict ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {effectiveReport.verdict}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-lg">
                  {proposal.reason}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSimDrawer((v) => !v)}
                  aria-expanded={showSimDrawer}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium border border-slate-200 rounded text-slate-700 hover:bg-slate-50"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Simulador</span>
                </button>

                {isRunning ? (
                  <button
                    type="button"
                    onClick={onStopEvaluation}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Detener WS</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRunEvaluation}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded whitespace-nowrap shadow-xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Ejecutar Coordinación Agéntica</span>
                  </button>
                )}
              </div>
            </div>

            {/* Folded Geometric Parameter Sliders (Simplification IT-01) */}
            {showSimDrawer && (
              <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    Ajuste geométrico manual (Delta X / Y / Z / Carga)
                  </span>
                  <select
                    aria-label="Elemento objetivo del simulador"
                    value={proposal.element_id}
                    onChange={(e) => {
                      onUpdateProposal({ element_id: e.target.value });
                      onSelectElement(e.target.value);
                    }}
                    className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white text-slate-900"
                  >
                    {projectState.elements
                      .filter((e) => e.kind !== 'room' && e.kind !== 'wall')
                      .map((el) => (
                        <option key={el.id} value={el.id}>
                          {el.id} ({el.specialty})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <label htmlFor="delta-x" className="text-slate-600 font-medium">
                        Delta X (m)
                      </label>
                      <span className="font-mono font-semibold tabular-nums">{proposal.delta_x_m}</span>
                    </div>
                    <input
                      id="delta-x"
                      type="range"
                      min={-0.6}
                      max={0.8}
                      step={0.05}
                      value={proposal.delta_x_m}
                      onChange={(e) => onUpdateProposal({ delta_x_m: parseFloat(e.target.value) })}
                      className="w-full accent-sky-600"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <label htmlFor="delta-y" className="text-slate-600 font-medium">
                        Delta Y (m)
                      </label>
                      <span className="font-mono font-semibold tabular-nums">{proposal.delta_y_m}</span>
                    </div>
                    <input
                      id="delta-y"
                      type="range"
                      min={-0.6}
                      max={0.6}
                      step={0.05}
                      value={proposal.delta_y_m}
                      onChange={(e) => onUpdateProposal({ delta_y_m: parseFloat(e.target.value) })}
                      className="w-full accent-sky-600"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <label htmlFor="delta-z" className="text-slate-600 font-medium">
                        Delta Z (m)
                      </label>
                      <span className="font-mono font-semibold tabular-nums">{proposal.delta_z_m}</span>
                    </div>
                    <input
                      id="delta-z"
                      type="range"
                      min={-0.35}
                      max={0.25}
                      step={0.02}
                      value={proposal.delta_z_m}
                      onChange={(e) => onUpdateProposal({ delta_z_m: parseFloat(e.target.value) })}
                      className="w-full accent-sky-600"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <label htmlFor="delta-load" className="text-slate-600 font-medium">
                        Carga (kN)
                      </label>
                      <span className="font-mono font-semibold tabular-nums">
                        {proposal.delta_load_kn}
                      </span>
                    </div>
                    <input
                      id="delta-load"
                      type="range"
                      min={0}
                      max={40}
                      step={1}
                      value={proposal.delta_load_kn}
                      onChange={(e) =>
                        onUpdateProposal({ delta_load_kn: parseFloat(e.target.value) })
                      }
                      className="w-full accent-sky-600"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Unified Visual Surface: 2D Plan/Z OR Federated 3D BIM Viewer */}
          {viewerMode === '2d' ? (
            <PlanOverlayCanvas
              projectState={projectState}
              proposal={proposal}
              report={effectiveReport}
              selectedElementId={selectedElementId}
              ghostOption={ghostOption}
              onSelectElement={onSelectElement}
              onUpdateProposalDelta={onUpdateProposal}
            />
          ) : (
            <BimViewerView
              projectState={projectState}
              proposal={proposal}
              report={effectiveReport}
              selectedElementId={selectedElementId}
              onSelectElement={onSelectElement}
              embedded
              mcpFocusRequest={mcpFocusRequest}
            />
          )}
        </div>

        {/* RIGHT RAIL: Papelito Manda (BEP/EIR) + Live Specialist Radar + Debate Summary */}
        <aside className="lg:col-span-3 space-y-3">
          {/* Motor "Papelito Manda" (IT-02) */}
          <PapelitoMandaCard verdict={bepVerdict} highlighted={highlightBep} />

          {/* Live Specialist Radar (WS/WSS + Docker + MCP) */}
          <LiveSpecialistRadar
            radarState={radarState}
            wsState={wsState}
            traces={traces}
            isRunning={isRunning}
            onReplayRunEvents={onReplayRunEvents}
          />

          {/* Compact Multi-Agent Debate Summary (Round 1 / Round 2) */}
          {(round1Verdicts.length > 0 || round2Verdicts.length > 0) && (
            <section className="bg-white border border-slate-200 rounded overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Cpu className="w-3.5 h-3.5 text-sky-600" />
                  <span>Negociación Multi-Agente</span>
                </div>
                <div className="flex items-center gap-1 text-[10.5px] font-mono">
                  <button
                    type="button"
                    onClick={() => setActiveDebateRound(1)}
                    className={`px-2 py-0.5 rounded ${
                      activeDebateRound === 1
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    R1 ({round1Verdicts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDebateRound(2)}
                    className={`px-2 py-0.5 rounded ${
                      activeDebateRound === 2
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    R2 ({round2Verdicts.length})
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {visibleVerdicts.map((v) => {
                  const pal = getSpecialtyPalette(v.specialty);
                  const stanceTone =
                    v.stance === 'APPROVE'
                      ? 'text-emerald-700'
                      : v.stance === 'CONDITIONAL'
                        ? 'text-amber-700'
                        : 'text-red-700';
                  return (
                    <div key={`${v.round}-${v.specialty}`} className="p-3 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="font-bold" style={{ color: pal.hex }}>
                          {v.specialty}
                        </span>
                        <span className={`font-bold flex items-center gap-1 ${stanceTone}`}>
                          {v.stance === 'APPROVE' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {v.stance}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-700 leading-snug">{v.summary}</p>
                      {v.concession && (
                        <div className="text-[10.5px] text-sky-800 bg-sky-50 px-2 py-1 rounded">
                          <strong>Acuerdo:</strong> {v.concession}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </aside>
      </div>

      {/* 3. Engineering PR / BCF Closure Gate */}
      <EngineeringPrPanel
        pr={activePr}
        auth={auth}
        selectedOptionId={selectedOptionId}
        onSelectOption={setSelectedOptionId}
        onHoverOption={setGhostOption}
        onApprove={handleApproveWithBcf}
        onReject={onRejectPr}
      />
    </div>
  );
}
