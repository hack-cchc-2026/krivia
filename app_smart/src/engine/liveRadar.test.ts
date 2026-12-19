import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiveWsUrl,
  buildRunWsUrl,
  createEmptyLiveRadarState,
  normalizeIncomingWsEvent,
  reduceLiveRadarEvent,
  replayLiveRadarEvents,
  validateAgentHttpUrl,
} from './liveRadar';
import type { LiveRadarEvent } from '../types/smartcota';

test('buildLiveWsUrl and buildRunWsUrl switch http/https to ws/wss and attach token and tenant_id', () => {
  const wsLocal = buildLiveWsUrl('http://127.0.0.1:8000/', 'jwt-abc', 'TEN-ANDES');
  assert.equal(wsLocal, 'ws://127.0.0.1:8000/ws/live?token=jwt-abc&tenant_id=TEN-ANDES');

  const wssProd = buildLiveWsUrl('https://core.smartcota.cl', 'jwt-xyz', 'TEN-01');
  assert.equal(wssProd, 'wss://core.smartcota.cl/ws/live?token=jwt-xyz&tenant_id=TEN-01');

  const runUrl = buildRunWsUrl('https://core.smartcota.cl', '/ws/runs/RUN-42', 'jwt-xyz', 'TEN-01');
  assert.equal(runUrl, 'wss://core.smartcota.cl/ws/runs/RUN-42?token=jwt-xyz&tenant_id=TEN-01');

  assert.equal(validateAgentHttpUrl('http://agent-elec:8011'), true);
  assert.equal(validateAgentHttpUrl('https://mcp.smartcota.cl/elec'), true);
  assert.equal(validateAgentHttpUrl('javascript:alert(1)'), false);
  assert.throws(() => buildLiveWsUrl('ftp://invalid.host', 'tok', 'TEN'));
});

test('reduceLiveRadarEvent transitions agents through thinking, mcp_call, mcp_result, verdict, orchestrator, and pr.ready', () => {
  const events: LiveRadarEvent[] = [
    {
      event_id: 'ev-1',
      run_id: 'RUN-100',
      type: 'mesa.convened',
      timestamp: '10:00:01',
      payload: {
        agents: [
          {
            code: 'ELEC',
            name: 'Electricidad y Corrientes Débiles',
            mode: 'DOCKER REMOTE',
            capabilities_summary: 'Este agente es capaz de auditar Pliegos RIC N°01 a N°19 SEC.',
            service_url: 'http://agent-elec:8011',
            mcp_url: 'http://mcp-rag:8100/elec',
          },
          {
            code: 'REG',
            name: 'Regulatorio OGUC / DOM',
            mode: 'DOCKER REMOTE',
            capabilities_summary: 'Este agente es capaz de validar OGUC Art. 4.1.1 y permisos DOM.',
          },
        ],
      },
    },
    {
      event_id: 'ev-2',
      run_id: 'RUN-100',
      type: 'agent.started',
      timestamp: '10:00:02',
      payload: { agent_code: 'ELEC' },
    },
    {
      event_id: 'ev-3',
      run_id: 'RUN-100',
      type: 'agent.mcp_call',
      timestamp: '10:00:03',
      payload: {
        agent_code: 'ELEC',
        taxonomy_path: 'cl/sec/ric-04/canalizaciones',
        question: '¿Qué separación mínima exige Pliego RIC N°04 entre bandeja eléctrica y shaft húmedo?',
      },
    },
    {
      event_id: 'ev-4',
      run_id: 'RUN-100',
      type: 'agent.mcp_result',
      timestamp: '10:00:04',
      payload: {
        agent_code: 'ELEC',
        doc_title: 'Pliego RIC N°04',
        section: '§5.3 Separación de canalizaciones',
      },
    },
    {
      event_id: 'ev-5',
      run_id: 'RUN-100',
      type: 'agent.verdict',
      timestamp: '10:00:05',
      payload: {
        agent_code: 'ELEC',
        status: 'CONDITIONAL',
        duration_ms: 482,
        summary: 'Mantener separación ≥ 15 cm respecto a descarga sanitaria.',
      },
    },
    {
      event_id: 'ev-6',
      run_id: 'RUN-100',
      type: 'orchestrator.synthesizing',
      timestamp: '10:00:06',
      payload: { message: 'Consolidando dictámenes de mesa distribuida...' },
    },
    {
      event_id: 'ev-7',
      run_id: 'RUN-100',
      type: 'pr.ready',
      timestamp: '10:00:07',
      payload: { pr_id: 'PR-2026-099' },
    },
  ];

  let state = createEmptyLiveRadarState('RUN-100');
  state = reduceLiveRadarEvent(state, events[0]);
  assert.equal(state.agents.length, 2);
  assert.equal(state.agents[0].code, 'ELEC');
  assert.equal(state.agents[0].mode, 'DOCKER REMOTE');

  state = reduceLiveRadarEvent(state, events[1]);
  assert.equal(state.agents[0].phase, 'THINKING');
  assert.equal(state.agents[0].status_label, 'Analizando...');

  state = reduceLiveRadarEvent(state, events[2]);
  assert.equal(state.agents[0].phase, 'MCP_CALL');
  assert.equal(state.agents[0].status_label, 'Investigando en MCP');
  assert.equal(state.agents[0].taxonomy_path, 'cl/sec/ric-04/canalizaciones');
  assert.ok(state.agents[0].rag_question?.includes('RIC N°04'));
  assert.equal(state.agents[0].rag_calls, 1);

  state = reduceLiveRadarEvent(state, events[3]);
  assert.equal(state.agents[0].phase, 'MCP_RESULT');
  assert.equal(state.agents[0].status_label, 'Normativa recuperada');
  assert.equal(state.agents[0].retrieved_doc_title, 'Pliego RIC N°04');

  state = reduceLiveRadarEvent(state, events[4]);
  assert.equal(state.agents[0].phase, 'VERDICT');
  assert.equal(state.agents[0].verdict_status, 'CONDITIONAL');
  assert.equal(state.agents[0].duration_ms, 482);

  state = reduceLiveRadarEvent(state, events[5]);
  assert.equal(state.orchestrator_status, 'SYNTHESIZING');

  state = reduceLiveRadarEvent(state, events[6]);
  assert.equal(state.orchestrator_status, 'READY');
  assert.equal(state.pr_ready, true);

  // Replay idempotency: re-applying duplicate events must not duplicate agents or increment rag_calls
  const afterDup = reduceLiveRadarEvent(state, events[2]);
  assert.equal(afterDup.agents[0].rag_calls, 1);
  assert.equal(afterDup.events.length, 7);

  // Full replay reconstruction via GET /runs/{run_id}/events
  const reconstructed = replayLiveRadarEvents('RUN-100', events);
  assert.equal(reconstructed.replayed, true);
  assert.equal(reconstructed.agents[0].verdict_status, 'CONDITIONAL');
  assert.equal(reconstructed.agents[0].retrieved_doc_title, 'Pliego RIC N°04');
  assert.equal(reconstructed.pr_ready, true);
});

test('normalizeIncomingWsEvent parses varied backend WS frame formats and ignores unknown types', () => {
  const parsed = normalizeIncomingWsEvent({
    id: 'ws-9',
    run_id: 'RUN-9',
    event: 'agent.mcp_result',
    timestamp: '12:01:02',
    data: { agent_code: 'REG', doc_title: 'OGUC Art. 4.1.1' },
  });
  assert.ok(parsed);
  assert.equal(parsed.type, 'agent.mcp_result');
  assert.equal(parsed.payload.doc_title, 'OGUC Art. 4.1.1');

  const ignored = normalizeIncomingWsEvent({ type: 'ping' });
  assert.equal(ignored, null);
});
