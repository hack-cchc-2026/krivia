import { useEffect, useState } from 'react';
import {
  BellRing,
  Building2,
  ClipboardList,
  Container,
  FolderKanban,
  Mail,
  MessageSquare,
  PlayCircle,
  Plus,
  Send,
  Users,
  Webhook,
} from 'lucide-react';
import { smartcotaService } from '../services/smartcotaService';
import type {
  AdminProject,
  AdminTenant,
  AdminUser,
  DispatchedNotification,
  ProjectState,
  RbacRole,
  SpecialtyCode,
} from '../types/smartcota';
import { AdminAgentsTab } from './AdminAgentsTab';
import { ItBimStandardTab } from './ItBimStandardTab';
import { WebhooksAdminPanel } from './WebhooksAdminPanel';

type AdminTab = 'agents' | 'itbim' | 'tenants' | 'users' | 'projects' | 'alerts' | 'webhooks';

interface AdminPanelProps {
  activeTenantId: string;
  initialTab?: AdminTab;
  onActivateInRoom: (projectId: string, workstreamId?: string) => Promise<void>;
  onAgentsMutated?: () => Promise<void>;
}

const ALL_SPECS: SpecialtyCode[] = ['ARQ', 'EST', 'SAN', 'HVAC', 'PCI', 'REG', 'COSTO'];
const ALL_ROLES: RbacRole[] = [
  'SUPER_ADMIN',
  'TENANT_ADMIN',
  'PROJECT_DIRECTOR',
  'SPECIALIST_LEAD',
  'REGULATORY_AUDITOR',
  'FIELD_ENGINEER',
  'VIEWER',
];

export function AdminPanel({
  activeTenantId,
  initialTab = 'agents',
  onActivateInRoom,
  onAgentsMutated,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [tenants, setTenants] = useState<AdminTenant[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [notifications, setNotifications] = useState<DispatchedNotification[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Tenant form
  const [tName, setTName] = useState('');
  const [tType, setTType] = useState<AdminTenant['type']>('Constructora');
  const [tRut, setTRut] = useState('');
  const [tSpecs, setTSpecs] = useState<SpecialtyCode[]>(['ARQ', 'EST', 'SAN', 'REG']);

  // User form
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uWhatsapp, setUWhatsapp] = useState('+56 9 ');
  const [uPassword, setUPassword] = useState('smart2026');
  const [uTenantId, setUTenantId] = useState(activeTenantId);
  const [uRole, setURole] = useState<RbacRole>('SPECIALIST_LEAD');

  // N:M Membership binder
  const [bindUserId, setBindUserId] = useState('');
  const [bindTenantId, setBindTenantId] = useState(activeTenantId);
  const [bindRole, setBindRole] = useState<RbacRole>('PROJECT_DIRECTOR');

  // Project & Workstream forms
  const [pName, setPName] = useState('');
  const [pCode, setPCode] = useState('');
  const [pTenantId, setPTenantId] = useState(activeTenantId);
  const [pTemplate, setPTemplate] = useState<ProjectState['scenario_id']>('shaft_s2');

  const [wsProjectId, setWsProjectId] = useState('');
  const [wsName, setWsName] = useState('');
  const [wsSpecs, setWsSpecs] = useState<SpecialtyCode[]>(['ARQ', 'EST', 'SAN', 'REG']);

  // Assignment form
  const [asgProjectId, setAsgProjectId] = useState('');
  const [asgWsId, setAsgWsId] = useState('');
  const [asgUserId, setAsgUserId] = useState('');
  const [asgSpec, setAsgSpec] = useState<SpecialtyCode>('EST');
  const [asgEmail, setAsgEmail] = useState(true);
  const [asgWhatsapp, setAsgWhatsapp] = useState(true);

  // Test Notification form
  const [nChannel, setNChannel] = useState<'EMAIL' | 'WHATSAPP'>('WHATSAPP');
  const [nRecipient, setNRecipient] = useState('Camila Rojas');
  const [nContact, setNContact] = useState('+56 9 7731 9045');
  const [nSpec, setNSpec] = useState<SpecialtyCode | 'DIRECCION'>('ARQ');
  const [nMsg, setNMsg] = useState('Prueba de alerta SMART: PR pendiente de firma en Sala de Coordinación.');

  const refreshAll = async () => {
    const [t, u, p, n] = await Promise.all([
      smartcotaService.active.listTenants(),
      smartcotaService.active.listUsers(),
      smartcotaService.active.listAdminProjects(),
      smartcotaService.active.listNotifications(),
    ]);
    setTenants(t);
    setUsers(u);
    setProjects(p);
    setNotifications(n);
    if (!uTenantId && t[0]) setUTenantId(t[0].id);
    if (!pTenantId && t[0]) setPTenantId(t[0].id);
    if (!bindUserId && u[0]) setBindUserId(u[0].id);
    if (!asgUserId && u[0]) setAsgUserId(u[0].id);
    if (!wsProjectId && p[0]) setWsProjectId(p[0].id);
    if (!asgProjectId && p[0]) {
      setAsgProjectId(p[0].id);
      if (p[0].workstreams[0]) setAsgWsId(p[0].workstreams[0].id);
    }
  };

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenantId]);

  const toggleSpec = (list: SpecialtyCode[], setList: (v: SpecialtyCode[]) => void, code: SpecialtyCode) => {
    setList(list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim() || !tRut.trim()) return;
    await smartcotaService.active.createTenant({
      name: tName.trim(),
      type: tType,
      rut: tRut.trim(),
      specialties: tSpecs.length ? tSpecs : ['ARQ'],
    });
    setTName('');
    setTRut('');
    setNotice(`Empresa "${tName.trim()}" registrada en PostgreSQL.`);
    await refreshAll();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uName.trim() || !uEmail.trim()) return;
    await smartcotaService.active.createUser({
      full_name: uName.trim(),
      email: uEmail.trim(),
      whatsapp: uWhatsapp.trim(),
      password: uPassword,
      tenant_id: uTenantId || tenants[0]?.id || activeTenantId,
      role: uRole,
    });
    setUName('');
    setUEmail('');
    setNotice(`Usuario "${uName.trim()}" creado con rol ${uRole}.`);
    await refreshAll();
  };

  const handleBindMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bindUserId || !bindTenantId) return;
    await smartcotaService.active.addUserMembership(bindUserId, bindTenantId, bindRole);
    setNotice('Membresía N:M actualizada correctamente.');
    await refreshAll();
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim() || !pCode.trim()) return;
    await smartcotaService.active.createAdminProject({
      tenant_id: pTenantId || activeTenantId,
      name: pName.trim(),
      code: pCode.trim(),
      template: pTemplate,
    });
    setPName('');
    setPCode('');
    setNotice(`Proyecto "${pName.trim()}" creado desde plantilla ${pTemplate}.`);
    await refreshAll();
  };

  const handleCreateWorkstream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsProjectId || !wsName.trim()) return;
    await smartcotaService.active.createWorkstream(wsProjectId, {
      name: wsName.trim(),
      allowed_specialties: wsSpecs.length ? wsSpecs : ['ARQ', 'EST'],
    });
    setWsName('');
    setNotice(`Arista "${wsName.trim()}" añadida al proyecto.`);
    await refreshAll();
  };

  const handleAssignUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asgProjectId || !asgWsId || !asgUserId) return;
    const u = users.find((x) => x.id === asgUserId);
    await smartcotaService.active.assignUserToWorkstream(asgProjectId, asgWsId, {
      user_id: asgUserId,
      user_name: u?.full_name ?? asgUserId,
      specialty: asgSpec,
      notify_email: asgEmail,
      notify_whatsapp: asgWhatsapp,
    });
    setNotice(`Asignación guardada para ${u?.full_name ?? asgUserId} (${asgSpec}).`);
    await refreshAll();
  };

  const handleSendTestAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nRecipient.trim() || !nContact.trim() || !nMsg.trim()) return;
    await smartcotaService.active.sendTestNotification({
      channel: nChannel,
      recipient_name: nRecipient.trim(),
      recipient_contact: nContact.trim(),
      specialty: nSpec,
      message: nMsg.trim(),
    });
    setNotice(`Alerta de prueba [${nChannel}] despachada a ${nRecipient.trim()}.`);
    await refreshAll();
  };

  const selectedProjectForAsg = projects.find((p) => p.id === asgProjectId);

  return (
    <div className="space-y-4">
      {/* Sub-Header & Tabs */}
      <div className="bg-white border border-slate-200 rounded p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Malla de Agentes y Gobierno</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Orquestación de contenedores Docker + MCP, estándar de iteraciones IT-BIM y control RBAC Multi-Tenant.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded">
          {(
            [
              { id: 'agents', label: 'Agentes Especialistas (Docker + MCP)', icon: Container },
              { id: 'itbim', label: 'Estándar IT-BIM', icon: ClipboardList },
              { id: 'tenants', label: 'Empresas y Especialidades', icon: Building2 },
              { id: 'users', label: 'Usuarios y Perfiles N:M', icon: Users },
              { id: 'projects', label: 'Proyectos y Equipos', icon: FolderKanban },
              { id: 'alerts', label: 'Bitácora y Alertas', icon: BellRing },
              { id: 'webhooks', label: 'Webhooks (Twilio & SSE)', icon: Webhook },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 font-semibold hover:underline"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* TAB WEBHOOKS (/admin) */}
      {tab === 'webhooks' && <WebhooksAdminPanel />}

      {/* TAB 1: TENANTS */}
      {tab === 'tenants' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleCreateTenant}
            className="lg:col-span-4 bg-white border border-slate-200 rounded p-4 space-y-3"
          >
            <h2 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
              Alta de Empresa (Tenant)
            </h2>
            <div>
              <label htmlFor="t-name" className="block text-[11px] font-medium text-slate-600 mb-1">
                Razón Social
              </label>
              <input
                id="t-name"
                type="text"
                required
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="Ej. Constructora Pacífico SpA"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="t-type" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Tipo Empresa
                </label>
                <select
                  id="t-type"
                  value={tType}
                  onChange={(e) => setTType(e.target.value as AdminTenant['type'])}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  {['Constructora', 'Inmobiliaria', 'Ingeniería', 'Subcontratista', 'Inspección'].map((ty) => (
                    <option key={ty} value={ty}>
                      {ty}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="t-rut" className="block text-[11px] font-medium text-slate-600 mb-1">
                  RUT Chile
                </label>
                <input
                  id="t-rut"
                  type="text"
                  required
                  value={tRut}
                  onChange={(e) => setTRut(e.target.value)}
                  placeholder="76.900.120-4"
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-medium text-slate-600 mb-1.5">
                Catálogo de Especialidades Habilitadas
              </span>
              <div className="flex flex-wrap gap-2">
                {ALL_SPECS.map((sp) => (
                  <label
                    key={sp}
                    className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={tSpecs.includes(sp)}
                      onChange={() => toggleSpec(tSpecs, setTSpecs, sp)}
                      className="accent-slate-900"
                    />
                    <span>{sp}</span>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Crear Empresa</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900">Empresas Registradas ({tenants.length})</h2>
              <span className="font-mono text-[11px] text-slate-500">PostgreSQL Tenants</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] text-slate-600">
                    <th className="py-2.5 px-4">Empresa / ID</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">RUT</th>
                    <th className="py-2.5 px-3">Especialidades</th>
                    <th className="py-2.5 px-4 text-right">Alta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tenants.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">{t.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">{t.id}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{t.type}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 tabular-nums">{t.rut}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                        {t.specialties.join(' · ')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                        {t.created_at}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USERS & N:M MEMBERSHIPS */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-4">
            <form
              onSubmit={handleCreateUser}
              className="bg-white border border-slate-200 rounded p-4 space-y-3"
            >
              <h2 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
                Nuevo Usuario
              </h2>
              <input
                type="text"
                required
                aria-label="Nombre completo"
                placeholder="Nombre completo"
                value={uName}
                onChange={(e) => setUName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
              <input
                type="email"
                required
                aria-label="Correo electrónico"
                placeholder="correo@empresa.cl"
                value={uEmail}
                onChange={(e) => setUEmail(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  aria-label="WhatsApp"
                  placeholder="+56 9 ..."
                  value={uWhatsapp}
                  onChange={(e) => setUWhatsapp(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
                <input
                  type="password"
                  aria-label="Contraseña"
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Empresa inicial"
                  value={uTenantId}
                  onChange={(e) => setUTenantId(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Rol RBAC"
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as RbacRole)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded"
              >
                Registrar Usuario
              </button>
            </form>

            <form
              onSubmit={handleBindMembership}
              className="bg-white border border-slate-200 rounded p-4 space-y-3"
            >
              <h2 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
                Vincular Membresía Multi-Empresa (N:M)
              </h2>
              <select
                aria-label="Seleccionar usuario para vincular"
                value={bindUserId}
                onChange={(e) => setBindUserId(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.email})
                  </option>
                ))}
              </select>
              <select
                aria-label="Seleccionar empresa destino"
                value={bindTenantId}
                onChange={(e) => setBindTenantId(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Seleccionar rol en empresa destino"
                value={bindRole}
                onChange={(e) => setBindRole(e.target.value as RbacRole)}
                className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full px-3 py-2 text-xs font-semibold text-sky-900 bg-sky-50 border border-sky-300 hover:bg-sky-100 rounded"
              >
                Asignar Membresía RBAC
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
              <h2 className="text-xs font-bold text-slate-900">Directorio de Usuarios y Roles ({users.length})</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {users.map((u) => (
                <div key={u.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{u.full_name}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {u.email} · WhatsApp {u.whatsapp}
                    </div>
                  </div>
                  <div className="space-y-1 text-right">
                    {u.memberships.map((m) => (
                      <div key={`${u.id}-${m.tenant_id}`} className="font-mono text-[11px]">
                        <span className="text-slate-600">{m.tenant_name}</span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="font-semibold text-sky-700">{m.role}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PROJECTS, WORKSTREAMS & ACTIVATE IN ROOM */}
      {tab === 'projects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-4">
            <form
              onSubmit={handleCreateProject}
              className="bg-white border border-slate-200 rounded p-4 space-y-3"
            >
              <h2 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
                Nuevo Proyecto desde Plantilla
              </h2>
              <input
                type="text"
                required
                aria-label="Nombre del proyecto"
                placeholder="Ej. Torre Costanera Poniente"
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  aria-label="Código del proyecto"
                  placeholder="TCP-02"
                  value={pCode}
                  onChange={(e) => setPCode(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
                <select
                  aria-label="Plantilla de escenario"
                  value={pTemplate}
                  onChange={(e) => setPTemplate(e.target.value as ProjectState['scenario_id'])}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                >
                  <option value="shaft_s2">Plantilla shaft_s2</option>
                  <option value="cielo_p2">Plantilla cielo_p2</option>
                  <option value="sobrecarga_v14">Plantilla sobrecarga_v14</option>
                </select>
              </div>
              <select
                aria-label="Empresa titular del proyecto"
                value={pTenantId}
                onChange={(e) => setPTenantId(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded"
              >
                Crear Proyecto
              </button>
            </form>

            <form
              onSubmit={handleCreateWorkstream}
              className="bg-white border border-slate-200 rounded p-4 space-y-3"
            >
              <h2 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
                Crear Arista (Workstream)
              </h2>
              <select
                aria-label="Proyecto para arista"
                value={wsProjectId}
                onChange={(e) => setWsProjectId(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                aria-label="Nombre de la arista"
                placeholder="Ej. Arista Subterráneo y PCI"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
              <div className="flex flex-wrap gap-2">
                {ALL_SPECS.map((sp) => (
                  <label key={sp} className="inline-flex items-center gap-1 text-[11px] font-mono">
                    <input
                      type="checkbox"
                      checked={wsSpecs.includes(sp)}
                      onChange={() => toggleSpec(wsSpecs, setWsSpecs, sp)}
                      className="accent-slate-900"
                    />
                    <span>{sp}</span>
                  </label>
                ))}
              </div>
              <button
                type="submit"
                className="w-full px-3 py-1.5 text-xs font-semibold text-slate-900 border border-slate-300 hover:bg-slate-50 rounded"
              >
                Añadir Arista
              </button>
            </form>

            <form
              onSubmit={handleAssignUser}
              className="bg-white border border-slate-200 rounded p-4 space-y-2.5"
            >
              <h2 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
                Asignar Persona y Canales a Arista
              </h2>
              <select
                aria-label="Proyecto asignación"
                value={asgProjectId}
                onChange={(e) => {
                  const id = e.target.value;
                  setAsgProjectId(id);
                  const found = projects.find((p) => p.id === id);
                  setAsgWsId(found?.workstreams[0]?.id ?? '');
                }}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Arista asignación"
                value={asgWsId}
                onChange={(e) => setAsgWsId(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
              >
                {(selectedProjectForAsg?.workstreams ?? []).map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Persona asignada"
                  value={asgUserId}
                  onChange={(e) => setAsgUserId(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Especialidad asignada"
                  value={asgSpec}
                  onChange={(e) => setAsgSpec(e.target.value as SpecialtyCode)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                >
                  {ALL_SPECS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={asgEmail}
                    onChange={(e) => setAsgEmail(e.target.checked)}
                    className="accent-slate-900"
                  />
                  <span>Email</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={asgWhatsapp}
                    onChange={(e) => setAsgWhatsapp(e.target.checked)}
                    className="accent-slate-900"
                  />
                  <span>WhatsApp</span>
                </label>
              </div>
              <button
                type="submit"
                className="w-full px-3 py-1.5 text-xs font-semibold text-sky-900 bg-sky-50 border border-sky-300 hover:bg-sky-100 rounded"
              >
                Guardar Asignación
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {projects.map((p) => (
              <div key={p.id} className="bg-white border border-slate-200 rounded overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{p.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {p.id} · Plantilla {p.template} · Tenant {p.tenant_id} · {p.revision}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onActivateInRoom(p.id, p.workstreams[0]?.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded whitespace-nowrap"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    <span>Activar en Sala + Neo4j</span>
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {p.workstreams.map((ws) => (
                    <div key={ws.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-xs font-semibold text-slate-900">{ws.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          Especialidades: {ws.allowed_specialties.join(' · ')}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {ws.assignments.length === 0
                            ? 'Sin especialistas asignados aún.'
                            : ws.assignments
                                .map(
                                  (a) =>
                                    `${a.user_name} (${a.specialty}: ${[
                                      a.notify_email ? 'Email' : '',
                                      a.notify_whatsapp ? 'WhatsApp' : '',
                                    ]
                                      .filter(Boolean)
                                      .join('+')})`
                                )
                                .join(' · ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onActivateInRoom(p.id, ws.id)}
                        className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        Activar esta Arista
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: ALERTS LOG & TEST DISPATCH */}
      {tab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleSendTestAlert}
            className="lg:col-span-4 bg-white border border-slate-200 rounded p-4 space-y-3"
          >
            <h2 className="text-xs font-bold text-slate-900 pb-2 border-b border-slate-100">
              Enviar Prueba de Alerta
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {(['EMAIL', 'WHATSAPP'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => {
                    setNChannel(ch);
                    setNContact(ch === 'EMAIL' ? 'crojas@andessur.cl' : '+56 9 7731 9045');
                  }}
                  className={`py-2 text-xs font-mono font-semibold rounded border ${
                    nChannel === ch
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              aria-label="Destinatario"
              value={nRecipient}
              onChange={(e) => setNRecipient(e.target.value)}
              placeholder="Nombre destinatario"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
            />
            <input
              type="text"
              required
              aria-label="Correo o teléfono destino"
              value={nContact}
              onChange={(e) => setNContact(e.target.value)}
              placeholder="correo o +56 9..."
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
            />
            <select
              aria-label="Especialidad alerta"
              value={nSpec}
              onChange={(e) => setNSpec(e.target.value as SpecialtyCode | 'DIRECCION')}
              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
            >
              <option value="DIRECCION">DIRECCION</option>
              {ALL_SPECS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <textarea
              rows={3}
              required
              aria-label="Mensaje de prueba"
              value={nMsg}
              onChange={(e) => setNMsg(e.target.value)}
              className="w-full p-2 text-xs border border-slate-300 rounded"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Despachar Prueba</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900">
                Bitácora Auditable de Notificaciones ({notifications.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] text-slate-600">
                    <th className="py-2.5 px-4">Canal</th>
                    <th className="py-2.5 px-3">Destinatario</th>
                    <th className="py-2.5 px-3">Mensaje</th>
                    <th className="py-2.5 px-3">Estado</th>
                    <th className="py-2.5 px-4 text-right">Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {notifications.map((n) => (
                    <tr key={n.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          {n.channel === 'EMAIL' ? (
                            <Mail className="w-3.5 h-3.5 text-sky-600" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                          {n.channel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{n.recipient_name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {n.recipient_contact} · {n.specialty}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 max-w-md">{n.message}</td>
                      <td className="py-2.5 px-3 font-mono text-emerald-700 font-semibold">
                        {n.status}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        {n.timestamp}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: DISTRIBUTED AGENTS (DOCKER + MCP) */}
      {tab === 'agents' && (
        <AdminAgentsTab onNotify={setNotice} onAgentsMutated={onAgentsMutated} />
      )}

      {/* TAB: IT-BIM ITERATION STANDARD */}
      {tab === 'itbim' && <ItBimStandardTab />}
    </div>
  );
}
