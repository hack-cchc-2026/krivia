import { useEffect, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, PhoneCall, Users, X } from 'lucide-react';
import { commsApi } from '../services/commsApi';
import type { CommsContact, ProblemGroup } from '../types/comms';

interface ClickToCallModalProps {
  open: boolean;
  onClose: () => void;
  defaultCallerPhone: string;
  coordinatorName: string;
  targetContact: CommsContact | null;
  contacts: CommsContact[];
  activeGroup?: ProblemGroup | null;
  clickToCallConfigured: boolean;
  onCallLogged?: (summary: string) => void;
}

export function ClickToCallModal({
  open,
  onClose,
  defaultCallerPhone,
  coordinatorName,
  targetContact,
  contacts,
  activeGroup,
  clickToCallConfigured,
  onCallLogged,
}: ClickToCallModalProps) {
  const [phone1, setPhone1] = useState(defaultCallerPhone);
  const [callerLabel, setCallerLabel] = useState(coordinatorName);
  const [phone2, setPhone2] = useState(targetContact?.normalized_phone || '');
  const [calleeLabel, setCalleeLabel] = useState(targetContact?.name || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPhone1(defaultCallerPhone);
    setCallerLabel(coordinatorName);
    setPhone2(targetContact?.normalized_phone || targetContact?.phone || '');
    setCalleeLabel(
      targetContact ? `${targetContact.name} (${targetContact.specialty})` : ''
    );
    setError(null);
    setSuccessMsg(null);
    // Only reset modal form when opened or switching target contact, not on live SSE message updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, targetContact?.id]);

  if (!open) return null;

  const peerSpecialists = activeGroup
    ? contacts.filter(
        (c) =>
          activeGroup.contact_ids.includes(c.id) &&
          (!targetContact || c.id !== targetContact.id)
      )
    : contacts.filter((c) => c.classified && (!targetContact || c.id !== targetContact.id)).slice(0, 3);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await commsApi.triggerClickToCall({
        contact_id: targetContact?.id,
        problem_group_id: activeGroup?.id,
        clash_id: activeGroup?.clash_id,
        telefono_1: phone1,
        telefono_2: phone2,
        caller_label: callerLabel || 'Coordinador BIM',
        callee_label: calleeLabel || phone2,
        initiated_by: coordinatorName,
      });
      const msg =
        res.delivery_mode === 'LIVE_API'
          ? `Llamada puente conectada vía API (${res.call_log.provider_call_id}).`
          : `Llamada puente registrada en historial (${res.call_log.id} · modo sandbox hasta configurar CLICK_TO_CALL_API_URL).`;
      setSuccessMsg(msg);
      onCallLogged?.(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error ejecutando Click-to-Call.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Llamada puente Click-to-Call"
      data-testid="click-to-call-modal"
    >
      <div className="bg-white border border-slate-200 rounded-md w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 bg-[#0E162B] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-[#08B6CE]" />
            <div>
              <h2 className="text-sm font-bold leading-tight">Llamada Puente (Click-to-Call)</h2>
              <p className="text-[11px] text-slate-300">
                Conecta dos números directamente y registra trazabilidad en el chat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal Click-to-Call"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-[#1B2B4F]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5 text-xs">
          {!clickToCallConfigured && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900">
              API externa <code>CLICK_TO_CALL_API_URL</code> pendiente en <code>.env</code>: la llamada se registrará en modo prueba segura.
            </div>
          )}

          {activeGroup && (
            <div className="p-2.5 bg-[#EEF4FF] border border-[#BFD4FF] rounded">
              <div className="font-mono text-[10.5px] font-bold text-[#1B5EF2]">
                CHOQUE VINCULADO · {activeGroup.clash_id} ({activeGroup.revision_from} → {activeGroup.revision_to})
              </div>
              <div className="text-xs font-semibold text-[#0E162B] mt-0.5">{activeGroup.title}</div>
            </div>
          )}

          {/* Quick preset: bridge Specialist A <-> Specialist B */}
          {peerSpecialists.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                <span>Atajo para puente directo (Teléfono 1):</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPhone1(defaultCallerPhone);
                    setCallerLabel(coordinatorName);
                  }}
                  className="px-2 py-1 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-800"
                >
                  Yo ({coordinatorName.split(' ')[0]})
                </button>
                {peerSpecialists.map((peer) => (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => {
                      setPhone1(peer.normalized_phone);
                      setCallerLabel(`${peer.name} (${peer.specialty})`);
                    }}
                    className="px-2 py-1 text-[11px] font-medium border border-[#BFD4FF] bg-[#EEF4FF] hover:bg-[#DCE9FF] rounded text-[#0E162B]"
                  >
                    {peer.name.split(' ')[0]} ({peer.specialty})
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1">
              <label htmlFor="c2c-phone-1" className="block font-semibold text-slate-700">
                Teléfono 1 (Origen / Coordinador o Especialista A)
              </label>
              <input
                id="c2c-phone-1"
                data-testid="c2c-phone-1"
                type="tel"
                required
                value={phone1}
                onChange={(e) => setPhone1(e.target.value)}
                placeholder="+569..."
                className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#1B5EF2]"
              />
              <input
                type="text"
                aria-label="Etiqueta teléfono 1"
                value={callerLabel}
                onChange={(e) => setCallerLabel(e.target.value)}
                placeholder="Nombre / Rol origen"
                className="w-full px-3 py-1.5 text-[11px] border border-slate-200 rounded bg-slate-50 text-slate-700"
              />
            </div>

            <div className="flex items-center justify-center text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px]">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#08B6CE]" />
                <span>PUENTE DE VOZ</span>
              </span>
            </div>

            <div className="space-y-1">
              <label htmlFor="c2c-phone-2" className="block font-semibold text-slate-700">
                Teléfono 2 (Destino / Especialista B)
              </label>
              <input
                id="c2c-phone-2"
                data-testid="c2c-phone-2"
                type="tel"
                required
                value={phone2}
                onChange={(e) => setPhone2(e.target.value)}
                placeholder="+569..."
                className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#1B5EF2]"
              />
              <input
                type="text"
                aria-label="Etiqueta teléfono 2"
                value={calleeLabel}
                onChange={(e) => setCalleeLabel(e.target.value)}
                placeholder="Nombre / Especialidad destino"
                className="w-full px-3 py-1.5 text-[11px] border border-slate-200 rounded bg-slate-50 text-slate-700"
              />
            </div>
          </div>

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded text-xs">
              {error}
            </div>
          )}

          {successMsg && (
            <div
              data-testid="c2c-success"
              className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded text-xs flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded"
            >
              Cerrar
            </button>
            <button
              type="submit"
              data-testid="c2c-submit-btn"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#1B5EF2] hover:bg-[#154BD1] disabled:opacity-50 text-white rounded transition-colors"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>{busy ? 'Conectando...' : 'Iniciar Llamada Puente'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
