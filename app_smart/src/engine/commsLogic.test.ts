import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractTemplateVariables,
  filterCommsContacts,
  isSafeMediaOrWebhookUrl,
  mapTwilioStatus,
  normalizePhoneNumber,
  renderTemplateBody,
  routeInboundPhone,
} from './commsLogic.ts';
import {
  computeTwilioSignature,
  computeWebhookHmacSha256,
  verifyTwilioSignature,
  verifyWebhookHmacSha256,
} from '../server/webhookSecurity.ts';
import type { CommsContact, ProblemGroup } from '../types/comms.ts';

test('normalizePhoneNumber strips whatsapp prefix and normalizes Chilean & international E.164', () => {
  assert.equal(normalizePhoneNumber('whatsapp:+56 9 7731-9045'), '+56977319045');
  assert.equal(normalizePhoneNumber('9 8123 4567'), '+56981234567');
  assert.equal(normalizePhoneNumber('56955443322'), '+56955443322');
  assert.equal(normalizePhoneNumber('+1 (415) 523-8886'), '+14155238886');
});

test('renderTemplateBody replaces named & numbered variables and sanitizes newlines for Meta HSM', () => {
  const tpl = 'Alerta {{especialidad}} en {{plano}} ({{revision}}): {{detalle_choque}}.';
  assert.deepEqual(extractTemplateVariables(tpl), [
    'especialidad',
    'plano',
    'revision',
    'detalle_choque',
  ]);
  const out = renderTemplateBody(tpl, {
    especialidad: 'EST',
    plano: 'EST-P2-V14',
    revision: 'Rev-B',
    detalle_choque: 'Choque\n\tcon   SHAFT_S2',
  });
  assert.equal(out, 'Alerta EST en EST-P2-V14 (Rev-B): Choque con SHAFT_S2.');
});

test('verifyTwilioSignature and verifyWebhookHmacSha256 validate authentic signatures and reject tampered ones', () => {
  const url = 'https://smartcota.example.com/api/webhooks/twilio/inbound';
  const params = {
    From: 'whatsapp:+56977319045',
    Body: 'Confirmamos desplazamiento +10 cm en SHAFT_S2',
    MessageSid: 'SM1234567890',
  };
  const sig = computeTwilioSignature('test-twilio-token', url, params);
  assert.equal(verifyTwilioSignature('test-twilio-token', url, params, sig), true);
  assert.equal(verifyTwilioSignature('test-twilio-token', url, { ...params, Body: 'tampered' }, sig), false);
  assert.equal(verifyTwilioSignature('wrong-token', url, params, sig), false);

  const payload = JSON.stringify({ event: 'clash.detected', clash_id: 'CLASH-V14' });
  const hmac = computeWebhookHmacSha256('webhook-secret', payload);
  assert.equal(verifyWebhookHmacSha256('webhook-secret', payload, `sha256=${hmac}`), true);
  assert.equal(verifyWebhookHmacSha256('webhook-secret', payload, 'sha256=deadbeef'), false);
});

test('routeInboundPhone routes registered numbers to specialty + active clashes and unknown numbers to UNCLASSIFIED', () => {
  const contacts: CommsContact[] = [
    {
      id: 'CNT-EST-01',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      name: 'Andrés Fuentes',
      phone: '+56 9 8412 3301',
      normalized_phone: '+56984123301',
      specialty: 'EST',
      extra_specialties: [],
      role_label: 'Calculista Estructural Lead',
      company: 'Ingeniería Estructural Pacífico',
      classified: true,
      problem_group_ids: ['PG-VIGA-V14'],
      unread_count: 0,
      last_message_preview: '',
      last_message_at: '2026-12-14 04:00',
    },
  ];
  const groups: ProblemGroup[] = [
    {
      id: 'PG-VIGA-V14',
      tenant_id: 'TEN-CONSTRUCTORA-ANDES',
      clash_id: 'CLASH-2026-01',
      title: 'Sobrecarga VIGA_V14',
      scenario_id: 'sobrecarga_v14',
      element_id: 'VIGA_V14',
      plan_code: 'EST-P2-V14',
      revision_from: 'Rev-A',
      revision_to: 'Rev-B',
      specialties: ['EST', 'HVAC'],
      contact_ids: ['CNT-EST-01'],
      severity: 'CRITICO',
      status: 'ABIERTO',
      bep_clause: 'BEP §4.3.1',
      savings_usd: 60350,
      snapshot_url: '/plan-clash-v14.svg',
      snapshot_label: 'Corte VIGA_V14 Rev-A vs Rev-B',
      created_at: '2026-12-14 03:30',
    },
  ];

  const known = routeInboundPhone('whatsapp:+56984123301', contacts, groups);
  assert.equal(known.matched, true);
  assert.equal(known.target_specialty, 'EST');
  assert.deepEqual(known.linked_problem_group_ids, ['PG-VIGA-V14']);

  const unknown = routeInboundPhone('whatsapp:+56911112222', contacts, groups);
  assert.equal(unknown.matched, false);
  assert.equal(unknown.target_specialty, 'UNCLASSIFIED');
  assert.deepEqual(unknown.linked_problem_group_ids, []);

  // Filtering by clash code finds linked contact
  const filtered = filterCommsContacts(contacts, groups, {
    specialtyFilter: 'CLASH_ACTIVE',
    searchQuery: 'VIGA_V14',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'CNT-EST-01');
});

test('isSafeMediaOrWebhookUrl blocks javascript/data/metadata URLs and mapTwilioStatus normalizes states', () => {
  assert.equal(isSafeMediaOrWebhookUrl('https://cdn.example.com/plan.png'), true);
  assert.equal(isSafeMediaOrWebhookUrl('/plan.svg', true), true);
  assert.equal(isSafeMediaOrWebhookUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaOrWebhookUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(mapTwilioStatus('delivered'), 'DELIVERED');
  assert.equal(mapTwilioStatus('read'), 'READ');
  assert.equal(mapTwilioStatus('undelivered'), 'FAILED');
});
