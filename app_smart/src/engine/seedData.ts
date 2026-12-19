import type {
  AdminProject,
  AdminTenant,
  AdminUser,
  BudgetLineItem,
  DispatchedNotification,
  InterfaceContract,
  PrecedentItem,
  ProjectElement,
  ProjectState,
  ScenarioSummary,
  SpecialtyManifest,
  TelemetrySummary,
} from '../types/smartcota';

export const SCENARIOS: ScenarioSummary[] = [
  {
    id: 'shaft_s2',
    code: 'CASO 1',
    title: 'Shaft S2 +35 cm en Eje X',
    short_label: 'Shaft S2 +35 cm',
    description:
      'Desplazamiento lateral de SHAFT_S2 que impacta VIGA_V14 en zona crítica de corte (25×60 cm) y obliga desvío sanitario.',
    default_proposal: {
      element_id: 'SHAFT_S2',
      delta_x_m: 0.35,
      delta_y_m: 0,
      delta_z_m: 0,
      delta_load_kn: 0,
      reason: 'RDI-104: Desplazar SHAFT_S2 +35 cm en eje X para ampliar nicho de medidores en pasillo P2.',
      requested_by: 'Arq. Camila Rojas',
      source_rdi: 'RDI-104 (Planta ARQ P2)',
    },
  },
  {
    id: 'cielo_p2',
    code: 'CASO 2',
    title: 'Cielo Pasillo P2 -18 cm',
    short_label: 'Cielo P2 -18 cm',
    description:
      'Bajada de CIELO_PASILLO_P2 en -0.18 m para alojar cruce de ducto HVAC, reduciendo altura libre a 2.42 m (< 2.45 m OGUC).',
    default_proposal: {
      element_id: 'CIELO_PASILLO_P2',
      delta_x_m: 0,
      delta_y_m: 0,
      delta_z_m: -0.18,
      delta_load_kn: 0,
      reason: 'RDI-118: Bajar CIELO_PASILLO_P2 -18 cm en pasillo central por interferencia con DUCTO_HVAC_P2.',
      requested_by: 'Ing. Felipe Morales (HVAC)',
      source_rdi: 'RDI-118 (Climatización P2)',
    },
  },
  {
    id: 'sobrecarga_v14',
    code: 'CASO 3',
    title: 'Sobrecarga Viga V-14 +25 kN',
    short_label: 'Viga V-14 +25 kN',
    description:
      'Adición de equipo compacto y fijaciones sobre VIGA_V14 (+25.0 kN), elevando demanda a 175/180 kN (97.2% > límite 90%).',
    default_proposal: {
      element_id: 'VIGA_V14',
      delta_x_m: 0,
      delta_y_m: 0,
      delta_z_m: 0,
      delta_load_kn: 25.0,
      reason: 'RDI-129: Incorporar bancada técnica con carga adicional de +25.0 kN sobre VIGA_V14 (eje B).',
      requested_by: 'Ing. Claudio Vera (Obra)',
      source_rdi: 'RDI-129 (Memoria Equipos P2)',
    },
  },
];

export function createBaseElements(): ProjectElement[] {
  return [
    {
      id: 'REC_PASILLO_P2',
      name: 'Recinto Pasillo Circulación P2',
      specialty: 'ARQ',
      kind: 'room',
      level: 'Piso 2',
      axes_ref: 'Ejes A-C / 1-3',
      bbox_2d: { x: 10.8, y: 3.6, w: 3.8, h: 4.8 },
      elevation_z_m: 0,
      height_m: 2.6,
      clear_height_min_m: 2.45,
      description: 'Vía de evacuación primaria Piso 2 sujeta a OGUC Art. 4.1.1 (h libre ≥ 2.45 m).',
    },
    {
      id: 'SHAFT_S2',
      name: 'Shaft Sanitario Vertical S2',
      specialty: 'SAN',
      kind: 'shaft',
      level: 'Piso 2–3',
      axes_ref: 'Eje B / 2',
      bbox_2d: { x: 12.0, y: 4.5, w: 0.8, h: 0.6 },
      elevation_z_m: 0,
      height_m: 3.2,
      description: 'Descarga PVC Ø110 mm + ventilación primaria con pendiente mínima 2% RIDAA.',
    },
    {
      id: 'VIGA_V14',
      name: 'Viga Hormigón Armado V-14',
      specialty: 'EST',
      kind: 'beam',
      level: 'Piso 2',
      axes_ref: 'Eje B / 1-3',
      bbox_2d: { x: 12.9, y: 4.2, w: 0.3, h: 4.0 },
      elevation_z_m: 2.75,
      height_m: 0.45,
      critical_shear_zone: true,
      current_load_kn: 150,
      max_load_kn: 180,
      description: 'Viga principal 30×45 cm en zona crítica de corte junto a apoyo; capacidad 180 kN (uso actual 150 kN).',
    },
    {
      id: 'CIELO_PASILLO_P2',
      name: 'Cielo Falso Volcanita Pasillo P2',
      specialty: 'ARQ',
      kind: 'ceiling',
      level: 'Piso 2',
      axes_ref: 'Pasillo Central A-B',
      bbox_2d: { x: 11.1, y: 5.5, w: 1.7, h: 2.3 },
      elevation_z_m: 2.6,
      height_m: 0.05,
      clear_height_min_m: 2.45,
      plenum_bottom_m: 2.6,
      plenum_top_m: 3.05,
      description: 'Cielo registrable cota nominal +2.60 m sobre NPT; margen normativo OGUC de 15 cm.',
    },
    {
      id: 'DUCTO_HVAC_P2',
      name: 'Ducto Inyección Clima P2',
      specialty: 'HVAC',
      kind: 'duct',
      level: 'Piso 2',
      axes_ref: 'Pasillo A-B / 2-3',
      bbox_2d: { x: 11.3, y: 5.8, w: 1.35, h: 0.55 },
      elevation_z_m: 2.62,
      height_m: 0.28,
      plenum_bottom_m: 2.6,
      plenum_top_m: 2.9,
      description: 'Ducto rectangular galvanizado 550×280 mm alojado en pleno HVAC (2.60–2.90 m).',
    },
  ];
}

export function createBaseContracts(): InterfaceContract[] {
  return [
    {
      id: 'CTR_CIELO_P2',
      title: 'Cota Mínima Altura Libre Pasillo P2',
      owner_specialty: 'ARQ',
      bound_specialties: ['ARQ', 'SAN', 'HVAC', 'REG'],
      element_ids: ['CIELO_PASILLO_P2', 'DUCTO_HVAC_P2', 'REC_PASILLO_P2'],
      level: 'Piso 2',
      parameter: 'altura_libre_min_m',
      rule_expression: 'cota_cielo_terminado >= 2.45 m',
      min_value: 2.45,
      unit: 'm',
      norm_reference: 'OGUC Art. 4.1.1 / Circulaciones Comunes',
      status: 'ACTIVE',
      notes: 'Cualquier rebaje bajo 2.45 m exige rediseño de ductos o modificación de Permiso de Edificación.',
    },
    {
      id: 'CTR_EST_P3',
      title: 'Integridad Zona Crítica de Corte y Carga V-14',
      owner_specialty: 'EST',
      bound_specialties: ['EST', 'SAN', 'ARQ'],
      element_ids: ['VIGA_V14', 'SHAFT_S2'],
      level: 'Piso 2–3',
      parameter: 'utilizacion_carga_y_corte',
      rule_expression: 'pasada_en_corte == false && (carga_kn / 180) <= 0.90',
      max_value: 90,
      unit: '%',
      norm_reference: 'NCh 430 / ACI 318 §11.5 (Zona Crítica de Corte)',
      status: 'ACTIVE',
      notes: 'Prohibida perforación de viga en tercio de apoyo (2h desde columna) y uso superior al 90% sin refuerzo CFRP.',
    },
    {
      id: 'CTR_SAN_PEND',
      title: 'Pendiente y Pleno de Descarga Sanitaria S2',
      owner_specialty: 'SAN',
      bound_specialties: ['SAN', 'HVAC', 'ARQ'],
      element_ids: ['SHAFT_S2', 'DUCTO_HVAC_P2'],
      level: 'Piso 2',
      parameter: 'pendiente_min_pct',
      rule_expression: 'pendiente >= 2.0% && diametro == 110mm && holgura_codos >= 6cm',
      min_value: 2.0,
      unit: '%',
      norm_reference: 'RIDAA DS N°50 / NCh 2485',
      status: 'ACTIVE',
      notes: 'Desvíos horizontales del shaft consumen 17 cm base + 2 cm por metro lineal dentro del pleno.',
    },
  ];
}

export function createBudgetItems(scenarioId: ProjectState['scenario_id']): BudgetLineItem[] {
  if (scenarioId === 'cielo_p2') {
    return [
      {
        code: 'PART_HVAC_019',
        specialty: 'HVAC',
        description: 'Reducción perfil ducto HVAC (pantalón 700×180 mm) + transición',
        unit_cost_usd: 2850,
        schedule_days: 4,
      },
      {
        code: 'PART_ARQ_012',
        specialty: 'ARQ',
        description: 'Ajuste modulación cielo registrable y cenefa pasillo P2',
        unit_cost_usd: 750,
        schedule_days: 1,
      },
    ];
  }
  return [
    {
      code: 'PART_EST_014',
      specialty: 'EST',
      description: 'Refuerzo estructural fibra carbono (CFRP) y recálculo corte VIGA_V14',
      unit_cost_usd: 4200,
      schedule_days: 7,
    },
    {
      code: 'PART_SAN_022',
      specialty: 'SAN',
      description: 'Desvío sanitario codos 45° PVC Ø110 mm + aislación acústica',
      unit_cost_usd: 1850,
      schedule_days: 3,
    },
    {
      code: 'PART_ARQ_008',
      specialty: 'ARQ',
      description: 'Reconfiguración tabique liviano nicho medidores pasillo P2',
      unit_cost_usd: 950,
      schedule_days: 1,
    },
  ];
}

export function createProjectState(scenarioId: ProjectState['scenario_id']): ProjectState {
  const projectNames: Record<ProjectState['scenario_id'], string> = {
    shaft_s2: 'Edificio Cordillera Norte — Torre A',
    cielo_p2: 'Edificio Cordillera Norte — Pasillo P2',
    sobrecarga_v14: 'Edificio Cordillera Norte — Eje B Estructural',
  };

  return {
    project_id: 'PRJ-CN-2026',
    project_name: projectNames[scenarioId],
    scenario_id: scenarioId,
    revision: 'Rev-A',
    slab_top_z_m: 3.2,
    oguc_clear_height_min_m: 2.45,
    elements: createBaseElements(),
    contracts: createBaseContracts(),
    budget_items: createBudgetItems(scenarioId),
    revision_history: [
      {
        revision: 'Rev-A',
        timestamp: '2026-11-28 09:30',
        summary: 'Línea base aprobada para licitación de obra gruesa e instalaciones (sin BIM).',
        approver: 'Dir. Proyectos — Rodrigo Tobar',
      },
    ],
  };
}

export function createInitialSpecialties(): SpecialtyManifest[] {
  return [
    {
      code: 'ARQ',
      name: 'Arquitectura',
      lead_role: 'Arquitecto Coordinador',
      active: true,
      docs: [
        {
          id: 'DOC-ARQ-01',
          title: 'EETT Arquitectura — Cielos y Tabiques P2',
          filename: 'EETT_ARQ_RevA.docx',
          uploaded_at: '2026-11-20',
          chunks: 42,
          category: 'TECHNICAL',
        },
        {
          id: 'DOC-ARQ-02',
          title: 'OGUC Cap. 4 — Alturas Mínimas y Evacuación',
          filename: 'OGUC_Art_4_1_1.pdf',
          uploaded_at: '2026-11-20',
          chunks: 28,
          category: 'REGULATORY',
        },
      ],
    },
    {
      code: 'EST',
      name: 'Cálculo Estructural',
      lead_role: 'Ingeniero Calculista',
      active: true,
      docs: [
        {
          id: 'DOC-EST-01',
          title: 'Memoria de Cálculo Vigas Piso 2 (Eje B)',
          filename: 'MC_EST_Vigas_P2.pdf',
          uploaded_at: '2026-11-21',
          chunks: 54,
          category: 'TECHNICAL',
        },
        {
          id: 'DOC-EST-02',
          title: 'NCh 430 / ACI 318 — Zonas de Corte y Pasadas',
          filename: 'NCh430_Corte_Pasadas.pdf',
          uploaded_at: '2026-11-21',
          chunks: 36,
          category: 'REGULATORY',
        },
      ],
    },
    {
      code: 'SAN',
      name: 'Instalaciones Sanitarias',
      lead_role: 'Especialista Sanitario',
      active: true,
      docs: [
        {
          id: 'DOC-SAN-01',
          title: 'EETT Alcantarillado y Descargas PVC Ø110',
          filename: 'EETT_SAN_Descargas.docx',
          uploaded_at: '2026-11-22',
          chunks: 31,
          category: 'TECHNICAL',
        },
        {
          id: 'DOC-SAN-02',
          title: 'RIDAA DS N°50 — Pendientes y Registros',
          filename: 'RIDAA_DS50_Extracto.pdf',
          uploaded_at: '2026-11-22',
          chunks: 19,
          category: 'REGULATORY',
        },
      ],
    },
    {
      code: 'HVAC',
      name: 'Climatización (HVAC)',
      lead_role: 'Especialista Clima',
      active: true,
      docs: [
        {
          id: 'DOC-HVAC-01',
          title: 'Plano y EETT Ductos Pleno Pasillo P2',
          filename: 'EETT_HVAC_P2.pdf',
          uploaded_at: '2026-11-22',
          chunks: 24,
          category: 'TECHNICAL',
        },
      ],
    },
    {
      code: 'REG',
      name: 'Cumplimiento Regulatorio',
      lead_role: 'Revisor Independiente OGUC',
      active: true,
      docs: [
        {
          id: 'DOC-REG-01',
          title: 'OGUC — Modificaciones de Permiso de Edificación',
          filename: 'OGUC_Mod_Permiso_5_1_17.pdf',
          uploaded_at: '2026-11-23',
          chunks: 47,
          category: 'REGULATORY',
        },
      ],
    },
    {
      code: 'COSTO',
      name: 'Costos y Programación',
      lead_role: 'Control de Gestión Obra',
      active: true,
      docs: [
        {
          id: 'DOC-COS-01',
          title: 'Itemizado Oficial Presupuesto Obra (USD)',
          filename: 'Itemizado_TorreA_2026.xlsx',
          uploaded_at: '2026-11-24',
          chunks: 65,
          category: 'TECHNICAL',
        },
      ],
    },
  ];
}

export function createInitialTenants(): AdminTenant[] {
  return [
    {
      id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Constructora Andes Sur S.A.',
      type: 'Constructora',
      rut: '76.412.890-K',
      specialties: ['ARQ', 'EST', 'SAN', 'HVAC', 'REG', 'COSTO'],
      created_at: '2026-08-14',
    },
    {
      id: 'TEN-INMOB-CORDILLERA',
      name: 'Inmobiliaria Cordillera Ltda.',
      type: 'Inmobiliaria',
      rut: '77.190.340-5',
      specialties: ['ARQ', 'REG', 'COSTO'],
      created_at: '2026-09-02',
    },
    {
      id: 'TEN-ING-ESTRUCTURAL',
      name: 'Bustos & Asociados Ingeniería',
      type: 'Ingeniería',
      rut: '76.885.211-3',
      specialties: ['EST', 'SAN', 'PCI'],
      created_at: '2026-10-10',
    },
  ];
}

export function createInitialAdminUsers(): AdminUser[] {
  return [
    {
      id: 'USR-01',
      full_name: 'Rodrigo Tobar',
      email: 'admin@smart.cl',
      whatsapp: '+56 9 8412 3300',
      memberships: [
        {
          tenant_id: 'TEN-CONSTRUCTORA-ANDES',
          tenant_name: 'Constructora Andes Sur S.A.',
          role: 'SUPER_ADMIN',
        },
        {
          tenant_id: 'TEN-INMOB-CORDILLERA',
          tenant_name: 'Inmobiliaria Cordillera Ltda.',
          role: 'PROJECT_DIRECTOR',
        },
      ],
    },
    {
      id: 'USR-02',
      full_name: 'Camila Rojas',
      email: 'crojas@andessur.cl',
      whatsapp: '+56 9 7731 9045',
      memberships: [
        {
          tenant_id: 'TEN-CONSTRUCTORA-ANDES',
          tenant_name: 'Constructora Andes Sur S.A.',
          role: 'SPECIALIST_LEAD',
        },
      ],
    },
    {
      id: 'USR-03',
      full_name: 'Mauricio Bustos',
      email: 'mbustos@bustosing.cl',
      whatsapp: '+56 9 9120 4418',
      memberships: [
        {
          tenant_id: 'TEN-ING-ESTRUCTURAL',
          tenant_name: 'Bustos & Asociados Ingeniería',
          role: 'TENANT_ADMIN',
        },
        {
          tenant_id: 'TEN-CONSTRUCTORA-ANDES',
          tenant_name: 'Constructora Andes Sur S.A.',
          role: 'REGULATORY_AUDITOR',
        },
      ],
    },
    {
      id: 'USR-04',
      full_name: 'Sofía Paredes',
      email: 'sparedes@cordillera.cl',
      whatsapp: '+56 9 6522 1180',
      memberships: [
        {
          tenant_id: 'TEN-INMOB-CORDILLERA',
          tenant_name: 'Inmobiliaria Cordillera Ltda.',
          role: 'VIEWER',
        },
      ],
    },
  ];
}

export function createInitialAdminProjects(): AdminProject[] {
  return [
    {
      id: 'PRJ-CN-2026',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Edificio Cordillera Norte — Torre A',
      code: 'CN-TA-01',
      template: 'shaft_s2',
      revision: 'Rev-A',
      workstreams: [
        {
          id: 'WS-NUCLEO-P2',
          name: 'Arista Núcleo Sanitario y Vigas P2',
          allowed_specialties: ['ARQ', 'EST', 'SAN', 'REG', 'COSTO'],
          assignments: [
            {
              user_id: 'USR-02',
              user_name: 'Camila Rojas',
              specialty: 'ARQ',
              notify_email: true,
              notify_whatsapp: true,
            },
            {
              user_id: 'USR-03',
              user_name: 'Mauricio Bustos',
              specialty: 'EST',
              notify_email: true,
              notify_whatsapp: true,
            },
          ],
        },
        {
          id: 'WS-PLENO-HVAC',
          name: 'Arista Pleno Cielos y Climatización P2',
          allowed_specialties: ['ARQ', 'HVAC', 'SAN', 'REG'],
          assignments: [
            {
              user_id: 'USR-02',
              user_name: 'Camila Rojas',
              specialty: 'ARQ',
              notify_email: true,
              notify_whatsapp: false,
            },
          ],
        },
      ],
    },
    {
      id: 'PRJ-MIRADOR-P2',
      tenant_id: 'TEN-INMOB-CORDILLERA',
      name: 'Condominio Mirador Poniente — Etapa 2',
      code: 'MP-E2-04',
      template: 'cielo_p2',
      revision: 'Rev-A',
      workstreams: [
        {
          id: 'WS-PASILLOS-OGUC',
          name: 'Arista Cumplimiento OGUC Circulaciones',
          allowed_specialties: ['ARQ', 'HVAC', 'REG'],
          assignments: [
            {
              user_id: 'USR-01',
              user_name: 'Rodrigo Tobar',
              specialty: 'REG',
              notify_email: true,
              notify_whatsapp: true,
            },
          ],
        },
      ],
    },
  ];
}

export function createInitialNotifications(): DispatchedNotification[] {
  return [
    {
      id: 'NTF-9001',
      channel: 'EMAIL',
      recipient_name: 'Mauricio Bustos',
      recipient_contact: 'mbustos@bustosing.cl',
      specialty: 'EST',
      status: 'DELIVERED',
      message: 'Sincronización inicial subgrafo Neo4j para Edificio Cordillera Norte (Rev-A).',
      timestamp: '2026-12-08 09:15',
    },
    {
      id: 'NTF-9002',
      channel: 'WHATSAPP',
      recipient_name: 'Camila Rojas',
      recipient_contact: '+56 9 7731 9045',
      specialty: 'ARQ',
      status: 'DELIVERED',
      message: 'Contrato CTR_CIELO_P2 (h >= 2.45 m OGUC) activado en Sala de Coordinación.',
      timestamp: '2026-12-08 09:18',
    },
  ];
}

export function createInitialPrecedents(): PrecedentItem[] {
  return [
    {
      id: 'PREC-01',
      title: 'Prohibición de desvío de shaft sobre tercio de apoyo de vigas',
      discipline: 'EST',
      element_type: 'Viga Hormigón Armado',
      rule_learned:
        'Mantener una holgura mínima de 10 cm respecto al borde de vigas en zona crítica de corte; preferir desplazamiento en eje paralelo (ΔY) o reducción de tabique ARQ antes que perforar.',
      norm_ref: 'NCh 430 / ACI 318 §11.5',
      cost_saved_usd: 4200,
      created_at: '2026-11-12',
      author: 'Ing. Mauricio Bustos',
    },
    {
      id: 'PREC-02',
      title: 'Transición plana tipo pantalón en ductos HVAC para resguardar 2.45 m',
      discipline: 'HVAC',
      element_type: 'Ducto Climatización',
      rule_learned:
        'Cuando el cruce en pasillo comprometa la cota OGUC de 2.45 m, cambiar sección de ducto a relación de aspecto 3.5:1 (700×180 mm) manteniendo velocidad < 6 m/s.',
      norm_ref: 'OGUC Art. 4.1.1 / ASHRAE 90.1',
      cost_saved_usd: 3600,
      created_at: '2026-11-19',
      author: 'Arq. Camila Rojas',
    },
    {
      id: 'PREC-03',
      title: 'Verificación de utilización 90% antes de anclar equipos en vigas de borde',
      discipline: 'REG',
      element_type: 'Sobrecarga Equipos',
      rule_learned:
        'Toda adición de carga puntual > 15 kN requiere redistribución a losa/muro estructural o verificación sísmica NCh 433 para evitar modificación de permiso.',
      norm_ref: 'NCh 433 / OGUC Art. 5.1.17',
      cost_saved_usd: 5800,
      created_at: '2026-11-29',
      author: 'Rodrigo Tobar',
    },
  ];
}

export function createInitialTelemetry(): TelemetrySummary {
  return {
    total_runs: 18,
    avg_latency_ms: 2140,
    validation_pass_rate_pct: 94.4,
    active_traces: 0,
    avg_rag_calls_per_run: 11.2,
    prevented_rework_usd: 48600,
  };
}
