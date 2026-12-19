import { useState } from 'react';
import { KeyRound, Lock, X } from 'lucide-react';
import { DEMO_ACCOUNTS } from '../engine/demoAuth';
import type { OperationMode } from '../types/smartcota';

interface LoginModalProps {
  open: boolean;
  mode: OperationMode;
  onClose: () => void;
  onSubmit: (email: string, password: string) => Promise<void>;
}

export function LoginModal({ open, mode, onClose, onSubmit }: LoginModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Ingrese correo electrónico y contraseña.');
      return;
    }
    setLoading(true);
    try {
      await onSubmit(email.trim(), password);
      setEmail('');
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credenciales inválidas.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cambiar cuenta JWT"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded shadow-xl overflow-hidden">
        <div className="px-5 py-4 bg-[#0F172A] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold">Cambiar Cuenta · Perfiles RBAC</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de inicio de sesión"
            className="p-1 rounded text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {mode === 'EMULATED' && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600">
                Rellenar perfil demo RBAC:
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.password);
                      setError(null);
                    }}
                    className="px-2.5 py-1.5 text-left border border-slate-200 rounded bg-slate-50 hover:bg-sky-50 hover:border-sky-300 transition-colors"
                  >
                    <div className="font-mono text-[10px] font-semibold text-sky-700">
                      {acc.role}
                    </div>
                    <div className="text-[11px] text-slate-700 truncate">{acc.email}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="modal-login-email" className="block text-xs font-medium text-slate-700">
              Correo electrónico
            </label>
            <input
              id="modal-login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@smart.cl"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="modal-login-password" className="block text-xs font-medium text-slate-700">
              Contraseña
            </label>
            <input
              id="modal-login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {error && (
            <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded cursor-not-allowed"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Microsoft Entra ID (SSO) — Próximamente</span>
          </button>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-60"
            >
              {loading ? 'Validando...' : 'Cambiar Sesión'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
