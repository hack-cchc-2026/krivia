import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BookOpen,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  FileCode2,
  FileText,
  GitCommitHorizontal,
  GitMerge,
  Layers,
  Loader2,
  Maximize2,
  Play,
  Radio,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  approveKriviaProposal,
  createSampleDxfFile,
  createSeedApprovedDxfCommits,
  fetchKriviaAuditResult,
  fetchKriviaConflictSvg,
  generateFiveDigitPrCode,
  KRIVIA_API_BASE,
  KRIVIA_WS_BASE,
  normalizeKriviaProgress,
  normalizeRunStatus,
  parseDxfTextFor3D,
  pollKriviaRunStatus,
  rejectKriviaProposal,
  resolveKriviaWsUrl,
  SAMPLE_DXF_PRESETS,
  type SampleDxfPresetId,
  sanitizeExternalSvg,
  startKriviaDxfAuditAsync,
} from '../engine/kriviaClient';
import type {
  DxfApprovedCommitEntry,
  KriviaAgentActivity,
  KriviaAgentState,
  KriviaAuditReport,
  KriviaLiveEvent,
  KriviaProgress,
  KriviaRunStatus,
  KriviaSeverity,
  ParsedDxfEntity3D,
} from '../types/kriviaAudit';
import type { AuthContext, BcfTicket, CdeDeliverableAudit } from '../types/smartcota';
import { DxfExtrusionViewer3D } from './DxfExtrusionViewer3D';
import { FormatUnifierView } from './FormatUnifierView';

interface DxfAuditWorkspaceViewProps {
  auth: AuthContext;
  deliverables: CdeDeliverableAudit[];
  onUpdateDeliverables: (next: CdeDeliverableAudit[]) => void;
  bcfTickets: BcfTicket[];
  onValidateDeliverable: (id: string) => void;
  onRejectDeliverable: (id: string) => void;
}

const POLL_INTERVAL_MS = 1500;

function formatAgentStateBadge(state: KriviaAgentState): {
  text: string;
  classes: string;
} {
  switch (state) {
    case 'QUEUED':
      return {
        text: 'En cola',
        classes: 'bg-slate-100 text-slate-700 border-slate-200',
      };
    case 'ANALYZING':
      return {
        text: 'Analizando',
        classes: 'bg-[#EEF4FF] text-[#1B5EF2] border-[#BFD4FF] animate-pulse',
      };
    case 'CALLING_MCP':
      return {
        text: 'Consultando normativa GraphRAG...',
        classes: 'bg-amber-50 text-amber-800 border-amber-200 animate-pulse',
      };
    case 'MCP_ANSWERED':
      return {
        text: 'Normativa recibida',
        classes: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
    case 'RETRYING':
      return {
        text: 'Reintentando / bajando carga',
        classes: 'bg-orange-50 text-orange-800 border-orange-200 animate-pulse',
      };
    case 'COMPLETED':
      return {
        text: 'Completado',
        classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'FAILED':
      return {
        text: 'Error',
        classes: 'bg-red-50 text-red-800 border-red-200',
      };
  }
}

function severityBadgeClasses(sev: KriviaSeverity): string {
  switch (sev) {
    case 'CRITICAL':
      return 'bg-red-100 text-red-800 border-red-300';
    case 'HIGH':
      return 'bg-orange-100 text-orange-800 border-orange-300';
    case 'MEDIUM':
      return 'bg-amber-100 text-amber-800 border-amber-300';
    case 'LOW':
      return 'bg-slate-100 text-slate-700 border-slate-300';
  }
}

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function DxfAuditWorkspaceView({
  auth,
  deliverables,
  onUpdateDeliverables,
  bcfTickets,
  onValidateDeliverable,
  onRejectDeliverable,
}: DxfAuditWorkspaceViewProps) {
  const [subTab, setSubTab] = useState<'audit' | 'commits' | 'cde'>('audit');

  // --- 1. DXF Upload & Merge Form State ---
  const [primaryFile, setPrimaryFile] = useState<File | null>(() =>
    createSampleDxfFile('est_base')
  );
  const [mergeFile, setMergeFile] = useState<File | null>(() =>
    createSampleDxfFile('san_merge')
  );
  const [primaryDragOver, setPrimaryDragOver] = useState(false);
  const [mergeDragOver, setMergeDragOver] = useState(false);

  const [clearHeightMinM, setClearHeightMinM] = useState<number>(2.45);
  const [defaultLevel, setDefaultLevel] = useState<string>('P2');
  const [requestedBy, setRequestedBy] = useState<string>(
    auth.authenticated && auth.full_name ? auth.full_name : 'Revisor Obra'
  );
  const [runAgents, setRunAgents] = useState<boolean>(true);
  const [useBase64, setUseBase64] = useState<boolean>(false);

  const primaryInputRef = useRef<HTMLInputElement | null>(null);
  const mergeInputRef = useRef<HTMLInputElement | null>(null);

  // Parsed 3D DXF preview entities (updated whenever user drops/loads .dxf files)
  const [entities3d, setEntities3d] = useState<ParsedDxfEntity3D[]>([]);
  const [showPreRun3d, setShowPreRun3d] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    const load3d = async () => {
      const combined: ParsedDxfEntity3D[] = [];
      if (primaryFile) {
        const txt = await primaryFile.text().catch(() => '');
        combined.push(...parseDxfTextFor3D(txt, 'primary'));
      }
      if (mergeFile) {
        const txt = await mergeFile.text().catch(() => '');
        combined.push(...parseDxfTextFor3D(txt, 'merge'));
      }
      if (active) setEntities3d(combined);
    };
    load3d();
    return () => {
      active = false;
    };
  }, [primaryFile, mergeFile]);

  // --- 2. Live Run Tracking (WebSocket + 1.5s Polling) ---
  const [runStatus, setRunStatus] = useState<KriviaRunStatus | 'IDLE'>('IDLE');
  const [auditId, setAuditId] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [progress, setProgress] = useState<KriviaProgress | null>(null);
  const [liveEvents, setLiveEvents] = useState<KriviaLiveEvent[]>([]);
  const [feedExpanded, setFeedExpanded] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // --- 3. Completed Audit Report & Visual Conflict Map (SVG + 3D) ---
  const [report, setReport] = useState<KriviaAuditReport | null>(null);
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [svgBlobUrl, setSvgBlobUrl] = useState<string | null>(null);
  const [svgLoading, setSvgLoading] = useState<boolean>(false);
  const [svgError, setSvgError] = useState<string | null>(null);
  const [svgZoom, setSvgZoom] = useState<number>(1);
  const [resultVisualTab, setResultVisualTab] = useState<'svg' | '3d'>('svg');

  // --- 4. Human-in-the-Loop Decision, 5-Digit PR Code & Approved DXF Commits ---
  const [selectedOptionId, setSelectedOptionId] = useState<string>('OPCION_A');
  const [decisionJustification, setDecisionJustification] = useState<string>(
    'Opción validada técnicamente conforme a normativa OGUC/NCh/RIC para liberar merge a rama principal .DXF.'
  );
  const [decisionBusy, setDecisionBusy] = useState<boolean>(false);
  const [decisionOutcome, setDecisionOutcome] = useState<{
    status: 'APPROVED' | 'REJECTED';
    prCode?: string;
    message: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [approvedCommits, setApprovedCommits] = useState<DxfApprovedCommitEntry[]>(() =>
    createSeedApprovedDxfCommits()
  );

  // Refs for cleanup of WS & polling interval
  const wsRef = useRef<WebSocket | null>(null);
  const pollRef = useRef<number | null>(null);
  const resultFetchedRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);

  const stopRealtimeConnections = () => {
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore close errors
      }
      wsRef.current = null;
    }
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (mountedRef.current) {
      setWsConnected(false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopRealtimeConnections();
    };
  }, []);

  // Safely manage ObjectURL for sanitized SVG image rendering (zero dangerouslySetInnerHTML)
  useEffect(() => {
    if (!svgMarkup) {
      setSvgBlobUrl(null);
      return;
    }
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setSvgBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [svgMarkup]);

  const appendLiveEvent = (ev: Omit<KriviaLiveEvent, 'id' | 'timestamp'>) => {
    const entry: KriviaLiveEvent = {
      ...ev,
      id: `EV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toTimeString().slice(0, 8),
    };
    setLiveEvents((prev) => [entry, ...prev].slice(0, 80));
  };

  const loadCompletedReport = async (resultUrl: string, currentAuditId: string, fallbackSvgUrl?: string) => {
    if (resultFetchedRef.current) return;
    resultFetchedRef.current = true;
    stopRealtimeConnections();

    try {
      const fullReport = await fetchKriviaAuditResult(resultUrl, currentAuditId, KRIVIA_API_BASE);
      if (!mountedRef.current) return;
      setReport(fullReport);
      setRunStatus('COMPLETED');
      setSelectedOptionId(
        fullReport.orchestrator_synthesis.recommended_option_id ||
          fullReport.orchestrator_synthesis.options[0]?.option_id ||
          'OPCION_A'
      );
      setProgress((prev) => ({
        progress_pct: 100,
        elapsed_seconds: prev?.elapsed_seconds ?? Math.round(fullReport.duration_ms / 100) / 10,
        eta_seconds: 0,
        status_message: 'Auditoría DXF completada y mapa de conflictos generado.',
        stage: 'COMPLETED',
        agents_activity: (prev?.agents_activity ?? []).map((a) => ({
          ...a,
          state: 'COMPLETED',
        })),
      }));

      // Fetch and sanitize official conflict SVG
      const targetSvgUrl = fullReport.master_conflict_svg_url || fallbackSvgUrl;
      if (fullReport.master_conflict_svg) {
        setSvgMarkup(sanitizeExternalSvg(fullReport.master_conflict_svg));
        setSvgError(null);
      } else if (targetSvgUrl) {
        setSvgLoading(true);
        setSvgError(null);
        try {
          const cleanSvg = await fetchKriviaConflictSvg(targetSvgUrl, KRIVIA_API_BASE);
          if (mountedRef.current) {
            setSvgMarkup(cleanSvg);
          }
        } catch (err) {
          if (mountedRef.current) {
            setSvgError(
              err instanceof Error ? err.message : 'No se pudo cargar el croquis SVG de conflictos.'
            );
          }
        } finally {
          if (mountedRef.current) setSvgLoading(false);
        }
      }
    } catch (err) {
      if (!mountedRef.current) return;
      resultFetchedRef.current = false;
      setRunStatus('FAILED');
      setErrorMsg(
        err instanceof Error
          ? `Error obteniendo el informe final de auditoría: ${err.message}`
          : 'Error obteniendo el informe final de auditoría.'
      );
    }
  };

  const handleFileSelection = (file: File | null, slot: 'primary' | 'merge') => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.dxf')) {
      setErrorMsg(
        `Formato no válido (${file.name}). El flujo principal requiere archivos CAD con extensión .dxf.`
      );
      return;
    }
    setErrorMsg(null);
    if (slot === 'primary') {
      setPrimaryFile(file);
    } else {
      setMergeFile(file);
    }
  };

  const handleLoadSamplePreset = (presetId: SampleDxfPresetId) => {
    const preset = SAMPLE_DXF_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const sample = createSampleDxfFile(presetId);
    setErrorMsg(null);
    if (preset.slot === 'primary') {
      setPrimaryFile(sample);
    } else {
      setMergeFile(sample);
    }
  };

  const handleStartAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryFile || runStatus === 'RUNNING') return;

    stopRealtimeConnections();
    resultFetchedRef.current = false;
    setErrorMsg(null);
    setReport(null);
    setSvgMarkup('');
    setSvgError(null);
    setSvgZoom(1);
    setDecisionOutcome(null);
    setLiveEvents([]);
    setRunStatus('RUNNING');
    setProgress({
      progress_pct: 5,
      elapsed_seconds: 0,
      eta_seconds: null,
      status_message: mergeFile
        ? `Enviando ${primaryFile.name} + ${mergeFile.name} para merge y auditoría agéntica...`
        : `Enviando ${primaryFile.name} para auditoría agéntica DXF...`,
      stage: 'UPLOADING_DXF',
      agents_activity: [],
    });

    try {
      const accepted = await startKriviaDxfAuditAsync({
        primaryFile,
        mergeFile,
        clearHeightMinM,
        defaultLevel,
        requestedBy,
        runAgents,
        useBase64,
        apiBase: KRIVIA_API_BASE,
      });

      if (!mountedRef.current) return;

      setAuditId(accepted.audit_id);
      setRunId(accepted.run_id);
      if (accepted.progress) {
        setProgress(accepted.progress);
      }

      appendLiveEvent({
        event: 'dxf.audit.accepted',
        actor: 'ORCHESTRATOR',
        summary: `Corrida ${accepted.run_id} aceptada (HTTP 202 · audit_id=${accepted.audit_id})`,
        status: accepted.status,
      });

      const resolvedResultUrl = accepted.result_url || `/dxf/audits/${accepted.audit_id}`;
      const resolvedStatusUrl = accepted.status_url || `/runs/${accepted.run_id}/status`;
      const resolvedWsUrl = resolveKriviaWsUrl(
        accepted.ws_url || `/ws/runs/${accepted.run_id}`,
        KRIVIA_WS_BASE
      );

      // 1) Open WebSocket immediately
      try {
        const ws = new WebSocket(resolvedWsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!mountedRef.current) return;
          setWsConnected(true);
          appendLiveEvent({
            event: 'ws.connected',
            actor: 'STREAM',
            summary: `WebSocket conectado en vivo (${resolvedWsUrl})`,
          });
        };

        ws.onmessage = (msg) => {
          if (!mountedRef.current) return;
          try {
            const data = JSON.parse(String(msg.data)) as Record<string, unknown>;
            const evName = String(data.event ?? 'run.update');
            const actor = String(data.actor ?? 'SYSTEM');
            const summary = String(data.summary ?? data.message ?? evName);
            const evStatus = data.status ? normalizeRunStatus(data.status) : undefined;
            const evProgress = data.progress ? normalizeKriviaProgress(data.progress) : undefined;

            if (evProgress) {
              setProgress(evProgress);
            }
            appendLiveEvent({
              event: evName,
              actor,
              summary,
              status: evStatus,
              payload:
                data.payload && typeof data.payload === 'object'
                  ? (data.payload as Record<string, unknown>)
                  : undefined,
              progress: evProgress,
            });

            if (evStatus === 'COMPLETED' || evName === 'dxf.audit.completed') {
              void loadCompletedReport(resolvedResultUrl, accepted.audit_id, accepted.master_svg_url);
            } else if (evStatus === 'FAILED' || evName === 'dxf.audit.failed') {
              stopRealtimeConnections();
              setRunStatus('FAILED');
              setErrorMsg(summary || 'La auditoría DXF falló durante la ejecución agéntica.');
            }
          } catch {
            // ignore non-JSON frames
          }
        };

        ws.onerror = () => {
          if (!mountedRef.current) return;
          setWsConnected(false);
        };

        ws.onclose = () => {
          if (!mountedRef.current) return;
          setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
      }

      // 2) Parallel / fallback polling every 1.5s until COMPLETED or FAILED
      const pollOnce = async () => {
        if (!mountedRef.current || resultFetchedRef.current) return;
        try {
          const st = await pollKriviaRunStatus(resolvedStatusUrl, KRIVIA_API_BASE);
          if (!mountedRef.current || resultFetchedRef.current) return;

          setProgress((prev) => {
            // Keep whichever has richer agent list or higher progress
            if (!prev) return st.progress;
            return {
              ...st.progress,
              agents_activity:
                st.progress.agents_activity.length > 0
                  ? st.progress.agents_activity
                  : prev.agents_activity,
            };
          });

          if (st.status === 'COMPLETED') {
            await loadCompletedReport(
              st.result_url || resolvedResultUrl,
              st.audit_id || accepted.audit_id,
              st.master_svg_url || accepted.master_svg_url
            );
          } else if (st.status === 'FAILED') {
            stopRealtimeConnections();
            setRunStatus('FAILED');
            setErrorMsg(
              st.error ||
                st.detail ||
                st.progress.status_message ||
                'La auditoría DXF finalizó con estado FAILED.'
            );
          }
        } catch (pollErr) {
          // Non-fatal transient poll error while WS may still be delivering; surface only if WS is down
          if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            appendLiveEvent({
              event: 'poll.warning',
              actor: 'POLLING',
              summary:
                pollErr instanceof Error
                  ? `Reintentando polling (${pollErr.message})`
                  : 'Reintentando consulta de estado...',
            });
          }
        }
      };

      pollRef.current = window.setInterval(() => {
        void pollOnce();
      }, POLL_INTERVAL_MS);
    } catch (err) {
      if (!mountedRef.current) return;
      stopRealtimeConnections();
      setRunStatus('FAILED');
      setErrorMsg(
        err instanceof Error
          ? `No se pudo iniciar la auditoría en ${KRIVIA_API_BASE}: ${err.message}`
          : `No se pudo conectar con ${KRIVIA_API_BASE}.`
      );
    }
  };

  const handleApproveOption = async () => {
    if (!report || decisionBusy) return;
    setDecisionBusy(true);
    setErrorMsg(null);
    const approverName = auth.authenticated ? auth.full_name : requestedBy || 'Revisor Obra';
    const approverRole = auth.authenticated ? auth.active_role : 'PROJECT_DIRECTOR';

    try {
      await approveKriviaProposal(
        report.pr_id,
        {
          selected_option_id: selectedOptionId,
          approver_name: approverName,
          approver_role: approverRole,
          justification: decisionJustification.trim() || 'Opción validada y aprobada.',
        },
        KRIVIA_API_BASE
      );

      const prCode = generateFiveDigitPrCode(
        `${report.pr_id}|${selectedOptionId}|${Date.now()}`,
        approvedCommits.map((c) => c.prCode)
      );
      const primaryText = primaryFile ? await primaryFile.text().catch(() => '') : '';
      const nextRev = `Rev-${String.fromCharCode(67 + Math.min(20, Math.max(0, approvedCommits.length - 3)))}`;
      const newCommit: DxfApprovedCommitEntry = {
        id: `CMT-${String(approvedCommits.length + 1).padStart(3, '0')}`,
        sha: Math.random().toString(16).slice(2, 9),
        prCode,
        revision: nextRev,
        filename: primaryFile?.name || `PLAN_${report.audit_id}.dxf`,
        mergeFilename: mergeFile?.name,
        optionId: selectedOptionId,
        approverName: `${approverName} (${approverRole})`,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
        summary: `PR #${prCode} aprobado (${selectedOptionId}) · ${primaryFile?.name || report.audit_id}${mergeFile ? ` + ${mergeFile.name}` : ''}`,
        dxfContent: primaryText || SAMPLE_DXF_PRESETS[0].content,
      };
      setApprovedCommits((prev) => [newCommit, ...prev]);
      setDecisionOutcome({
        status: 'APPROVED',
        prCode,
        message: `Propuesta ${report.pr_id} aprobada (${selectedOptionId}). Código PR validado de 5 dígitos levantado: #${prCode}.`,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Error aprobando ${report.pr_id}: ${err.message}`
          : 'Error aprobando propuesta en el servidor.'
      );
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleRejectOption = async () => {
    if (!report || decisionBusy) return;
    setDecisionBusy(true);
    setErrorMsg(null);
    const reviewerName = auth.authenticated ? auth.full_name : requestedBy || 'Revisor Obra';
    const reviewerRole = auth.authenticated ? auth.active_role : 'PROJECT_DIRECTOR';
    try {
      await rejectKriviaProposal(
        report.pr_id,
        {
          reviewer_name: reviewerName,
          reviewer_role: reviewerRole,
          reason: decisionJustification.trim() || 'Rechazado por revisión técnica en obra.',
        },
        KRIVIA_API_BASE
      );
      setDecisionOutcome({
        status: 'REJECTED',
        message: `Propuesta ${report.pr_id} rechazada. No se levantará código PR hasta corregir el plano DXF.`,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Error rechazando ${report.pr_id}: ${err.message}`
          : 'Error rechazando propuesta en el servidor.'
      );
    } finally {
      setDecisionBusy(false);
    }
  };

  const isRunning = runStatus === 'RUNNING' || runStatus === 'QUEUED' || runStatus === 'PENDING';

  const complianceBannerTone = useMemo(() => {
    const st = report?.regulatory_view.consolidated_compliance.status;
    if (st === 'COMPLIANT') return 'bg-emerald-50 border-emerald-200 text-emerald-950';
    if (st === 'NON_COMPLIANT') return 'bg-red-50 border-red-200 text-red-950';
    return 'bg-amber-50 border-amber-200 text-amber-950';
  }, [report]);

  return (
    <div className="space-y-4">
      {/* Top Studio Header + Sub-Navigation */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#1B5EF2] font-semibold">
              <FileCode2 className="w-3.5 h-3.5 text-[#08B6CE]" />
              <span>Representación Primaria .DXF · Motor Agéntico en Vivo</span>
              <span className="text-slate-400">·</span>
              <span className="text-[#0E162B] normal-case">{KRIVIA_API_BASE}</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0E162B] mt-0.5">
              Auditoría DXF, Merge Multi-Especialidad y Visor 2D/3D
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Carga 1 plano <strong>.dxf</strong> obligatorio (y opcionalmente un 2do <strong>.dxf</strong> para superposición/merge entre especialidades), sigue a los agentes GraphRAG en vivo por WebSocket y aprueba la solución validada.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Secciones del espacio DXF"
            className="inline-flex items-center p-1 bg-[#F5F8FC] border border-slate-200 rounded-lg shrink-0 self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'audit'}
              data-testid="dxf-tab-audit"
              onClick={() => setSubTab('audit')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                subTab === 'audit'
                  ? 'bg-[#0E162B] text-white'
                  : 'text-slate-600 hover:text-[#0E162B]'
              }`}
            >
              Auditoría DXF &amp; Merge
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'commits'}
              data-testid="dxf-tab-commits"
              onClick={() => setSubTab('commits')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                subTab === 'commits'
                  ? 'bg-[#0E162B] text-white'
                  : 'text-slate-600 hover:text-[#0E162B]'
              }`}
            >
              <GitCommitHorizontal className="w-3.5 h-3.5" />
              <span>Commits DXF ({approvedCommits.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'cde'}
              data-testid="dxf-tab-cde"
              onClick={() => setSubTab('cde')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                subTab === 'cde'
                  ? 'bg-[#0E162B] text-white'
                  : 'text-slate-600 hover:text-[#0E162B]'
              }`}
            >
              CDE Multi-Formato
            </button>
          </div>
        </div>
      </section>

      {subTab === 'cde' ? (
        <FormatUnifierView
          deliverables={deliverables}
          onUpdateDeliverables={onUpdateDeliverables}
          bcfTickets={bcfTickets}
          onValidateDeliverable={onValidateDeliverable}
          onRejectDeliverable={onRejectDeliverable}
        />
      ) : subTab === 'commits' ? (
        /* Approved DXF Commit History */
        <section
          data-testid="dxf-commits-history"
          className="bg-white border border-slate-200 rounded-lg overflow-hidden"
        >
          <div className="px-4 py-3.5 bg-[#0E162B] text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitCommitHorizontal className="w-4 h-4 text-[#08B6CE]" />
              <div>
                <h2 className="text-sm font-bold">Historial de Commits DXF Aprobados</h2>
                <p className="text-[11px] text-slate-300">
                  Cada commit representa un plano .DXF validado con código PR de 5 dígitos y listo para obra
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-[#08B6CE]">
              {approvedCommits.length} revisiones aprobadas
            </span>
          </div>

          <div className="divide-y divide-slate-200">
            {approvedCommits.map((commit, idx) => (
              <div
                key={commit.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-[#F5F8FC] transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#0E162B]">{commit.id}</span>
                    <span className="font-mono text-[11px] px-2 py-0.5 bg-[#EEF4FF] border border-[#BFD4FF] text-[#1B5EF2] rounded font-bold">
                      PR #{commit.prCode}
                    </span>
                    <span className="font-mono text-[11px] px-2 py-0.5 bg-[#E6F9FC] border border-[#08B6CE]/40 text-[#0E162B] rounded font-semibold">
                      {commit.revision}
                    </span>
                    {idx === 0 && (
                      <span className="font-mono text-[10.5px] font-bold text-emerald-700">
                        ● HEAD (main.dxf)
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-slate-400">sha:{commit.sha}</span>
                  </div>
                  <div className="text-sm font-semibold text-[#0E162B]">{commit.summary}</div>
                  <div className="text-xs text-slate-500 font-mono">
                    {commit.filename}
                    {commit.mergeFilename ? ` + ${commit.mergeFilename}` : ''} · Opción:{' '}
                    {commit.optionId} · Firmado por {commit.approverName} · {commit.timestamp}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const f = new File([commit.dxfContent], commit.filename, {
                        type: 'application/dxf',
                      });
                      setPrimaryFile(f);
                      setSubTab('audit');
                      setShowPreRun3d(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0E162B] bg-[#E6F9FC] hover:bg-[#D2F4FA] border border-[#08B6CE]/40 rounded transition-colors"
                  >
                    <Box className="w-3.5 h-3.5 text-[#08B6CE]" />
                    <span>Cargar en 3D</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownload(commit.dxfContent, commit.filename, 'application/dxf')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1B5EF2] hover:bg-[#154BD1] rounded transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar .DXF</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        /* MAIN FLOW: 1. DXF Drag & Drop Upload + Merge -> 2. Live WS/Polling Progress -> 3. SVG Conflict Map & Report */
        <>
          {/* SECTION 1: DXF Upload (1 Primary + Optional 2nd Merge DXF) & Parameters */}
          <form
            onSubmit={handleStartAudit}
            className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-[#0E162B] text-[#08B6CE] font-mono text-xs font-bold inline-flex items-center justify-center">
                  1
                </span>
                <h2 className="text-sm font-bold text-[#0E162B]">
                  Carga de Planos .DXF (1 Plano Obligatorio + Merge Opcional)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-500 font-medium">Muestras .DXF rápidas:</span>
                {SAMPLE_DXF_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isRunning}
                    data-testid={`load-sample-${preset.id}`}
                    onClick={() => handleLoadSamplePreset(preset.id)}
                    className="px-2 py-1 font-mono font-semibold rounded border border-slate-200 bg-[#F5F8FC] hover:bg-[#EEF4FF] hover:border-[#BFD4FF] text-[#0E162B] disabled:opacity-50 transition-colors"
                    title={preset.description}
                  >
                    {preset.slot === 'primary' ? `Base ${preset.specialty}` : `+ Merge ${preset.specialty}`}
                  </button>
                ))}
              </div>
            </div>

            {/* Dual Drag-and-Drop Zones */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Primary DXF Dropzone (Mandatory) */}
              <div
                data-testid="dxf-primary-dropzone"
                onDragOver={(e) => {
                  e.preventDefault();
                  setPrimaryDragOver(true);
                }}
                onDragLeave={() => setPrimaryDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setPrimaryDragOver(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  handleFileSelection(dropped, 'primary');
                }}
                className={`rounded-lg border-2 border-dashed p-4 transition-colors ${
                  primaryDragOver
                    ? 'border-[#1B5EF2] bg-[#EEF4FF]'
                    : primaryFile
                      ? 'border-[#1B5EF2]/50 bg-[#F5F8FC]'
                      : 'border-slate-300 bg-slate-50/60 hover:border-[#1B5EF2]/60'
                }`}
              >
                <input
                  ref={primaryInputRef}
                  type="file"
                  accept=".dxf"
                  className="hidden"
                  onChange={(e) => {
                    handleFileSelection(e.target.files?.[0] ?? null, 'primary');
                    e.target.value = '';
                  }}
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#0E162B]">
                      <Upload className="w-4 h-4 text-[#1B5EF2] shrink-0" />
                      <span>Plano DXF Principal</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0E162B] text-white">
                        OBLIGATORIO · .dxf
                      </span>
                    </div>
                    {primaryFile ? (
                      <div className="space-y-0.5 pt-1">
                        <div
                          data-testid="primary-dxf-name"
                          className="font-mono text-xs font-bold text-[#1B5EF2] truncate"
                        >
                          {primaryFile.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {(primaryFile.size / 1024).toFixed(1)} KB · campo multipart: <code>file</code>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 pt-1">
                        Arrastra tu plano principal <code>.dxf</code> aquí o haz clic para seleccionar.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => primaryInputRef.current?.click()}
                      className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 hover:border-[#1B5EF2] text-[#0E162B] rounded transition-colors disabled:opacity-50"
                    >
                      {primaryFile ? 'Cambiar' : 'Elegir .dxf'}
                    </button>
                    {primaryFile && (
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => setPrimaryFile(null)}
                        aria-label="Quitar plano DXF principal"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Secondary Merge DXF Dropzone (Optional) */}
              <div
                data-testid="dxf-merge-dropzone"
                onDragOver={(e) => {
                  e.preventDefault();
                  setMergeDragOver(true);
                }}
                onDragLeave={() => setMergeDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setMergeDragOver(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  handleFileSelection(dropped, 'merge');
                }}
                className={`rounded-lg border-2 border-dashed p-4 transition-colors ${
                  mergeDragOver
                    ? 'border-[#08B6CE] bg-[#E6F9FC]'
                    : mergeFile
                      ? 'border-[#08B6CE]/60 bg-[#E6F9FC]/40'
                      : 'border-slate-300 bg-slate-50/60 hover:border-[#08B6CE]/60'
                }`}
              >
                <input
                  ref={mergeInputRef}
                  type="file"
                  accept=".dxf"
                  className="hidden"
                  onChange={(e) => {
                    handleFileSelection(e.target.files?.[0] ?? null, 'merge');
                    e.target.value = '';
                  }}
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#0E162B]">
                      <GitMerge className="w-4 h-4 text-[#08B6CE] shrink-0" />
                      <span>2do Plano DXF para Merge</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                        OPCIONAL · .dxf
                      </span>
                    </div>
                    {mergeFile ? (
                      <div className="space-y-0.5 pt-1">
                        <div
                          data-testid="merge-dxf-name"
                          className="font-mono text-xs font-bold text-[#0E7490] truncate"
                        >
                          {mergeFile.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {(mergeFile.size / 1024).toFixed(1)} KB · campo multipart:{' '}
                          <code>merge_file</code>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 pt-1">
                        Arrastra una especialidad complementaria <code>.dxf</code> para detectar choques cruzados.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => mergeInputRef.current?.click()}
                      className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 hover:border-[#08B6CE] text-[#0E162B] rounded transition-colors disabled:opacity-50"
                    >
                      {mergeFile ? 'Cambiar' : 'Agregar .dxf'}
                    </button>
                    {mergeFile && (
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => setMergeFile(null)}
                        aria-label="Quitar segundo plano DXF"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Parameters + Primary Submit CTA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end pt-1">
              <div className="lg:col-span-2">
                <label
                  htmlFor="dxf-clear-height"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Cielo mín. OGUC (m)
                </label>
                <input
                  id="dxf-clear-height"
                  type="number"
                  step="0.01"
                  min="1.8"
                  max="6.0"
                  disabled={isRunning}
                  value={clearHeightMinM}
                  onChange={(e) => setClearHeightMinM(Number(e.target.value) || 2.45)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-[#1B5EF2]"
                />
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="dxf-level"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Nivel por defecto
                </label>
                <input
                  id="dxf-level"
                  type="text"
                  disabled={isRunning}
                  value={defaultLevel}
                  onChange={(e) => setDefaultLevel(e.target.value)}
                  placeholder="P2"
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-[#1B5EF2]"
                />
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="dxf-requested-by"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Solicitado por
                </label>
                <input
                  id="dxf-requested-by"
                  type="text"
                  disabled={isRunning}
                  value={requestedBy}
                  onChange={(e) => setRequestedBy(e.target.value)}
                  placeholder="Revisor Obra"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-[#1B5EF2]"
                />
              </div>

              <div className="lg:col-span-2 flex flex-col gap-1.5 text-xs pb-1">
                <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={runAgents}
                    disabled={isRunning}
                    onChange={(e) => setRunAgents(e.target.checked)}
                    className="accent-[#1B5EF2]"
                  />
                  <span>Agentes GraphRAG</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useBase64}
                    disabled={isRunning}
                    onChange={(e) => setUseBase64(e.target.checked)}
                    className="accent-[#1B5EF2]"
                  />
                  <span>Envío JSON Base64</span>
                </label>
              </div>

              <div className="lg:col-span-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPreRun3d((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border border-slate-300 text-[#0E162B] bg-white hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                >
                  <Box className="w-3.5 h-3.5 text-[#08B6CE]" />
                  <span>{showPreRun3d ? 'Ocultar 3D' : 'Ver 3D DXF'}</span>
                </button>
                <button
                  type="submit"
                  data-testid="audit-dxf-submit-btn"
                  disabled={!primaryFile || isRunning}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold bg-[#1B5EF2] hover:bg-[#154BD1] disabled:opacity-50 text-white rounded-md shadow-xs transition-colors whitespace-nowrap"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Auditando...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Auditar Plano DXF</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                data-testid="krivia-error-banner"
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-900 flex items-start justify-between gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertOctagon className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="text-red-700 font-semibold hover:underline shrink-0"
                >
                  Cerrar
                </button>
              </div>
            )}
          </form>

          {/* Instant 3D Extrusion Preview of Loaded DXF(s) before results arrive */}
          {showPreRun3d && !report && primaryFile && entities3d.length > 0 && (
            <DxfExtrusionViewer3D
              entities={entities3d}
              primaryLabel={primaryFile.name}
              mergeLabel={mergeFile?.name}
              clearHeightMinM={clearHeightMinM}
            />
          )}

          {/* SECTION 2: LIVE REAL-TIME PROGRESS PANEL (WS + 1.5s Polling) */}
          {progress && (
            <section
              data-testid="krivia-live-progress"
              className="bg-white border border-slate-200 rounded-lg overflow-hidden"
            >
              <div className="px-4 py-3 bg-[#0E162B] text-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Radio
                    className={`w-4 h-4 ${isRunning ? 'text-[#08B6CE] animate-pulse' : 'text-emerald-400'}`}
                  />
                  <span className="text-xs font-bold">
                    Seguimiento Agéntico en Tiempo Real
                  </span>
                  {runId && (
                    <span className="font-mono text-[11px] text-slate-300">
                      run:{runId}
                    </span>
                  )}
                  {auditId && (
                    <span className="font-mono text-[11px] text-[#08B6CE]">
                      audit:{auditId}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1">
                    {wsConnected ? (
                      <>
                        <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">WS en vivo</span>
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3.5 h-3.5 text-amber-300" />
                        <span className="text-amber-200">
                          {isRunning ? 'Polling 1.5s activo' : runStatus}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#14203E] border border-[#243459] text-[#08B6CE]">
                    {progress.stage}
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-4">
                {/* Animated Progress Bar + Elapsed / ETA + Status Message */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0E162B]">
                      {progress.status_message}
                    </span>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        <Clock className="w-3.5 h-3.5 text-[#1B5EF2]" />
                        <span>{progress.elapsed_seconds}s</span>
                      </span>
                      <span className="text-slate-600">
                        {progress.eta_seconds !== null
                          ? `ETA: ${progress.eta_seconds}s`
                          : isRunning
                            ? 'ETA: calculando...'
                            : 'ETA: 0s'}
                      </span>
                      <span className="font-bold text-[#1B5EF2] text-sm">
                        {progress.progress_pct}%
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                    <div
                      className={`h-full transition-all duration-500 ${
                        runStatus === 'FAILED'
                          ? 'bg-red-600'
                          : runStatus === 'COMPLETED'
                            ? 'bg-emerald-600'
                            : 'bg-gradient-to-r from-[#1B5EF2] to-[#08B6CE]'
                      }`}
                      style={{ width: `${progress.progress_pct}%` }}
                    />
                  </div>
                </div>

                {/* Real-Time Per-Agent Activity Cards */}
                {progress.agents_activity.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Actividad en Vivo por Agente Especialista ({progress.agents_activity.length})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {progress.agents_activity.map((agent: KriviaAgentActivity) => {
                        const badge = formatAgentStateBadge(agent.state);
                        return (
                          <div
                            key={agent.agent_code}
                            className="p-3 rounded-lg border border-slate-200 bg-[#F5F8FC]/70 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-mono text-xs font-bold text-[#0E162B] truncate">
                                {agent.agent_code}{' '}
                                {agent.agent_name !== agent.agent_code && (
                                  <span className="font-sans font-medium text-slate-500">
                                    · {agent.agent_name}
                                  </span>
                                )}
                              </div>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-semibold border rounded whitespace-nowrap ${badge.classes}`}
                              >
                                {badge.text}
                              </span>
                            </div>
                            <p className="text-[11.5px] text-slate-600 leading-snug">
                              {agent.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Collapsible Live Event Feed */}
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setFeedExpanded((v) => !v)}
                    className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-semibold text-slate-700 transition-colors"
                  >
                    <span>Feed de Eventos en Vivo ({liveEvents.length})</span>
                    {feedExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {feedExpanded && (
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 bg-white font-mono text-[11px]">
                      {liveEvents.length === 0 ? (
                        <div className="p-3 text-slate-400">
                          Esperando eventos desde {KRIVIA_WS_BASE}...
                        </div>
                      ) : (
                        liveEvents.map((ev) => (
                          <div
                            key={ev.id}
                            className="px-3 py-1.5 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-[#1B5EF2]">[{ev.actor}]</span>{' '}
                              <span className="text-[#0E7490]">{ev.event}</span>{' '}
                              <span className="font-sans text-slate-700">— {ev.summary}</span>
                            </div>
                            <span className="text-slate-400 shrink-0 tabular-nums">
                              {ev.timestamp}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* SECTION 3: COMPLETED AUDIT RESULTS & VISUAL CONFLICT MAP */}
          {report && (
            <div data-testid="krivia-audit-results" className="space-y-4">
              {/* 3.2 KPI Summary Strip */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Elementos Analizados
                  </div>
                  <div className="mt-1 text-2xl font-bold font-mono text-[#0E162B] tabular-nums">
                    {report.metrics.elements_analyzed}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    audit: {report.audit_id}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Inconsistencias / Choques
                  </div>
                  <div className="mt-1 text-2xl font-bold font-mono text-red-700 tabular-nums">
                    {report.metrics.inconsistencies_total}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono tabular-nums">
                    <span className="text-red-700 font-bold">
                      CRIT:{report.metrics.by_severity.CRITICAL}
                    </span>
                    <span className="text-orange-700 font-bold">
                      HIGH:{report.metrics.by_severity.HIGH}
                    </span>
                    <span className="text-amber-700 font-semibold">
                      MED:{report.metrics.by_severity.MEDIUM}
                    </span>
                    <span className="text-slate-500">
                      LOW:{report.metrics.by_severity.LOW}
                    </span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Estado Regulatorio
                  </div>
                  <div
                    className={`mt-1 text-lg font-bold font-mono ${
                      report.metrics.regulatory_status === 'COMPLIANT'
                        ? 'text-emerald-700'
                        : report.metrics.regulatory_status === 'NON_COMPLIANT'
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {report.metrics.regulatory_status}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {report.regulatory_view.norms_evaluated.length} norma(s) evaluada(s)
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Duración Total
                  </div>
                  <div className="mt-1 text-2xl font-bold font-mono text-[#1B5EF2] tabular-nums">
                    {report.duration_ms >= 1000
                      ? `${(report.duration_ms / 1000).toFixed(2)}s`
                      : `${report.duration_ms}ms`}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {report.duration_ms} ms · PR {report.pr_id}
                  </div>
                </div>
              </section>

              {/* 3.1 PROTAGONIST: Visual Conflict Map (SVG with Zoom + Download) + 3D Toggle */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 bg-[#0E162B] text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#08B6CE]" />
                    <h2 className="text-sm font-bold">
                      Mapa Visual de Conflictos (Croquis Maestro .SVG)
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center p-0.5 bg-[#14203E] border border-[#243459] rounded">
                      <button
                        type="button"
                        onClick={() => setResultVisualTab('svg')}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded ${
                          resultVisualTab === 'svg'
                            ? 'bg-[#1B5EF2] text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Croquis Conflictos (.SVG)
                      </button>
                      <button
                        type="button"
                        onClick={() => setResultVisualTab('3d')}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded ${
                          resultVisualTab === '3d'
                            ? 'bg-[#1B5EF2] text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Extrusión 3D (.DXF)
                      </button>
                    </div>

                    {resultVisualTab === 'svg' && (
                      <>
                        <div className="inline-flex items-center gap-1 bg-[#14203E] border border-[#243459] rounded px-1.5 py-0.5">
                          <button
                            type="button"
                            onClick={() => setSvgZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                            aria-label="Alejar croquis SVG"
                            className="p-1 text-slate-300 hover:text-white"
                          >
                            <ZoomOut className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono text-[11px] text-[#08B6CE] w-11 text-center tabular-nums">
                            {Math.round(svgZoom * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={() => setSvgZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
                            aria-label="Acercar croquis SVG"
                            className="p-1 text-slate-300 hover:text-white"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSvgZoom(1)}
                            aria-label="Restablecer zoom SVG"
                            className="p-1 text-slate-300 hover:text-white"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={!svgMarkup}
                          onClick={() =>
                            triggerDownload(
                              svgMarkup,
                              `${report.audit_id}_mapa_conflictos.svg`,
                              'image/svg+xml;charset=utf-8'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#08B6CE] hover:bg-[#069FB5] disabled:opacity-40 text-[#0E162B] rounded transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Descargar Croquis .svg</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {resultVisualTab === '3d' ? (
                  <DxfExtrusionViewer3D
                    entities={entities3d}
                    primaryLabel={primaryFile?.name || report.audit_id}
                    mergeLabel={mergeFile?.name}
                    clearHeightMinM={clearHeightMinM}
                  />
                ) : (
                  <div className="bg-[#0B1324] min-h-[420px] max-h-[620px] overflow-auto flex items-center justify-center p-4">
                    {svgLoading ? (
                      <div className="flex items-center gap-2 text-xs text-slate-300">
                        <Loader2 className="w-4 h-4 animate-spin text-[#08B6CE]" />
                        <span>Cargando mapa visual de conflictos (.svg)...</span>
                      </div>
                    ) : svgError ? (
                      <div className="text-xs text-red-300 bg-red-950/50 border border-red-800 rounded p-3">
                        {svgError}
                      </div>
                    ) : svgBlobUrl ? (
                      <img
                        src={svgBlobUrl}
                        alt={`Croquis maestro de conflictos ${report.audit_id}`}
                        className="bg-white rounded shadow-lg transition-transform duration-150 origin-top-left"
                        style={{
                          transform: `scale(${svgZoom})`,
                          maxWidth: svgZoom <= 1 ? '100%' : 'none',
                        }}
                      />
                    ) : (
                      <div className="text-xs text-slate-400">
                        El reporte no incluyó un archivo SVG maestro. Puedes revisar los planos en la pestaña{' '}
                        <strong>Extrusión 3D (.DXF)</strong>.
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 3.4 Highlighted Regulatory View */}
              <section className={`border rounded-lg p-4 sm:p-5 space-y-3 ${complianceBannerTone}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Scale className="w-5 h-5 shrink-0" />
                    <div>
                      <h2 className="text-sm font-bold">
                        Vista Regulatoria Consolidada · {report.regulatory_view.consolidated_compliance.status}
                      </h2>
                      {report.regulatory_view.consolidated_compliance.summary && (
                        <p className="text-xs opacity-90 mt-0.5">
                          {report.regulatory_view.consolidated_compliance.summary}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-white/80 border border-black/10">
                    {report.regulatory_view.consolidated_compliance.status}
                  </span>
                </div>

                {report.regulatory_view.requires_permit_modification && (
                  <div
                    role="alert"
                    className="p-3 bg-red-600 text-white rounded-md flex items-center gap-2.5 text-xs font-bold shadow-xs"
                  >
                    <ShieldAlert className="w-5 h-5 shrink-0" />
                    <span>
                      ALERTA NORMATIVA CRÍTICA: Este plano requiere Modificación de Permiso de Edificación / Recepción DOM antes de ejecutar en obra.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white/80 border border-black/10 rounded p-3 space-y-1.5">
                    <div className="font-bold text-[#0E162B]">
                      Normas Evaluadas ({report.regulatory_view.norms_evaluated.length})
                    </div>
                    {report.regulatory_view.norms_evaluated.length === 0 ? (
                      <p className="text-slate-500">Sin listado de normas adjunto.</p>
                    ) : (
                      <ul className="space-y-1 font-mono text-[11px] text-slate-800">
                        {report.regulatory_view.norms_evaluated.map((n) => (
                          <li key={n}>• {n}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="bg-white/80 border border-black/10 rounded p-3 space-y-1.5">
                    <div className="font-bold text-red-900">
                      Incumplimientos Detectados ({report.regulatory_view.violations.length})
                    </div>
                    {report.regulatory_view.violations.length === 0 ? (
                      <p className="text-emerald-700 font-medium">Sin incumplimientos normativos.</p>
                    ) : (
                      <ul className="space-y-1.5 text-slate-800">
                        {report.regulatory_view.violations.map((v, i) => (
                          <li key={`${v.norm}-${i}`} className="leading-snug">
                            <span className="font-mono font-bold text-red-700">[{v.norm}]</span>{' '}
                            {v.description}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="bg-white/80 border border-black/10 rounded p-3 space-y-1.5">
                    <div className="font-bold text-[#0E162B]">
                      Acciones Obligatorias ({report.regulatory_view.mandatory_actions.length})
                    </div>
                    {report.regulatory_view.mandatory_actions.length === 0 ? (
                      <p className="text-slate-500">Sin acciones obligatorias pendientes.</p>
                    ) : (
                      <ul className="space-y-1.5 text-slate-800">
                        {report.regulatory_view.mandatory_actions.map((a, i) => (
                          <li key={i} className="leading-snug">
                            → {a}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </section>

              {/* 3.3 Inconsistencies / Conflicts Table */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    <h2 className="text-sm font-bold text-[#0E162B]">
                      Tabla de Choques e Inconsistencias ({report.inconsistencies.length})
                    </h2>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                        <th className="py-2.5 px-4 w-28">Severidad</th>
                        <th className="py-2.5 px-3 w-44">Tipo</th>
                        <th className="py-2.5 px-3 w-44">Elemento (Disciplina)</th>
                        <th className="py-2.5 px-3 w-36">Cruce</th>
                        <th className="py-2.5 px-4">Descripción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {report.inconsistencies.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-emerald-700 font-semibold">
                            0 choques ni inconsistencias detectadas en el plano DXF.
                          </td>
                        </tr>
                      ) : (
                        report.inconsistencies.map((inc) => (
                          <tr key={inc.id} className="hover:bg-[#F5F8FC]">
                            <td className="py-2.5 px-4">
                              <span
                                className={`inline-block px-2 py-0.5 text-[10.5px] font-mono font-bold border rounded ${severityBadgeClasses(inc.severity)}`}
                              >
                                {inc.severity}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-[#0E162B]">
                              {inc.issue_type}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px]">
                              <span className="font-bold text-[#0E162B]">{inc.element_id}</span>{' '}
                              <span className="text-[#1B5EF2]">({inc.discipline})</span>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                              {inc.other_element_id}
                            </td>
                            <td className="py-2.5 px-4 text-slate-700 leading-relaxed">
                              {inc.summary}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 3.5 Specialist Agent Opinions */}
              {report.specialist_opinions.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center gap-2 px-1">
                    <Sparkles className="w-4 h-4 text-[#1B5EF2]" />
                    <h2 className="text-sm font-bold text-[#0E162B]">
                      Opiniones por Agente Especialista ({report.specialist_opinions.length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {report.specialist_opinions.map((op) => (
                      <article
                        key={op.agent_code}
                        className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono text-xs font-bold text-[#1B5EF2]">
                              {op.agent_code}
                            </div>
                            <h3 className="text-sm font-bold text-[#0E162B]">{op.agent_name}</h3>
                          </div>
                          <span
                            className={`px-2 py-0.5 font-mono text-[10.5px] font-bold rounded border ${
                              op.final_status === 'APPROVED' || op.final_status === 'COMPLIANT'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : op.final_status === 'REJECTED' ||
                                    op.final_status === 'NON_COMPLIANT'
                                  ? 'bg-red-50 text-red-800 border-red-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {op.final_status}
                          </span>
                        </div>

                        {op.rule_violated && (
                          <div className="px-2.5 py-1.5 bg-red-50 border border-red-200 rounded font-mono text-[11px] text-red-900">
                            Regla vulnerada: <strong>{op.rule_violated}</strong>
                          </div>
                        )}

                        <p className="text-slate-700 leading-relaxed">{op.technical_rationale}</p>

                        {op.proposed_adjustment && (
                          <div className="p-2.5 bg-[#EEF4FF] border border-[#BFD4FF] rounded text-[#0E162B]">
                            <span className="font-semibold text-[#1B5EF2]">Ajuste propuesto: </span>
                            {op.proposed_adjustment}
                          </div>
                        )}

                        {op.concessions.length > 0 && (
                          <div className="text-[11.5px] text-slate-600">
                            <span className="font-semibold text-slate-800">Concesiones: </span>
                            {op.concessions.join(' · ')}
                          </div>
                        )}

                        {op.rag_citations.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-1">
                            <div className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                              <BookOpen className="w-3 h-3 text-[#08B6CE]" />
                              <span>Citas Normativas GraphRAG</span>
                            </div>
                            <div className="space-y-1">
                              {op.rag_citations.map((cite, idx) => (
                                <div
                                  key={idx}
                                  className="px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px]"
                                >
                                  <span className="font-mono font-semibold text-[#1B5EF2]">
                                    {cite.taxonomy_path}
                                  </span>{' '}
                                  — <span className="text-slate-800">{cite.document_title}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* 3.6 Negotiated Alternatives & Human-in-the-Loop Approval Gate + 5-Digit PR Code */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#1B5EF2]" />
                    <h2 className="text-sm font-bold text-[#0E162B]">
                      Alternativas Negociadas y Aprobación Human-in-the-Loop ({report.pr_id})
                    </h2>
                  </div>

                  {report.orchestrator_synthesis.rdi_draft_markdown && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          report.orchestrator_synthesis.rdi_draft_markdown,
                          `${report.pr_id}_RDI.md`,
                          'text/markdown;charset=utf-8'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0E162B] hover:bg-[#1B2B52] text-white rounded transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#08B6CE]" />
                      <span>Descargar Borrador RDI (.md)</span>
                    </button>
                  )}
                </div>

                {report.orchestrator_synthesis.options.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                          <th className="py-2.5 px-4 w-28">Opción</th>
                          <th className="py-2.5 px-3">Alternativa Técnica</th>
                          <th className="py-2.5 px-3 w-28">Viabilidad</th>
                          <th className="py-2.5 px-3 w-32">Regulatorio</th>
                          <th className="py-2.5 px-3 text-right w-28">Costo USD</th>
                          <th className="py-2.5 px-3 text-right w-24">Plazo</th>
                          <th className="py-2.5 px-4 text-right w-28">Elegir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {report.orchestrator_synthesis.options.map((opt) => {
                          const isRecommended =
                            opt.option_id === report.orchestrator_synthesis.recommended_option_id;
                          const isSelected = opt.option_id === selectedOptionId;
                          return (
                            <tr
                              key={opt.option_id}
                              className={isSelected ? 'bg-[#EEF4FF]/70' : 'hover:bg-slate-50'}
                            >
                              <td className="py-3 px-4 font-mono font-bold text-[#0E162B]">
                                <div>{opt.option_id}</div>
                                {isRecommended && (
                                  <div className="text-[10px] font-sans font-bold text-[#1B5EF2]">
                                    ★ Recomendada
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-semibold text-[#0E162B]">{opt.title}</div>
                                {opt.description && (
                                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                                    {opt.description}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-3 font-mono font-semibold text-slate-800">
                                {opt.technical_viability}
                              </td>
                              <td
                                className={`py-3 px-3 font-mono font-semibold ${
                                  opt.regulatory_status === 'COMPLIANT'
                                    ? 'text-emerald-700'
                                    : opt.regulatory_status === 'NON_COMPLIANT'
                                      ? 'text-red-700'
                                      : 'text-amber-700'
                                }`}
                              >
                                {opt.regulatory_status}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                                US${opt.cost_usd.toLocaleString('en-US')}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums">
                                {opt.delay_days} d
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  disabled={Boolean(decisionOutcome)}
                                  onClick={() => setSelectedOptionId(opt.option_id)}
                                  className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors ${
                                    isSelected
                                      ? 'bg-[#1B5EF2] text-white border-[#1B5EF2]'
                                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 disabled:opacity-45'
                                  }`}
                                >
                                  {isSelected ? 'Elegida' : 'Elegir'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Approval / Rejection Controls + 5-Digit PR Authorization Code Banner */}
                <div className="p-4 border-t border-slate-200 bg-white space-y-3">
                  {decisionOutcome ? (
                    <div
                      className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        decisionOutcome.status === 'APPROVED'
                          ? 'bg-[#EEF4FF] border-[#BFD4FF] text-[#0E162B]'
                          : 'bg-red-50 border-red-200 text-red-950'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 text-xs">
                        {decisionOutcome.status === 'APPROVED' ? (
                          <CheckCircle2 className="w-5 h-5 text-[#1B5EF2] shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-0.5">
                          <div className="font-bold text-sm">{decisionOutcome.message}</div>
                          <div className="text-slate-600">
                            {decisionOutcome.status === 'APPROVED'
                              ? 'El commit DXF aprobado quedó registrado en la pestaña Commits DXF.'
                              : 'Corrige el plano DXF y vuelve a ejecutar la auditoría antes de emitir un PR.'}
                          </div>
                        </div>
                      </div>

                      {decisionOutcome.prCode && (
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="flex items-center gap-1" aria-label="Código PR de 5 dígitos">
                            {decisionOutcome.prCode.split('').map((digit, i) => (
                              <span
                                key={i}
                                className="w-8 h-9 rounded bg-[#0E162B] text-[#08B6CE] font-mono text-base font-bold inline-flex items-center justify-center shadow-xs"
                              >
                                {digit}
                              </span>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(decisionOutcome.prCode || '');
                              setCopiedCode(true);
                              setTimeout(() => setCopiedCode(false), 1800);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded hover:bg-slate-50"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{copiedCode ? 'Copiado' : 'Copiar'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col lg:flex-row lg:items-end gap-3">
                      <div className="flex-1">
                        <label
                          htmlFor="krivia-justification"
                          className="block text-[11px] font-semibold text-slate-700 mb-1"
                        >
                          Justificación de decisión ({selectedOptionId})
                        </label>
                        <input
                          id="krivia-justification"
                          type="text"
                          value={decisionJustification}
                          onChange={(e) => setDecisionJustification(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-[#1B5EF2]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={decisionBusy}
                          onClick={handleRejectOption}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-red-300 text-red-700 bg-white hover:bg-red-50 disabled:opacity-45 rounded transition-colors"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Rechazar</span>
                        </button>
                        <button
                          type="button"
                          disabled={decisionBusy}
                          onClick={handleApproveOption}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#1B5EF2] hover:bg-[#154BD1] disabled:opacity-45 text-white rounded transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {decisionBusy ? 'Enviando...' : 'Aprobar opción seleccionada'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
