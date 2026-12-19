import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBBoxIntersection,
  evaluateSanitaryPlenum,
  evaluateStructuralLoad,
  parseRdiText,
  rankEngineeringOptions,
  runDeterministicAudit,
} from './deterministic';
import { createProjectState, SCENARIOS } from './seedData';

test('Caso 1 (SHAFT_S2 +35 cm) detects exact 25x60 cm overlap with VIGA_V14 in critical shear zone', () => {
  const state = createProjectState('shaft_s2');
  const proposal = SCENARIOS[0].default_proposal;
  const report = runDeterministicAudit(state, proposal);

  assert.equal(report.verdict, 'CONFLICTO FÍSICO');
  assert.equal(report.has_hard_conflict, true);

  const clash = report.clashes.find((c) => c.colliding_element_id === 'VIGA_V14');
  assert.ok(clash, 'Expected clash with VIGA_V14');
  assert.equal(clash.overlaps, true);
  assert.equal(clash.overlap_x_cm, 25);
  assert.equal(clash.overlap_y_cm, 60);
  assert.equal(clash.violates_critical_shear, true);
  assert.ok(report.conflict_svg.includes('CHOQUE 25×60 cm (CORTE)'));
});

test('Zero shift on SHAFT_S2 keeps 10 cm clearance from VIGA_V14 with no hard clash', () => {
  const state = createProjectState('shaft_s2');
  const report = runDeterministicAudit(state, {
    element_id: 'SHAFT_S2',
    delta_x_m: 0,
    delta_y_m: 0,
    delta_z_m: 0,
    delta_load_kn: 0,
    reason: 'Sin cambios',
  });

  assert.equal(report.verdict, 'SIN CHOQUE DURO');
  const clash = report.clashes.find((c) => c.colliding_element_id === 'VIGA_V14');
  assert.ok(clash);
  assert.equal(clash.overlaps, false);
  assert.equal(clash.clearance_cm, 10);
});

test('Caso 2 (CIELO_PASILLO_P2 -18 cm) violates OGUC 2.45 m minimum height (resulting 2.42 m)', () => {
  const state = createProjectState('cielo_p2');
  const proposal = SCENARIOS[1].default_proposal;
  const report = runDeterministicAudit(state, proposal);

  assert.equal(report.verdict, 'CONFLICTO FÍSICO');
  assert.equal(report.plenum.resulting_clear_height_m, 2.42);
  assert.equal(report.plenum.violates_oguc_height, true);
  assert.equal(report.plenum.invades_hvac_plenum, true);
  assert.ok(report.violated_contract_ids.includes('CTR_CIELO_P2'));
});

test('Caso 3 (VIGA_V14 +25 kN) exceeds 90% load limit at 97.22%', () => {
  const load = evaluateStructuralLoad({
    element_id: 'VIGA_V14',
    current_load_kn: 150,
    delta_load_kn: 25,
    max_load_kn: 180,
  });

  assert.equal(load.resulting_load_kn, 175);
  assert.equal(load.utilization_pct, 97.22);
  assert.equal(load.exceeds_limit, true);
});

test('Sanitary plenum formula computes 2% slope + 11cm pipe + 6cm fittings drop', () => {
  const state = createProjectState('shaft_s2');
  const shaft = state.elements.find((e) => e.id === 'SHAFT_S2')!;
  const res = evaluateSanitaryPlenum({
    element: shaft,
    delta_x_m: 0.5,
    delta_y_m: 0,
    delta_z_m: 0,
    min_clear_height_m: 2.45,
  });

  // 0.11 + 0.06 + (0.5 * 0.02) = 0.18 m = 18 cm
  assert.equal(res.vertical_drop_cm, 18);
  assert.equal(res.invades_hvac_plenum, true);
});

test('Deterministic option ranking orders compliant low-cost high-viability option first', () => {
  const ranked = rankEngineeringOptions([
    {
      option_id: 'OPCION_B',
      title: 'Refuerzo CFRP',
      technical_description: 'Reforzar viga',
      technical_viability: 'MEDIA',
      regulatory_status: 'CONDITIONAL',
      cost_usd: 4200,
      delay_days: 7,
      recommended_delta_x_m: 0.35,
      recommended_delta_y_m: 0,
      recommended_delta_z_m: 0,
      recommended_delta_load_kn: 0,
      partidas_afectadas: ['PART_EST_014'],
    },
    {
      option_id: 'OPCION_A',
      title: 'Reubicar nicho sin tocar viga',
      technical_description: 'Ajuste tabique',
      technical_viability: 'ALTA',
      regulatory_status: 'COMPLIANT',
      cost_usd: 950,
      delay_days: 1,
      recommended_delta_x_m: 0,
      recommended_delta_y_m: -0.25,
      recommended_delta_z_m: 0,
      recommended_delta_load_kn: 0,
      partidas_afectadas: ['PART_ARQ_008'],
    },
    {
      option_id: 'OPCION_C',
      title: 'Perforar viga en corte',
      technical_description: 'No viable',
      technical_viability: 'BAJA',
      regulatory_status: 'NON_COMPLIANT',
      cost_usd: 6000,
      delay_days: 12,
      recommended_delta_x_m: 0.35,
      recommended_delta_y_m: 0,
      recommended_delta_z_m: 0,
      recommended_delta_load_kn: 0,
      partidas_afectadas: ['PART_EST_014'],
    },
  ]);

  assert.equal(ranked[0].option_id, 'OPCION_A');
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[2].option_id, 'OPCION_C');
  assert.equal(ranked[2].rank, 3);
});

test('Anti-Hallucination Guard triggers NEEDS_CLARIFICATION on vague RDI and extracts concrete RDI', () => {
  const vague = parseRdiText('Correr un poco el shaft del pasillo para que quede más cómodo');
  assert.equal(vague.status, 'NEEDS_CLARIFICATION');
  assert.ok((vague.clarification_questions?.length ?? 0) >= 1);

  const concrete = parseRdiText('Desplazar SHAFT_S2 +35 cm en eje X para ampliar nicho');
  assert.equal(concrete.status, 'EXTRACTED');
  assert.equal(concrete.extracted_proposal?.element_id, 'SHAFT_S2');
  assert.equal(concrete.extracted_proposal?.delta_x_m, 0.35);
});

test('computeBBoxIntersection computes clearance when non-overlapping', () => {
  const r = computeBBoxIntersection(
    { x: 0, y: 0, w: 1, h: 1 },
    { x: 1.25, y: 0, w: 1, h: 1 }
  );
  assert.equal(r.overlaps, false);
  assert.equal(r.clearance_cm, 25);
  assert.equal(r.overlap_bbox, null);
});
