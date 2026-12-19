import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateFiveDigitPrCode,
  normalizeAgentsActivity,
  normalizeKriviaProgress,
  normalizeKriviaReport,
  parseDxfTextFor3D,
  resolveKriviaHttpUrl,
  resolveKriviaWsUrl,
  SAMPLE_DXF_PRESETS,
  sanitizeExternalSvg,
} from './kriviaClient';

test('resolves Krivia HTTP and WebSocket URLs without double slashes', () => {
  assert.equal(
    resolveKriviaHttpUrl('/dxf/audit/file/async', 'https://agent.krivia.com/'),
    'https://agent.krivia.com/dxf/audit/file/async'
  );
  assert.equal(
    resolveKriviaHttpUrl('https://agent.krivia.com/dxf/audits/123', 'https://agent.krivia.com'),
    'https://agent.krivia.com/dxf/audits/123'
  );
  assert.equal(
    resolveKriviaWsUrl('/ws/runs/RUN-99', 'wss://agent.krivia.com/'),
    'wss://agent.krivia.com/ws/runs/RUN-99'
  );
  assert.equal(
    resolveKriviaWsUrl('wss://agent.krivia.com/ws/runs/RUN-99'),
    'wss://agent.krivia.com/ws/runs/RUN-99'
  );
});

test('normalizes progress and agents_activity from both map and array payloads', () => {
  const fromMap = normalizeKriviaProgress({
    progress_pct: 64.4,
    elapsed_seconds: 12.34,
    eta_seconds: 8,
    status_message: 'Evaluando normativa OGUC/RIC',
    stage: 'AGENT_EVALUATION',
    agents_activity: {
      ELEC: { state: 'CALLING_MCP', label: 'Consultando Pliego RIC N°04' },
      REG: { state: 'ANALYZING', label: 'Verificando cielo mínimo OGUC 2.45m' },
    },
  });
  assert.equal(fromMap.progress_pct, 64);
  assert.equal(fromMap.elapsed_seconds, 12.3);
  assert.equal(fromMap.eta_seconds, 8);
  assert.equal(fromMap.agents_activity.length, 2);
  assert.equal(fromMap.agents_activity[0].agent_code, 'ELEC');
  assert.equal(fromMap.agents_activity[0].state, 'CALLING_MCP');

  const fromArr = normalizeAgentsActivity([
    { agent_code: 'SAN', state: 'COMPLETED', label: 'Validado RIDAA' },
    { agent_code: 'EST', state: 'RETRYING', label: 'Reintentando consulta' },
  ]);
  assert.equal(fromArr.length, 2);
  assert.equal(fromArr[0].state, 'COMPLETED');
  assert.equal(fromArr[1].state, 'RETRYING');
});

test('normalizes full Krivia audit report including KPIs, regulatory view, opinions, and synthesis', () => {
  const report = normalizeKriviaReport({
    audit_id: 'AUD-2026-99',
    pr_id: 'PR-401',
    duration_ms: 4820,
    master_conflict_svg_url: '/dxf/audits/AUD-2026-99/master.svg',
    metrics: {
      elements_analyzed: 42,
      inconsistencies_total: 2,
      regulatory_status: 'NON_COMPLIANT',
    },
    inconsistencies: [
      {
        severity: 'CRITICAL',
        issue_type: 'STRUCTURAL_CLASH',
        element_id: 'SHAFT_S2',
        discipline: 'SAN',
        other_element_id: 'VIGA_V14',
        summary: 'Shaft penetra zona de corte',
      },
      {
        severity: 'HIGH',
        issue_type: 'CLEAR_HEIGHT',
        element_id: 'DUCTO_HVAC_P2',
        discipline: 'HVAC',
        other_element_id: 'CIELO_P2',
        summary: 'Cielo 2.38m bajo OGUC 2.45m',
      },
    ],
    regulatory_view: {
      consolidated_compliance: { status: 'NON_COMPLIANT' },
      norms_evaluated: ['OGUC Art. 4.1.1', 'NCh 430'],
      violations: ['Altura libre inferior a 2.45m'],
      mandatory_actions: ['Subir ducto a 2.54m'],
      requires_permit_modification: true,
    },
    specialist_opinions: [
      {
        agent_code: 'REG',
        agent_name: 'Agente Normativo',
        final_status: 'REJECTED',
        rule_violated: 'OGUC Art. 4.1.1',
        technical_rationale: 'No cumple altura mínima.',
        proposed_adjustment: 'Cambiar a ducto bajo perfil.',
        concessions: ['Permite cota 2.52m en pasillo secundario'],
        rag_citations: [{ taxonomy_path: 'OGUC/4.1.1', document_title: 'Ordenanza General' }],
      },
    ],
    orchestrator_synthesis: {
      recommended_option_id: 'OPCION_A',
      options: [
        {
          option_id: 'OPCION_A',
          rank: 1,
          title: 'Desplazar shaft +15cm y ducto bajo perfil',
          cost_usd: 1850,
          delay_days: 0,
          technical_viability: 'ALTA',
          regulatory_status: 'COMPLIANT',
        },
      ],
      rdi_draft_markdown: '# RDI Oficial\nResolución aprobada.',
    },
  });

  assert.equal(report.audit_id, 'AUD-2026-99');
  assert.equal(report.pr_id, 'PR-401');
  assert.equal(report.metrics.by_severity.CRITICAL, 1);
  assert.equal(report.metrics.by_severity.HIGH, 1);
  assert.equal(report.regulatory_view.requires_permit_modification, true);
  assert.equal(report.specialist_opinions[0].rag_citations[0].taxonomy_path, 'OGUC/4.1.1');
  assert.equal(report.orchestrator_synthesis.recommended_option_id, 'OPCION_A');
});

test('sanitizeExternalSvg strips script tags, foreignObject, and inline event handlers', () => {
  const dirty =
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10" onclick="evil()"/><a href="javascript:alert(2)">x</a><foreignObject><div>bad</div></foreignObject></svg>';
  const clean = sanitizeExternalSvg(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('foreignObject'), false);
  assert.equal(clean.includes('<rect'), true);
});

test('parses sample DXF ASCII files into 3D entities and generates unique 5-digit PR codes', () => {
  const entities = parseDxfTextFor3D(SAMPLE_DXF_PRESETS[0].content, 'primary');
  assert.equal(entities.length, 5);
  assert.equal(entities[0].layer, 'ARQ-LOSA-P2');

  const seen = new Set<string>();
  for (let i = 0; i < 20; i += 1) {
    const code = generateFiveDigitPrCode(`run-${i}`, seen);
    assert.match(code, /^\d{5}$/);
    assert.equal(seen.has(code), false);
    seen.add(code);
  }
});
