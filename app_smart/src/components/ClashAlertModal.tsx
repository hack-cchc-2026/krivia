import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Image as ImageIcon, Send, Users, X } from 'lucide-react';
import { renderTemplateBody } from '../engine/commsLogic';
import { commsApi } from '../services/commsApi';
import type { CommsContact, ProblemGroup, WhatsappTemplate } from '../types/comms';

interface ClashAlertModalProps {
  open: boolean;
  onClose: () => void;
  problemGroups: ProblemGroup[];
  initialGroupId?: string | null;
  contacts: CommsContact[];
  templates: WhatsappTemplate[];
  actorName: string;
  onDispatched?: (summary: string, firstContactId?: string) => void;
}

export function ClashAlertModal({
  open,
  onClose,
  problemGroups,
  initialGroupId,
  contacts,
  templates,
  actorName,
  onDispatched,
}: ClashAlertModalProps) {
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [deadline, setDeadline] = useState('Hito M3 · 15-12 18:00');
  const [attachSnapshot, setAttachSnapshot] = useState(true);
  const [customMessage, setCustomMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const hasGroups = problemGroups.length > 0;
  const hasTemplates = templates.length > 0;

  useEffect(() => {
    if (!open || !hasGroups) return;
    const defaultGroup =
      problemGroups.find((g) => g.id === initialGroupId || g.clash_id === initialGroupId) ??
      problemGroups[0];
    if (defaultGroup) {
      setSelectedGroupId(defaultGroup.id);
      setSelectedContactIds(defaultGroup.contact_ids);
      const matchingTpl =
        templates.find((t) => t.specialty === defaultGroup.specialties[0]) ?? templates[0];
      setSelectedTemplateId(matchingTpl?.id || '');
    }
    setCustomMessage('');
    setError(null);
    setResultMsg(null);
    // Only initialize when modal opens, initialGroupId changes, or initial async bootstrap completes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialGroupId, hasGroups, hasTemplates]);

  const activeGroup = useMemo(
    () => problemGroups.find((g) => g.id === selectedGroupId) ?? problemGroups[0] ?? null,
    [problemGroups, selectedGroupId]
  );

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId]
  );

  const handleGroupChange = (groupId: string) => {
    setSelectedGroupId(groupId);
    const grp = problemGroups.find((g) => g.id === groupId);
    if (grp) {
      setSelectedContactIds(grp.contact_ids);
      const matchingTpl =
        templates.find((t) => t.specialty === grp.specialties[0]) ?? templates[0];
      if (matchingTpl) setSelectedTemplateId(matchingTpl.id);
    }
  };

  const toggleContact = (id: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const previewText = useMemo(() => {
    if (!activeGroup) return '';
    const sampleContact =
      contacts.find((c) => selectedContactIds.includes(c.id)) ?? contacts[0];
    const vars = {
      nombre: sampleContact?.name || 'Especialista',
      especialidad: sampleContact?.specialty || activeGroup.specialties[0] || 'BIM',
      plano: activeGroup.plan_code,
      revision: `${activeGroup.revision_from} → ${activeGroup.revision_to}`,
      detalle_choque: activeGroup.title,
      clausula_bep: activeGroup.bep_clause,
      plazo: deadline,
    };
    const source = customMessage.trim() || activeTemplate?.body || '';
    return renderTemplateBody(source, vars);
  }, [activeGroup, activeTemplate, contacts, selectedContactIds, deadline, customMessage]);

  if (!open) return null;

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || selectedContactIds.length === 0) return;
    setBusy(true);
    setError(null);
    setResultMsg(null);
    try {
      const res = await commsApi.broadcastClashAlert({
        problem_group_id: activeGroup.id,
        contact_ids: selectedContactIds,
        template_id: selectedTemplateId || undefined,
        body: customMessage.trim() || undefined,
        attach_snapshot: attachSnapshot,
        deadline,
        actor_name: actorName,
      });
      const summary = `Alerta ${activeGroup.clash_id} despachada a ${res.dispatched_count} especialista(s) (${res.delivery_mode === 'TWILIO_LIVE' ? 'Twilio LIVE' : 'Sandbox'}).`;
      setResultMsg(summary);
      onDispatched?.(summary, selectedContactIds[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error despachando alerta de choque.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Notificar Choque a Grupo de Problema"
      data-testid="clash-alert-modal"
    >
      <div className="bg-white border border-slate-200 rounded-md w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 bg-[#0E162B] text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#08B6CE]" />
            <div>
              <h2 className="text-sm font-bold leading-tight">
                Notificar Choque entre Revisiones (WhatsApp Twilio)
              </h2>
              <p className="text-[11px] text-slate-300">
                Identifica al Grupo de Problema, adjunta comparativa de planos y despacha con 1 clic
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de alerta de choque"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-[#1B2B4F]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSendBroadcast} className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* 1. Problem Group selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="clash-group-select" className="block font-semibold text-slate-700">
                Grupo de Problema / Choque detectado
              </label>
              <select
                id="clash-group-select"
                value={selectedGroupId}
                onChange={(e) => handleGroupChange(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900 font-medium"
              >
                {problemGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.clash_id} · {g.element_id} ({g.revision_from}→{g.revision_to})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="clash-tpl-select" className="block font-semibold text-slate-700">
                Plantilla WhatsApp HSM
              </label>
              <select
                id="clash-tpl-select"
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900 font-mono text-[11px]"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.specialty})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 2. Affected Specialists (Problem Group Contacts) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#1B5EF2]" />
                <span>Destinatarios del Grupo de Problema ({selectedContactIds.length} seleccionados)</span>
              </span>
              {activeGroup && (
                <span className="font-mono text-[11px] text-slate-500">
                  Disciplinas: {activeGroup.specialties.join(' · ')}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {contacts
                .filter((c) => c.classified)
                .map((c) => {
                  const inGroup = activeGroup?.contact_ids.includes(c.id);
                  const checked = selectedContactIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-center gap-2 p-2 rounded border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#EEF4FF] border-[#BFD4FF] text-[#0E162B]'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleContact(c.id)}
                        className="accent-[#1B5EF2]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold truncate">
                          {c.name}{' '}
                          <span className="font-mono text-[10.5px] text-[#1B5EF2]">
                            ({c.specialty})
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-500 truncate">
                          {c.normalized_phone} {inGroup ? '· Involucrado en choque' : ''}
                        </div>
                      </div>
                    </label>
                  );
                })}
            </div>
          </div>

          {/* 3. Blueprint Snapshot Preview & Deadline */}
          {activeGroup && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start p-3 bg-slate-50 border border-slate-200 rounded">
              <div className="sm:col-span-5 space-y-1.5">
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachSnapshot}
                    onChange={(e) => setAttachSnapshot(e.target.checked)}
                    className="accent-slate-900"
                  />
                  <ImageIcon className="w-3.5 h-3.5 text-sky-700" />
                  <span>Adjuntar captura de choque</span>
                </label>
                {attachSnapshot && (
                  <img
                    src={activeGroup.snapshot_url}
                    alt={activeGroup.snapshot_label}
                    className="w-full rounded border border-slate-300 bg-slate-900"
                  />
                )}
              </div>

              <div className="sm:col-span-7 space-y-2">
                <div>
                  <label htmlFor="clash-deadline" className="block font-semibold text-slate-700 mb-1">
                    Plazo límite / Hito MIDP
                  </label>
                  <input
                    id="clash-deadline"
                    type="text"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="clash-custom" className="block font-semibold text-slate-700 mb-1">
                    Personalizar mensaje (opcional — soporta {'{{nombre}}'}, {'{{plano}}'}, {'{{revision}}'})
                  </label>
                  <textarea
                    id="clash-custom"
                    rows={2}
                    value={customMessage}
                    onChange={(e) => setCustomMessage(e.target.value)}
                    placeholder="Dejar vacío para usar la plantilla HSM seleccionada..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-xs"
                  />
                </div>

                <div className="p-2.5 bg-[#EEF4FF] border border-[#BFD4FF] rounded space-y-1">
                  <div className="font-mono text-[10px] font-bold text-[#1B5EF2]">
                    VISTA PREVIA WHATSAPP (VARIABLES RESUELTAS)
                  </div>
                  <p className="text-[11.5px] text-[#0E162B] leading-relaxed">{previewText}</p>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded">{error}</div>
          )}

          {resultMsg && (
            <div
              data-testid="clash-alert-success"
              className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="font-semibold">{resultMsg}</span>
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
              data-testid="clash-alert-dispatch-btn"
              disabled={busy || selectedContactIds.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#1B5EF2] hover:bg-[#154BD1] disabled:opacity-50 text-white rounded transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {busy
                  ? 'Despachando...'
                  : `Enviar Alerta a ${selectedContactIds.length} Especialista(s)`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
