import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { DEMO_ACCOUNTS } from '../engine/demoAuth';
import type { DemoAccount } from '../engine/demoAuth';
import type { RuntimeConfig } from '../types/smartcota';

interface LoginScreenProps {
  config: RuntimeConfig;
  onLogin: (email: string, password: string) => Promise<void>;
  onOpenConnection: () => void;
}

export function LoginScreen({ config, onLogin, onOpenConnection }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handlePrefill = (account: DemoAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    setSelectedProfileId(account.id);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Ingrese su correo corporativo y contraseña para continuar.');
      return;
    }

    setSubmitting(true);
    try {
      await onLogin(trimmedEmail, password);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Credenciales inválidas. Verifique su correo y contraseña.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isLive = config.mode === 'LIVE';

  return (
    <div className="min-h-screen bg-[#0E162B] flex flex-col lg:flex-row">
      {/* Left Architectural Identity & 4-Profile RBAC Demo Directory */}
      <section className="relative lg:w-[54%] bg-[#0E162B] text-slate-100 flex flex-col justify-between p-6 sm:p-10 lg:p-12 overflow-hidden border-b lg:border-b-0 lg:border-r border-[#1E2C4D]">
        {/* Subtle Architectural CAD Grid Backdrop */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.14]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="loginCadGrid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="#08B6CE"
                strokeWidth="0.6"
              />
            </pattern>
            <pattern id="loginCadMajor" width="192" height="192" patternUnits="userSpaceOnUse">
              <rect width="192" height="192" fill="url(#loginCadGrid)" />
              <path
                d="M 192 0 L 0 0 0 192"
                fill="none"
                stroke="#1B5EF2"
                strokeWidth="1.2"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#loginCadMajor)" />
          {/* Precision CAD Axis Crosshairs */}
          <line x1="8%" y1="0" x2="8%" y2="100%" stroke="#08B6CE" strokeWidth="0.7" strokeDasharray="8 6" />
          <line x1="0" y1="86%" x2="100%" y2="86%" stroke="#08B6CE" strokeWidth="0.7" strokeDasharray="8 6" />
          <circle cx="8%" cy="86%" r="16" fill="none" stroke="#1B5EF2" strokeWidth="1.1" />
        </svg>

        {/* Top Bar inside Brand Panel */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <span className="font-mono text-xs text-slate-400">
            SMART · v0.9.0
          </span>
          <button
            type="button"
            onClick={onOpenConnection}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-mono font-medium border transition-colors whitespace-nowrap ${
              isLive
                ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70 hover:bg-emerald-900/70'
                : 'bg-amber-950/60 text-amber-300 border-amber-700/60 hover:bg-amber-900/60'
            }`}
          >
            <Radio className="w-3 h-3" />
            <span>{isLive ? 'LIVE (FastAPI)' : 'SIMULADO (Local)'}</span>
            <SlidersHorizontal className="w-3 h-3 opacity-75" />
          </button>
        </div>

        {/* Center Hero: Fade-In Animated SMART Logo + Editorial Copy */}
        <div className="relative z-10 my-8 lg:my-10 space-y-6">
          <div className="smartcota-logo-fade flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl bg-white border border-white/20 flex items-center justify-center shadow-lg shadow-[#1B5EF2]/25 overflow-hidden shrink-0">
              <img
                src="/assets/aistudio/smartlogo_bf7bb817.jpeg"
                alt="Logo SMART"
                className="w-full h-full object-cover scale-[1.32]"
              />
            </div>
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
                SMART
              </h1>
              <p className="text-xs font-mono text-[#08B6CE] mt-0.5">
                Ingeniería de Coordinación sin BIM
              </p>
            </div>
          </div>

          <p className="smartcota-copy-fade text-base sm:text-lg text-slate-300 max-w-xl leading-relaxed [text-wrap:balance]">
            Detecta interferencias 2D/Z, sobrecargas estructurales y brechas OGUC / NCh / RIDAA
            directamente sobre planos y especificaciones antes de llegar a terreno.
          </p>

          {/* 4 Demo RBAC Profiles Quick Directory */}
          <div className="smartcota-copy-fade pt-2 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-slate-200">
                Cuentas Demo Habilitadas (4 Perfiles RBAC)
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                Seleccione un perfil para rellenar
              </span>
            </div>

            <div className="border border-[#1E2C4D] rounded-lg bg-[#131E3A]/85 divide-y divide-[#1E2C4D]">
              {DEMO_ACCOUNTS.map((acc) => {
                const isSelected = selectedProfileId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-[#1B5EF2]/20' : 'hover:bg-[#1B2A4E]/60'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-mono font-semibold text-[#08B6CE]">
                          {acc.role}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-medium text-white">{acc.full_name}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-300">
                        {acc.email}{' '}
                        <span className="text-slate-500">/</span>{' '}
                        <span className="text-cyan-200">{acc.password}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {acc.scope_summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePrefill(acc)}
                      aria-label={`Rellenar credenciales de ${acc.role}`}
                      className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-[#1B5EF2] text-white border-[#1B5EF2]'
                          : 'bg-[#182647] text-slate-100 border-[#283B66] hover:bg-[#1B5EF2] hover:border-[#1B5EF2]'
                      }`}
                    >
                      {isSelected ? 'Cargado' : 'Usar perfil'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Quiet Footer */}
        <div className="relative z-10 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-800/80">
          <span>Control de acceso basado en roles (RBAC) · Aislamiento Multi-Tenant</span>
          <span className="font-mono">OGUC · NCh 430 · RIDAA</span>
        </div>
      </section>

      {/* Right Authentication Panel */}
      <main className="flex-1 bg-[#F5F8FC] flex items-center justify-center p-6 sm:p-10 lg:p-12">
        <div className="w-full max-w-[430px] bg-white border border-slate-200/90 rounded-xl p-6 sm:p-8 shadow-sm space-y-6">
          {/* Header with seamless SMART logo lockup */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="smartcota-logo-fade flex items-center gap-2 text-xs font-mono text-[#1B5EF2] font-semibold">
                <ShieldCheck className="w-4 h-4 text-[#08B6CE] shrink-0" />
                <span>Acceso Autorizado · Sesión Local</span>
              </div>
              <span className="w-12 h-12 overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src="/assets/aistudio/smartlogo_bf7bb817.jpeg"
                  alt="SMART"
                  className="w-full h-full object-cover scale-[1.24] brightness-[1.05] contrast-[1.08] mix-blend-multiply"
                />
              </span>
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[#0E162B]">
                Iniciar sesión en SMART
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed mt-1">
                Ingrese con una de las cuatro credenciales demo RBAC autorizadas para acceder a la Sala de Coordinación.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700">
                Correo corporativo
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                placeholder="admin@smart.cl"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="••••••••••••"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono border border-slate-300 rounded bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#1B5EF2] hover:bg-[#154BD1] disabled:opacity-60 rounded-lg shadow-xs transition-colors"
            >
              <span>{submitting ? 'Verificando credenciales...' : 'Ingresar con cuenta local'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Divider */}
          <div className="relative flex items-center">
            <div className="flex-1 border-t border-slate-200" />
            <span className="px-3 text-[11px] font-medium text-slate-400 whitespace-nowrap">
              o acceso corporativo federado
            </span>
            <div className="flex-1 border-t border-slate-200" />
          </div>

          {/* Microsoft Entra ID SSO Option (Visibly disabled, prepared for enterprise rollout) */}
          <div className="space-y-2">
            <button
              type="button"
              disabled
              aria-disabled="true"
              title="Inicio de sesión único con Microsoft Entra ID aún no habilitado en este entorno"
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded cursor-not-allowed opacity-80"
            >
              {/* Microsoft 4-square emblem */}
              <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true" className="shrink-0 opacity-65">
                <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
              </svg>
              <span>Continuar con Microsoft Entra ID (SSO)</span>
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              Federación Entra ID no habilitada aún · Utilice autenticación local autorizada.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
