import { useEffect, useState } from 'react';
import { PhoneCall, Radio, Webhook } from 'lucide-react';
import { commsApi } from '../services/commsApi';
import type { CallLog, CommsRuntimeStatus, WebhookLog } from '../types/comms';

export function WebhooksAdminPanel() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<CommsRuntimeStatus | null>(null);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>([]);
  const [callLogs, setCallLogs] = useState<CallLog[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [simFromPhone, setSimFromPhone] = useState('+56944556677');
  const [simBody, setSimBody] = useState(
    'Hola equipo, soy inspector en obra Piso 2. Necesito confirmar si el ducto HVAC ya bajó de altura.'
  );

  useEffect(() => {
    let active = true;
    commsApi
      .bootstrap()
      .then((data) => {
        if (!active) return;
        setStatus(data.status);
        setWebhookLogs(data.webhook_logs);
        setCallLogs(data.call_logs);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = commsApi.subscribeStream((ev) => {
      if (ev.type === 'webhook:logged') {
        setWebhookLogs((prev) =>
          prev.some((l) => l.id === ev.log.id) ? prev : [ev.log, ...prev].slice(0, 80)
        );
      } else if (ev.type === 'call:created') {
        setCallLogs((prev) =>
          prev.some((l) => l.id === ev.call_log.id) ? prev : [ev.call_log, ...prev]
        );
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleSimulateTwilioInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simFromPhone.trim() || !simBody.trim()) return;
    setBusy(true);
    try {
      const res = await commsApi.simulateInboundTwilio({
        From: `whatsapp:${simFromPhone.trim()}`,
        Body: simBody.trim(),
        ProfileName: 'Terreno Obra P2',
      });
      setNotice(
        `Webhook Twilio Inbound recibido en vivo → enrutado a bandeja ${res.routed_specialty}.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateGeneralClashWebhook = async () => {
    setBusy(true);
    try {
      const res = await commsApi.triggerGeneralWebhook({
        event: 'revision.clash_detected',
        clash_id: `CLASH-REV-${Date.now().toString().slice(-3)}`,
        title: 'Interferencia detectada en Rev-C: Ducto HVAC vs. Viga V14 (Eje B-2)',
        plan_code: 'EST-HVAC-P2-REV-C',
        revision_from: 'Rev-B',
        revision_to: 'Rev-C',
        specialties: ['EST', 'HVAC'],
        bep_clause: 'BEP §4.3.1 — Control automático entre revisiones',
        auto_notify: true,
      });
      setNotice(
        `Webhook General procesado: creado ${res.group.clash_id} y enviadas ${res.dispatched_messages} alertas WhatsApp.`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="webhook-console" className="space-y-4">
      {notice && (
        <div
          data-testid="admin-webhook-notice"
          className="px-4 py-2.5 text-xs bg-emerald-50 border border-emerald-200 text-emerald-950 rounded flex items-center justify-between gap-2"
        >
          <span className="font-medium">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-800 font-semibold hover:underline shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Integration Status Summary */}
      <div className="bg-white border border-slate-200 rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Webhook className="w-4 h-4 text-[#1B5EF2]" />
            <h2 className="text-sm font-bold text-[#0E162B]">
              Webhooks Twilio WhatsApp, Click-to-Call y Orquestador General
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Consola exclusiva de administración (/admin) para auditar callbacks entrantes/salientes y probar triggers en vivo vía SSE.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-700 shrink-0">
          {status?.twilio_configured
            ? `Twilio LIVE (${status.twilio_from_masked})`
            : 'Twilio Sandbox · .env pendiente'}{' '}
          ·{' '}
          {status?.click_to_call_configured ? 'Click-to-Call LIVE' : 'Click-to-Call Sandbox'}
        </div>
      </div>

      {/* Endpoints + Live Simulator + Real-time Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded p-4 space-y-3.5">
          <div className="font-bold text-[#0E162B] flex items-center gap-1.5">
            <Radio className="w-4 h-4 text-[#08B6CE]" />
            <span>Endpoints Activos &amp; Simulador en Vivo</span>
          </div>

          <div className="p-3 bg-[#0E162B] text-slate-200 rounded font-mono text-[11px] space-y-1.5 border border-[#1E2C4D]">
            <div>POST /api/webhooks/twilio/inbound (X-Twilio-Signature)</div>
            <div>POST /api/webhooks/twilio/status (Delivery callbacks)</div>
            <div>POST /api/webhooks/general (Trigger choques / Outbound)</div>
            <div>GET /api/comms/stream (Server-Sent Events)</div>
          </div>

          <form onSubmit={handleSimulateTwilioInbound} className="space-y-2.5 pt-1">
            <div className="font-semibold text-slate-700">
              Probar recepción Twilio Inbound (enruta a especialidad o Sin clasificar):
            </div>
            <div className="space-y-2">
              <input
                type="tel"
                value={simFromPhone}
                onChange={(e) => setSimFromPhone(e.target.value)}
                placeholder="+569..."
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded"
              />
              <textarea
                rows={2}
                value={simBody}
                onChange={(e) => setSimBody(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                data-testid="simulate-twilio-inbound-btn"
                className="px-3.5 py-2 font-semibold bg-[#1B5EF2] hover:bg-[#154BD1] disabled:opacity-50 text-white rounded transition-colors"
              >
                Simular Entrante WhatsApp
              </button>
              <button
                type="button"
                disabled={busy}
                data-testid="simulate-general-webhook-btn"
                onClick={handleSimulateGeneralClashWebhook}
                className="px-3.5 py-2 font-semibold bg-[#08B6CE] hover:bg-[#069FB5] disabled:opacity-50 text-[#0E162B] rounded transition-colors"
              >
                Disparar Trigger Choque (Webhook General)
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {/* Webhook Audit Log */}
          <div className="bg-white border border-slate-200 rounded p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">
                Registro de Webhooks en Tiempo Real ({webhookLogs.length})
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {loading ? 'Cargando...' : 'SSE conectado'}
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded">
              {webhookLogs.length === 0 ? (
                <div className="p-4 text-center text-slate-500">
                  Sin eventos de webhooks registrados todavía.
                </div>
              ) : (
                webhookLogs.map((log) => (
                  <div key={log.id} className="px-3 py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-mono text-[11px] font-bold text-slate-800">
                        [{log.direction}] {log.source} · HTTP {log.status_code} · {log.endpoint}
                      </div>
                      <div className="text-[11.5px] text-slate-700">{log.summary}</div>
                      {log.payload_preview && (
                        <div className="font-mono text-[10px] text-slate-400 truncate">
                          {log.payload_preview}
                        </div>
                      )}
                    </div>
                    <span className="font-mono text-[10.5px] text-slate-400 shrink-0 tabular-nums">
                      {log.timestamp.slice(11)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Click-to-Call Bridge Audit Log */}
          <div className="bg-white border border-slate-200 rounded p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 font-bold text-[#0E162B]">
              <PhoneCall className="w-3.5 h-3.5 text-[#1B5EF2]" />
              <span>Bitácora de Llamadas Puente Click-to-Call ({callLogs.length})</span>
            </div>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded">
              {callLogs.length === 0 ? (
                <div className="p-4 text-center text-slate-500">
                  Sin llamadas Click-to-Call registradas todavía.
                </div>
              ) : (
                callLogs.map((call) => (
                  <div key={call.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 truncate">
                        {call.caller_label} ↔ {call.callee_label}
                      </div>
                      <div className="font-mono text-[10.5px] text-slate-500">
                        {call.phone_from} → {call.phone_to} · {call.status}
                      </div>
                    </div>
                    <span className="font-mono text-[10.5px] text-slate-400 shrink-0 tabular-nums">
                      {call.timestamp}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
