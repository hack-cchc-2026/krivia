import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  isSafeMediaOrWebhookUrl,
  mapTwilioStatus,
  normalizePhoneNumber,
  renderTemplateBody,
  routeInboundPhone,
} from './src/engine/commsLogic.ts';
import {
  dispatchClickToCall,
  dispatchOutboundWebhook,
  dispatchTwilioWhatsApp,
  getCommsRuntimeStatus,
} from './src/server/commsProviders.ts';
import { commsStore } from './src/server/commsStore.ts';
import {
  verifyConstantTimeSecret,
  verifyTwilioSignature,
  verifyWebhookHmacSha256,
} from './src/server/webhookSecurity.ts';
import type {
  CallLog,
  CommsMessage,
  CommsSpecialty,
  CommsSseEvent,
  ProblemGroup,
  WebhookLog,
} from './src/types/comms.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function nowStamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 16);
}

// Connected SSE subscribers for real-time updates without page reload
const sseClients = new Set<Response>();

function broadcastSse(event: CommsSseEvent): void {
  const frame = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function recordWebhookLog(log: Omit<WebhookLog, 'id' | 'timestamp'>): WebhookLog {
  const saved = commsStore.appendWebhookLog({
    ...log,
    id: `WH-${Date.now().toString().slice(-6)}`,
    timestamp: nowStamp(),
  });
  broadcastSse({ type: 'webhook:logged', log: saved });
  return saved;
}

async function emitAndLogOutbound(eventType: string, payload: Record<string, unknown>): Promise<void> {
  const out = await dispatchOutboundWebhook(eventType, payload);
  recordWebhookLog({
    direction: 'OUTBOUND',
    source: 'GENERAL_OUTBOUND',
    endpoint: process.env.OUTBOUND_WEBHOOK_URL ? 'OUTBOUND_WEBHOOK_URL' : 'local-audit',
    status_code: out.status_code,
    signature_valid: true,
    summary: out.summary,
    payload_preview: JSON.stringify(payload).slice(0, 220),
  });
}

function resolveRequestUrl(req: Request): string {
  const configuredAppUrl = String(process.env.APP_URL ?? '').trim().replace(/\/$/, '');
  if (configuredAppUrl) {
    return `${configuredAppUrl}${req.originalUrl}`;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}${req.originalUrl}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body for HMAC verification on webhook routes
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf-8');
      },
    })
  );
  app.use(
    express.urlencoded({
      extended: false,
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf-8');
      },
    })
  );

  // --- 1. Bootstrap & Live Real-Time SSE Stream ---
  app.get('/api/comms/bootstrap', (_req, res) => {
    const db = commsStore.getState();
    res.json({
      status: getCommsRuntimeStatus(),
      contacts: db.contacts,
      problem_groups: db.problem_groups,
      messages: db.messages,
      templates: db.templates,
      call_logs: db.call_logs,
      webhook_logs: db.webhook_logs,
    });
  });

  app.get('/api/comms/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // --- 2. Contacts Management (incl. quick registration of unclassified numbers) ---
  app.post('/api/comms/contacts', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const phone = String(body.phone ?? '').trim();
    const name = String(body.name ?? '').trim();
    if (!phone || !name) {
      res.status(400).json({ error: 'Nombre y teléfono son obligatorios.' });
      return;
    }
    const specialty = (String(body.specialty ?? 'ARQ').trim() || 'ARQ') as CommsSpecialty;
    const contact = commsStore.upsertContact({
      name: name.slice(0, 100),
      phone,
      specialty,
      extra_specialties: Array.isArray(body.extra_specialties)
        ? (body.extra_specialties.map(String) as CommsSpecialty[])
        : [],
      role_label: String(body.role_label ?? 'Especialista BIM').slice(0, 80),
      company: String(body.company ?? 'Contratista Proyecto').slice(0, 100),
      classified: specialty !== 'UNCLASSIFIED',
      problem_group_ids: Array.isArray(body.problem_group_ids)
        ? body.problem_group_ids.map(String)
        : [],
      tenant_id: String(req.headers['x-tenant-id'] || 'TEN-CONSTRUCTORA-ANDES'),
    });
    broadcastSse({ type: 'contact:upserted', contact });
    res.status(201).json({ contact });
  });

  app.patch('/api/comms/contacts/:id', (req, res) => {
    const contactId = String(req.params.id);
    const existing = commsStore.getState().contacts.find((c) => c.id === contactId);
    if (!existing) {
      res.status(404).json({ error: 'Contacto no encontrado.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const updated = commsStore.upsertContact({
      id: existing.id,
      phone: body.phone ? String(body.phone) : existing.phone,
      name: body.name ? String(body.name).slice(0, 100) : existing.name,
      specialty: body.specialty ? (String(body.specialty) as CommsSpecialty) : existing.specialty,
      role_label: body.role_label ? String(body.role_label).slice(0, 80) : existing.role_label,
      company: body.company ? String(body.company).slice(0, 100) : existing.company,
      classified:
        typeof body.classified === 'boolean'
          ? body.classified
          : body.specialty
            ? String(body.specialty) !== 'UNCLASSIFIED'
            : existing.classified,
      problem_group_ids: Array.isArray(body.problem_group_ids)
        ? body.problem_group_ids.map(String)
        : existing.problem_group_ids,
      unread_count: typeof body.unread_count === 'number' ? body.unread_count : existing.unread_count,
    });
    broadcastSse({ type: 'contact:upserted', contact: updated });
    res.json({ contact: updated });
  });

  app.post('/api/comms/contacts/:id/read', (req, res) => {
    const updated = commsStore.markContactRead(String(req.params.id));
    if (!updated) {
      res.status(404).json({ error: 'Contacto no encontrado.' });
      return;
    }
    broadcastSse({ type: 'contact:upserted', contact: updated });
    res.json({ contact: updated });
  });

  // --- 3. WhatsApp Templates CRUD ---
  app.post('/api/comms/templates', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const name = String(body.name ?? '').trim();
    const tplBody = String(body.body ?? '').trim();
    if (!name || !tplBody) {
      res.status(400).json({ error: 'Nombre y cuerpo de plantilla son obligatorios.' });
      return;
    }
    const template = commsStore.upsertTemplate({
      name: name.slice(0, 80),
      content_sid: body.content_sid ? String(body.content_sid).slice(0, 64) : undefined,
      category: (String(body.category ?? 'UTILITY') as 'UTILITY' | 'ALERT' | 'UPDATE'),
      specialty: (String(body.specialty ?? 'ALL') as CommsSpecialty | 'ALL'),
      language: String(body.language ?? 'es').slice(0, 10),
      body: tplBody.slice(0, 1024),
      approved: body.approved !== false,
    });
    broadcastSse({ type: 'template:changed', templates: commsStore.getState().templates });
    res.status(201).json({ template, templates: commsStore.getState().templates });
  });

  app.patch('/api/comms/templates/:id', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const existing = commsStore.getState().templates.find((t) => t.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Plantilla no encontrada.' });
      return;
    }
    const template = commsStore.upsertTemplate({
      id: existing.id,
      name: body.name ? String(body.name) : existing.name,
      content_sid: body.content_sid !== undefined ? String(body.content_sid) : existing.content_sid,
      category: (body.category as 'UTILITY' | 'ALERT' | 'UPDATE') || existing.category,
      specialty: (body.specialty as CommsSpecialty | 'ALL') || existing.specialty,
      language: body.language ? String(body.language) : existing.language,
      body: body.body ? String(body.body) : existing.body,
      approved: typeof body.approved === 'boolean' ? body.approved : existing.approved,
    });
    broadcastSse({ type: 'template:changed', templates: commsStore.getState().templates });
    res.json({ template, templates: commsStore.getState().templates });
  });

  app.delete('/api/comms/templates/:id', (req, res) => {
    const deleted = commsStore.deleteTemplate(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Plantilla no encontrada.' });
      return;
    }
    broadcastSse({ type: 'template:changed', templates: commsStore.getState().templates });
    res.json({ ok: true, templates: commsStore.getState().templates });
  });

  // --- 4. Direct WhatsApp Message Send (Text / Media / Template) ---
  app.post('/api/comms/messages/send', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const contactId = String(body.contact_id ?? '').trim();
    const contact = commsStore.getState().contacts.find((c) => c.id === contactId);
    if (!contact) {
      res.status(404).json({ error: 'Contacto destino no encontrado.' });
      return;
    }

    const templateId = body.template_id ? String(body.template_id) : undefined;
    const template = templateId
      ? commsStore.getState().templates.find((t) => t.id === templateId)
      : undefined;

    const rawText = String(body.body ?? '').trim();
    const vars =
      body.variables && typeof body.variables === 'object'
        ? (body.variables as Record<string, string>)
        : {};
    const finalBody = template && !rawText ? renderTemplateBody(template.body, vars) : rawText;

    if (!finalBody) {
      res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
      return;
    }

    const mediaUrlRaw = body.media_url ? String(body.media_url).trim() : undefined;
    const mediaUrl =
      mediaUrlRaw && isSafeMediaOrWebhookUrl(mediaUrlRaw, true) ? mediaUrlRaw : undefined;

    const twilioRes = await dispatchTwilioWhatsApp({
      toPhone: contact.normalized_phone,
      body: finalBody,
      mediaUrl,
      contentSid: template?.content_sid,
      contentVariables: vars,
    });

    const kind: CommsMessage['kind'] = body.kind
      ? (String(body.kind) as CommsMessage['kind'])
      : template
        ? 'TEMPLATE'
        : mediaUrl
          ? 'MEDIA'
          : 'TEXT';

    const msg: CommsMessage = {
      id: `MSG-${Date.now().toString().slice(-6)}`,
      tenant_id: contact.tenant_id,
      contact_id: contact.id,
      problem_group_id: body.problem_group_id ? String(body.problem_group_id) : undefined,
      direction: 'OUTBOUND',
      kind,
      body: finalBody,
      media_url: mediaUrl,
      media_type: mediaUrl
        ? mediaUrl.endsWith('.pdf')
          ? 'PDF'
          : mediaUrl.includes('/snapshots/')
            ? 'PLAN_SNAPSHOT'
            : 'IMAGE'
        : undefined,
      media_caption: body.media_caption ? String(body.media_caption).slice(0, 140) : undefined,
      template_id: template?.id,
      template_name: template?.name,
      twilio_sid: twilioRes.twilio_sid,
      status: twilioRes.status,
      error_message: twilioRes.error_message,
      actor_name: String(body.actor_name || req.headers['x-actor-name'] || 'Coordinador BIM'),
      timestamp: nowStamp(),
    };

    const { message, contact: updatedContact } = commsStore.appendMessage(msg, false);
    if (updatedContact) {
      broadcastSse({ type: 'message:created', message, contact: updatedContact });
    }

    res.status(201).json({
      message,
      contact: updatedContact,
      delivery_mode: twilioRes.mode,
    });
  });

  // --- 5. Controlled Clash Alert Broadcast to Problem Group ---
  app.post('/api/comms/messages/broadcast-clash', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const groupId = String(body.problem_group_id ?? '').trim();
    const group = commsStore.getState().problem_groups.find(
      (g) => g.id === groupId || g.clash_id === groupId
    );
    if (!group) {
      res.status(404).json({ error: 'Grupo de problema no encontrado.' });
      return;
    }

    const requestedIds = Array.isArray(body.contact_ids)
      ? body.contact_ids.map(String)
      : group.contact_ids;
    const recipients = commsStore.getState().contacts.filter((c) => requestedIds.includes(c.id));
    if (recipients.length === 0) {
      res.status(400).json({ error: 'No hay contactos destinatarios seleccionados para este choque.' });
      return;
    }

    const templateId = body.template_id ? String(body.template_id) : undefined;
    const template = templateId
      ? commsStore.getState().templates.find((t) => t.id === templateId)
      : undefined;
    const customBody = body.body ? String(body.body).trim() : '';
    const attachSnapshot = body.attach_snapshot !== false;
    const actorName = String(body.actor_name || req.headers['x-actor-name'] || 'Coordinador BIM');
    const deadlineLabel = String(body.deadline || 'M3 · 15-12 18:00');

    const sentMessages: CommsMessage[] = [];
    let lastMode: 'TWILIO_LIVE' | 'SANDBOX_PENDING_ENV' = 'SANDBOX_PENDING_ENV';

    for (const recipient of recipients) {
      const vars = {
        nombre: recipient.name,
        especialidad: recipient.specialty,
        plano: group.plan_code,
        revision: `${group.revision_from} → ${group.revision_to}`,
        detalle_choque: group.title,
        clausula_bep: group.bep_clause,
        plazo: deadlineLabel,
      };
      const baseText = customBody
        ? renderTemplateBody(customBody, vars)
        : template
          ? renderTemplateBody(template.body, vars)
          : `Alerta de choque ${group.clash_id} (${group.plan_code} · ${group.revision_from} → ${group.revision_to}): ${group.title}. Respaldo: ${group.bep_clause}.`;

      const twilioRes = await dispatchTwilioWhatsApp({
        toPhone: recipient.normalized_phone,
        body: baseText,
        mediaUrl: attachSnapshot ? group.snapshot_url : undefined,
        contentSid: template?.content_sid,
        contentVariables: vars,
      });
      lastMode = twilioRes.mode;

      const msg: CommsMessage = {
        id: `MSG-${Date.now().toString().slice(-5)}-${recipient.id.slice(-2)}`,
        tenant_id: group.tenant_id,
        contact_id: recipient.id,
        problem_group_id: group.id,
        direction: 'OUTBOUND',
        kind: 'CLASH_ALERT',
        body: baseText,
        media_url: attachSnapshot ? group.snapshot_url : undefined,
        media_type: attachSnapshot ? 'PLAN_SNAPSHOT' : undefined,
        media_caption: attachSnapshot ? group.snapshot_label : undefined,
        template_id: template?.id,
        template_name: template?.name,
        twilio_sid: twilioRes.twilio_sid,
        status: twilioRes.status,
        error_message: twilioRes.error_message,
        actor_name: actorName,
        timestamp: nowStamp(),
      };

      const { message, contact: updatedContact } = commsStore.appendMessage(msg, false);
      sentMessages.push(message);
      if (updatedContact) {
        broadcastSse({ type: 'message:created', message, contact: updatedContact });
      }
    }

    group.status = 'EN_COORDINACION';
    commsStore.save();
    broadcastSse({ type: 'group:upserted', group });

    void emitAndLogOutbound('clash.alert_dispatched', {
      clash_id: group.clash_id,
      problem_group_id: group.id,
      recipients: recipients.map((r) => ({ id: r.id, specialty: r.specialty, phone: r.normalized_phone })),
      delivery_mode: lastMode,
    });

    res.status(201).json({
      dispatched_count: sentMessages.length,
      delivery_mode: lastMode,
      messages: sentMessages,
      group,
    });
  });

  // --- 6. Click-to-Call Bridge (telefono_1 -> telefono_2) ---
  app.post('/api/comms/click-to-call', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const phone1 = normalizePhoneNumber(String(body.telefono_1 ?? ''));
    const phone2 = normalizePhoneNumber(String(body.telefono_2 ?? ''));
    const contactId = String(body.contact_id ?? '').trim();

    if (!phone1 || !phone2) {
      res.status(400).json({ error: 'Debe confirmar ambos teléfonos válidos (telefono_1 y telefono_2).' });
      return;
    }

    const contact =
      commsStore.getState().contacts.find((c) => c.id === contactId) ??
      commsStore.getState().contacts.find((c) => c.normalized_phone === phone2) ??
      commsStore.upsertContact({
        name: String(body.callee_label || phone2),
        phone: phone2,
        specialty: 'UNCLASSIFIED',
        classified: false,
      });

    const callerLabel = String(body.caller_label || 'Coordinador BIM').slice(0, 80);
    const calleeLabel = String(body.callee_label || contact.name).slice(0, 80);
    const problemGroupId = body.problem_group_id ? String(body.problem_group_id) : undefined;
    const clashId = body.clash_id ? String(body.clash_id) : undefined;
    const initiatedBy = String(body.initiated_by || req.headers['x-actor-name'] || 'Coordinador BIM');

    const callResult = await dispatchClickToCall({
      telefono_1: phone1,
      telefono_2: phone2,
      caller_label: callerLabel,
      callee_label: calleeLabel,
      clash_id: clashId,
      tenant_id: contact.tenant_id,
    });

    const callLog: CallLog = commsStore.appendCallLog({
      id: `CALL-${Date.now().toString().slice(-6)}`,
      tenant_id: contact.tenant_id,
      contact_id: contact.id,
      problem_group_id: problemGroupId,
      phone_from: phone1,
      phone_to: phone2,
      caller_label: callerLabel,
      callee_label: calleeLabel,
      status: callResult.status,
      provider_call_id: callResult.provider_call_id,
      error_message: callResult.error_message,
      initiated_by: initiatedBy,
      timestamp: nowStamp(),
    });

    const statusText =
      callResult.status === 'FAILED'
        ? `Error al iniciar llamada puente (${callResult.error_message})`
        : callResult.mode === 'LIVE_API'
          ? 'Llamada puente Click-to-Call iniciada vía API'
          : 'Llamada puente Click-to-Call registrada (modo sandbox · pendiente CLICK_TO_CALL_API_URL)';

    const callMsg: CommsMessage = {
      id: `MSG-CALL-${Date.now().toString().slice(-5)}`,
      tenant_id: contact.tenant_id,
      contact_id: contact.id,
      problem_group_id: problemGroupId,
      direction: 'OUTBOUND',
      kind: 'CALL_EVENT',
      body: `${statusText}: ${callerLabel} (${phone1}) ↔ ${calleeLabel} (${phone2})${clashId ? ` · Ref. ${clashId}` : ''}`,
      call_log_id: callLog.id,
      status: callResult.status === 'FAILED' ? 'FAILED' : 'DELIVERED',
      error_message: callResult.error_message,
      actor_name: initiatedBy,
      timestamp: callLog.timestamp,
    };

    const { message, contact: updatedContact } = commsStore.appendMessage(callMsg, false);
    if (updatedContact) {
      broadcastSse({ type: 'call:created', call_log: callLog, message, contact: updatedContact });
    }

    void emitAndLogOutbound('call.click_to_call', {
      call_log_id: callLog.id,
      telefono_1: phone1,
      telefono_2: phone2,
      status: callLog.status,
      clash_id: clashId,
    });

    res.status(callResult.status === 'FAILED' ? 502 : 201).json({
      call_log: callLog,
      message,
      delivery_mode: callResult.mode,
    });
  });

  // --- 7. Twilio Inbound & Status Webhooks ---
  app.post('/api/webhooks/twilio/inbound', async (req, res) => {
    const secret = String(process.env.TWILIO_WEBHOOK_SECRET || process.env.TWILIO_AUTH_TOKEN || '').trim();
    const signatureHeader = req.headers['x-twilio-signature'] as string | undefined;
    const rawParams: Record<string, string> = {};
    for (const [k, v] of Object.entries((req.body || {}) as Record<string, unknown>)) {
      rawParams[k] = String(v ?? '');
    }

    let signatureValid = true;
    if (secret) {
      const fullUrl = resolveRequestUrl(req);
      signatureValid = verifyTwilioSignature(secret, fullUrl, rawParams, signatureHeader);
      if (!signatureValid) {
        recordWebhookLog({
          direction: 'INBOUND',
          source: 'TWILIO_INBOUND',
          endpoint: '/api/webhooks/twilio/inbound',
          status_code: 403,
          signature_valid: false,
          summary: 'Firma X-Twilio-Signature inválida — solicitud rechazada',
          payload_preview: JSON.stringify(rawParams).slice(0, 200),
        });
        res.status(403).json({ error: 'Invalid X-Twilio-Signature' });
        return;
      }
    }

    const fromRaw = rawParams.From || rawParams.from || '';
    const msgBody = (rawParams.Body || rawParams.body || '').trim();
    const messageSid = rawParams.MessageSid || rawParams.SmsSid || `SM_IN_${Date.now()}`;
    const mediaUrlRaw = rawParams.MediaUrl0 || rawParams.media_url || '';
    const mediaUrl =
      mediaUrlRaw && isSafeMediaOrWebhookUrl(mediaUrlRaw, true) ? mediaUrlRaw : undefined;

    if (!fromRaw || (!msgBody && !mediaUrl)) {
      res.status(400).json({ error: 'From y Body/MediaUrl0 son obligatorios.' });
      return;
    }

    const db = commsStore.getState();
    const routing = routeInboundPhone(fromRaw, db.contacts, db.problem_groups);

    const contact = routing.contact
      ? commsStore.upsertContact({
          id: routing.contact.id,
          phone: routing.contact.phone,
          problem_group_ids: routing.linked_problem_group_ids,
        })
      : commsStore.upsertContact({
          name: rawParams.ProfileName
            ? `${rawParams.ProfileName} (${routing.normalized_phone})`
            : `Número no registrado (${routing.normalized_phone})`,
          phone: routing.normalized_phone,
          specialty: 'UNCLASSIFIED',
          classified: false,
        });

    const inboundMsg: CommsMessage = {
      id: `MSG-IN-${Date.now().toString().slice(-6)}`,
      tenant_id: contact.tenant_id,
      contact_id: contact.id,
      problem_group_id: routing.linked_problem_group_ids[0],
      direction: 'INBOUND',
      kind: mediaUrl ? 'MEDIA' : 'TEXT',
      body: msgBody || 'Archivo multimedia recibido vía WhatsApp',
      media_url: mediaUrl,
      media_type: mediaUrl ? (mediaUrl.endsWith('.pdf') ? 'PDF' : 'IMAGE') : undefined,
      twilio_sid: messageSid,
      status: 'RECEIVED',
      timestamp: nowStamp(),
    };

    const { message, contact: updatedContact } = commsStore.appendMessage(inboundMsg, true);
    if (updatedContact) {
      broadcastSse({ type: 'message:created', message, contact: updatedContact });
    }

    recordWebhookLog({
      direction: 'INBOUND',
      source: 'TWILIO_INBOUND',
      endpoint: '/api/webhooks/twilio/inbound',
      status_code: 200,
      signature_valid: signatureValid,
      summary: routing.matched
        ? `Entrante ${routing.normalized_phone} enrutado a ${routing.target_specialty}`
        : `Entrante desconocido ${routing.normalized_phone} → Sin clasificar`,
      payload_preview: JSON.stringify({ From: fromRaw, Body: msgBody.slice(0, 80), MessageSid: messageSid }),
    });

    void emitAndLogOutbound('whatsapp.inbound_received', {
      contact_id: contact.id,
      specialty: contact.specialty,
      classified: contact.classified,
      problem_group_ids: contact.problem_group_ids,
      message_id: message.id,
      preview: message.body.slice(0, 140),
    });

    // Twilio expects empty TwiML or 200 JSON
    if (req.headers['content-type']?.includes('application/x-www-form-urlencoded')) {
      res.type('text/xml').status(200).send('<Response></Response>');
      return;
    }
    res.status(200).json({ ok: true, routed_specialty: routing.target_specialty, contact: updatedContact, message });
  });

  app.post('/api/webhooks/twilio/status', (req, res) => {
    const secret = String(process.env.TWILIO_WEBHOOK_SECRET || process.env.TWILIO_AUTH_TOKEN || '').trim();
    const signatureHeader = req.headers['x-twilio-signature'] as string | undefined;
    const rawParams: Record<string, string> = {};
    for (const [k, v] of Object.entries((req.body || {}) as Record<string, unknown>)) {
      rawParams[k] = String(v ?? '');
    }

    if (secret) {
      const fullUrl = resolveRequestUrl(req);
      if (!verifyTwilioSignature(secret, fullUrl, rawParams, signatureHeader)) {
        res.status(403).json({ error: 'Invalid X-Twilio-Signature' });
        return;
      }
    }

    const sid = rawParams.MessageSid || rawParams.SmsSid || '';
    const messageId = rawParams.message_id || '';
    const mappedStatus = mapTwilioStatus(rawParams.MessageStatus || rawParams.SmsStatus || rawParams.status);
    const errorMessage = rawParams.ErrorMessage || rawParams.ErrorCode || undefined;

    const updated = commsStore.updateMessageStatus(
      { twilio_sid: sid || undefined, message_id: messageId || undefined },
      mappedStatus,
      errorMessage
    );

    if (updated) {
      broadcastSse({
        type: 'message:status',
        message_id: updated.id,
        twilio_sid: updated.twilio_sid,
        status: updated.status,
        error_message: updated.error_message,
      });
    }

    recordWebhookLog({
      direction: 'INBOUND',
      source: 'TWILIO_STATUS',
      endpoint: '/api/webhooks/twilio/status',
      status_code: 200,
      signature_valid: true,
      summary: `Callback estado Twilio ${sid || messageId} → ${mappedStatus}`,
      payload_preview: JSON.stringify({ MessageSid: sid, MessageStatus: mappedStatus }),
    });

    res.status(200).json({ ok: true, updated_message_id: updated?.id ?? null, status: mappedStatus });
  });

  // --- 8. General Orchestration Webhook (Inbound clash engine triggers) ---
  app.post('/api/webhooks/general', async (req, res) => {
    const secret = String(process.env.GENERAL_WEBHOOK_SECRET || '').trim();
    const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});

    if (secret) {
      const sigHeader = req.headers['x-signature-256'] as string | undefined;
      const directSecret = req.headers['x-webhook-secret'] as string | undefined;
      const hmacOk = verifyWebhookHmacSha256(secret, rawBody, sigHeader);
      const directOk = verifyConstantTimeSecret(secret, directSecret);
      if (!hmacOk && !directOk) {
        recordWebhookLog({
          direction: 'INBOUND',
          source: 'GENERAL_INBOUND',
          endpoint: '/api/webhooks/general',
          status_code: 401,
          signature_valid: false,
          summary: 'Secret/Firma inválida en Webhook General',
          payload_preview: rawBody.slice(0, 180),
        });
        res.status(401).json({ error: 'Unauthorized webhook signature' });
        return;
      }
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const event = String(body.event || 'clash.detected');
    const clashId = String(body.clash_id || `CLASH-WH-${Date.now().toString().slice(-4)}`);
    const specialties = Array.isArray(body.specialties)
      ? (body.specialties.map(String) as CommsSpecialty[])
      : (['EST', 'HVAC'] as CommsSpecialty[]);

    const db = commsStore.getState();
    const matchingContacts = db.contacts.filter(
      (c) => specialties.includes(c.specialty) || c.extra_specialties.some((s) => specialties.includes(s))
    );

    const group: ProblemGroup = commsStore.upsertProblemGroup({
      id: String(body.problem_group_id || `PG-${clashId}`),
      tenant_id: String(body.tenant_id || 'TEN-CONSTRUCTORA-ANDES'),
      clash_id: clashId,
      title: String(body.title || `Choque automático detectado entre revisiones (${specialties.join(' vs ')})`),
      scenario_id: 'shaft_s2',
      element_id: String(body.element_id || 'SHAFT_S2'),
      plan_code: String(body.plan_code || 'FED-P2-REV'),
      revision_from: String(body.revision_from || 'Rev-A'),
      revision_to: String(body.revision_to || 'Rev-B'),
      specialties,
      contact_ids: matchingContacts.map((c) => c.id),
      severity: (String(body.severity || 'CRITICO') as ProblemGroup['severity']),
      status: 'ABIERTO',
      bep_clause: String(body.bep_clause || 'BEP §4.2.3 — Control de interferencias entre revisiones'),
      savings_usd: Number(body.savings_usd || 42000),
      snapshot_url:
        body.snapshot_url && isSafeMediaOrWebhookUrl(String(body.snapshot_url), true)
          ? String(body.snapshot_url)
          : '/snapshots/clash-shaft-s2.svg',
      snapshot_label: String(body.snapshot_label || `${clashId} (${String(body.revision_from || 'Rev-A')} → ${String(body.revision_to || 'Rev-B')})`),
      created_at: nowStamp(),
    });
    broadcastSse({ type: 'group:upserted', group });

    const autoNotify = body.auto_notify !== false;
    const dispatchedIds: string[] = [];

    if (autoNotify && matchingContacts.length > 0) {
      for (const c of matchingContacts) {
        const text = `Trigger automático (${event}) · ${group.clash_id} en ${group.plan_code} (${group.revision_from} → ${group.revision_to}): ${group.title}. Cláusula: ${group.bep_clause}.`;
        const tw = await dispatchTwilioWhatsApp({
          toPhone: c.normalized_phone,
          body: text,
          mediaUrl: group.snapshot_url,
        });
        const msg: CommsMessage = {
          id: `MSG-WH-${Date.now().toString().slice(-5)}-${c.id.slice(-2)}`,
          tenant_id: group.tenant_id,
          contact_id: c.id,
          problem_group_id: group.id,
          direction: 'OUTBOUND',
          kind: 'CLASH_ALERT',
          body: text,
          media_url: group.snapshot_url,
          media_type: 'PLAN_SNAPSHOT',
          media_caption: group.snapshot_label,
          twilio_sid: tw.twilio_sid,
          status: tw.status,
          actor_name: 'Webhook Motor Choques',
          timestamp: nowStamp(),
        };
        const { message, contact: updatedContact } = commsStore.appendMessage(msg, false);
        dispatchedIds.push(message.id);
        if (updatedContact) {
          broadcastSse({ type: 'message:created', message, contact: updatedContact });
        }
      }
    }

    recordWebhookLog({
      direction: 'INBOUND',
      source: 'GENERAL_INBOUND',
      endpoint: '/api/webhooks/general',
      status_code: 200,
      signature_valid: true,
      summary: `Trigger ${event} (${group.clash_id}) → ${dispatchedIds.length} alertas despachadas`,
      payload_preview: rawBody.slice(0, 200),
    });

    res.status(200).json({
      ok: true,
      group,
      dispatched_messages: dispatchedIds.length,
    });
  });

  // --- Static / Vite Frontend Mounting ---
  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback for SPA HTML in case middleware passes through
    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const htmlPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(htmlPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (e) {
        next(e);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SMART] Express + Comms Server escuchando en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[SMART] Error iniciando server.ts:', err);
  process.exit(1);
});
