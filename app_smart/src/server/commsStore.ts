import fs from 'node:fs';
import path from 'node:path';
import type {
  CallLog,
  CommsContact,
  CommsMessage,
  ProblemGroup,
  WebhookLog,
  WhatsappTemplate,
} from '../types/comms.ts';
import { extractTemplateVariables, normalizePhoneNumber } from '../engine/commsLogic.ts';

export interface CommsDatabaseState {
  contacts: CommsContact[];
  problem_groups: ProblemGroup[];
  messages: CommsMessage[];
  templates: WhatsappTemplate[];
  call_logs: CallLog[];
  webhook_logs: WebhookLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'comms-store.json');

function nowStamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 16);
}

export function createSeedCommsState(): CommsDatabaseState {
  const templates: WhatsappTemplate[] = [
    {
      id: 'TPL-EST-01',
      name: 'smart_alerta_estructural_v1',
      content_sid: 'HXsmart_est_001',
      category: 'ALERT',
      specialty: 'EST',
      language: 'es',
      body: 'Alerta técnica {{especialidad}} para {{nombre}} en {{plano}} ({{revision}}): {{detalle_choque}}. Sujeto a {{clausula_bep}}. Confirma dictamen antes de {{plazo}} para evitar reprogramación en obra.',
      variables: ['especialidad', 'nombre', 'plano', 'revision', 'detalle_choque', 'clausula_bep', 'plazo'],
      approved: true,
      updated_at: '2026-12-13 11:20',
    },
    {
      id: 'TPL-HVAC-01',
      name: 'smart_alerta_hvac_v1',
      content_sid: 'HXsmart_hvac_002',
      category: 'ALERT',
      specialty: 'HVAC',
      language: 'es',
      body: 'Aviso de coordinación {{especialidad}} para {{nombre}} en {{plano}} ({{revision}}). Interferencia detectada: {{detalle_choque}} bajo {{clausula_bep}}. Valida el ajuste o sube revisión corregida antes de {{plazo}}.',
      variables: ['especialidad', 'nombre', 'plano', 'revision', 'detalle_choque', 'clausula_bep', 'plazo'],
      approved: true,
      updated_at: '2026-12-13 11:21',
    },
    {
      id: 'TPL-SAN-01',
      name: 'smart_alerta_sanitaria_v1',
      content_sid: 'HXsmart_san_003',
      category: 'ALERT',
      specialty: 'SAN',
      language: 'es',
      body: 'Notificación de control CDE para {{nombre}} ({{especialidad}}) en {{plano}} ({{revision}}): {{detalle_choque}} según {{clausula_bep}}. Regulariza la entrega antes de {{plazo}}.',
      variables: ['nombre', 'especialidad', 'plano', 'revision', 'detalle_choque', 'clausula_bep', 'plazo'],
      approved: true,
      updated_at: '2026-12-13 11:22',
    },
    {
      id: 'TPL-VER-01',
      name: 'smart_nueva_version_aplicada_v1',
      content_sid: 'HXsmart_ver_004',
      category: 'UPDATE',
      specialty: 'ALL',
      language: 'es',
      body: 'Actualización oficial en {{plano}}: ya está vigente la revisión {{revision}}. Lo que ocurrió fue: {{detalle_choque}}. Respaldo {{clausula_bep}}. Sincroniza tu modelo antes de continuar con {{plazo}}.',
      variables: ['plano', 'revision', 'detalle_choque', 'clausula_bep', 'plazo'],
      approved: true,
      updated_at: '2026-12-13 11:25',
    },
  ];

  const problem_groups: ProblemGroup[] = [
    {
      id: 'PG-VIGA-V14',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      clash_id: 'CLASH-2026-01',
      title: 'Sobrecarga +25 kN en VIGA_V14 (97.2% demanda > límite 90%)',
      scenario_id: 'sobrecarga_v14',
      element_id: 'VIGA_V14',
      plan_code: 'EST-HVAC-P2-V14',
      revision_from: 'Rev-A',
      revision_to: 'Rev-B',
      specialties: ['EST', 'HVAC', 'ELEC'],
      contact_ids: ['CNT-EST-01', 'CNT-HVAC-01', 'CNT-ELEC-01'],
      severity: 'CRITICO',
      status: 'ABIERTO',
      bep_clause: 'BEP §4.3.1 — Validación de cargas de equipos sobre elementos primarios',
      savings_usd: 60350,
      snapshot_url: '/snapshots/clash-viga-v14.svg',
      snapshot_label: 'Comparativa EST/HVAC VIGA_V14 (Rev-A vs Rev-B)',
      created_at: '2026-12-13 16:40',
    },
    {
      id: 'PG-SHAFT-S2',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      clash_id: 'CLASH-2026-02',
      title: 'Choque SHAFT_S2 vs. VIGA_V14 en zona crítica de corte (25×60 cm)',
      scenario_id: 'shaft_s2',
      element_id: 'SHAFT_S2',
      plan_code: 'EST-SAN-P2-S2',
      revision_from: 'Rev-A',
      revision_to: 'Rev-B',
      specialties: ['SAN', 'EST'],
      contact_ids: ['CNT-SAN-01', 'CNT-EST-01'],
      severity: 'CRITICO',
      status: 'EN_COORDINACION',
      bep_clause: 'BEP §4.2.3 — Prohibición de pases en zona crítica de corte estructural',
      savings_usd: 46650,
      snapshot_url: '/snapshots/clash-shaft-s2.svg',
      snapshot_label: 'Interferencia SHAFT_S2 × VIGA_V14 (Rev-A vs Rev-B)',
      created_at: '2026-12-13 15:10',
    },
    {
      id: 'PG-CIELO-P2',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      clash_id: 'CLASH-2026-03',
      title: 'Bajada de cielo Pasillo P2 a 2.42 m (bajo mínimo OGUC 2.45 m)',
      scenario_id: 'cielo_p2',
      element_id: 'CIELO_PASILLO_P2',
      plan_code: 'ARQ-HVAC-P2-C01',
      revision_from: 'Rev-A',
      revision_to: 'Rev-B',
      specialties: ['ARQ', 'HVAC'],
      contact_ids: ['CNT-ARQ-01', 'CNT-HVAC-01'],
      severity: 'ALTO',
      status: 'ABIERTO',
      bep_clause: 'BEP §5.1.2 — Reserva de franja de pleno HVAC y altura mínima OGUC',
      savings_usd: 32550,
      snapshot_url: '/snapshots/clash-cielo-p2.svg',
      snapshot_label: 'Corte Z Pasillo P2 (Altura 2.42 m vs OGUC 2.45 m)',
      created_at: '2026-12-13 14:25',
    },
  ];

  const contacts: CommsContact[] = [
    {
      id: 'CNT-EST-01',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Andrés Fuentes',
      phone: '+56 9 8412 3301',
      normalized_phone: '+56984123301',
      specialty: 'EST',
      extra_specialties: [],
      role_label: 'Calculista Estructural Lead',
      company: 'Ingeniería Estructural Pacífico',
      classified: true,
      problem_group_ids: ['PG-VIGA-V14', 'PG-SHAFT-S2'],
      unread_count: 1,
      last_message_preview: 'Revisé Rev-B de VIGA_V14: no podemos perforar zona de corte, sugiero redistribuir bancada.',
      last_message_at: '2026-12-14 04:15',
    },
    {
      id: 'CNT-SAN-01',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Camila Rojas',
      phone: '+56 9 7731 9045',
      normalized_phone: '+56977319045',
      specialty: 'SAN',
      extra_specialties: [],
      role_label: 'Jefa Especialidad Sanitaria',
      company: 'Hidrosur Instalaciones Ltda.',
      classified: true,
      problem_group_ids: ['PG-SHAFT-S2'],
      unread_count: 0,
      last_message_preview: 'Llamada puente completada con Andrés Fuentes (EST). Subiendo IFC corregido a LOD 350.',
      last_message_at: '2026-12-14 03:58',
    },
    {
      id: 'CNT-HVAC-01',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Javier Morales',
      phone: '+56 9 6214 8810',
      normalized_phone: '+56962148810',
      specialty: 'HVAC',
      extra_specialties: [],
      role_label: 'Jefe Ingeniería HVAC',
      company: 'ClimaTec Ingeniería',
      classified: true,
      problem_group_ids: ['PG-VIGA-V14', 'PG-CIELO-P2'],
      unread_count: 1,
      last_message_preview: 'Podemos cambiar el tramo del Pasillo P2 a ducto bajo perfil dentro del alcance.',
      last_message_at: '2026-12-14 03:42',
    },
    {
      id: 'CNT-ARQ-01',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Sofía Valdivia',
      phone: '+56 9 9104 5520',
      normalized_phone: '+56991045520',
      specialty: 'ARQ',
      extra_specialties: [],
      role_label: 'Arquitecta Coordinadora',
      company: 'Estudio Andes Arquitectura',
      classified: true,
      problem_group_ids: ['PG-CIELO-P2'],
      unread_count: 0,
      last_message_preview: 'Confirmado: cielo debe mantenerse sobre 2.45 m para recepción DOM.',
      last_message_at: '2026-12-13 19:20',
    },
    {
      id: 'CNT-ELEC-01',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Matías Herrera',
      phone: '+56 9 5320 1190',
      normalized_phone: '+56953201190',
      specialty: 'ELEC',
      extra_specialties: [],
      role_label: 'Especialista Eléctrico SEC',
      company: 'ElectroSur SpA',
      classified: true,
      problem_group_ids: ['PG-VIGA-V14'],
      unread_count: 0,
      last_message_preview: 'Bandeja eléctrica P2 libre de interferencia con bancada nueva.',
      last_message_at: '2026-12-13 18:05',
    },
    {
      id: 'CNT-UNCL-01',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Número no registrado (+56 9 4890 2211)',
      phone: '+56 9 4890 2211',
      normalized_phone: '+56948902211',
      specialty: 'UNCLASSIFIED',
      extra_specialties: [],
      role_label: 'Sin clasificar',
      company: 'Pendiente de registro',
      classified: false,
      problem_group_ids: [],
      unread_count: 1,
      last_message_preview: 'Hola, soy capataz de obra gruesa en Piso 2. ¿Cuál es el plano vigente del shaft S2?',
      last_message_at: '2026-12-14 04:08',
    },
  ];

  const call_logs: CallLog[] = [
    {
      id: 'CALL-2026-01',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-SAN-01',
      problem_group_id: 'PG-SHAFT-S2',
      phone_from: '+56984123301',
      phone_to: '+56977319045',
      caller_label: 'Andrés Fuentes (EST)',
      callee_label: 'Camila Rojas (SAN)',
      status: 'COMPLETED',
      provider_call_id: 'C2C-994120',
      initiated_by: 'Rodrigo Tobar',
      timestamp: '2026-12-14 03:50',
    },
  ];

  const messages: CommsMessage[] = [
    {
      id: 'MSG-001',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-EST-01',
      problem_group_id: 'PG-VIGA-V14',
      direction: 'OUTBOUND',
      kind: 'CLASH_ALERT',
      body: 'Alerta técnica EST para Andrés Fuentes en EST-HVAC-P2-V14 (Rev-A → Rev-B): Sobrecarga +25 kN en VIGA_V14 (97.2% demanda > límite 90%). Sujeto a BEP §4.3.1. Confirma dictamen antes de M3 (15-12 18:00).',
      media_url: '/snapshots/clash-viga-v14.svg',
      media_type: 'PLAN_SNAPSHOT',
      media_caption: 'Comparativa EST/HVAC VIGA_V14 (Rev-A vs Rev-B)',
      template_id: 'TPL-EST-01',
      template_name: 'smart_alerta_estructural_v1',
      twilio_sid: 'SM9901001A',
      status: 'READ',
      actor_name: 'Rodrigo Tobar',
      timestamp: '2026-12-14 04:02',
    },
    {
      id: 'MSG-002',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-EST-01',
      problem_group_id: 'PG-VIGA-V14',
      direction: 'INBOUND',
      kind: 'TEXT',
      body: 'Revisé Rev-B de VIGA_V14: no podemos perforar zona de corte, sugiero redistribuir bancada hacia muro adyacente (+10 kN máx).',
      twilio_sid: 'SM9901002B',
      status: 'RECEIVED',
      timestamp: '2026-12-14 04:15',
    },
    {
      id: 'MSG-003',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-SAN-01',
      problem_group_id: 'PG-SHAFT-S2',
      direction: 'OUTBOUND',
      kind: 'CLASH_ALERT',
      body: 'Notificación de control CDE para Camila Rojas (SAN) en EST-SAN-P2-S2 (Rev-A → Rev-B): Choque SHAFT_S2 vs. VIGA_V14 en zona crítica de corte (25×60 cm) según BEP §4.2.3.',
      media_url: '/snapshots/clash-shaft-s2.svg',
      media_type: 'PLAN_SNAPSHOT',
      media_caption: 'Interferencia SHAFT_S2 × VIGA_V14 (Rev-A vs Rev-B)',
      template_id: 'TPL-SAN-01',
      template_name: 'smart_alerta_sanitaria_v1',
      twilio_sid: 'SM9901003C',
      status: 'READ',
      actor_name: 'Rodrigo Tobar',
      timestamp: '2026-12-14 03:40',
    },
    {
      id: 'MSG-004',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-SAN-01',
      problem_group_id: 'PG-SHAFT-S2',
      direction: 'OUTBOUND',
      kind: 'CALL_EVENT',
      body: 'Llamada puente Click-to-Call conectada: Andrés Fuentes (EST · +56984123301) ↔ Camila Rojas (SAN · +56977319045) · Ref. CLASH-2026-02',
      call_log_id: 'CALL-2026-01',
      status: 'DELIVERED',
      actor_name: 'Rodrigo Tobar',
      timestamp: '2026-12-14 03:50',
    },
    {
      id: 'MSG-005',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-SAN-01',
      problem_group_id: 'PG-SHAFT-S2',
      direction: 'INBOUND',
      kind: 'TEXT',
      body: 'Llamada puente completada con Andrés Fuentes (EST). Subiendo IFC corregido a LOD 350 con desplazamiento +10 cm.',
      twilio_sid: 'SM9901005E',
      status: 'RECEIVED',
      timestamp: '2026-12-14 03:58',
    },
    {
      id: 'MSG-006',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-HVAC-01',
      problem_group_id: 'PG-CIELO-P2',
      direction: 'OUTBOUND',
      kind: 'CLASH_ALERT',
      body: 'Aviso de coordinación HVAC para Javier Morales en ARQ-HVAC-P2-C01 (Rev-A → Rev-B): Bajada de cielo Pasillo P2 a 2.42 m bajo mínimo OGUC 2.45 m (BEP §5.1.2).',
      media_url: '/snapshots/clash-cielo-p2.svg',
      media_type: 'PLAN_SNAPSHOT',
      media_caption: 'Corte Z Pasillo P2 (Altura 2.42 m vs OGUC 2.45 m)',
      template_id: 'TPL-HVAC-01',
      template_name: 'smart_alerta_hvac_v1',
      twilio_sid: 'SM9901006F',
      status: 'DELIVERED',
      actor_name: 'Rodrigo Tobar',
      timestamp: '2026-12-14 03:30',
    },
    {
      id: 'MSG-007',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-HVAC-01',
      problem_group_id: 'PG-CIELO-P2',
      direction: 'INBOUND',
      kind: 'TEXT',
      body: 'Podemos cambiar el tramo del Pasillo P2 a ducto bajo perfil dentro del alcance cotizado.',
      twilio_sid: 'SM9901007G',
      status: 'RECEIVED',
      timestamp: '2026-12-14 03:42',
    },
    {
      id: 'MSG-008',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-ARQ-01',
      problem_group_id: 'PG-CIELO-P2',
      direction: 'INBOUND',
      kind: 'TEXT',
      body: 'Confirmado: cielo debe mantenerse sobre 2.45 m para recepción DOM.',
      twilio_sid: 'SM9901008H',
      status: 'RECEIVED',
      timestamp: '2026-12-13 19:20',
    },
    {
      id: 'MSG-009',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-ELEC-01',
      problem_group_id: 'PG-VIGA-V14',
      direction: 'INBOUND',
      kind: 'TEXT',
      body: 'Bandeja eléctrica P2 libre de interferencia con bancada nueva.',
      twilio_sid: 'SM9901009I',
      status: 'RECEIVED',
      timestamp: '2026-12-13 18:05',
    },
    {
      id: 'MSG-010',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      contact_id: 'CNT-UNCL-01',
      direction: 'INBOUND',
      kind: 'TEXT',
      body: 'Hola, soy capataz de obra gruesa en Piso 2. ¿Cuál es el plano vigente del shaft S2?',
      twilio_sid: 'SM9901010J',
      status: 'RECEIVED',
      timestamp: '2026-12-14 04:08',
    },
  ];

  const webhook_logs: WebhookLog[] = [
    {
      id: 'WH-001',
      direction: 'INBOUND',
      source: 'TWILIO_INBOUND',
      endpoint: '/api/webhooks/twilio/inbound',
      status_code: 200,
      signature_valid: true,
      summary: 'Mensaje entrante +56984123301 enrutado automáticamente a EST (PG-VIGA-V14)',
      payload_preview: '{"From":"whatsapp:+56984123301","MessageSid":"SM9901002B"}',
      timestamp: '2026-12-14 04:15',
    },
    {
      id: 'WH-002',
      direction: 'INBOUND',
      source: 'TWILIO_INBOUND',
      endpoint: '/api/webhooks/twilio/inbound',
      status_code: 200,
      signature_valid: true,
      summary: 'Número desconocido +56948902211 derivado a bandeja Sin clasificar',
      payload_preview: '{"From":"whatsapp:+56948902211","MessageSid":"SM9901010J"}',
      timestamp: '2026-12-14 04:08',
    },
  ];

  return {
    contacts,
    problem_groups,
    messages,
    templates,
    call_logs,
    webhook_logs,
  };
}

class CommsRepository {
  private state: CommsDatabaseState;

  constructor() {
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): CommsDatabaseState {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as CommsDatabaseState;
        if (parsed && Array.isArray(parsed.contacts) && Array.isArray(parsed.templates)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if file is missing or unreadable
    }
    const seed = createSeedCommsState();
    this.persist(seed);
    return seed;
  }

  private persist(nextState: CommsDatabaseState): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_PATH, JSON.stringify(nextState, null, 2), 'utf-8');
    } catch {
      // Keep running in memory if container filesystem is read-only
    }
  }

  getState(): CommsDatabaseState {
    return this.state;
  }

  save(): void {
    this.persist(this.state);
  }

  upsertContact(input: Partial<CommsContact> & { phone: string; name?: string }): CommsContact {
    const normalized = normalizePhoneNumber(input.phone);
    const existing = this.state.contacts.find(
      (c) => c.id === input.id || c.normalized_phone === normalized
    );
    if (existing) {
      if (input.name !== undefined) existing.name = input.name;
      if (input.phone) {
        existing.phone = input.phone;
        existing.normalized_phone = normalized;
      }
      if (input.specialty !== undefined) existing.specialty = input.specialty;
      if (input.extra_specialties !== undefined) existing.extra_specialties = input.extra_specialties;
      if (input.role_label !== undefined) existing.role_label = input.role_label;
      if (input.company !== undefined) existing.company = input.company;
      if (input.classified !== undefined) existing.classified = input.classified;
      if (input.problem_group_ids !== undefined) {
        existing.problem_group_ids = Array.from(new Set(input.problem_group_ids));
      }
      if (input.unread_count !== undefined) existing.unread_count = input.unread_count;
      this.save();
      return existing;
    }

    const created: CommsContact = {
      id: input.id || `CNT-${Date.now().toString().slice(-6)}`,
      tenant_id: input.tenant_id || 'TEN-CONSTRUCTORA-ANDES',
      name: input.name || `Número no registrado (${input.phone})`,
      phone: input.phone,
      normalized_phone: normalized,
      specialty: input.specialty || 'UNCLASSIFIED',
      extra_specialties: input.extra_specialties || [],
      role_label: input.role_label || 'Sin clasificar',
      company: input.company || 'Pendiente de registro',
      classified: input.classified ?? input.specialty !== 'UNCLASSIFIED',
      problem_group_ids: input.problem_group_ids || [],
      unread_count: input.unread_count ?? 0,
      last_message_preview: input.last_message_preview || 'Nuevo contacto registrado',
      last_message_at: input.last_message_at || nowStamp(),
    };
    this.state.contacts.unshift(created);
    this.save();
    return created;
  }

  appendMessage(msg: CommsMessage, incrementUnread = false): { message: CommsMessage; contact: CommsContact | null } {
    this.state.messages.push(msg);
    const contact = this.state.contacts.find((c) => c.id === msg.contact_id) ?? null;
    if (contact) {
      contact.last_message_preview = msg.body.slice(0, 140);
      contact.last_message_at = msg.timestamp;
      if (incrementUnread) {
        contact.unread_count += 1;
      }
      if (msg.problem_group_id && !contact.problem_group_ids.includes(msg.problem_group_id)) {
        contact.problem_group_ids.push(msg.problem_group_id);
      }
    }
    this.save();
    return { message: msg, contact };
  }

  markContactRead(contactId: string): CommsContact | null {
    const contact = this.state.contacts.find((c) => c.id === contactId) ?? null;
    if (contact && contact.unread_count > 0) {
      contact.unread_count = 0;
      this.save();
    }
    return contact;
  }

  updateMessageStatus(
    lookup: { message_id?: string; twilio_sid?: string },
    status: CommsMessage['status'],
    errorMessage?: string
  ): CommsMessage | null {
    const target = this.state.messages.find(
      (m) =>
        (lookup.message_id && m.id === lookup.message_id) ||
        (lookup.twilio_sid && m.twilio_sid === lookup.twilio_sid)
    );
    if (!target) return null;
    target.status = status;
    if (errorMessage) target.error_message = errorMessage;
    this.save();
    return target;
  }

  appendCallLog(log: CallLog): CallLog {
    this.state.call_logs.unshift(log);
    this.save();
    return log;
  }

  appendWebhookLog(log: WebhookLog): WebhookLog {
    this.state.webhook_logs.unshift(log);
    if (this.state.webhook_logs.length > 80) {
      this.state.webhook_logs = this.state.webhook_logs.slice(0, 80);
    }
    this.save();
    return log;
  }

  upsertTemplate(input: Partial<WhatsappTemplate> & { name: string; body: string }): WhatsappTemplate {
    const vars = extractTemplateVariables(input.body);
    if (input.id) {
      const existing = this.state.templates.find((t) => t.id === input.id);
      if (existing) {
        existing.name = input.name.trim();
        existing.content_sid = input.content_sid?.trim() ?? existing.content_sid;
        existing.category = input.category ?? existing.category;
        existing.specialty = input.specialty ?? existing.specialty;
        existing.language = input.language ?? existing.language;
        existing.body = input.body.trim();
        existing.variables = vars;
        existing.approved = input.approved ?? existing.approved;
        existing.updated_at = nowStamp();
        this.save();
        return existing;
      }
    }
    const created: WhatsappTemplate = {
      id: `TPL-${Date.now().toString().slice(-5)}`,
      name: input.name.trim(),
      content_sid: input.content_sid?.trim() || `HXcustom_${Date.now().toString().slice(-4)}`,
      category: input.category || 'UTILITY',
      specialty: input.specialty || 'ALL',
      language: input.language || 'es',
      body: input.body.trim(),
      variables: vars,
      approved: input.approved ?? true,
      updated_at: nowStamp(),
    };
    this.state.templates.unshift(created);
    this.save();
    return created;
  }

  deleteTemplate(templateId: string): boolean {
    const before = this.state.templates.length;
    this.state.templates = this.state.templates.filter((t) => t.id !== templateId);
    if (this.state.templates.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  upsertProblemGroup(group: ProblemGroup): ProblemGroup {
    const idx = this.state.problem_groups.findIndex(
      (g) => g.id === group.id || g.clash_id === group.clash_id
    );
    if (idx >= 0) {
      this.state.problem_groups[idx] = { ...this.state.problem_groups[idx], ...group };
      this.save();
      return this.state.problem_groups[idx];
    }
    this.state.problem_groups.unshift(group);
    // Sync contact links
    for (const c of this.state.contacts) {
      if (
        group.contact_ids.includes(c.id) ||
        group.specialties.includes(c.specialty)
      ) {
        if (!c.problem_group_ids.includes(group.id)) {
          c.problem_group_ids.push(group.id);
        }
        if (!group.contact_ids.includes(c.id)) {
          group.contact_ids.push(c.id);
        }
      }
    }
    this.save();
    return group;
  }
}

export const commsStore = new CommsRepository();
