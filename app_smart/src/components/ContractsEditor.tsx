import { useState } from 'react';
import { Code2, FileCheck2, Plus, Save, SlidersHorizontal } from 'lucide-react';
import { getSpecialtyPalette } from '../engine/colors';
import type { InterfaceContract, SpecialtyCode } from '../types/smartcota';

interface ContractsEditorProps {
  contracts: InterfaceContract[];
  violatedContractIds: string[];
  canWrite: boolean;
  onCreateContract: (contract: InterfaceContract) => Promise<void>;
  onUpdateContract: (contractId: string, patch: Partial<InterfaceContract>) => Promise<void>;
}

const ALL_SPECS: SpecialtyCode[] = ['ARQ', 'EST', 'SAN', 'HVAC', 'PCI', 'REG', 'COSTO'];

export function ContractsEditor({
  contracts,
  violatedContractIds,
  canWrite,
  onCreateContract,
  onUpdateContract,
}: ContractsEditorProps) {
  const [selectedId, setSelectedId] = useState<string>(contracts[0]?.id ?? '');
  const [editorMode, setEditorMode] = useState<'VISUAL' | 'JSON'>('VISUAL');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const active = contracts.find((c) => c.id === selectedId) ?? contracts[0];

  const [draftTitle, setDraftTitle] = useState(active?.title ?? '');
  const [draftRule, setDraftRule] = useState(active?.rule_expression ?? '');
  const [draftNorm, setDraftNorm] = useState(active?.norm_reference ?? '');
  const [draftNotes, setDraftNotes] = useState(active?.notes ?? '');
  const [draftOwner, setDraftOwner] = useState<SpecialtyCode>(active?.owner_specialty ?? 'ARQ');
  const [draftId, setDraftId] = useState('');
  const [jsonText, setJsonText] = useState(active ? JSON.stringify(active, null, 2) : '{}');

  const syncForm = (c: InterfaceContract) => {
    setSelectedId(c.id);
    setCreating(false);
    setDraftTitle(c.title);
    setDraftRule(c.rule_expression);
    setDraftNorm(c.norm_reference);
    setDraftNotes(c.notes);
    setDraftOwner(c.owner_specialty);
    setJsonText(JSON.stringify(c, null, 2));
    setFeedback(null);
  };

  const startCreate = () => {
    setCreating(true);
    setDraftId(`CTR_NUEVO_${contracts.length + 1}`);
    setDraftTitle('Nuevo Contrato de Interfaz P2');
    setDraftRule('holgura_min_cm >= 10');
    setDraftNorm('OGUC / NCh vigente');
    setDraftNotes('Restricción coordinada entre especialidades.');
    setDraftOwner('ARQ');
    setEditorMode('VISUAL');
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (creating) {
        if (!draftId.trim() || !draftTitle.trim() || !draftRule.trim()) {
          setFeedback('Complete ID, título y regla del contrato.');
          return;
        }
        const newContract: InterfaceContract = {
          id: draftId.trim().toUpperCase(),
          title: draftTitle.trim(),
          owner_specialty: draftOwner,
          bound_specialties: [draftOwner, 'REG'],
          element_ids: ['SHAFT_S2'],
          level: 'Piso 2',
          parameter: 'parametro_interfaz',
          rule_expression: draftRule.trim(),
          unit: 'm',
          norm_reference: draftNorm.trim() || 'OGUC',
          status: 'ACTIVE',
          notes: draftNotes.trim(),
        };
        await onCreateContract(newContract);
        syncForm(newContract);
        setFeedback(`Contrato ${newContract.id} creado correctamente.`);
      } else if (active) {
        if (editorMode === 'JSON') {
          const parsed = JSON.parse(jsonText) as Partial<InterfaceContract>;
          await onUpdateContract(active.id, parsed);
          setFeedback(`Contrato ${active.id} actualizado desde JSON.`);
        } else {
          await onUpdateContract(active.id, {
            title: draftTitle.trim(),
            owner_specialty: draftOwner,
            rule_expression: draftRule.trim(),
            norm_reference: draftNorm.trim(),
            notes: draftNotes.trim(),
          });
          setFeedback(`Contrato ${active.id} guardado.`);
        }
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error guardando contrato');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded overflow-hidden">
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-slate-700" />
          <h3 className="text-xs font-semibold text-slate-900">
            Contratos de Interfaz (RF-03)
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex border border-slate-300 rounded overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setEditorMode('VISUAL')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium ${
                editorMode === 'VISUAL' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Visual</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (active) setJsonText(JSON.stringify(active, null, 2));
                setEditorMode('JSON');
                setCreating(false);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium ${
                editorMode === 'JSON' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Code2 className="w-3 h-3" />
              <span>JSON</span>
            </button>
          </div>
          <button
            type="button"
            disabled={!canWrite}
            onClick={startCreate}
            title={!canWrite ? 'Requiere permiso contract:write' : 'Crear nuevo contrato'}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded"
          >
            <Plus className="w-3 h-3" />
            <span>Nuevo</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        {/* Contract List */}
        <div className="md:col-span-5 divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
          {contracts.map((c) => {
            const violated = violatedContractIds.includes(c.id);
            const selected = !creating && active?.id === c.id;
            const pal = getSpecialtyPalette(c.owner_specialty);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => syncForm(c)}
                className={`w-full text-left px-3.5 py-3 transition-colors ${
                  selected ? 'bg-sky-50/80' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900">{c.id}</span>
                  <span
                    className={`font-mono text-[10px] font-semibold ${
                      violated ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {violated ? 'EN CONFLICTO' : 'VIGENTE'}
                  </span>
                </div>
                <div className="text-xs font-medium text-slate-800 mt-0.5">{c.title}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
                  <span style={{ color: pal.hex }} className="font-semibold">
                    {c.owner_specialty}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{c.rule_expression}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Editor Area */}
        <form onSubmit={handleSave} className="md:col-span-7 p-4 space-y-3">
          {editorMode === 'JSON' && !creating ? (
            <div className="space-y-2">
              <label htmlFor="contract-json-editor" className="block text-xs font-medium text-slate-700">
                Definición JSON ({active?.id})
              </label>
              <textarea
                id="contract-json-editor"
                rows={12}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                disabled={!canWrite}
                className="w-full p-2.5 text-xs font-mono border border-slate-300 rounded bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ctr-id" className="block text-[11px] font-medium text-slate-600 mb-1">
                    ID Contrato
                  </label>
                  <input
                    id="ctr-id"
                    type="text"
                    value={creating ? draftId : active?.id ?? ''}
                    disabled={!creating}
                    onChange={(e) => setDraftId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="ctr-owner" className="block text-[11px] font-medium text-slate-600 mb-1">
                    Especialidad Titular
                  </label>
                  <select
                    id="ctr-owner"
                    value={draftOwner}
                    disabled={!canWrite}
                    onChange={(e) => setDraftOwner(e.target.value as SpecialtyCode)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                  >
                    {ALL_SPECS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ctr-title" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Título del Contrato
                </label>
                <input
                  id="ctr-title"
                  type="text"
                  disabled={!canWrite}
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                />
              </div>

              <div>
                <label htmlFor="ctr-rule" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Expresión / Regla Verificable
                </label>
                <input
                  id="ctr-rule"
                  type="text"
                  disabled={!canWrite}
                  value={draftRule}
                  onChange={(e) => setDraftRule(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-slate-50"
                />
              </div>

              <div>
                <label htmlFor="ctr-norm" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Referencia Normativa (OGUC / NCh / RIDAA)
                </label>
                <input
                  id="ctr-norm"
                  type="text"
                  disabled={!canWrite}
                  value={draftNorm}
                  onChange={(e) => setDraftNorm(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                />
              </div>

              <div>
                <label htmlFor="ctr-notes" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Notas de Coordinación
                </label>
                <textarea
                  id="ctr-notes"
                  rows={2}
                  disabled={!canWrite}
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                />
              </div>
            </div>
          )}

          {feedback && (
            <p className="text-xs text-sky-800 bg-sky-50 border border-sky-200 rounded px-2.5 py-1.5">
              {feedback}
            </p>
          )}

          <div className="flex items-center justify-between pt-1">
            {!canWrite ? (
              <span className="text-[11px] text-amber-700">
                Solo lectura (requiere permiso RBAC contract:write)
              </span>
            ) : (
              <span className="text-[11px] text-slate-500">
                Sincronizado con motor determinista RF-05
              </span>
            )}
            <button
              type="submit"
              disabled={!canWrite || saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Guardando...' : creating ? 'Crear Contrato' : 'Guardar Cambios'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
