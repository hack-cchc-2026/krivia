export type CommsSpecialty =
  | 'ARQ'
  | 'EST'
  | 'SAN'
  | 'HVAC'
  | 'ELEC'
  | 'PCI'
  | 'REG'
  | 'COSTO'
  | 'UNCLASSIFIED';

export type MessageDirection = 'INBOUND' | 'OUTBOUND';

export type MessageKind =
  | 'TEXT'
  | 'TEMPLATE'
  | 'MEDIA'
  | 'CLASH_ALERT'
  | 'CALL_EVENT';

export type TwilioMessageStatus =
  | 'QUEUED'
  | 'SENT'
  | 'DELIVERED'
  | 'READ'
  | 'FAILED'
  | 'RECEIVED';

export interface CommsContact {
  id: string;
  tenant_id: string;
  name: string;
  phone: string;
  normalized_phone: string;
  specialty: CommsSpecialty;
  extra_specialties: CommsSpecialty[];
  role_label: string;
  company: string;
  classified: boolean;
  problem_group_ids: string[];
  unread_count: number;
  last_message_preview: string;
  last_message_at: string;
}

export interface ProblemGroup {
  id: string;
  tenant_id: string;
  clash_id: string;
  title: string;
  scenario_id: 'shaft_s2' | 'cielo_p2' | 'sobrecarga_v14';
  element_id: string;
  plan_code: string;
  revision_from: string;
  revision_to: string;
  specialties: CommsSpecialty[];
  contact_ids: string[];
  severity: 'CRITICO' | 'ALTO' | 'MEDIO';
  status: 'ABIERTO' | 'EN_COORDINACION' | 'RESUELTO';
  bep_clause: string;
  savings_usd: number;
  snapshot_url: string;
  snapshot_label: string;
  created_at: string;
}

export interface CommsMessage {
  id: string;
  tenant_id: string;
  contact_id: string;
  problem_group_id?: string;
  direction: MessageDirection;
  kind: MessageKind;
  body: string;
  media_url?: string;
  media_type?: 'IMAGE' | 'PDF' | 'PLAN_SNAPSHOT';
  media_caption?: string;
  template_id?: string;
  template_name?: string;
  twilio_sid?: string;
  status: TwilioMessageStatus;
  error_message?: string;
  call_log_id?: string;
  actor_name?: string;
  timestamp: string;
}

export interface WhatsappTemplate {
  id: string;
  name: string;
  content_sid: string;
  category: 'UTILITY' | 'ALERT' | 'UPDATE';
  specialty: CommsSpecialty | 'ALL';
  language: string;
  body: string;
  variables: string[];
  approved: boolean;
  updated_at: string;
}

export interface CallLog {
  id: string;
  tenant_id: string;
  contact_id: string;
  problem_group_id?: string;
  phone_from: string;
  phone_to: string;
  caller_label: string;
  callee_label: string;
  status: 'INITIATED' | 'CONNECTED' | 'COMPLETED' | 'FAILED' | 'SIMULATED';
  provider_call_id?: string;
  error_message?: string;
  initiated_by: string;
  timestamp: string;
}

export interface WebhookLog {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  source: 'TWILIO_INBOUND' | 'TWILIO_STATUS' | 'GENERAL_INBOUND' | 'GENERAL_OUTBOUND';
  endpoint: string;
  status_code: number;
  signature_valid: boolean;
  summary: string;
  payload_preview: string;
  timestamp: string;
}

export interface CommsRuntimeStatus {
  twilio_configured: boolean;
  twilio_from_masked: string;
  click_to_call_configured: boolean;
  outbound_webhook_configured: boolean;
  general_webhook_secret_configured: boolean;
  default_caller_phone: string;
}

export interface CommsBootstrapPayload {
  status: CommsRuntimeStatus;
  contacts: CommsContact[];
  problem_groups: ProblemGroup[];
  messages: CommsMessage[];
  templates: WhatsappTemplate[];
  call_logs: CallLog[];
  webhook_logs: WebhookLog[];
}

export type CommsSseEvent =
  | { type: 'message:created'; message: CommsMessage; contact: CommsContact }
  | { type: 'message:status'; message_id: string; twilio_sid?: string; status: TwilioMessageStatus; error_message?: string }
  | { type: 'contact:upserted'; contact: CommsContact }
  | { type: 'call:created'; call_log: CallLog; message: CommsMessage; contact: CommsContact }
  | { type: 'group:upserted'; group: ProblemGroup }
  | { type: 'template:changed'; templates: WhatsappTemplate[] }
  | { type: 'webhook:logged'; log: WebhookLog };
