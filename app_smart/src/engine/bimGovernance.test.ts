import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditUploadedDeliverable,
  buildPrioritizedConflicts,
  computeBudgetConfidence,
  computeMacLeamyImpact,
  createInitialCdeDeliverables,
  evaluateBepContractResponsibility,
  IT_BIM_ITERATIONS,
  parseMcpCommand,
} from './bimGovernance';
import { runDeterministicAudit } from './deterministic';
import { createProjectState, SCENARIOS } from './seedData';

test('MacLeamy Curve and Papelito Manda compute exact design vs field impact and BEP clause', () => {
  const state = createProjectState('shaft_s2');
  const proposal = SCENARIOS[0].default_proposal;
  const report = runDeterministicAudit(state, proposal);

  const mac = computeMacLeamyImpact('shaft_s2', report);
  assert.equal(mac.field_cost_usd, 48500);
  assert.equal(mac.design_cost_usd, 1850);
  assert.equal(mac.net_savings_usd, 46650);
  assert.equal(mac.days_protected, 13);
  assert.ok(mac.cost_multiplier > 20);

  const bep = evaluateBepContractResponsibility(state, proposal, report);
  assert.match(bep.bep_clause, /BEP §4\.2\.3/);
  assert.equal(bep.scope_status, 'RIESGO_ADICIONAL');
  assert.equal(bep.change_order_risk_usd, 14200);
  assert.match(bep.rfi_draft_markdown, /ISO 19650/);
});

test('Prioritized conflicts inbox filters minor drywall noise and ranks highest financial exposure first', () => {
  const inbox = buildPrioritizedConflicts('shaft_s2');
  assert.equal(inbox.items.length, 3);
  assert.equal(inbox.items[0].scenario_id, 'sobrecarga_v14');
  assert.equal(inbox.items[0].field_cost_usd, 62000);
  assert.equal(inbox.filtered_noise_count, 14);
});

test('MCP natural-language router isolates most expensive conflict and triggers BEP + agents', () => {
  const res = parseMcpCommand(
    'Prioriza los choques críticos, aísla el más caro en 3D y dime qué cláusula del BEP aplica',
    'shaft_s2'
  );
  assert.equal(res.target_scenario_id, 'sobrecarga_v14');
  assert.equal(res.focus_element_id, 'VIGA_V14');
  assert.equal(res.switch_viewer_mode, '3d');
  assert.equal(res.highlight_bep, true);
  assert.equal(res.trigger_evaluation, true);
  assert.ok(res.mcp_tool_calls.length >= 3);
});

test('CDE Anti-Ctrl+C/Ctrl+V Auditor blocks budget initially and unblocks once SAN & HVAC pass LOD 350', () => {
  const initial = createInitialCdeDeliverables();
  const initialConf = computeBudgetConfidence(initial);
  assert.equal(initialConf.gate_status, 'BLOQUEADO');
  assert.ok(initialConf.confidence_pct >= 65 && initialConf.confidence_pct <= 78);
  assert.equal(initialConf.rejected_count, 1);

  const fixed = initial.map((d) => ({
    ...d,
    detected_lod: 350,
    loi_completeness_pct: 96,
    copy_paste_risk: 'BAJO' as const,
    status: 'APROBADO' as const,
  }));
  const fixedConf = computeBudgetConfidence(fixed);
  assert.equal(fixedConf.gate_status, 'APROBADO');
  assert.ok(fixedConf.confidence_pct >= 95);

  const badUpload = auditUploadedDeliverable('SAN_Copia_Old.ifc', 800, 'SAN');
  assert.equal(badUpload.status, 'RECHAZADO');
  assert.equal(badUpload.copy_paste_risk, 'ALTO');

  const goodUpload = auditUploadedDeliverable('SAN_ShaftS2_LOD350_Final.ifc', 52000, 'SAN');
  assert.equal(goodUpload.status, 'APROBADO');
  assert.equal(IT_BIM_ITERATIONS.length, 4);
});
