import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyApprovalDecision,
  buildTenantPortfolio,
  computeUnifiedCanonicalSummary,
  createInitialApprovalQueue,
  createInitialUnifiedDeliverables,
  detectUnifiedFormatFamily,
  EXTENDED_IT_BIM_ITERATIONS,
  normalizeUploadedFileToCanonical,
} from './enterpriseHub';

test('detectUnifiedFormatFamily maps heterogeneous formats (.rvt, .ifc, .nwf, .dxf, .xlsx, .pdf) to canonical layers', () => {
  assert.equal(detectUnifiedFormatFamily('EST_Vigas.rvt').canonical_layer, '3D_FEDERATED');
  assert.equal(detectUnifiedFormatFamily('SAN_Shaft.ifc').canonical_layer, '3D_FEDERATED');
  assert.equal(detectUnifiedFormatFamily('HVAC_Pleno.nwf').canonical_layer, '3D_FEDERATED');
  assert.equal(detectUnifiedFormatFamily('ARQ_P2.dxf').canonical_layer, '2D_CAD');
  assert.equal(detectUnifiedFormatFamily('Itemizado_2026.xlsx').canonical_layer, 'BUDGET_MATRIX');
  assert.equal(detectUnifiedFormatFamily('BEP_ISO19650.pdf').canonical_layer, 'CONTRACT_REGULATORY');
  assert.equal(detectUnifiedFormatFamily('Foto_Obra_P2.jpg').canonical_layer, 'FIELD_EVIDENCE');
});

test('normalizeUploadedFileToCanonical flags recycled copy-paste files and approves compliant uploads', () => {
  const bad = normalizeUploadedFileToCanonical('SAN_Copia_Old.ifc', 500, 'SAN');
  assert.equal(bad.status, 'RECHAZADO');
  assert.equal(bad.copy_paste_risk, 'ALTO');
  assert.equal(bad.canonical_layer, '3D_FEDERATED');

  const good = normalizeUploadedFileToCanonical('Itemizado_Actualizado.xlsx', 45000, 'COSTO');
  assert.equal(good.status, 'APROBADO');
  assert.equal(good.canonical_layer, 'BUDGET_MATRIX');
});

test('Approval queue and MIDP M3 milestone unblock dynamically when approvals and deliveries clear', () => {
  const deliverables = createInitialUnifiedDeliverables();
  const queue = createInitialApprovalQueue();

  const initialPortfolio = buildTenantPortfolio('TEN-CONSTRUCTORA-ANDES', deliverables, queue);
  const m3Before = initialPortfolio.milestones.find((m) => m.code === 'M3')!;
  assert.equal(m3Before.status, 'EN_RIESGO');
  assert.ok(m3Before.blocking_items.length >= 4);

  // Approve all pending decisions & fix all deliverables
  let updatedQueue = queue;
  for (const item of queue) {
    updatedQueue = applyApprovalDecision(
      updatedQueue,
      item.id,
      'APPROVED',
      'Rodrigo Tobar',
      'SUPER_ADMIN'
    );
  }
  const fixedDeliverables = deliverables.map((d) => ({
    ...d,
    detected_lod: 350,
    loi_completeness_pct: 96,
    copy_paste_risk: 'BAJO' as const,
    status: 'APROBADO' as const,
  }));

  const finalPortfolio = buildTenantPortfolio(
    'TEN-CONSTRUCTORA-ANDES',
    fixedDeliverables,
    updatedQueue
  );
  const m3After = finalPortfolio.milestones.find((m) => m.code === 'M3')!;
  assert.equal(m3After.status, 'COMPLETADO');
  assert.equal(m3After.progress_pct, 100);
  assert.equal(m3After.blocking_items.length, 0);

  const summary = computeUnifiedCanonicalSummary(fixedDeliverables);
  assert.equal(summary.unified_pct, 100);
  assert.equal(EXTENDED_IT_BIM_ITERATIONS.length, 7);
});
