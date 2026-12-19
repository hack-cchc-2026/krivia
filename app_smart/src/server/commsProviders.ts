import { isSafeMediaOrWebhookUrl, normalizePhoneNumber } from '../engine/commsLogic.ts';
import type { CommsRuntimeStatus, TwilioMessageStatus } from '../types/comms.ts';
import { computeWebhookHmacSha256 } from './webhookSecurity.ts';

function envStr(key: string): string {
  return String(process.env[key] ?? '').trim();
}

function maskPhone(raw: string): string {
  if (!raw) return 'No configurado (pendiente .env)';
  const clean = raw.replace(/^whatsapp:/i, '');
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 5)}•••${clean.slice(-4)}`;
}

export function getCommsRuntimeStatus(): CommsRuntimeStatus {
  const sid = envStr('TWILIO_ACCOUNT_SID');
  const token = envStr('TWILIO_AUTH_TOKEN');
  const from = envStr('TWILIO_WHATSAPP_FROM');
  const c2cUrl = envStr('CLICK_TO_CALL_API_URL');
  const outUrl = envStr('OUTBOUND_WEBHOOK_URL');
  const genSecret = envStr('GENERAL_WEBHOOK_SECRET');

  return {
    twilio_configured: Boolean(sid && token && from),
    twilio_from_masked: maskPhone(from),
    click_to_call_configured: Boolean(c2cUrl && isSafeMediaOrWebhookUrl(c2cUrl, false)),
    outbound_webhook_configured: Boolean(outUrl && isSafeMediaOrWebhookUrl(outUrl, false)),
    general_webhook_secret_configured: Boolean(genSecret),
    default_caller_phone: normalizePhoneNumber(envStr('DEFAULT_CALLER_PHONE')) || '+56991002026',
  };
}

export interface TwilioSendParams {
  toPhone: string;
  body: string;
  mediaUrl?: string;
  contentSid?: string;
  contentVariables?: Record<string, string>;
}

export interface TwilioSendResult {
  mode: 'TWILIO_LIVE' | 'SANDBOX_PENDING_ENV';
  twilio_sid: string;
  status: TwilioMessageStatus;
  error_message?: string;
}

export async function dispatchTwilioWhatsApp(params: TwilioSendParams): Promise<TwilioSendResult> {
  const sid = envStr('TWILIO_ACCOUNT_SID');
  const token = envStr('TWILIO_AUTH_TOKEN');
  const fromRaw = envStr('TWILIO_WHATSAPP_FROM');
  const toNormalized = normalizePhoneNumber(params.toPhone);

  if (!sid || !token || !fromRaw) {
    return {
      mode: 'SANDBOX_PENDING_ENV',
      twilio_sid: `SM_SANDBOX_${Date.now().toString(36).toUpperCase()}`,
      status: 'DELIVERED',
    };
  }

  const fromWhatsapp = fromRaw.startsWith('whatsapp:')
    ? fromRaw
    : `whatsapp:${normalizePhoneNumber(fromRaw)}`;
  const toWhatsapp = `whatsapp:${toNormalized}`;

  const form = new URLSearchParams();
  form.set('From', fromWhatsapp);
  form.set('To', toWhatsapp);

  const appUrl = envStr('APP_URL');
  if (appUrl && isSafeMediaOrWebhookUrl(appUrl, false)) {
    form.set('StatusCallback', `${appUrl.replace(/\/$/, '')}/api/webhooks/twilio/status`);
  }

  if (params.contentSid && params.contentSid.startsWith('HX') && !params.contentSid.startsWith('HXsmart_') && !params.contentSid.startsWith('HXcustom_')) {
    form.set('ContentSid', params.contentSid);
    if (params.contentVariables && Object.keys(params.contentVariables).length > 0) {
      form.set('ContentVariables', JSON.stringify(params.contentVariables));
    }
  } else {
    form.set('Body', params.body);
  }

  if (params.mediaUrl) {
    let resolvedMedia = params.mediaUrl;
    if (resolvedMedia.startsWith('/') && appUrl && isSafeMediaOrWebhookUrl(appUrl, false)) {
      resolvedMedia = `${appUrl.replace(/\/$/, '')}${resolvedMedia}`;
    }
    if (isSafeMediaOrWebhookUrl(resolvedMedia, false)) {
      form.set('MediaUrl', resolvedMedia);
    }
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
  const basicAuth = Buffer.from(`${sid}:${token}`).toString('base64');

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        mode: 'TWILIO_LIVE',
        twilio_sid: String(data.sid ?? `SM_ERR_${Date.now()}`),
        status: 'FAILED',
        error_message: String(data.message ?? `Twilio HTTP ${res.status}`),
      };
    }
    return {
      mode: 'TWILIO_LIVE',
      twilio_sid: String(data.sid ?? `SM_LIVE_${Date.now()}`),
      status: 'SENT',
    };
  } catch (err) {
    return {
      mode: 'TWILIO_LIVE',
      twilio_sid: `SM_ERR_${Date.now()}`,
      status: 'FAILED',
      error_message: err instanceof Error ? err.message : 'Error de red enviando a Twilio',
    };
  }
}

export interface ClickToCallParams {
  telefono_1: string;
  telefono_2: string;
  caller_label: string;
  callee_label: string;
  clash_id?: string;
  tenant_id: string;
}

export interface ClickToCallResult {
  mode: 'LIVE_API' | 'SANDBOX_PENDING_ENV';
  status: 'INITIATED' | 'SIMULATED' | 'FAILED';
  provider_call_id?: string;
  error_message?: string;
}

export async function dispatchClickToCall(params: ClickToCallParams): Promise<ClickToCallResult> {
  const apiUrl = envStr('CLICK_TO_CALL_API_URL');
  const apiKey = envStr('CLICK_TO_CALL_API_KEY');
  const authHeader = envStr('CLICK_TO_CALL_AUTH_HEADER') || 'Authorization';

  if (!apiUrl || !isSafeMediaOrWebhookUrl(apiUrl, false)) {
    return {
      mode: 'SANDBOX_PENDING_ENV',
      status: 'SIMULATED',
      provider_call_id: `C2C_SIM_${Date.now().toString(36).toUpperCase()}`,
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers[authHeader] =
      authHeader.toLowerCase() === 'authorization' && !/^bearer\s|^basic\s/i.test(apiKey)
        ? `Bearer ${apiKey}`
        : apiKey;
  }

  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        telefono_1: normalizePhoneNumber(params.telefono_1),
        telefono_2: normalizePhoneNumber(params.telefono_2),
        caller_label: params.caller_label,
        callee_label: params.callee_label,
        clash_id: params.clash_id,
        tenant_id: params.tenant_id,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        mode: 'LIVE_API',
        status: 'FAILED',
        error_message: String(data.message ?? data.error ?? `Click-to-Call HTTP ${res.status}`),
      };
    }
    return {
      mode: 'LIVE_API',
      status: 'INITIATED',
      provider_call_id: String(data.call_id ?? data.id ?? `C2C_LIVE_${Date.now()}`),
    };
  } catch (err) {
    return {
      mode: 'LIVE_API',
      status: 'FAILED',
      error_message: err instanceof Error ? err.message : 'Error conectando con API Click-to-Call',
    };
  }
}

export interface OutboundWebhookResult {
  dispatched: boolean;
  status_code: number;
  summary: string;
}

export async function dispatchOutboundWebhook(
  eventType: string,
  payload: Record<string, unknown>
): Promise<OutboundWebhookResult> {
  const url = envStr('OUTBOUND_WEBHOOK_URL');
  const secret = envStr('GENERAL_WEBHOOK_SECRET');

  if (!url || !isSafeMediaOrWebhookUrl(url, false)) {
    return {
      dispatched: false,
      status_code: 204,
      summary: `Evento ${eventType} registrado localmente (OUTBOUND_WEBHOOK_URL pendiente en .env)`,
    };
  }

  const bodyStr = JSON.stringify({
    event: eventType,
    timestamp: new Date().toISOString(),
    data: payload,
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Smart-Event': eventType,
  };
  if (secret) {
    headers['X-Smart-Signature'] = `sha256=${computeWebhookHmacSha256(secret, bodyStr)}`;
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: bodyStr,
    });
    return {
      dispatched: res.ok,
      status_code: res.status,
      summary: `Outbound webhook ${eventType} → HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      dispatched: false,
      status_code: 502,
      summary: `Error outbound webhook ${eventType}: ${err instanceof Error ? err.message : 'red'}`,
    };
  }
}
