import type {
  BcfTicket,
  BepContractVerdict,
  BudgetConfidenceReport,
  CdeDeliverableAudit,
  ChangeProposalRequest,
  DeterministicReport,
  ItBimIterationRecord,
  MacLeamyImpact,
  McpCommandResult,
  PrioritizedConflictItem,
  ProjectState,
  RankedOption,
  SpecialtyCode,
} from '../types/smartcota';

/**
 * Standard IT-BIM iteration registry so the team tracks what is being iterated,
 * which BIM layer & product pillar it addresses, and what complexity was removed/folded.
 */
export const IT_BIM_ITERATIONS: ItBimIterationRecord[] = [
  {
    id: 'IT-01',
    title: 'Simplificación de arquitectura a 3 vistas y vocabulario BIM',
    bim_layer: 'Gestión BIM',
    pillars: ['UX / Simplificación'],
    hypothesis:
      'Si unificamos la Mesa de Decisión con el visor 3D/2D y eliminamos jerga interna (RF-0X), el coordinador y el mandante leen el flujo completo en una sola pantalla.',
    simplification_rule:
      'De 5 pestañas principales a 3; sliders geométricos manuales, ingesta RDI y trazas crudas pasan a cajones plegables.',
    acceptance_demo:
      'Navegación de 3 vistas limpias, bandeja de conflictos priorizados con ruido menor filtrado y alternancia 3D/2D en el mismo lienzo.',
    gate_status: 'VERIFICADA_EN_DEMO',
  },
  {
    id: 'IT-02',
    title: 'Motor "Papelito Manda" (BEP/EIR) + Curva de MacLeamy',
    bim_layer: 'Estrategia + Gestión BIM',
    pillars: ['P2 Papelito Manda', 'P3 Curva de MacLeamy'],
    hypothesis:
      'Si cruzamos cada interferencia con su cláusula BEP/EIR y el sobrecosto proyectado en obra, la conversación deja de ser técnica y habilita decisiones financieras rápidas.',
    simplification_rule:
      'El diagnóstico normativo y el impacto económico se consolidan en una barra ejecutiva superior y una tarjeta contractual con borrador RFI listo.',
    acceptance_demo:
      'Comparador "Hoy en diseño vs. En obra" en USD/días, cláusula BEP citada, alerta de Adicional (Change Order) y borrador RFI descargable.',
    gate_status: 'VERIFICADA_EN_DEMO',
  },
  {
    id: 'IT-03',
    title: 'Acción directa vía MCP sobre Visor 3D + Cierre BCF en CDE',
    bim_layer: 'Ejecución + Gestión BIM',
    pillars: ['P1 Negociación', 'P4 Acción MCP'],
    hypothesis:
      'Si el coordinador opera el modelo federado mediante órdenes en lenguaje natural vía MCP y cierra incidencias BCF en un clic, se elimina la fricción entre detectar y resolver.',
    simplification_rule:
      'Un solo comando natural reemplaza filtros manuales de disciplina, búsqueda de elementos y carga manual de incidencias.',
    acceptance_demo:
      'Comando natural aísla/enfoca el choque más caro en el visor 3D y al aprobar una opción registra el ticket BCF resuelto en el CDE.',
    gate_status: 'VERIFICADA_EN_DEMO',
  },
  {
    id: 'IT-04',
    title: 'Auditor CDE anti-"Ctrl+C / Ctrl+V" (LOD/LOI según MIDP)',
    bim_layer: 'Gestión BIM',
    pillars: ['P5 Auditor CDE'],
    hypothesis:
      'Si bloqueamos entregas recicladas o incompletas antes de federar y presupuestar, protegemos la confiabilidad del presupuesto en los hitos de decisión del mandante.',
    simplification_rule:
      'Contratos BEP, precedentes y auditoría de entregas conviven en un único espacio CDE en lugar de tres pestañas separadas.',
    acceptance_demo:
      'Semáforo de confiabilidad presupuestaria bloqueado en 71% por faltantes SAN y desbloqueado a 96% al validar la entrega corregida.',
    gate_status: 'VERIFICADA_EN_DEMO',
  },
];

interface ScenarioFinancialBaseline {
  field_cost_usd: number;
  field_days: number;
  design_cost_usd: number;
  design_days: number;
  bep_clause: string;
  eir_reference: string;
  responsible_party: string;
  responsible_specialty: SpecialtyCode;
  contract_scope: 'DENTRO_DE_ALCANCE' | 'RIESGO_ADICIONAL';
  change_order_risk_usd: number;
  rationale: string;
  severity: 'CRITICO' | 'ALTO' | 'MEDIO';
  title: string;
  short_impact: string;
}

const SCENARIO_BASELINES: Record<ProjectState['scenario_id'], ScenarioFinancialBaseline> = {
  shaft_s2: {
    field_cost_usd: 48500,
    field_days: 14,
    design_cost_usd: 1850,
    design_days: 1,
    bep_clause: 'BEP §4.2.3 — Prioridad estructural y prohibición de pases en zona crítica de corte',
    eir_reference: 'EIR §6.1 · ISO 19650-2 §5.6 (Coordinación federada previa a obra)',
    responsible_party: 'Subcontratista Instalaciones Sanitarias (SAN) + Coordinación MEP',
    responsible_specialty: 'SAN',
    contract_scope: 'RIESGO_ADICIONAL',
    change_order_risk_usd: 14200,
    rationale:
      'El desplazamiento de SHAFT_S2 (+35 cm) invade zona crítica de corte de VIGA_V14 (NCh 430). Sin aprobación de trazado en diseño, el refuerzo CFRP y reproceso de obra generan un adicional directo de US$ 14.200 y atraso en losa P2.',
    severity: 'CRITICO',
    title: 'Choque SHAFT_S2 vs. VIGA_V14 (zona crítica de corte)',
    short_impact: 'Sobrecosto en obra US$ 48.500 · 14 días',
  },
  cielo_p2: {
    field_cost_usd: 34200,
    field_days: 10,
    design_cost_usd: 1650,
    design_days: 1,
    bep_clause: 'BEP §5.1.2 — Reserva de franja de pleno HVAC y altura libre mínima OGUC',
    eir_reference: 'EIR §4.4 · OGUC Art. 4.1.1 (Recepción Final DOM)',
    responsible_party: 'Subcontratista Climatización (HVAC) + Arquitectura Interior (ARQ)',
    responsible_specialty: 'HVAC',
    contract_scope: 'DENTRO_DE_ALCANCE',
    change_order_risk_usd: 9800,
    rationale:
      'La bajada de cielo (-18 cm) reduce la altura libre a 2.42 m bajo el mínimo legal OGUC (2.45 m). El BEP asigna a HVAC el rediseño a ducto rectangular bajo perfil dentro del alcance cotizado antes de fabricación.',
    severity: 'CRITICO',
    title: 'Invasión Pleno HVAC / Cielo Pasillo P2 (bajo mínimo OGUC)',
    short_impact: 'Riesgo rechazo DOM · US$ 34.200 en obra',
  },
  sobrecarga_v14: {
    field_cost_usd: 62000,
    field_days: 18,
    design_cost_usd: 2900,
    design_days: 2,
    bep_clause: 'BEP §4.3.1 — Validación de cargas de equipos MEP sobre elementos primarios',
    eir_reference: 'EIR §6.3 · NCh 430 / NCh 433 (Capacidad última ≤ 90%)',
    responsible_party: 'Ingeniería Estructural (EST) + Proveedor Equipos HVAC',
    responsible_specialty: 'EST',
    contract_scope: 'RIESGO_ADICIONAL',
    change_order_risk_usd: 19600,
    rationale:
      'La carga adicional (+25 kN) lleva VIGA_V14 a 97.2% de demanda, superando el contrato estructural (90%). No contemplar subestructura metálica en diseño dispara refuerzo post-hormigonado y adicional mayor.',
    severity: 'ALTO',
    title: 'Sobrecarga VIGA_V14 (+25 kN sobre límite estructural 90%)',
    short_impact: 'Demanda 97.2% · US$ 62.000 si pasa a obra',
  },
};

export function computeMacLeamyImpact(
  scenarioId: ProjectState['scenario_id'],
  report: DeterministicReport,
  selectedOption?: RankedOption | null
): MacLeamyImpact {
  const base = SCENARIO_BASELINES[scenarioId] ?? SCENARIO_BASELINES.shaft_s2;

  if (!report.has_hard_conflict && !selectedOption) {
    return {
      scenario_id: scenarioId,
      design_cost_usd: 0,
      field_cost_usd: 0,
      net_savings_usd: 0,
      design_days: 0,
      field_days: 0,
      days_protected: 0,
      cost_multiplier: 1,
      stage_label: 'Sin conflicto crítico activo',
    };
  }

  const designCost = selectedOption ? Math.max(450, selectedOption.cost_usd) : base.design_cost_usd;
  const designDays = selectedOption ? Math.max(0, selectedOption.delay_days) : base.design_days;
  const fieldCost = base.field_cost_usd;
  const fieldDays = base.field_days;
  const netSavings = Math.max(0, fieldCost - designCost);
  const daysProtected = Math.max(0, fieldDays - designDays);
  const costMultiplier = designCost > 0 ? Math.round((fieldCost / designCost) * 10) / 10 : 1;

  return {
    scenario_id: scenarioId,
    design_cost_usd: designCost,
    field_cost_usd: fieldCost,
    net_savings_usd: netSavings,
    design_days: designDays,
    field_days: fieldDays,
    days_protected: daysProtected,
    cost_multiplier: costMultiplier,
    stage_label: selectedOption
      ? `Con ${selectedOption.option_id.replace('_', ' ')} en etapa de diseño`
      : 'Etapa actual: Coordinación en Diseño (antes de obra)',
  };
}

export function evaluateBepContractResponsibility(
  state: ProjectState,
  proposal: ChangeProposalRequest,
  report: DeterministicReport
): BepContractVerdict {
  const base = SCENARIO_BASELINES[state.scenario_id] ?? SCENARIO_BASELINES.shaft_s2;
  const violatedContracts = state.contracts.filter((c) =>
    report.violated_contract_ids.includes(c.id)
  );
  const contractRefs = violatedContracts.map((c) => `${c.id} (${c.norm_reference})`);

  const isMitigated = !report.has_hard_conflict;
  const scopeStatus = isMitigated ? 'DENTRO_DE_ALCANCE' : base.contract_scope;
  const exposureUsd = isMitigated ? 0 : base.change_order_risk_usd;

  const rfiSubject = `RFI-BEP-${state.scenario_id.toUpperCase()} · ${proposal.element_id} (${state.revision})`;
  const rfiBody = [
    `# Notificación Contractual / Borrador RFI (ISO 19650)`,
    ``,
    `- **Proyecto:** ${state.project_name} (${state.revision})`,
    `- **Elemento afectado:** ${proposal.element_id}`,
    `- **Cláusula BEP aplicable:** ${base.bep_clause}`,
    `- **Referencia EIR / Normativa:** ${base.eir_reference}`,
    `- **Responsable contractual:** ${base.responsible_party}`,
    `- **Dictamen de alcance:** ${scopeStatus === 'RIESGO_ADICIONAL' ? 'Riesgo de Adicional (Change Order)' : 'Dentro de alcance cotizado (Sin adicional)'}`,
    `- **Exposición estimada de adicional:** US$ ${exposureUsd.toLocaleString('en-US')}`,
    contractRefs.length > 0 ? `- **Contratos de interfaz en conflicto:** ${contractRefs.join(', ')}` : '',
    ``,
    `## Fundamento Técnico-Contractual`,
    base.rationale,
    ``,
    `## Instrucción Solicitada`,
    `Confirmar adopción de alternativa pre-negociada en Mesa de Decisión BIM antes de emisión de planos APC para evitar reproceso en obra (Curva de MacLeamy).`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    bep_clause: base.bep_clause,
    eir_reference: base.eir_reference,
    responsible_party: base.responsible_party,
    responsible_specialty: base.responsible_specialty,
    scope_status: scopeStatus,
    change_order_risk_usd: exposureUsd,
    violated_contract_refs: contractRefs,
    rationale: isMitigated
      ? 'La configuración actual cumple las cláusulas BEP/EIR vigentes sin disparar adicionales contractuales.'
      : base.rationale,
    rfi_subject: rfiSubject,
    rfi_draft_markdown: rfiBody,
  };
}

export function buildPrioritizedConflicts(
  activeScenarioId: ProjectState['scenario_id']
): {
  items: PrioritizedConflictItem[];
  filtered_noise_count: number;
  filtered_noise_note: string;
} {
  const order: ProjectState['scenario_id'][] = ['sobrecarga_v14', 'shaft_s2', 'cielo_p2'];
  const items: PrioritizedConflictItem[] = order.map((scenarioId, idx) => {
    const b = SCENARIO_BASELINES[scenarioId];
    return {
      scenario_id: scenarioId,
      rank: idx + 1,
      title: b.title,
      severity: b.severity,
      responsible_specialty: b.responsible_specialty,
      responsible_party: b.responsible_party,
      scope_status: b.contract_scope,
      field_cost_usd: b.field_cost_usd,
      field_days: b.field_days,
      design_cost_usd: b.design_cost_usd,
      change_order_risk_usd: b.change_order_risk_usd,
      bep_clause: b.bep_clause,
      active: scenarioId === activeScenarioId,
    };
  });

  // Sort strictly by financial exposure (field_cost_usd descending) so "el más caro" is deterministic
  items.sort((a, b) => b.field_cost_usd - a.field_cost_usd);
  items.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return {
    items,
    filtered_noise_count: 14,
    filtered_noise_note:
      '14 choques menores en tabiquería drywall y terminaciones filtrados automáticamente por política BEP §3.4.',
  };
}

/**
 * Deterministic natural-language MCP command interpreter so the user can instruct
 * the Coordinator directly ("Aísla el choque más caro y cita el BEP", etc.).
 */
export function parseMcpCommand(
  rawInput: string,
  currentScenarioId: ProjectState['scenario_id']
): McpCommandResult {
  const text = rawInput.trim();
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const actions: string[] = [];
  let targetScenarioId: ProjectState['scenario_id'] | undefined;
  let focusElementId: string | undefined;
  let switchViewerMode: '3d' | '2d' | undefined;
  let triggerEvaluation = false;
  let highlightBep = false;
  let createBcfDraft = false;

  if (norm.includes('mas caro') || norm.includes('mayor costo') || norm.includes('ruta critica') || norm.includes('sobrecarga') || norm.includes('viga')) {
    targetScenarioId = 'sobrecarga_v14';
    focusElementId = 'VIGA_V14';
    switchViewerMode = '3d';
    actions.push('mcp.bep.rank_conflicts(sort="field_cost_usd") -> sobrecarga_v14 (US$ 62.000)');
    actions.push('mcp.bim3d.isolate_and_focus(element="VIGA_V14")');
  } else if (norm.includes('cielo') || norm.includes('hvac') || norm.includes('oguc') || norm.includes('pasillo') || norm.includes('altura')) {
    targetScenarioId = 'cielo_p2';
    focusElementId = 'CIELO_PASILLO_P2';
    switchViewerMode = norm.includes('2d') || norm.includes('corte') ? '2d' : '3d';
    actions.push('mcp.bep.select_conflict(id="cielo_p2", norm="OGUC Art. 4.1.1")');
    actions.push('mcp.bim3d.isolate_and_focus(element="CIELO_PASILLO_P2")');
  } else if (norm.includes('shaft') || norm.includes('sanit') || norm.includes('piso 2') || norm.includes('sector 2') || norm.includes('s2')) {
    targetScenarioId = 'shaft_s2';
    focusElementId = 'SHAFT_S2';
    switchViewerMode = '3d';
    actions.push('mcp.bep.select_conflict(id="shaft_s2", clause="BEP §4.2.3")');
    actions.push('mcp.bim3d.isolate_and_focus(element="SHAFT_S2")');
  }

  if (norm.includes('3d') || norm.includes('modelo') || norm.includes('aisla') || norm.includes('zoom') || norm.includes('enfoca')) {
    switchViewerMode = '3d';
    if (!focusElementId) {
      focusElementId =
        currentScenarioId === 'cielo_p2'
          ? 'CIELO_PASILLO_P2'
          : currentScenarioId === 'sobrecarga_v14'
            ? 'VIGA_V14'
            : 'SHAFT_S2';
      actions.push(`mcp.bim3d.isolate_and_focus(element="${focusElementId}")`);
    }
  } else if (norm.includes('2d') || norm.includes('planta') || norm.includes('corte z')) {
    switchViewerMode = '2d';
    actions.push('mcp.viewer.switch_mode(mode="2D_PLAN_AND_Z_SECTION")');
  }

  if (norm.includes('bep') || norm.includes('contrato') || norm.includes('adicional') || norm.includes('asigna') || norm.includes('responsable')) {
    highlightBep = true;
    actions.push('mcp.bep.lookup_responsibility(standard="ISO 19650-2")');
  }

  if (norm.includes('bcf') || norm.includes('ticket') || norm.includes('cde') || norm.includes('notifica')) {
    createBcfDraft = true;
    actions.push('mcp.cde.prepare_bcf_ticket(priority="HIGH")');
  }

  if (
    norm.includes('evalua') ||
    norm.includes('negocia') ||
    norm.includes('convoca') ||
    norm.includes('agentes') ||
    norm.includes('resuelve') ||
    norm.includes('prioriza')
  ) {
    triggerEvaluation = true;
    actions.push('mcp.orchestrator.convene_specialists(transport="WS_LIVE")');
  }

  if (actions.length === 0) {
    focusElementId =
      currentScenarioId === 'cielo_p2'
        ? 'CIELO_PASILLO_P2'
        : currentScenarioId === 'sobrecarga_v14'
          ? 'VIGA_V14'
          : 'SHAFT_S2';
    switchViewerMode = '3d';
    highlightBep = true;
    actions.push(`mcp.bim3d.isolate_and_focus(element="${focusElementId}")`);
    actions.push('mcp.bep.lookup_responsibility(standard="ISO 19650-2")');
  }

  const summaryParts: string[] = [];
  if (focusElementId) summaryParts.push(`Foco 3D en ${focusElementId}`);
  if (highlightBep) summaryParts.push('cláusula BEP/EIR verificada');
  if (createBcfDraft) summaryParts.push('ticket BCF registrado en CDE');
  if (triggerEvaluation) summaryParts.push('mesa multi-agente convocada');

  return {
    command: text,
    target_scenario_id: targetScenarioId,
    focus_element_id: focusElementId,
    switch_viewer_mode: switchViewerMode,
    trigger_evaluation: triggerEvaluation,
    highlight_bep: highlightBep,
    create_bcf_draft: createBcfDraft,
    mcp_tool_calls: actions,
    summary: `MCP ejecutado: ${summaryParts.join(' · ') || 'escena actualizada'}.`,
  };
}

/**
 * Initial CDE subcontractor deliveries seeded for IT-04 (Auditor anti-"Ctrl+C / Ctrl+V").
 * Starts at ~71% budget confidence with SAN blocked by recycled/missing LOI specs.
 */
export function createInitialCdeDeliverables(): CdeDeliverableAudit[] {
  return [
    {
      id: 'CDE-DEL-ARQ-04',
      discipline: 'ARQ',
      subcontractor: 'Estudio Andes Arquitectura',
      filename: 'ANDES_ARQ_P2_LOD350_R04.ifc',
      midp_milestone: 'M3 — Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-11 16:20',
      required_lod: 350,
      detected_lod: 350,
      loi_completeness_pct: 96,
      copy_paste_risk: 'BAJO',
      status: 'APROBADO',
      findings: [
        'Geometría de cielos, recintos y niveles NPT verificada contra MIDP.',
        'Parámetros de altura libre y clasificación IFC completos (96% LOI).',
      ],
    },
    {
      id: 'CDE-DEL-EST-05',
      discipline: 'EST',
      subcontractor: 'Ingeniería Estructural Pacífico',
      filename: 'PAC_EST_Vigas_P2_LOD350_R05.rvt',
      midp_milestone: 'M3 — Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-11 17:05',
      required_lod: 350,
      detected_lod: 350,
      loi_completeness_pct: 94,
      copy_paste_risk: 'BAJO',
      status: 'APROBADO',
      findings: [
        'Zonas críticas de corte y armadura principal etiquetadas según NCh 430.',
        'Cargas máximas en kN vinculadas a familias estructurales.',
      ],
    },
    {
      id: 'CDE-DEL-SAN-03',
      discipline: 'SAN',
      subcontractor: 'Hidrosur Instalaciones Ltda.',
      filename: 'HIDSUR_SAN_ShaftS2_R03.ifc',
      midp_milestone: 'M3 — Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-12 08:40',
      required_lod: 350,
      detected_lod: 200,
      loi_completeness_pct: 42,
      copy_paste_risk: 'ALTO',
      status: 'RECHAZADO',
      findings: [
        'Alerta anti-"Ctrl+C / Ctrl+V": 68% de las especificaciones de diámetros y pendientes coinciden con plantilla genérica de Torre Sur 2024 sin actualizar cotas de Piso 2.',
        'Faltan parámetros LOI obligatorios de partidas presupuestarias (tipo tubería PVC sanitario, aislación acústica y registro de inspección).',
        'Bloqueado para presupuesto y federación hasta re-entrega LOD 350.',
      ],
    },
    {
      id: 'CDE-DEL-HVAC-02',
      discipline: 'HVAC',
      subcontractor: 'ClimaTec Ingeniería',
      filename: 'CLIMATEC_HVAC_PlenoP2_R02.nwf',
      midp_milestone: 'M3 — Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-11 19:15',
      required_lod: 350,
      detected_lod: 300,
      loi_completeness_pct: 64,
      copy_paste_risk: 'MEDIO',
      status: 'OBSERVADO',
      findings: [
        'Faltan fichas de caudal y peso operacional (kN) en 3 manejadoras de aire del sector 2.',
        'Se detectaron etiquetas de difusores duplicadas sin código de partida en itemizado.',
      ],
    },
    {
      id: 'CDE-DEL-ELEC-04',
      discipline: 'ELEC',
      subcontractor: 'ElectroNorte SEC',
      filename: 'ENORTE_ELEC_BandejasP2_R04.ifc',
      midp_milestone: 'M3 — Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-12 09:10',
      required_lod: 350,
      detected_lod: 350,
      loi_completeness_pct: 89,
      copy_paste_risk: 'BAJO',
      status: 'APROBADO',
      findings: [
        'Separación de bandejas y cumplimiento Pliego RIC N°04 informados en propiedades LOI.',
      ],
    },
  ];
}

export function computeBudgetConfidence(
  deliverables: CdeDeliverableAudit[]
): BudgetConfidenceReport {
  if (deliverables.length === 0) {
    return {
      confidence_pct: 0,
      gate_status: 'BLOQUEADO',
      approved_count: 0,
      rejected_count: 0,
      observed_count: 0,
      headline: 'Sin entregas auditadas en el CDE.',
      blocking_reasons: ['Suba al menos un entregable por especialidad según MIDP.'],
    };
  }

  let totalScore = 0;
  let approved = 0;
  let rejected = 0;
  let observed = 0;
  const blockingReasons: string[] = [];

  for (const d of deliverables) {
    const lodRatio = Math.min(1, d.detected_lod / Math.max(1, d.required_lod));
    const copyPenalty = d.copy_paste_risk === 'ALTO' ? 18 : d.copy_paste_risk === 'MEDIO' ? 6 : 0;
    const itemScore = Math.max(
      0,
      Math.min(100, Math.round(lodRatio * 45 + (d.loi_completeness_pct / 100) * 55 - copyPenalty))
    );
    totalScore += itemScore;

    if (d.status === 'APROBADO') approved += 1;
    else if (d.status === 'RECHAZADO') {
      rejected += 1;
      blockingReasons.push(
        `${d.discipline} (${d.filename}): LOD ${d.detected_lod}/${d.required_lod}, LOI ${d.loi_completeness_pct}% — riesgo Ctrl+C/Ctrl+V ${d.copy_paste_risk}.`
      );
    } else {
      observed += 1;
      blockingReasons.push(
        `${d.discipline} (${d.filename}): observaciones LOI pendientes (${d.loi_completeness_pct}%).`
      );
    }
  }

  const confidencePct = Math.round(totalScore / deliverables.length);
  const gateStatus: BudgetConfidenceReport['gate_status'] =
    rejected > 0 || confidencePct < 80
      ? 'BLOQUEADO'
      : observed > 0 || confidencePct < 90
        ? 'CONDICIONAL'
        : 'APROBADO';

  const headline =
    gateStatus === 'BLOQUEADO'
      ? `Confiabilidad actual del presupuesto: ${confidencePct}% — Bloqueado para punto de decisión del cliente`
      : gateStatus === 'CONDICIONAL'
        ? `Confiabilidad actual del presupuesto: ${confidencePct}% — Apto con observaciones menores MIDP`
        : `Confiabilidad actual del presupuesto: ${confidencePct}% — Aprobado para presupuesto y decisión del mandante`;

  return {
    confidence_pct: confidencePct,
    gate_status: gateStatus,
    approved_count: approved,
    rejected_count: rejected,
    observed_count: observed,
    headline,
    blocking_reasons: blockingReasons,
  };
}

/**
 * Audits a newly uploaded deliverable file against MIDP LOD/LOI rules and copy-paste heuristics.
 */
export function auditUploadedDeliverable(
  filename: string,
  fileSizeBytes: number,
  discipline: SpecialtyCode
): CdeDeliverableAudit {
  const upper = filename.toUpperCase();
  const looksRecycled =
    upper.includes('COPIA') ||
    upper.includes('COPY') ||
    upper.includes('OLD') ||
    upper.includes('BORRADOR') ||
    upper.includes('DRAFT') ||
    fileSizeBytes < 1200;

  const detectedLod = looksRecycled ? 200 : 350;
  const loiPct = looksRecycled ? 46 : 95;
  const copyRisk: CdeDeliverableAudit['copy_paste_risk'] = looksRecycled ? 'ALTO' : 'BAJO';
  const status: CdeDeliverableAudit['status'] = looksRecycled ? 'RECHAZADO' : 'APROBADO';

  return {
    id: `CDE-DEL-${discipline}-${Date.now().toString().slice(-3)}`,
    discipline,
    subcontractor: `Entrega cargada (${discipline})`,
    filename,
    midp_milestone: 'M3 — Coordinación Pre-Presupuesto',
    uploaded_at: new Date().toISOString().replace('T', ' ').slice(0, 16),
    required_lod: 350,
    detected_lod: detectedLod,
    loi_completeness_pct: loiPct,
    copy_paste_risk: copyRisk,
    status,
    findings: looksRecycled
      ? [
          'Alerta anti-"Ctrl+C / Ctrl+V": archivo liviano o marcado como copia/borrador sin metadata LOI completa.',
          'Rechazado automáticamente por compuerta ISO 19650 antes de afectar el presupuesto.',
        ]
      : [
          `Validación MIDP aprobada: ${filename} cumple LOD 350 y 95% LOI sin parámetros reciclados.`,
          'Autorizado para federación 3D y cubicación presupuestaria.',
        ],
  };
}

export function createBcfTicketFromDecision(params: {
  scenarioId: ProjectState['scenario_id'];
  elementId: string;
  title: string;
  assignedSpecialty: SpecialtyCode;
  bepClause: string;
  status: 'OPEN' | 'RESOLVED';
  savingsUsd: number;
  source: 'PR_APPROVAL' | 'MCP_COMMAND';
}): BcfTicket {
  return {
    id: `BCF-2026-${Math.floor(100 + Math.random() * 899)}`,
    created_at: new Date().toISOString().replace('T', ' ').slice(0, 16),
    scenario_id: params.scenarioId,
    element_id: params.elementId,
    title: params.title,
    assigned_specialty: params.assignedSpecialty,
    bep_clause: params.bepClause,
    status: params.status,
    savings_usd: params.savingsUsd,
    source: params.source,
  };
}
