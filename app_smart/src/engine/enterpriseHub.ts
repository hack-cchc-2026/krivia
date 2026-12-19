import type {
  ApprovalQueueItem,
  CanonicalDataLayer,
  CdeDeliverableAudit,
  ItBimIterationRecord,
  MidpMilestone,
  ProjectState,
  SpecialtyCode,
  TenantProjectPortfolioItem,
  UnifiedSourceFormat,
} from '../types/smartcota';
import { IT_BIM_ITERATIONS } from './bimGovernance';

export const EXTENDED_IT_BIM_ITERATIONS: ItBimIterationRecord[] = [
  ...IT_BIM_ITERATIONS,
  {
    id: 'IT-05',
    title: 'Navegación empresarial con menú hamburguesa y vista Mobile-First',
    bim_layer: 'Gestión BIM',
    pillars: ['UX Enterprise / Mobile'],
    hypothesis:
      'Si reemplazamos los menús anidados por un header minimalista con cajón hamburguesa y barra inferior móvil, cualquier rol opera en 1 clic tanto en escritorio como en terreno.',
    simplification_rule:
      'Header reducido a menú ☰, selector único Empresa ▸ Proyecto y rol RBAC; gobierno técnico agrupado en el cajón lateral.',
    acceptance_demo:
      'Vista escritorio (1440px) y vista móvil (390px) sin desbordes, con barra inferior táctil de 4 accesos directos.',
    gate_status: 'VERIFICADA_EN_DEMO',
  },
  {
    id: 'IT-06',
    title: 'Hub Unificador Multi-Formato + Coordinador de Proyectos y Plazos (MIDP)',
    bim_layer: 'Gestión + Ejecución BIM',
    pillars: ['Unificación Multi-Formato', 'Plazos MIDP'],
    hypothesis:
      'Si todas las especialidades suben su formato nativo (.rvt, .ifc, .nwf, .dxf, .pdf, .xlsx) en una sola compuerta ligada a hitos con fecha límite, desaparecen los silos.',
    simplification_rule:
      'Se eliminan 3 zonas separadas de carga y se centralizan en un único Hub Unificador vinculado a la cartera de proyectos y vencimientos MIDP.',
    acceptance_demo:
      'Matriz visual de formatos normalizados al modelo canónico común + hitos MIDP que se destraban en vivo al aprobar entregas.',
    gate_status: 'VERIFICADA_EN_DEMO',
  },
  {
    id: 'IT-07',
    title: 'Bandeja Ejecutiva de Aprobación y Recepción en 10 segundos',
    bim_layer: 'Estrategia + Gestión BIM',
    pillars: ['Aprobación Mobile', 'RBAC Multi-Tenant'],
    hypothesis:
      'Si el Director o Mandante recibe tarjetas con cláusula BEP, ahorro MacLeamy y recomendación pre-negociada, firma en 10 segundos desde el celular con trazabilidad BCF.',
    simplification_rule:
      'La bandeja "Por Aprobar / Recibir" pasa a ser el punto de entrada directo, dejando el detalle 3D/agentes a un clic bajo demanda.',
    acceptance_demo:
      'Aprobación en un toque desde móvil con control RBAC, actualización instantánea de ahorro MacLeamy, ticket BCF e hito MIDP.',
    gate_status: 'VERIFICADA_EN_DEMO',
  },
];

export interface FormatMappingInfo {
  format: UnifiedSourceFormat;
  canonical_layer: CanonicalDataLayer;
  canonical_layer_label: string;
  extracted_summary: string;
}

export function detectUnifiedFormatFamily(filename: string): FormatMappingInfo {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'rvt':
    case 'rfa':
      return {
        format: 'RVT',
        canonical_layer: '3D_FEDERATED',
        canonical_layer_label: 'Modelo Federado 3D + Familias',
        extracted_summary: 'Geometría paramétrica, ejes, niveles, cargas kN y vínculos Revit.',
      };
    case 'ifc':
      return {
        format: 'IFC',
        canonical_layer: '3D_FEDERATED',
        canonical_layer_label: 'Modelo Federado 3D (OpenBIM)',
        extracted_summary: 'Entidades IFC, coordenadas globales, clasificación y propiedades LOI.',
      };
    case 'nwf':
    case 'nwd':
    case 'nwc':
      return {
        format: 'NWF',
        canonical_layer: '3D_FEDERATED',
        canonical_layer_label: 'Federación 3D + Pruebas de Choque',
        extracted_summary: 'Modelos vinculados por disciplina y matriz de interferencias.',
      };
    case 'fbx':
    case 'glb':
    case 'gltf':
    case 'obj':
    case 'stl':
      return {
        format: 'MESH_3D',
        canonical_layer: '3D_FEDERATED',
        canonical_layer_label: 'Malla 3D Optimizada',
        extracted_summary: 'Malla triangular optimizada y envolventes espaciales 3D.',
      };
    case 'dxf':
    case 'dwg':
      return {
        format: 'DXF',
        canonical_layer: '2D_CAD',
        canonical_layer_label: 'Planos 2D + Ejes y Cotas',
        extracted_summary: 'Polilíneas vectoriales, ejes A-C/1-3, recintos y holguras 2D.',
      };
    case 'xlsx':
    case 'xls':
    case 'csv':
      return {
        format: 'XLSX',
        canonical_layer: 'BUDGET_MATRIX',
        canonical_layer_label: 'Itemizado y Presupuesto USD',
        extracted_summary: 'Partidas presupuestarias, precios unitarios USD y días de ruta crítica.',
      };
    case 'pdf':
    case 'docx':
    case 'doc':
      return {
        format: ext === 'pdf' ? 'PDF' : 'DOCX',
        canonical_layer: 'CONTRACT_REGULATORY',
        canonical_layer_label: 'Cláusulas BEP / EIR / EETT',
        extracted_summary: 'Cláusulas contractuales, responsabilidades BEP y exigencias OGUC/NCh/RIC.',
      };
    default:
      return {
        format: 'IMG_RDI',
        canonical_layer: 'FIELD_EVIDENCE',
        canonical_layer_label: 'Evidencia de Terreno / RDI',
        extracted_summary: 'Fotografía o nota de terreno vinculada al elemento y eje de obra.',
      };
  }
}

export function normalizeUploadedFileToCanonical(
  filename: string,
  fileSizeBytes: number,
  discipline: SpecialtyCode
): CdeDeliverableAudit {
  const mapping = detectUnifiedFormatFamily(filename);
  const upper = filename.toUpperCase();
  const looksRecycled =
    upper.includes('COPIA') ||
    upper.includes('COPY') ||
    upper.includes('OLD') ||
    upper.includes('BORRADOR') ||
    upper.includes('DRAFT') ||
    fileSizeBytes < 900;

  const detectedLod = looksRecycled ? 200 : 350;
  const loiPct = looksRecycled ? 48 : 95;
  const status: CdeDeliverableAudit['status'] = looksRecycled ? 'RECHAZADO' : 'APROBADO';

  return {
    id: `CDE-UNI-${discipline}-${Date.now().toString().slice(-3)}`,
    discipline,
    subcontractor: `Entrega ${discipline} (${mapping.format})`,
    filename,
    midp_milestone: 'M3 — Cierre Coordinación Pre-Presupuesto',
    uploaded_at: new Date().toISOString().replace('T', ' ').slice(0, 16),
    required_lod: 350,
    detected_lod: detectedLod,
    loi_completeness_pct: loiPct,
    copy_paste_risk: looksRecycled ? 'ALTO' : 'BAJO',
    status,
    source_format: mapping.format,
    canonical_layer: mapping.canonical_layer,
    findings: looksRecycled
      ? [
          `Formato ${mapping.format} detectado (${mapping.canonical_layer_label}), pero bloqueado por alerta anti-"Ctrl+C / Ctrl+V".`,
          'Archivo con parámetros reciclados o peso insuficiente para hito MIDP M3.',
        ]
      : [
          `Unificado al Punto Común (${mapping.canonical_layer_label}): ${mapping.extracted_summary}`,
          `Cumple LOD ${detectedLod} y ${loiPct}% LOI para presupuesto y Mesa IA.`,
        ],
  };
}

export function createInitialUnifiedDeliverables(): CdeDeliverableAudit[] {
  return [
    {
      id: 'CDE-DEL-ARQ-04',
      discipline: 'ARQ',
      subcontractor: 'Estudio Andes Arquitectura',
      filename: 'ANDES_ARQ_P2_Ejes_Cielos_R04.dxf',
      midp_milestone: 'M3 — Cierre Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-12 16:20',
      required_lod: 350,
      detected_lod: 350,
      loi_completeness_pct: 96,
      copy_paste_risk: 'BAJO',
      status: 'APROBADO',
      source_format: 'DXF',
      canonical_layer: '2D_CAD',
      findings: [
        'Normalizado desde AutoCAD (.dxf) a ejes estructurales, cotas NPT y recintos del modelo común.',
        'Parámetros de altura libre OGUC Art. 4.1.1 completos (96% LOI).',
      ],
    },
    {
      id: 'CDE-DEL-EST-05',
      discipline: 'EST',
      subcontractor: 'Ingeniería Estructural Pacífico',
      filename: 'PAC_EST_Vigas_P2_LOD350_R05.rvt',
      midp_milestone: 'M3 — Cierre Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-12 17:05',
      required_lod: 350,
      detected_lod: 350,
      loi_completeness_pct: 94,
      copy_paste_risk: 'BAJO',
      status: 'APROBADO',
      source_format: 'RVT',
      canonical_layer: '3D_FEDERATED',
      findings: [
        'Normalizado desde Revit (.rvt): zonas críticas de corte y capacidad máxima kN vinculadas.',
        'Alineado a norma NCh 430 / ACI 318 §11.5.',
      ],
    },
    {
      id: 'CDE-DEL-SAN-03',
      discipline: 'SAN',
      subcontractor: 'Hidrosur Instalaciones Ltda.',
      filename: 'HIDSUR_SAN_ShaftS2_R03.ifc',
      midp_milestone: 'M3 — Cierre Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-13 08:40',
      required_lod: 350,
      detected_lod: 200,
      loi_completeness_pct: 42,
      copy_paste_risk: 'ALTO',
      status: 'RECHAZADO',
      source_format: 'IFC',
      canonical_layer: '3D_FEDERATED',
      findings: [
        'Alerta anti-"Ctrl+C / Ctrl+V": 68% de diámetros y pendientes reciclados de Torre Sur 2024 sin actualizar cotas de Piso 2.',
        'Bloqueado para presupuesto y federación definitiva hasta re-entrega LOD 350.',
      ],
    },
    {
      id: 'CDE-DEL-HVAC-02',
      discipline: 'HVAC',
      subcontractor: 'ClimaTec Ingeniería',
      filename: 'CLIMATEC_HVAC_PlenoP2_R02.nwf',
      midp_milestone: 'M3 — Cierre Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-12 19:15',
      required_lod: 350,
      detected_lod: 300,
      loi_completeness_pct: 64,
      copy_paste_risk: 'MEDIO',
      status: 'OBSERVADO',
      source_format: 'NWF',
      canonical_layer: '3D_FEDERATED',
      findings: [
        'Federación Navisworks (.nwf) leída, pero faltan fichas de caudal y peso operacional (kN) en 3 equipos.',
      ],
    },
    {
      id: 'CDE-DEL-COSTO-01',
      discipline: 'COSTO',
      subcontractor: 'Control de Gestión Constructora',
      filename: 'ITEMIZADO_OFICIAL_TORRE_A_2026.xlsx',
      midp_milestone: 'M3 — Cierre Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-12 14:30',
      required_lod: 350,
      detected_lod: 350,
      loi_completeness_pct: 98,
      copy_paste_risk: 'BAJO',
      status: 'APROBADO',
      source_format: 'XLSX',
      canonical_layer: 'BUDGET_MATRIX',
      findings: [
        'Normalizado desde Excel (.xlsx): partidas unitarias USD y días de ruta crítica enlazados a la Curva de MacLeamy.',
      ],
    },
    {
      id: 'CDE-DEL-REG-01',
      discipline: 'REG',
      subcontractor: 'Oficina Gestión Contractual BEP',
      filename: 'BEP_EIR_ISO19650_Cordillera_Norte.pdf',
      midp_milestone: 'M3 — Cierre Coordinación Pre-Presupuesto',
      uploaded_at: '2026-12-11 11:00',
      required_lod: 350,
      detected_lod: 350,
      loi_completeness_pct: 97,
      copy_paste_risk: 'BAJO',
      status: 'APROBADO',
      source_format: 'PDF',
      canonical_layer: 'CONTRACT_REGULATORY',
      findings: [
        'Normalizado desde PDF contractual: cláusulas BEP §3.4, §4.2.3, §4.3.1, §5.1.2 y reglas OGUC/SEC indexadas en MCP.',
      ],
    },
  ];
}

export function createInitialApprovalQueue(): ApprovalQueueItem[] {
  return [
    {
      id: 'APR-2026-01',
      scenario_id: 'sobrecarga_v14',
      element_id: 'VIGA_V14',
      title: 'Sobrecarga +25 kN en VIGA_V14 (97.2% demanda > límite 90%)',
      project_name: 'Edificio Cordillera Norte — Torre A',
      milestone_code: 'M3',
      due_in_days: 2,
      responsible_specialty: 'EST',
      responsible_party: 'Ingeniería Estructural (EST) + Proveedor HVAC',
      bep_clause: 'BEP §4.3.1 — Validación de cargas de equipos sobre elementos primarios',
      scope_status: 'RIESGO_ADICIONAL',
      change_order_risk_usd: 19600,
      design_cost_usd: 1650,
      field_cost_usd: 62000,
      savings_usd: 60350,
      days_protected: 16,
      recommended_option_id: 'OPCION_A',
      recommended_summary:
        'Redistribuir bancada hacia muro/losa adyacente (+10 kN máx. en VIGA_V14), evitando refuerzo CFRP post-hormigonado.',
      agents_consensus: '6/6 agentes convergieron · NCh 430 / Pliego RIC N°04 verificados',
      status: 'PENDING',
    },
    {
      id: 'APR-2026-02',
      scenario_id: 'shaft_s2',
      element_id: 'SHAFT_S2',
      title: 'Choque SHAFT_S2 vs. VIGA_V14 en zona crítica de corte (25×60 cm)',
      project_name: 'Edificio Cordillera Norte — Torre A',
      milestone_code: 'M3',
      due_in_days: 2,
      responsible_specialty: 'SAN',
      responsible_party: 'Hidrosur Instalaciones Ltda. (SAN)',
      bep_clause: 'BEP §4.2.3 — Prohibición de pases en zona crítica de corte estructural',
      scope_status: 'RIESGO_ADICIONAL',
      change_order_risk_usd: 14200,
      design_cost_usd: 1850,
      field_cost_usd: 48500,
      savings_usd: 46650,
      days_protected: 13,
      recommended_option_id: 'OPCION_A',
      recommended_summary:
        'Limitar desplazamiento del shaft a +10 cm libre de corte + desvío sanitario coordinado sobre pleno HVAC sin bajar cielo.',
      agents_consensus: '6/6 agentes convergieron · Cero intervención estructural',
      status: 'PENDING',
    },
    {
      id: 'APR-2026-03',
      scenario_id: 'cielo_p2',
      element_id: 'CIELO_PASILLO_P2',
      title: 'Bajada de cielo Pasillo P2 a 2.42 m (bajo mínimo legal OGUC 2.45 m)',
      project_name: 'Edificio Cordillera Norte — Torre A',
      milestone_code: 'M3',
      due_in_days: 4,
      responsible_specialty: 'HVAC',
      responsible_party: 'ClimaTec Ingeniería (HVAC) + Arquitectura',
      bep_clause: 'BEP §5.1.2 — Reserva de franja de pleno HVAC y altura mínima OGUC',
      scope_status: 'DENTRO_DE_ALCANCE',
      change_order_risk_usd: 9800,
      design_cost_usd: 1650,
      field_cost_usd: 34200,
      savings_usd: 32550,
      days_protected: 9,
      recommended_option_id: 'OPCION_A',
      recommended_summary:
        'Cambiar tramo de ducto a perfil rectangular bajo perfil dentro del alcance cotizado HVAC, manteniendo cielo en 2.52 m.',
      agents_consensus: '5/5 agentes convergieron · Cumple recepción final DOM',
      status: 'PENDING',
    },
  ];
}

export function applyApprovalDecision(
  queue: ApprovalQueueItem[],
  itemId: string,
  decision: 'APPROVED' | 'REJECTED',
  actorName: string,
  actorRole: string,
  note?: string
): ApprovalQueueItem[] {
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 16);
  return queue.map((item) =>
    item.id === itemId
      ? {
          ...item,
          status: decision,
          decided_by: `${actorName} (${actorRole})`,
          decided_at: stamp,
          decision_note:
            note?.trim() ||
            (decision === 'APPROVED'
              ? `Aprobada ${item.recommended_option_id} vía Bandeja Ejecutiva con respaldo BEP.`
              : 'Devuelto a especialista para revisión de antecedentes.'),
        }
      : item
  );
}

export function computeUnifiedCanonicalSummary(deliverables: CdeDeliverableAudit[]) {
  const layers = {
    '3D_FEDERATED': deliverables.filter((d) => d.canonical_layer === '3D_FEDERATED').length,
    '2D_CAD': deliverables.filter((d) => d.canonical_layer === '2D_CAD').length,
    BUDGET_MATRIX: deliverables.filter((d) => d.canonical_layer === 'BUDGET_MATRIX').length,
    CONTRACT_REGULATORY: deliverables.filter((d) => d.canonical_layer === 'CONTRACT_REGULATORY')
      .length,
    FIELD_EVIDENCE: deliverables.filter((d) => d.canonical_layer === 'FIELD_EVIDENCE').length,
  };
  const approvedCount = deliverables.filter((d) => d.status === 'APROBADO').length;
  const unifiedPct =
    deliverables.length > 0 ? Math.round((approvedCount / deliverables.length) * 100) : 0;

  return {
    total_sources: deliverables.length,
    approved_sources: approvedCount,
    unified_pct: unifiedPct,
    layers,
  };
}

export function buildTenantPortfolio(
  tenantId: string,
  deliverables: CdeDeliverableAudit[],
  approvals: ApprovalQueueItem[]
): {
  projects: TenantProjectPortfolioItem[];
  milestones: MidpMilestone[];
} {
  const pendingApprovals = approvals.filter((a) => a.status === 'PENDING');
  const approvedApprovals = approvals.filter((a) => a.status === 'APPROVED');
  const rejectedDeliverables = deliverables.filter((d) => d.status !== 'APROBADO');

  const protectedUsd = approvedApprovals.reduce((acc, a) => acc + a.savings_usd, 0);
  const exposureUsd = pendingApprovals.reduce((acc, a) => acc + a.field_cost_usd, 0);

  const m3Cleared = pendingApprovals.length === 0 && rejectedDeliverables.length === 0;
  const m3CompletedUnits =
    approvedApprovals.length + deliverables.filter((d) => d.status === 'APROBADO').length;
  const m3TotalUnits = approvals.length + deliverables.length;
  const m3Progress = m3TotalUnits > 0 ? Math.round((m3CompletedUnits / m3TotalUnits) * 100) : 100;

  const isPacifico = tenantId.includes('PACIFICO');
  const isEstructural = tenantId.includes('ESTRUCTURAL') || tenantId.includes('INGENIERIA');

  const primaryProjectName = isPacifico
    ? 'Torre Pacífico Costanera — Etapa 1'
    : isEstructural
      ? 'Centro Clínico Austral — Estructura & MEP'
      : 'Edificio Cordillera Norte — Torre A';

  const projects: TenantProjectPortfolioItem[] = [
    {
      id: isPacifico ? 'PRJ-PAC-01' : 'PRJ-COR-01',
      tenant_id: tenantId,
      name: primaryProjectName,
      code: isPacifico ? 'PAC-2026' : 'COR-P2',
      active_scenario_id: 'shaft_s2',
      next_milestone: 'M3 — Cierre Pre-Presupuesto',
      due_in_days: 2,
      progress_pct: m3Progress,
      pending_approvals: pendingApprovals.length,
      pending_deliverables: rejectedDeliverables.length,
      protected_savings_usd: protectedUsd,
      at_risk_usd: exposureUsd,
      status: m3Cleared ? 'EN_PLAZO' : 'EN_RIESGO',
    },
    {
      id: isPacifico ? 'PRJ-PAC-02' : 'PRJ-COR-02',
      tenant_id: tenantId,
      name: isPacifico
        ? 'Strip Center Viña Poniente — Remodelación'
        : 'Edificio Cordillera Norte — Subterráneos S1-S3',
      code: isPacifico ? 'VINA-26' : 'COR-SUB',
      active_scenario_id: 'cielo_p2',
      next_milestone: 'M2 — Federación Estructura/HVAC',
      due_in_days: 9,
      progress_pct: 84,
      pending_approvals: 1,
      pending_deliverables: 0,
      protected_savings_usd: 32550,
      at_risk_usd: 18400,
      status: 'EN_PLAZO',
    },
  ];

  const milestones: MidpMilestone[] = [
    {
      id: 'MIDP-M2',
      code: 'M2',
      title: 'Federación Base Estructura + Arquitectura (LOD 300)',
      due_date: '2026-12-08',
      due_in_days: 0,
      status: 'COMPLETADO',
      progress_pct: 100,
      required_disciplines: ['ARQ', 'EST'],
      blocking_items: [],
      recommended_action: 'decision',
    },
    {
      id: 'MIDP-M3',
      code: 'M3',
      title: 'Cierre de Coordinación Piso 2 y Compuerta Pre-Presupuesto (LOD 350)',
      due_date: '2026-12-15',
      due_in_days: 2,
      status: m3Cleared ? 'COMPLETADO' : 'EN_RIESGO',
      progress_pct: m3Progress,
      required_disciplines: ['ARQ', 'EST', 'SAN', 'HVAC', 'COSTO', 'REG'],
      blocking_items: [
        ...rejectedDeliverables.map(
          (d) => `Entrega CDE ${d.discipline} (${d.filename}): ${d.status} — LOD ${d.detected_lod}/${d.required_lod}`
        ),
        ...pendingApprovals.map(
          (a) => `Firma pendiente: ${a.element_id} (Riesgo obra US$ ${a.field_cost_usd.toLocaleString('en-US')})`
        ),
      ],
      recommended_action: pendingApprovals.length > 0 ? 'approvals' : 'unifier',
    },
    {
      id: 'MIDP-M4',
      code: 'M4',
      title: 'Emisión de Planos APC para Hormigonado Losa P2 (ISO 19650)',
      due_date: '2026-12-22',
      due_in_days: 9,
      status: 'EN_PLAZO',
      progress_pct: m3Cleared ? 65 : 25,
      required_disciplines: ['EST', 'SAN', 'ELEC', 'REG'],
      blocking_items: m3Cleared
        ? []
        : ['Depende del cierre del Hito M3 antes de emitir revisión APC.'],
      recommended_action: 'decision',
    },
  ];

  return { projects, milestones };
}

export function getActiveScenarioForApproval(
  item: ApprovalQueueItem
): ProjectState['scenario_id'] {
  return item.scenario_id;
}
