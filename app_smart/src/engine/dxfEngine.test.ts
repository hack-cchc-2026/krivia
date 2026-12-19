import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approveDecisionAndRaisePrCode,
  commitApprovedDxfMerge,
  convertAnyFormatToDxfBranch,
  createInitialDxfWorkspace,
  detectDxfMergeConflicts,
  evaluatePrGate,
  generateFiveDigitPrCode,
  isValidFiveDigitPrCode,
  parseDxfAsciiToDocument,
  serializeDxfAscii,
  writeEntityToDxfBranch,
} from './dxfEngine';

test('initial DXF workspace seeds 3 approved DXF commits and 3 specialist DXF branches', () => {
  const ws = createInitialDxfWorkspace();
  assert.equal(ws.commits.length, 3);
  assert.equal(ws.branches.length, 3);
  for (const c of ws.commits) {
    assert.ok(c.filename.endsWith('.dxf'));
    assert.equal(isValidFiveDigitPrCode(c.prCode), true);
  }
  for (const b of ws.branches) {
    assert.ok(b.filename.endsWith('.dxf'));
    assert.ok(b.entities.length >= 2);
  }
});

test('incompatible DXF merge blocks PR creation until an approved decision resolves conflicts and raises a 5-digit code', () => {
  const ws = createInitialDxfWorkspace();
  const mainDoc = ws.commits[0].document;
  const sanBranch = ws.branches.find((b) => b.id === 'BR-SAN-01')!;

  const analysis = detectDxfMergeConflicts(mainDoc, sanBranch);
  assert.equal(analysis.compatible, false);
  assert.ok(analysis.conflicts.length >= 1);
  assert.equal(analysis.conflicts[0].kind, 'SHEAR_ZONE_VIOLATION');

  // Gate strictly blocks PR without approved decision
  const blockedGate = evaluatePrGate(mainDoc, sanBranch, null);
  assert.equal(blockedGate.allowed, false);
  assert.equal(blockedGate.prCode, null);

  // Attempting clean merge on incompatible branch fails
  const badAttempt = approveDecisionAndRaisePrCode({
    baseDoc: mainDoc,
    incomingDoc: sanBranch,
    optionId: 'CLEAN_MERGE',
    approvedBy: 'Rodrigo Tobar',
    approvedRole: 'SUPER_ADMIN',
    existingPrCodes: ws.commits.map((c) => c.prCode),
  });
  assert.equal(badAttempt.ok, false);

  // Approving OPCION_A resolves geometric clash and raises a unique 5-digit PR code
  const approved = approveDecisionAndRaisePrCode({
    baseDoc: mainDoc,
    incomingDoc: sanBranch,
    optionId: 'OPCION_A',
    approvedBy: 'Rodrigo Tobar',
    approvedRole: 'SUPER_ADMIN',
    existingPrCodes: ws.commits.map((c) => c.prCode),
  });
  assert.equal(approved.ok, true);
  if (!approved.ok) return;

  assert.equal(isValidFiveDigitPrCode(approved.authorization.code), true);
  assert.equal(
    ws.commits.some((c) => c.prCode === approved.authorization.code),
    false
  );

  // Wrong 5-digit code rejects commit
  const wrongCommit = commitApprovedDxfMerge({
    baseDoc: mainDoc,
    incomingDoc: sanBranch,
    authorization: approved.authorization,
    enteredCode: '00000',
    existingCommits: ws.commits,
  });
  assert.equal(wrongCommit.ok, false);

  // Exact 5-digit code commits the resolved DXF merge into main history
  const goodCommit = commitApprovedDxfMerge({
    baseDoc: mainDoc,
    incomingDoc: sanBranch,
    authorization: approved.authorization,
    enteredCode: approved.authorization.code,
    existingCommits: ws.commits,
  });
  assert.equal(goodCommit.ok, true);
  if (!goodCommit.ok) return;
  assert.equal(goodCommit.commit.prCode, approved.authorization.code);
  assert.equal(goodCommit.commit.revision, 'Rev-C');
  assert.ok(goodCommit.commit.document.entities.some((e) => e.id === 'SHAFT_S2'));
});

test('clean DXF merge (ELEC) detects 0 conflicts, still requires explicit validation to raise 5-digit PR code', () => {
  const ws = createInitialDxfWorkspace();
  const mainDoc = ws.commits[0].document;
  const elecBranch = ws.branches.find((b) => b.id === 'BR-ELEC-03')!;

  const analysis = detectDxfMergeConflicts(mainDoc, elecBranch);
  assert.equal(analysis.compatible, true);
  assert.equal(analysis.conflicts.length, 0);

  const preGate = evaluatePrGate(mainDoc, elecBranch, null);
  assert.equal(preGate.allowed, false);

  const approved = approveDecisionAndRaisePrCode({
    baseDoc: mainDoc,
    incomingDoc: elecBranch,
    optionId: 'CLEAN_MERGE',
    approvedBy: 'Carolina Valdés',
    approvedRole: 'PROJECT_DIRECTOR',
    existingPrCodes: ws.commits.map((c) => c.prCode),
  });
  assert.equal(approved.ok, true);
  if (!approved.ok) return;
  assert.equal(isValidFiveDigitPrCode(approved.authorization.code), true);
});

test('DXF ASCII serialization round-trips cleanly through parseDxfAsciiToDocument and universal format converter', () => {
  const ws = createInitialDxfWorkspace();
  const mainDoc = ws.commits[0].document;
  const ascii = serializeDxfAscii(mainDoc);
  assert.ok(ascii.includes('SECTION'));
  assert.ok(ascii.includes('LWPOLYLINE'));
  assert.ok(ascii.includes('EOF'));

  const parsed = parseDxfAsciiToDocument(ascii, 'roundtrip_test.dxf', 'EST', 'Andrés Fuentes');
  assert.equal(parsed.filename, 'roundtrip_test.dxf');
  assert.equal(parsed.entities.length, mainDoc.entities.length);

  const converted = convertAnyFormatToDxfBranch({
    originalFilename: 'Clima_TorreA_P2.rvt',
    specialty: 'HVAC',
    author: 'Javier Morales',
    simulateConflict: true,
  });
  assert.ok(converted.filename.endsWith('.dxf'));
  assert.equal(converted.sourceFormat, 'RVT → DXF');
  const clashCheck = detectDxfMergeConflicts(mainDoc, converted);
  assert.equal(clashCheck.compatible, false);

  // Specialist edits entity directly in DXF to move it out of clash zone
  const edited = writeEntityToDxfBranch(converted, {
    ...converted.entities[0],
    y: 4.85,
    zBase: 2.6,
    height: 0.22,
  });
  const afterEdit = detectDxfMergeConflicts(mainDoc, edited);
  assert.equal(afterEdit.compatible, true);
});

test('generateFiveDigitPrCode always yields unique 5-digit strings avoiding collisions', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i += 1) {
    const code = generateFiveDigitPrCode(`seed-${i}`, seen);
    assert.equal(isValidFiveDigitPrCode(code), true);
    assert.equal(seen.has(code), false);
    seen.add(code);
  }
});
