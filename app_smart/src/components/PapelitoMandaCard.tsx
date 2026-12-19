import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Download, FileSignature, Scale } from 'lucide-react';
import type { BepContractVerdict } from '../types/smartcota';

interface PapelitoMandaCardProps {
  verdict: BepContractVerdict;
  highlighted?: boolean;
}

export function PapelitoMandaCard({ verdict, highlighted = false }: PapelitoMandaCardProps) {
  const [showDraft, setShowDraft] = useState(false);
  const [copied, setCopied] = useState(false);

  const isAdditionalRisk = verdict.scope_status === 'RIESGO_ADICIONAL';

  const handleCopyDraft = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(verdict.rfi_draft_markdown).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownloadDraft = () => {
    const blob = new Blob([verdict.rfi_draft_markdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${verdict.rfi_subject.replace(/[^A-Za-z0-9_-]+/g, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label="Motor Papelito Manda — Dictamen contractual BEP y EIR"
      data-testid="papelito-manda-card"
      className={`bg-white border rounded overflow-hidden transition-colors ${
        highlighted ? 'border-sky-500 ring-2 ring-sky-200' : 'border-slate-200'
      }`}
    >
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <Scale className="w-3.5 h-3.5 text-violet-700 shrink-0" />
          <span>Papelito Manda · BEP / ISO 19650</span>
        </div>
        <span
          className={`font-mono text-[10.5px] font-bold ${
            isAdditionalRisk ? 'text-red-700' : 'text-emerald-700'
          }`}
        >
          {isAdditionalRisk ? 'RIESGO ADICIONAL' : 'EN ALCANCE'}
        </span>
      </div>

      <div className="p-3.5 space-y-2.5 text-xs">
        <div className="space-y-1">
          <div className="text-[10.5px] font-medium text-slate-500">Cláusula contractual aplicable</div>
          <div className="font-semibold text-slate-900 leading-snug">{verdict.bep_clause}</div>
          <div className="font-mono text-[10.5px] text-slate-500">{verdict.eir_reference}</div>
        </div>

        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] text-slate-500 shrink-0">Responsable:</span>
            <span className="text-[11.5px] font-semibold text-slate-800 text-right">
              {verdict.responsible_party}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">Exposición Change Order:</span>
            <span
              className={`font-mono text-xs font-bold tabular-nums ${
                verdict.change_order_risk_usd > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {verdict.change_order_risk_usd > 0
                ? `US$ ${verdict.change_order_risk_usd.toLocaleString('en-US')}`
                : 'US$ 0 (Mitigado)'}
            </span>
          </div>
        </div>

        <div
          className={`p-2.5 rounded border text-[11px] leading-relaxed flex items-start gap-2 ${
            isAdditionalRisk
              ? 'bg-red-50/60 border-red-200 text-red-900'
              : 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
          }`}
        >
          {isAdditionalRisk ? (
            <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
          )}
          <span>{verdict.rationale}</span>
        </div>

        {/* Action Row: Inspect / Download formal RFI notification draft */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowDraft((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-sky-700 hover:text-sky-800"
          >
            <FileSignature className="w-3.5 h-3.5" />
            <span>{showDraft ? 'Ocultar borrador RFI' : 'Ver borrador RFI contractual'}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyDraft}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 rounded text-slate-700 hover:bg-slate-50"
            >
              <Copy className="w-3 h-3" />
              <span>{copied ? 'Copiado' : 'Copiar'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadDraft}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 rounded text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3 h-3" />
              <span>.md</span>
            </button>
          </div>
        </div>

        {showDraft && (
          <pre className="p-2.5 bg-slate-950 text-slate-200 rounded text-[10.5px] font-mono whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto">
            {verdict.rfi_draft_markdown}
          </pre>
        )}
      </div>
    </section>
  );
}
