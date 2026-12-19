import { useState } from 'react';
import { CheckCircle2, FileText, Plus, Trash2, X } from 'lucide-react';
import { extractTemplateVariables } from '../engine/commsLogic';
import { commsApi } from '../services/commsApi';
import type { CommsSpecialty, WhatsappTemplate } from '../types/comms';

interface TemplateManagerModalProps {
  open: boolean;
  onClose: () => void;
  templates: WhatsappTemplate[];
  onTemplatesUpdated: (next: WhatsappTemplate[]) => void;
}

const SPEC_OPTIONS: Array<CommsSpecialty | 'ALL'> = [
  'ALL',
  'EST',
  'HVAC',
  'SAN',
  'ARQ',
  'ELEC',
  'PCI',
];

export function TemplateManagerModal({
  open,
  onClose,
  templates,
  onTemplatesUpdated,
}: TemplateManagerModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [contentSid, setContentSid] = useState('');
  const [category, setCategory] = useState<'UTILITY' | 'ALERT' | 'UPDATE'>('ALERT');
  const [specialty, setSpecialty] = useState<CommsSpecialty | 'ALL'>('ALL');
  const [body, setBody] = useState(
    'Alerta {{especialidad}} para {{nombre}} en {{plano}} ({{revision}}): {{detalle_choque}}.'
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  const detectedVars = extractTemplateVariables(body);

  const startEdit = (tpl: WhatsappTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setContentSid(tpl.content_sid);
    setCategory(tpl.category);
    setSpecialty(tpl.specialty);
    setBody(tpl.body);
    setNotice(null);
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setContentSid('');
    setCategory('ALERT');
    setSpecialty('ALL');
    setBody('Alerta {{especialidad}} para {{nombre}} en {{plano}} ({{revision}}): {{detalle_choque}}.');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !body.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      if (editingId) {
        const res = await commsApi.updateTemplate(editingId, {
          name: name.trim(),
          content_sid: contentSid.trim(),
          category,
          specialty,
          body: body.trim(),
        });
        onTemplatesUpdated(res.templates);
        setNotice(`Plantilla "${res.template.name}" actualizada.`);
      } else {
        const res = await commsApi.createTemplate({
          name: name.trim(),
          content_sid: contentSid.trim() || undefined,
          category,
          specialty,
          body: body.trim(),
        });
        onTemplatesUpdated(res.templates);
        setNotice(`Plantilla "${res.template.name}" creada y lista para Twilio.`);
      }
      resetForm();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await commsApi.deleteTemplate(id);
    onTemplatesUpdated(res.templates);
    setNotice('Plantilla eliminada.');
    if (editingId === id) resetForm();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Gestor de Plantillas WhatsApp Twilio"
      data-testid="template-manager-modal"
    >
      <div className="bg-white border border-slate-200 rounded w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 bg-[#0F172A] text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-bold leading-tight">
                Gestor de Plantillas HSM (Twilio Content API)
              </h2>
              <p className="text-[11px] text-slate-400">
                Administra Content SIDs y variables dinámicas ({'{{nombre}}'}, {'{{especialidad}}'}, {'{{plano}}'}, {'{{revision}}'}, {'{{detalle_choque}}'})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar gestor de plantillas"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          {/* Form */}
          <form onSubmit={handleSave} className="lg:col-span-5 space-y-3 bg-slate-50 border border-slate-200 rounded p-3.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="font-bold text-slate-900">
                {editingId ? 'Editar Plantilla' : 'Nueva Plantilla HSM'}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] text-sky-700 hover:underline"
                >
                  Crear nueva
                </button>
              )}
            </div>

            <div>
              <label htmlFor="tpl-name" className="block font-semibold text-slate-700 mb-1">
                Nombre template
              </label>
              <input
                id="tpl-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="smart_alerta_elec_v1"
                className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded bg-white"
              />
            </div>

            <div>
              <label htmlFor="tpl-sid" className="block font-semibold text-slate-700 mb-1">
                Twilio Content SID (HX...)
              </label>
              <input
                id="tpl-sid"
                type="text"
                value={contentSid}
                onChange={(e) => setContentSid(e.target.value)}
                placeholder="HXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="tpl-cat" className="block font-semibold text-slate-700 mb-1">
                  Categoría
                </label>
                <select
                  id="tpl-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as 'UTILITY' | 'ALERT' | 'UPDATE')}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="ALERT">ALERT (Choque)</option>
                  <option value="UPDATE">UPDATE (Nueva Versión)</option>
                  <option value="UTILITY">UTILITY</option>
                </select>
              </div>
              <div>
                <label htmlFor="tpl-spec" className="block font-semibold text-slate-700 mb-1">
                  Especialidad
                </label>
                <select
                  id="tpl-spec"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value as CommsSpecialty | 'ALL')}
                  className="w-full px-2 py-1.5 font-mono border border-slate-300 rounded bg-white"
                >
                  {SPEC_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="tpl-body" className="block font-semibold text-slate-700 mb-1">
                Cuerpo del mensaje
              </label>
              <textarea
                id="tpl-body"
                rows={4}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white leading-relaxed"
              />
              <div className="mt-1 font-mono text-[10px] text-slate-500">
                Variables detectadas: {detectedVars.length > 0 ? detectedVars.map((v) => `{{${v}}}`).join(' ') : 'ninguna'}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 font-bold bg-slate-900 hover:bg-slate-800 text-white rounded"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{editingId ? 'Guardar Cambios' : 'Registrar Plantilla'}</span>
            </button>
          </form>

          {/* List */}
          <div className="lg:col-span-7 space-y-2.5">
            {notice && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {templates.map((tpl) => (
              <article
                key={tpl.id}
                className="bg-white border border-slate-200 rounded p-3 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-slate-900">{tpl.name}</div>
                    <div className="font-mono text-[10.5px] text-slate-500">
                      {tpl.content_sid} · {tpl.category} · {tpl.specialty}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(tpl)}
                      className="px-2 py-1 text-[11px] font-semibold text-sky-700 border border-sky-200 hover:bg-sky-50 rounded"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(tpl.id)}
                      aria-label={`Eliminar plantilla ${tpl.name}`}
                      className="p-1 text-slate-400 hover:text-red-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-[11.5px] text-slate-700 leading-relaxed">{tpl.body}</p>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
