import type { AuthContext, RbacRole, TenantMembership } from '../types/smartcota';

export interface DemoAccount {
  id: string;
  email: string;
  password: string;
  full_name: string;
  job_title: string;
  role: RbacRole;
  scope_summary: string;
  memberships: TenantMembership[];
}

export const ROLE_PERMISSIONS_MAP: Record<RbacRole, string[]> = {
  SUPER_ADMIN: [
    'pr:approve',
    'pr:reject',
    'contract:write',
    'specialty:docs',
    'ingest:upload',
    'tenant:manage',
    'user:manage',
    'project:manage',
  ],
  TENANT_ADMIN: [
    'pr:approve',
    'pr:reject',
    'contract:write',
    'specialty:docs',
    'ingest:upload',
    'user:manage',
    'project:manage',
  ],
  PROJECT_DIRECTOR: ['pr:approve', 'pr:reject', 'contract:write', 'specialty:docs', 'ingest:upload'],
  SPECIALIST_LEAD: ['contract:write', 'specialty:docs', 'ingest:upload'],
  REGULATORY_AUDITOR: ['pr:reject', 'specialty:docs'],
  FIELD_ENGINEER: ['ingest:upload'],
  VIEWER: [],
};

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    id: 'DEMO-SUPER-ADMIN',
    email: 'admin@smart.cl',
    password: 'smart2026',
    full_name: 'Rodrigo Tobar',
    job_title: 'Administrador Global de Plataforma',
    role: 'SUPER_ADMIN',
    scope_summary: 'Acceso total: Firma PR, Contratos, Ingesta y Administración Multi-Tenant.',
    memberships: [
      {
        tenant_id: 'TEN-CONSTRUCTORA-ANDES',
        tenant_name: 'Constructora Andes Sur S.A.',
        role: 'SUPER_ADMIN',
      },
      {
        tenant_id: 'TEN-INMOB-CORDILLERA',
        tenant_name: 'Inmobiliaria Cordillera Ltda.',
        role: 'PROJECT_DIRECTOR',
      },
    ],
  },
  {
    id: 'DEMO-PROJECT-DIRECTOR',
    email: 'director@smart.cl',
    password: 'director2026',
    full_name: 'Carolina Valdés',
    job_title: 'Directora de Proyecto',
    role: 'PROJECT_DIRECTOR',
    scope_summary: 'Aprobación/Rechazo de PR (pr:approve/reject), Contratos RF-03 e Ingesta.',
    memberships: [
      {
        tenant_id: 'TEN-CONSTRUCTORA-ANDES',
        tenant_name: 'Constructora Andes Sur S.A.',
        role: 'PROJECT_DIRECTOR',
      },
      {
        tenant_id: 'TEN-INMOB-CORDILLERA',
        tenant_name: 'Inmobiliaria Cordillera Ltda.',
        role: 'PROJECT_DIRECTOR',
      },
    ],
  },
  {
    id: 'DEMO-SPECIALIST-LEAD',
    email: 'especialista@smart.cl',
    password: 'especialista2026',
    full_name: 'Camila Rojas',
    job_title: 'Jefe de Especialidad ARQ / Coordinación',
    role: 'SPECIALIST_LEAD',
    scope_summary: 'Contratos RF-03, carga EETT e Ingesta RDI (sin firma de aprobación PR).',
    memberships: [
      {
        tenant_id: 'TEN-CONSTRUCTORA-ANDES',
        tenant_name: 'Constructora Andes Sur S.A.',
        role: 'SPECIALIST_LEAD',
      },
    ],
  },
  {
    id: 'DEMO-VIEWER',
    email: 'visor@smart.cl',
    password: 'visor2026',
    full_name: 'Sofía Paredes',
    job_title: 'Auditora / Consulta de Obra',
    role: 'VIEWER',
    scope_summary: 'Solo lectura de planos 2D/Z, grafo Neo4j, PRs y memoria (sin escritura ni firma).',
    memberships: [
      {
        tenant_id: 'TEN-INMOB-CORDILLERA',
        tenant_name: 'Inmobiliaria Cordillera Ltda.',
        role: 'VIEWER',
      },
    ],
  },
];

export function buildAuthContextFromAccount(account: DemoAccount, tenantId?: string): AuthContext {
  const activeMembership =
    account.memberships.find((m) => m.tenant_id === tenantId) ?? account.memberships[0];
  const activeRole = activeMembership.role;
  return {
    authenticated: true,
    email: account.email,
    full_name: account.full_name,
    active_tenant_id: activeMembership.tenant_id,
    active_role: activeRole,
    memberships: account.memberships,
    permissions: ROLE_PERMISSIONS_MAP[activeRole] ?? [],
  };
}

/**
 * Strict credential verification: succeeds if and only if email + password
 * match one of the 4 authorized RBAC demo profiles.
 */
export function validateDemoCredentials(email: string, password: string): AuthContext | null {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) return null;

  const matched = DEMO_ACCOUNTS.find(
    (acc) => acc.email.toLowerCase() === normalizedEmail && acc.password === password
  );

  if (!matched) return null;
  return buildAuthContextFromAccount(matched);
}

export function findDemoAccountByEmail(email: string): DemoAccount | undefined {
  const normalized = email.trim().toLowerCase();
  return DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === normalized);
}
