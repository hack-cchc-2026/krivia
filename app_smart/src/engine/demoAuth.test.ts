import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_ACCOUNTS, validateDemoCredentials } from './demoAuth';

test('defines exactly 4 RBAC demo profiles', () => {
  assert.equal(DEMO_ACCOUNTS.length, 4);
  assert.deepEqual(
    DEMO_ACCOUNTS.map((a) => a.role),
    ['SUPER_ADMIN', 'PROJECT_DIRECTOR', 'SPECIALIST_LEAD', 'VIEWER']
  );
});

test('accepts each of the 4 RBAC demo profiles with exact password and assigns strict permissions', () => {
  const admin = validateDemoCredentials('ADMIN@smart.cl ', 'smart2026');
  assert.ok(admin);
  assert.equal(admin.active_role, 'SUPER_ADMIN');
  assert.ok(admin.permissions.includes('pr:approve'));
  assert.ok(admin.permissions.includes('tenant:manage'));

  const director = validateDemoCredentials('director@smart.cl', 'director2026');
  assert.ok(director);
  assert.equal(director.active_role, 'PROJECT_DIRECTOR');
  assert.ok(director.permissions.includes('pr:approve'));
  assert.equal(director.permissions.includes('tenant:manage'), false);

  const lead = validateDemoCredentials('especialista@smart.cl', 'especialista2026');
  assert.ok(lead);
  assert.equal(lead.active_role, 'SPECIALIST_LEAD');
  assert.ok(lead.permissions.includes('contract:write'));
  assert.equal(lead.permissions.includes('pr:approve'), false);

  const viewer = validateDemoCredentials('visor@smart.cl', 'visor2026');
  assert.ok(viewer);
  assert.equal(viewer.active_role, 'VIEWER');
  assert.equal(viewer.permissions.length, 0);
});

test('strictly rejects unknown email, wrong password, or empty inputs', () => {
  assert.equal(validateDemoCredentials('admin@smart.cl', 'wrongpass'), null);
  assert.equal(validateDemoCredentials('desconocido@smart.cl', 'smart2026'), null);
  assert.equal(validateDemoCredentials('director@smart.cl', 'smart2026'), null);
  assert.equal(validateDemoCredentials('', ''), null);
  assert.equal(validateDemoCredentials('   ', '   '), null);
});
