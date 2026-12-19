import type {
  CallLog,
  CommsBootstrapPayload,
  CommsContact,
  CommsMessage,
  CommsSpecialty,
  CommsSseEvent,
  ProblemGroup,
  WhatsappTemplate,
} from '../types/comms';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data;
}

export const commsApi = {
  bootstrap(): Promise<CommsBootstrapPayload> {
    return apiJson<CommsBootstrapPayload>('/api/comms/bootstrap');
  },

  subscribeStream(onEvent: (ev: CommsSseEvent) => void): () => void {
    if (typeof EventSource === 'undefined') return () => {};
    const es = new EventSource('/api/comms/stream');
    es.onmessage = (e) => {
      try {
        const parsed = JSON.parse(e.data) as CommsSseEvent;
        onEvent(parsed);
      } catch {
        // Ignore keepalive comments
      }
    };
    return () => es.close();
  },

  sendMessage(payload: {
    contact_id: string;
    body: string;
    problem_group_id?: string;
    template_id?: string;
    variables?: Record<string, string>;
    media_url?: string;
    media_caption?: string;
    actor_name?: string;
  }): Promise<{ message: CommsMessage; contact: CommsContact; delivery_mode: string }> {
    return apiJson('/api/comms/messages/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  broadcastClashAlert(payload: {
    problem_group_id: string;
    contact_ids: string[];
    template_id?: string;
    body?: string;
    attach_snapshot?: boolean;
    deadline?: string;
    actor_name?: string;
  }): Promise<{
    dispatched_count: number;
    delivery_mode: string;
    messages: CommsMessage[];
    group: ProblemGroup;
  }> {
    return apiJson('/api/comms/messages/broadcast-clash', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  triggerClickToCall(payload: {
    contact_id?: string;
    problem_group_id?: string;
    clash_id?: string;
    telefono_1: string;
    telefono_2: string;
    caller_label: string;
    callee_label: string;
    initiated_by?: string;
  }): Promise<{ call_log: CallLog; message: CommsMessage; delivery_mode: string }> {
    return apiJson('/api/comms/click-to-call', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createContact(payload: {
    name: string;
    phone: string;
    specialty: CommsSpecialty;
    role_label?: string;
    company?: string;
    problem_group_ids?: string[];
  }): Promise<{ contact: CommsContact }> {
    return apiJson('/api/comms/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateContact(
    contactId: string,
    payload: Partial<Pick<CommsContact, 'name' | 'phone' | 'specialty' | 'role_label' | 'company' | 'classified' | 'problem_group_ids'>>
  ): Promise<{ contact: CommsContact }> {
    return apiJson(`/api/comms/contacts/${encodeURIComponent(contactId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  markContactRead(contactId: string): Promise<{ contact: CommsContact }> {
    return apiJson(`/api/comms/contacts/${encodeURIComponent(contactId)}/read`, {
      method: 'POST',
    });
  },

  createTemplate(payload: {
    name: string;
    content_sid?: string;
    category: 'UTILITY' | 'ALERT' | 'UPDATE';
    specialty: CommsSpecialty | 'ALL';
    body: string;
    approved?: boolean;
  }): Promise<{ template: WhatsappTemplate; templates: WhatsappTemplate[] }> {
    return apiJson('/api/comms/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateTemplate(
    id: string,
    payload: Partial<Pick<WhatsappTemplate, 'name' | 'content_sid' | 'category' | 'specialty' | 'body' | 'approved'>>
  ): Promise<{ template: WhatsappTemplate; templates: WhatsappTemplate[] }> {
    return apiJson(`/api/comms/templates/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteTemplate(id: string): Promise<{ ok: boolean; templates: WhatsappTemplate[] }> {
    return apiJson(`/api/comms/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  simulateInboundTwilio(payload: { From: string; Body: string; ProfileName?: string }): Promise<{ ok: boolean; routed_specialty: string }> {
    return apiJson('/api/webhooks/twilio/inbound', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  triggerGeneralWebhook(payload: {
    event: string;
    clash_id: string;
    title: string;
    plan_code: string;
    revision_from: string;
    revision_to: string;
    specialties: CommsSpecialty[];
    bep_clause: string;
    auto_notify: boolean;
  }): Promise<{ ok: boolean; dispatched_messages: number; group: ProblemGroup }> {
    return apiJson('/api/webhooks/general', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
