import { useEffect, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Container,
  Cpu,
  FileText,
  Layers,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  AuthContext,
  HealthStatus,
  MainView,
  ProjectState,
  RuntimeConfig,
} from '../types/smartcota';

export type GovernanceSubTab =
  | 'agents'
  | 'itbim'
  | 'tenants'
  | 'users'
  | 'projects'
  | 'alerts'
  | 'webhooks';

interface HeaderProps {
  activeView: MainView;
  onSelectView: (view: MainView) => void;
  onSelectGovernanceTab: (tab: GovernanceSubTab) => void;
  pendingApprovalCount: number;
  pendingDeliverableCount: number;
  projectState: ProjectState;
  config: RuntimeConfig;
  health: HealthStatus | null;
  auth: AuthContext;
  onOpenConnection: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onSwitchTenant: (tenantId: string) => void;
}

const PRIMARY_NAV: Array<{
  id: MainView;
  shortLabel: string;
  drawerLabel: string;
  drawerDesc: string;
  icon: typeof CheckSquare;
}> = [
  {
    id: 'unifier',
    shortLabel: 'Auditar DXF',
    drawerLabel: 'Auditoría DXF & Merge (LIVE)',
    drawerDesc: '1–2 archivos .dxf · Agentes GraphRAG en agent.krivia.com',
    icon: Layers,
  },
  {
    id: 'approvals',
    shortLabel: 'Aprobar',
    drawerLabel: 'Bandeja de Aprobación',
    drawerDesc: 'Firmar decisiones y recibir entregas CDE en 10 s',
    icon: CheckSquare,
  },
  {
    id: 'projects',
    shortLabel: 'Plazos',
    drawerLabel: 'Proyectos y Plazos (MIDP)',
    drawerDesc: 'Cartera por empresa, vencimientos y bloqueos',
    icon: CalendarClock,
  },
  {
    id: 'comms',
    shortLabel: 'WhatsApp',
    drawerLabel: 'WhatsApp & Click-to-Call',
    drawerDesc: 'Bandejas por especialidad, llamadas puente y alertas de choque',
    icon: MessageSquare,
  },
  {
    id: 'decision',
    shortLabel: 'Mesa IA',
    drawerLabel: 'Mesa de Decisión 3D / IA',
    drawerDesc: 'Radar en vivo, visor 3D/2D y comandos MCP',
    icon: Cpu,
  },
];

export function Header({
  activeView,
  onSelectView,
  onSelectGovernanceTab,
  pendingApprovalCount,
  pendingDeliverableCount,
  projectState,
  config,
  health,
  auth,
  onOpenConnection,
  onOpenLogin,
  onLogout,
  onSwitchTenant,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isLive = config.mode === 'LIVE';
  const neo4jOk = health ? health.graph.connected : true;
  const pgOk = health ? health.postgres.connected : true;
  const totalInboxCount = pendingApprovalCount + pendingDeliverableCount;

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const navigateTo = (view: MainView) => {
    onSelectView(view);
    setMenuOpen(false);
  };

  const navigateToGovernance = (tab: GovernanceSubTab) => {
    onSelectGovernanceTab(tab);
    onSelectView('governance');
    setMenuOpen(false);
  };

  const activeTenantName =
    auth.memberships.find((m) => m.tenant_id === auth.active_tenant_id)?.tenant_name ??
    auth.active_tenant_id;

  return (
    <>
      <header className="sticky top-0 z-30 bg-[#0E162B] text-slate-100 border-b border-[#1E2C4D]">
        <div className="max-w-[1680px] mx-auto px-3 lg:px-5 h-14 flex items-center justify-between gap-2">
          {/* Zone 1: Hamburger Trigger + SMART Brand Mark */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              data-testid="hamburger-menu-btn"
              aria-label="Abrir menú de navegación"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
              className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[#243459] bg-[#14203E] text-slate-100 hover:bg-[#1B2B52] hover:border-[#1B5EF2] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#08B6CE]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => navigateTo('unifier')}
              className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#08B6CE] rounded-lg px-1 py-0.5 shrink-0"
            >
              <span className="w-9 h-9 rounded-lg bg-white overflow-hidden flex items-center justify-center shadow-xs shrink-0">
                <img
                  src="/assets/aistudio/smartlogo_bf7bb817.jpeg"
                  alt="Logo SMART"
                  className="w-full h-full object-cover scale-[1.34]"
                />
              </span>
              <span className="text-[15px] font-bold tracking-tight text-white whitespace-nowrap">
                SMART
              </span>
            </button>

            <span className="hidden 2xl:inline text-slate-700 select-none" aria-hidden="true">
              /
            </span>
            <div className="hidden 2xl:flex items-center gap-1.5 text-xs text-slate-300 min-w-0">
              <span className="truncate max-w-[190px] font-medium text-slate-200">
                {projectState.project_name}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[#08B6CE] font-semibold tabular-nums">
                {projectState.revision}
              </span>
            </div>
          </div>

          {/* Zone 2: Minimal 4-Item Desktop Operational Shortcuts */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-1 lg:gap-4"
          >
            {PRIMARY_NAV.map((item) => {
              const active = activeView === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`top-nav-${item.id}`}
                  onClick={() => navigateTo(item.id)}
                  className={`relative inline-flex items-center gap-1.5 px-2 py-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.shortLabel}</span>
                  {item.id === 'approvals' && pendingApprovalCount > 0 && (
                    <span
                      data-testid="header-pending-count"
                      className="font-mono text-[11px] font-bold text-amber-300 tabular-nums"
                    >
                      ({pendingApprovalCount})
                    </span>
                  )}
                  {active && (
                    <span className="absolute left-1.5 right-1.5 -bottom-[11px] h-[2px] bg-[#08B6CE]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Unified Multi-Tenant Selector + Compact RBAC User Control */}
          <div className="flex items-center gap-2 shrink-0 min-w-0">
            {auth.authenticated && auth.memberships.length > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 bg-[#14203E] border border-[#243459] rounded-lg px-2.5 py-1">
                <Building2 className="w-3.5 h-3.5 text-[#08B6CE] shrink-0" aria-hidden="true" />
                <select
                  data-testid="header-tenant-select"
                  aria-label="Cambiar empresa activa (X-Tenant-Id)"
                  value={auth.active_tenant_id}
                  onChange={(e) => onSwitchTenant(e.target.value)}
                  className="bg-transparent text-slate-100 text-xs font-medium max-w-[155px] truncate focus:outline-none cursor-pointer"
                >
                  {auth.memberships.map((m) => (
                    <option key={m.tenant_id} value={m.tenant_id} className="bg-slate-900 text-white">
                      {m.tenant_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {auth.authenticated ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="flex flex-col items-end px-2 py-1 rounded hover:bg-slate-800 transition-colors text-right max-w-[130px] sm:max-w-[160px]"
                  title={`${auth.email} (${auth.active_role}) — Cambiar cuenta o rol RBAC`}
                >
                  <span className="text-[11px] font-semibold text-white leading-tight truncate w-full">
                    {auth.full_name}
                  </span>
                  <span className="text-[10px] font-mono text-[#08B6CE] leading-tight truncate w-full">
                    {auth.active_role}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Cerrar sesión JWT"
                  title="Cerrar sesión"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-[#243459] text-slate-300 hover:text-white hover:bg-[#1B2B52] transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B5EF2] hover:bg-[#154BD1] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Ingresar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Contextual Active Workstream Strip (compact, non-sticky) */}
      {projectState.active_workstream && (
        <div className="bg-sky-950 text-sky-100 border-b border-sky-800/60 px-3 lg:px-5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-sky-300 font-semibold">ARISTA ACTIVA:</span>
            <span className="font-medium">{projectState.active_workstream.name}</span>
            <span className="text-sky-500" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-sky-200/90">
              {projectState.active_workstream.tenant_id}
            </span>
          </div>
          <span className="font-mono text-sky-300">
            {projectState.active_workstream.allowed_specialties.join(' · ')}
          </span>
        </div>
      )}

      {/* Slide-Over Enterprise Hamburger Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menú principal SMART"
          data-testid="hamburger-drawer"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMenuOpen(false)}
          />

          <aside className="relative z-10 w-[310px] max-w-[88vw] h-full bg-[#0E162B] text-slate-100 border-r border-[#1E2C4D] flex flex-col shadow-2xl">
            {/* Drawer Header */}
            <div className="px-4 py-3.5 border-b border-[#1E2C4D] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-white overflow-hidden flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/smartlogo_bf7bb817.jpeg"
                    alt="Logo SMART"
                    className="w-full h-full object-cover scale-[1.34]"
                  />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white tracking-tight truncate">
                    SMART
                  </div>
                  <div className="text-[11px] font-mono text-[#08B6CE] truncate">
                    {activeTenantName} · {projectState.revision}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar menú de navegación"
                onClick={() => setMenuOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-[#243459] text-slate-300 hover:text-white hover:bg-[#1B2B52] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tenant Switcher inside Drawer (crucial for Mobile 390px) */}
            {auth.authenticated && auth.memberships.length > 0 && (
              <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/70 space-y-1.5">
                <label
                  htmlFor="drawer-tenant-select"
                  className="block text-[10.5px] font-mono uppercase tracking-wider text-slate-400"
                >
                  Empresa Activa (Multi-Tenant)
                </label>
                <select
                  id="drawer-tenant-select"
                  data-testid="drawer-tenant-select"
                  value={auth.active_tenant_id}
                  onChange={(e) => {
                    onSwitchTenant(e.target.value);
                  }}
                  className="w-full bg-slate-950 text-white text-xs font-medium border border-slate-700 rounded px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-sky-400"
                >
                  {auth.memberships.map((m) => (
                    <option key={m.tenant_id} value={m.tenant_id}>
                      {m.tenant_name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Drawer Sections */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3.5">
              {/* Group 1: Operación del Proyecto */}
              <div className="space-y-0.5">
                <div className="px-2 pb-1 text-[10.5px] font-mono uppercase tracking-wider text-slate-400">
                  Operación del Proyecto
                </div>
                {PRIMARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`drawer-nav-${item.id}`}
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left transition-colors ${
                        active
                          ? 'bg-sky-600/20 text-white border border-sky-500/40'
                          : 'text-slate-300 hover:bg-slate-800/80 border border-transparent'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          active ? 'text-sky-300' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                          <span>{item.drawerLabel}</span>
                          {item.id === 'approvals' && totalInboxCount > 0 && (
                            <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                              {pendingApprovalCount} pend.
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                          {item.drawerDesc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Group 2: Gobierno y Plataforma */}
              <div className="space-y-0.5 pt-2 border-t border-slate-800">
                <div className="px-2 pb-1 text-[10.5px] font-mono uppercase tracking-wider text-slate-400">
                  Gobierno y Plataforma
                </div>

                <button
                  type="button"
                  data-testid="drawer-nav-agents"
                  onClick={() => navigateToGovernance('agents')}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left text-slate-300 hover:bg-slate-800/80 transition-colors"
                >
                  <Container className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100">
                      Agentes Especialistas (Docker + MCP)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Registrar especialidades, salud y Agent Cards
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="drawer-nav-contracts"
                  onClick={() => navigateTo('contracts')}
                  className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left transition-colors ${
                    activeView === 'contracts'
                      ? 'bg-sky-600/20 text-white border border-sky-500/40'
                      : 'text-slate-300 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <FileText className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100">
                      Contratos BEP y Memoria
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Reglas contractuales, grafo Neo4j y precedentes
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="drawer-nav-rbac"
                  onClick={() => navigateToGovernance('tenants')}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left text-slate-300 hover:bg-slate-800/80 transition-colors"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100">
                      Empresas, Usuarios RBAC y Alertas
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Multi-tenant, membresías N:M y bitácora WhatsApp/Email
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="drawer-nav-itbim"
                  onClick={() => navigateToGovernance('itbim')}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left text-slate-300 hover:bg-slate-800/80 transition-colors"
                >
                  <ClipboardList className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100">Estándar IT-BIM</div>
                    <div className="text-[11px] text-slate-400">
                      Control de iteraciones IT-01 a IT-07 y evidencias
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Drawer Footer: Connection Mode + DB Health */}
            <div className="p-3 border-t border-slate-800 bg-slate-900/90 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenConnection();
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded border border-slate-700 bg-slate-950 hover:bg-slate-800 text-xs transition-colors"
              >
                <span className="inline-flex items-center gap-2 font-mono">
                  <Radio
                    className={`w-3.5 h-3.5 ${isLive ? 'text-emerald-400' : 'text-amber-400'}`}
                  />
                  <span className="font-semibold text-slate-100">
                    Modo {isLive ? 'LIVE' : 'SIMULADO'}
                  </span>
                </span>
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
              </button>
              <div className="flex items-center justify-between px-1 text-[10.5px] font-mono text-slate-400">
                <span>Neo4j: {neo4jOk ? 'OK' : 'OFF'} · PG: {pgOk ? 'OK' : 'OFF'}</span>
                <span>{auth.active_role}</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Fixed Mobile Bottom Navigation Bar (md:hidden, thumb-friendly 64px height) */}
      <nav
        aria-label="Navegación rápida móvil"
        data-testid="mobile-bottom-bar"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[#0E162B] border-t border-[#1E2C4D] grid grid-cols-5"
      >
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              onClick={() => navigateTo(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-medium transition-colors ${
                active ? 'text-[#08B6CE] bg-[#14203E]' : 'text-slate-400 active:bg-[#1B2B52]'
              }`}
            >
              {active && <span className="absolute top-0 inset-x-3 h-[2px] bg-[#08B6CE]" />}
              <span className="relative">
                <Icon className="w-5 h-5" />
                {item.id === 'approvals' && pendingApprovalCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-sm bg-amber-500 text-slate-950 font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {pendingApprovalCount}
                  </span>
                )}
              </span>
              <span className="leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
