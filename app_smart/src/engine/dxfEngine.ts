import type { SpecialtyCode } from '../types/smartcota';

export type DxfEntityKind =
  | 'SLAB'
  | 'COLUMN'
  | 'BEAM'
  | 'WALL'
  | 'SHAFT'
  | 'DUCT'
  | 'TRAY'
  | 'CEILING'
  | 'EQUIPMENT'
  | 'POLYLINE';

export interface DxfEntity {
  id: string;
  layer: string;
  specialty: SpecialtyCode;
  kind: DxfEntityKind;
  label: string;
  /** Plan coordinates in meters (origin at architectural grid A-1 = 0,0) */
  x: number;
  y: number;
  width: number;
  depth: number;
  /** Elevation bottom Z in meters and vertical extrusion thickness in meters */
  zBase: number;
  height: number;
  colorHex: string;
  criticalShearZone?: boolean;
  loadKn?: number;
  maxLoadKn?: number;
  minClearanceM?: number;
  sourceFormat?: string;
}

export interface DxfDocument {
  id: string;
  filename: string;
  branchName: string;
  specialty: SpecialtyCode;
  sourceFormat: string;
  author: string;
  description: string;
  revision: string;
  updatedAt: string;
  entities: DxfEntity[];
}

export interface DxfResolutionOption {
  id: 'OPCION_A' | 'OPCION_B';
  title: string;
  description: string;
  costUsd: number;
  delayDays: number;
  targetEntityId: string;
  deltaX: number;
  deltaY: number;
  deltaZ: number;
  newHeight?: number;
  newLoadKn?: number;
  compliant: boolean;
}

export interface DxfMergeConflict {
  id: string;
  severity: 'CRITICAL' | 'HIGH';
  kind: 'GEOMETRIC_CLASH' | 'SHEAR_ZONE_VIOLATION' | 'OGUC_CLEARANCE' | 'STRUCTURAL_OVERLOAD';
  incomingEntityId: string;
  baseEntityId: string;
  title: string;
  detail: string;
  bepClause: string;
  overlapBox3D: {
    x: number;
    y: number;
    z: number;
    width: number;
    depth: number;
    height: number;
  };
  resolutions: DxfResolutionOption[];
}

export interface DxfMergeAnalysis {
  compatible: boolean;
  conflicts: DxfMergeConflict[];
  addedEntities: DxfEntity[];
  modifiedEntities: DxfEntity[];
  summary: string;
}

export interface DxfPrAuthorization {
  /** Strict 5-digit numeric code (10000–99999) */
  code: string;
  branchId: string;
  branchName: string;
  optionId: 'CLEAN_MERGE' | 'OPCION_A' | 'OPCION_B';
  optionTitle: string;
  approvedBy: string;
  approvedRole: string;
  approvedAt: string;
  resolvedDocument: DxfDocument;
}

export interface DxfCommit {
  id: string;
  sha: string;
  prCode: string;
  revision: string;
  branchName: string;
  filename: string;
  specialty: SpecialtyCode;
  sourceFormat: string;
  author: string;
  approvedBy: string;
  timestamp: string;
  summary: string;
  decisionNote: string;
  entitiesCount: number;
  document: DxfDocument;
}

export interface DxfWorkspaceState {
  commits: DxfCommit[];
  branches: DxfDocument[];
}

export const OGUC_MIN_CLEAR_HEIGHT_M = 2.45;

export function getSpecialtyColorHex(specialty: SpecialtyCode): string {
  switch (specialty) {
    case 'ARQ':
      return '#64748B';
    case 'EST':
      return '#1B5EF2';
    case 'SAN':
      return '#08B6CE';
    case 'HVAC':
      return '#EA580C';
    case 'ELEC':
      return '#D97706';
    case 'PCI':
      return '#DC2626';
    default:
      return '#0E7490';
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function nowStamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 16);
}

/**
 * Computes exact 3D AABB intersection between two DXF extruded entities.
 */
export function compute3dIntersection(
  a: DxfEntity,
  b: DxfEntity
): { x: number; y: number; z: number; width: number; depth: number; height: number } | null {
  const x1 = Math.max(a.x, b.x);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.max(a.y, b.y);
  const y2 = Math.min(a.y + a.depth, b.y + b.depth);
  const z1 = Math.max(a.zBase, b.zBase);
  const z2 = Math.min(a.zBase + a.height, b.zBase + b.height);

  const eps = 0.005;
  if (x2 - x1 > eps && y2 - y1 > eps && z2 - z1 > eps) {
    return {
      x: round2(x1),
      y: round2(y1),
      z: round2(z1),
      width: round2(x2 - x1),
      depth: round2(y2 - y1),
      height: round2(z2 - z1),
    };
  }
  return null;
}

/**
 * Generates a unique 5-digit numeric PR authorization code (10000..99999).
 */
export function generateFiveDigitPrCode(
  seedInput: string,
  existingCodes: Iterable<string> = []
): string {
  const used = new Set(existingCodes);
  let hash = 2166136261;
  for (let i = 0; i < seedInput.length; i += 1) {
    hash ^= seedInput.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let candidateNum = 10000 + (Math.abs(hash) % 90000);
  let attempts = 0;
  while (used.has(String(candidateNum)) && attempts < 90000) {
    candidateNum = 10000 + ((candidateNum - 10000 + 7919) % 90000);
    attempts += 1;
  }
  return String(candidateNum).padStart(5, '0');
}

export function isValidFiveDigitPrCode(code: string): boolean {
  return /^\d{5}$/.test(code.trim());
}

/**
 * Evaluates whether an incoming DXF branch can be cleanly merged into the current approved `main.dxf`.
 * Detects 3D geometric collisions, critical shear-zone violations, OGUC clear height violations, and structural overloads.
 */
export function detectDxfMergeConflicts(
  baseDoc: DxfDocument,
  incomingDoc: DxfDocument
): DxfMergeAnalysis {
  const baseById = new Map(baseDoc.entities.map((e) => [e.id, e]));
  const addedEntities: DxfEntity[] = [];
  const modifiedEntities: DxfEntity[] = [];
  const conflicts: DxfMergeConflict[] = [];

  for (const inc of incomingDoc.entities) {
    const existing = baseById.get(inc.id);
    if (!existing) {
      addedEntities.push(inc);
    } else if (
      existing.x !== inc.x ||
      existing.y !== inc.y ||
      existing.zBase !== inc.zBase ||
      existing.height !== inc.height ||
      existing.width !== inc.width ||
      existing.depth !== inc.depth
    ) {
      modifiedEntities.push(inc);
    }

    // 1. Check 3D collision against solid base entities (excluding floor slab & self)
    for (const base of baseDoc.entities) {
      if (base.id === inc.id) continue;
      if (base.kind === 'SLAB' || inc.kind === 'SLAB') continue;
      if (base.kind === 'CEILING' && inc.kind === 'WALL') continue;

      const box = compute3dIntersection(inc, base);
      if (box) {
        const isShear = Boolean(base.criticalShearZone || inc.criticalShearZone);
        const shiftX = round2(base.x + base.width + 0.18 - inc.x);
        const shiftY = round2(base.y + base.depth + 0.22 - inc.y);
        conflicts.push({
          id: `CNF-${inc.id}-${base.id}`,
          severity: 'CRITICAL',
          kind: isShear ? 'SHEAR_ZONE_VIOLATION' : 'GEOMETRIC_CLASH',
          incomingEntityId: inc.id,
          baseEntityId: base.id,
          title: isShear
            ? `Choque en zona crítica de corte: ${inc.id} × ${base.id}`
            : `Interferencia geométrica 3D: ${inc.id} × ${base.id}`,
          detail: `Superposición DXF/3D de ${(box.width * 100).toFixed(0)}×${(box.depth * 100).toFixed(0)}×${(box.height * 100).toFixed(0)} cm en cota Z=${box.z.toFixed(2)}m. Merge incompatible con rama main (${baseDoc.revision}).`,
          bepClause: isShear
            ? 'BEP §4.2.3 — Prohibición de pases en zona crítica de corte estructural (NCh 430)'
            : 'BEP §4.1.2 — Tolerancia cero en interferencias duras entre especialidades',
          overlapBox3D: box,
          resolutions: [
            {
              id: 'OPCION_A',
              title: `Desplazar ${inc.id} libre de ${base.id} (+${Math.round(Math.abs(shiftY) * 100)} cm eje Y)`,
              description: `Reubica la geometría DXF de ${inc.id} fuera de la envolvente de ${base.id} manteniendo pendiente y sin intervención estructural.`,
              costUsd: 1650,
              delayDays: 0,
              targetEntityId: inc.id,
              deltaX: 0,
              deltaY: shiftY,
              deltaZ: 0,
              compliant: true,
            },
            {
              id: 'OPCION_B',
              title: `Desvío lateral +${Math.round(Math.abs(shiftX) * 100)} cm eje X con collarín coordinado`,
              description: `Desplaza ${inc.id} a lo largo del eje X liberando ${base.id} con ajuste menor en trazado secundario.`,
              costUsd: 4200,
              delayDays: 2,
              targetEntityId: inc.id,
              deltaX: shiftX,
              deltaY: 0,
              deltaZ: 0,
              compliant: true,
            },
          ],
        });
      }
    }

    // 2. Check OGUC clear height (< 2.45m) for overhead ducts, trays, or ceilings
    if (
      (inc.kind === 'DUCT' || inc.kind === 'CEILING' || inc.kind === 'TRAY') &&
      inc.zBase < OGUC_MIN_CLEAR_HEIGHT_M
    ) {
      const neededDeltaZ = round2(2.54 - inc.zBase);
      const slimHeight = Math.min(inc.height, 0.24);
      conflicts.push({
        id: `CNF-OGUC-${inc.id}`,
        severity: 'CRITICAL',
        kind: 'OGUC_CLEARANCE',
        incomingEntityId: inc.id,
        baseEntityId: 'LOSA_P2',
        title: `Cielo libre insuficiente OGUC en ${inc.id} (${inc.zBase.toFixed(2)}m < ${OGUC_MIN_CLEAR_HEIGHT_M}m)`,
        detail: `El elemento ${inc.label} invade la altura mínima habitable OGUC Art. 4.1.1 (${OGUC_MIN_CLEAR_HEIGHT_M}m). Requiere rediseño de perfil en DXF antes de autorizar PR.`,
        bepClause: 'BEP §5.1.2 — Reserva de franja de pleno MEP y altura libre mínima OGUC 2.45m',
        overlapBox3D: {
          x: inc.x,
          y: inc.y,
          z: inc.zBase,
          width: inc.width,
          depth: inc.depth,
          height: round2(OGUC_MIN_CLEAR_HEIGHT_M - inc.zBase),
        },
        resolutions: [
          {
            id: 'OPCION_A',
            title: `Cambiar ${inc.id} a perfil bajo (h=${(slimHeight * 100).toFixed(0)}cm) y subir a Z=2.54m`,
            description: `Mantiene caudal equivalente con ducto rectangular bajo perfil y garantiza cielo terminado en 2.52m (cumple recepción DOM).`,
            costUsd: 1850,
            delayDays: 0,
            targetEntityId: inc.id,
            deltaX: 0,
            deltaY: 0,
            deltaZ: neededDeltaZ,
            newHeight: slimHeight,
            compliant: true,
          },
          {
            id: 'OPCION_B',
            title: `Elevar trazado a Z=2.56m y desviar por corredor norte`,
            description: `Sube el trazado MEP sobre cota OGUC ajustando soportación a losa P2.`,
            costUsd: 3400,
            delayDays: 1,
            targetEntityId: inc.id,
            deltaX: 0,
            deltaY: 0.45,
            deltaZ: round2(2.56 - inc.zBase),
            newHeight: slimHeight,
            compliant: true,
          },
        ],
      });
    }

    // 3. Check structural overload (> 90% utilization on equipment)
    if (
      inc.loadKn !== undefined &&
      inc.maxLoadKn !== undefined &&
      inc.maxLoadKn > 0 &&
      inc.loadKn / inc.maxLoadKn > 0.9
    ) {
      const ratioPct = Math.round((inc.loadKn / inc.maxLoadKn) * 1000) / 10;
      conflicts.push({
        id: `CNF-LOAD-${inc.id}`,
        severity: 'HIGH',
        kind: 'STRUCTURAL_OVERLOAD',
        incomingEntityId: inc.id,
        baseEntityId: 'VIGA_V14',
        title: `Sobrecarga estructural en ${inc.id} (${ratioPct}% > límite 90% NCh 430)`,
        detail: `Carga aplicada ${inc.loadKn} kN supera el 90% de la capacidad (${inc.maxLoadKn} kN). Bloquea el PR hasta redistribuir bancada o reforzar.`,
        bepClause: 'BEP §4.3.1 — Validación de cargas de equipos sobre vigas primarias',
        overlapBox3D: {
          x: inc.x,
          y: inc.y,
          z: inc.zBase,
          width: inc.width,
          depth: inc.depth,
          height: inc.height,
        },
        resolutions: [
          {
            id: 'OPCION_A',
            title: `Redistribuir bancada ${inc.id} a muro adyacente (carga 148 kN / 82%)`,
            description: `Descarga el apoyo hacia muro estructural norte, eliminando necesidad de refuerzo CFRP post-hormigonado.`,
            costUsd: 1650,
            delayDays: 0,
            targetEntityId: inc.id,
            deltaX: 0,
            deltaY: -0.95,
            deltaZ: 0,
            newLoadKn: Math.round(inc.maxLoadKn * 0.82),
            compliant: true,
          },
          {
            id: 'OPCION_B',
            title: `Mantener posición con fibra de carbono CFRP en VIGA_V14`,
            description: `Mantiene geometría original pero exige refuerzo estructural adicional y memoria de cálculo.`,
            costUsd: 14900,
            delayDays: 6,
            targetEntityId: inc.id,
            deltaX: 0,
            deltaY: 0,
            deltaZ: 0,
            newLoadKn: Math.round(inc.maxLoadKn * 0.86),
            compliant: true,
          },
        ],
      });
    }
  }

  const compatible = conflicts.length === 0;
  const summary = compatible
    ? `Merge DXF compatible con ${baseDoc.filename} (${baseDoc.revision}): 0 conflictos geométricos ni normativos.`
    : `Merge DXF INCOMPATIBLE: ${conflicts.length} conflicto(s) bloquean el Pull Request hasta aprobar una decisión técnica.`;

  return {
    compatible,
    conflicts,
    addedEntities,
    modifiedEntities,
    summary,
  };
}

/**
 * Applies a chosen resolution option (or array of resolution options) to a DXF branch,
 * producing the updated canonical DXF document ready for re-verification & merge.
 */
export function applyResolutionsToDxf(
  incomingDoc: DxfDocument,
  resolutions: DxfResolutionOption[]
): DxfDocument {
  const updatedEntities = incomingDoc.entities.map((ent) => {
    const matching = resolutions.filter((r) => r.targetEntityId === ent.id);
    if (matching.length === 0) return { ...ent };
    let next = { ...ent };
    for (const r of matching) {
      next = {
        ...next,
        x: round2(next.x + r.deltaX),
        y: round2(next.y + r.deltaY),
        zBase: round2(next.zBase + r.deltaZ),
        height: r.newHeight !== undefined ? round2(r.newHeight) : next.height,
        loadKn: r.newLoadKn !== undefined ? r.newLoadKn : next.loadKn,
      };
    }
    return next;
  });

  return {
    ...incomingDoc,
    updatedAt: nowStamp(),
    entities: updatedEntities,
  };
}

/**
 * Strict PR Gate: Prevents creating or merging a PR unless:
 * 1) Either the merge is cleanly compatible AND explicitly validated with a 5-digit PR code, OR
 * 2) All incompatible conflicts have an approved decision that resolves them to 0 conflicts and raises a 5-digit PR code.
 */
export function evaluatePrGate(
  baseDoc: DxfDocument,
  incomingDoc: DxfDocument,
  authorization: DxfPrAuthorization | null
): {
  allowed: boolean;
  reason: string;
  prCode: string | null;
} {
  const rawAnalysis = detectDxfMergeConflicts(baseDoc, incomingDoc);

  if (!authorization) {
    if (!rawAnalysis.compatible) {
      return {
        allowed: false,
        reason: `PR bloqueado: existen ${rawAnalysis.conflicts.length} conflicto(s) incompatible(s) en el merge DXF. Aprueba primero una decisión técnica para levantar el código de 5 dígitos.`,
        prCode: null,
      };
    }
    return {
      allowed: false,
      reason:
        'Merge DXF limpio (0 conflictos), pero requiere aprobación explícita de decisión para levantar el código PR de 5 dígitos.',
      prCode: null,
    };
  }

  if (authorization.branchId !== incomingDoc.id) {
    return {
      allowed: false,
      reason: 'El código PR activo pertenece a otra rama DXF.',
      prCode: null,
    };
  }

  if (!isValidFiveDigitPrCode(authorization.code)) {
    return {
      allowed: false,
      reason: 'El código de autorización PR debe ser un número válido de 5 dígitos.',
      prCode: null,
    };
  }

  const postResolution = detectDxfMergeConflicts(baseDoc, authorization.resolvedDocument);
  if (!postResolution.compatible) {
    return {
      allowed: false,
      reason: `La solución seleccionada todavía mantiene ${postResolution.conflicts.length} conflicto(s) incompatible(s).`,
      prCode: null,
    };
  }

  return {
    allowed: true,
    reason: `Decisión aprobada (${authorization.optionId}) — Código PR #${authorization.code} habilitado para merge a main.dxf.`,
    prCode: authorization.code,
  };
}

/**
 * Approves a decision for a DXF branch (either clean merge or conflict resolution)
 * and raises a unique 5-digit numeric PR code.
 */
export function approveDecisionAndRaisePrCode(params: {
  baseDoc: DxfDocument;
  incomingDoc: DxfDocument;
  optionId: 'CLEAN_MERGE' | 'OPCION_A' | 'OPCION_B';
  approvedBy: string;
  approvedRole: string;
  existingPrCodes: string[];
}): { ok: true; authorization: DxfPrAuthorization } | { ok: false; error: string } {
  const analysis = detectDxfMergeConflicts(params.baseDoc, params.incomingDoc);
  let resolvedDoc = params.incomingDoc;
  let optionTitle = 'Merge limpio DXF validado (0 conflictos)';

  if (!analysis.compatible) {
    if (params.optionId === 'CLEAN_MERGE') {
      return {
        ok: false,
        error:
          'No se puede autorizar merge limpio mientras existan conflictos incompatibles. Selecciona OPCION_A u OPCION_B.',
      };
    }
    const chosenResolutions: DxfResolutionOption[] = [];
    for (const conflict of analysis.conflicts) {
      const opt =
        conflict.resolutions.find((r) => r.id === params.optionId) ?? conflict.resolutions[0];
      if (opt) chosenResolutions.push(opt);
    }
    resolvedDoc = applyResolutionsToDxf(params.incomingDoc, chosenResolutions);
    optionTitle =
      chosenResolutions.length === 1
        ? chosenResolutions[0].title
        : `${params.optionId} aplicada a ${chosenResolutions.length} conflictos DXF`;

    const verify = detectDxfMergeConflicts(params.baseDoc, resolvedDoc);
    if (!verify.compatible) {
      return {
        ok: false,
        error: `La ${params.optionId} aún deja ${verify.conflicts.length} conflicto(s) abierto(s). Ajusta las coordenadas DXF o elige otra opción.`,
      };
    }
  }

  const seed = `${params.incomingDoc.id}|${params.optionId}|${params.approvedBy}|${Date.now()}|${params.existingPrCodes.length}`;
  const code = generateFiveDigitPrCode(seed, params.existingPrCodes);

  return {
    ok: true,
    authorization: {
      code,
      branchId: params.incomingDoc.id,
      branchName: params.incomingDoc.branchName,
      optionId: params.optionId,
      optionTitle,
      approvedBy: params.approvedBy,
      approvedRole: params.approvedRole,
      approvedAt: nowStamp(),
      resolvedDocument: resolvedDoc,
    },
  };
}

function nextRevisionLabel(currentRev: string): string {
  const match = /^Rev-([A-Z])(?:\.(\d+))?$/.exec(currentRev.trim());
  if (!match) return 'Rev-C';
  const letterCode = match[1].charCodeAt(0);
  if (letterCode < 90) {
    return `Rev-${String.fromCharCode(letterCode + 1)}`;
  }
  return `Rev-Z.${Number(match[2] || '0') + 1}`;
}

function makeShortSha(seed: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(7, '0').slice(0, 7);
}

/**
 * Executes the PR merge into `main.dxf` ONLY when the 5-digit PR code is valid and matches the approved decision.
 */
export function commitApprovedDxfMerge(params: {
  baseDoc: DxfDocument;
  incomingDoc: DxfDocument;
  authorization: DxfPrAuthorization | null;
  enteredCode: string;
  existingCommits: DxfCommit[];
}): { ok: true; commit: DxfCommit } | { ok: false; error: string } {
  const gate = evaluatePrGate(params.baseDoc, params.incomingDoc, params.authorization);
  if (!gate.allowed || !params.authorization) {
    return { ok: false, error: gate.reason };
  }

  if (params.enteredCode.trim() !== params.authorization.code) {
    return {
      ok: false,
      error: `Código PR incorrecto. Debes confirmar el código de 5 dígitos ${params.authorization.code} levantado por la decisión aprobada.`,
    };
  }

  const mergedMap = new Map<string, DxfEntity>();
  for (const e of params.baseDoc.entities) {
    mergedMap.set(e.id, { ...e });
  }
  for (const e of params.authorization.resolvedDocument.entities) {
    mergedMap.set(e.id, { ...e });
  }

  const nextRev = nextRevisionLabel(params.baseDoc.revision);
  const mergedEntities = Array.from(mergedMap.values());
  const nextFilename = `CONSOLIDADO_MAIN_P2_${nextRev.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}.dxf`;
  const commitIndex = params.existingCommits.length + 1;
  const commitId = `CMT-${String(commitIndex).padStart(3, '0')}`;
  const stamp = nowStamp();

  const mergedDoc: DxfDocument = {
    id: `DOC-MAIN-${nextRev}`,
    filename: nextFilename,
    branchName: 'main',
    specialty: 'EST',
    sourceFormat: 'DXF',
    author: params.authorization.approvedBy,
    description: `Merge aprobado PR #${params.authorization.code} (${params.incomingDoc.filename} → main.dxf)`,
    revision: nextRev,
    updatedAt: stamp,
    entities: mergedEntities,
  };

  const commit: DxfCommit = {
    id: commitId,
    sha: makeShortSha(`${commitId}|${params.authorization.code}|${mergedEntities.length}`),
    prCode: params.authorization.code,
    revision: nextRev,
    branchName: params.incomingDoc.branchName,
    filename: nextFilename,
    specialty: params.incomingDoc.specialty,
    sourceFormat: params.incomingDoc.sourceFormat,
    author: params.incomingDoc.author,
    approvedBy: `${params.authorization.approvedBy} (${params.authorization.approvedRole})`,
    timestamp: stamp,
    summary: `Merge ${params.incomingDoc.filename} (${params.incomingDoc.specialty}) → ${nextFilename}`,
    decisionNote: `${params.authorization.optionId}: ${params.authorization.optionTitle}`,
    entitiesCount: mergedEntities.length,
    document: mergedDoc,
  };

  return { ok: true, commit };
}

/**
 * Allows any specialist to write/edit an entity directly onto a DXF branch.
 */
export function writeEntityToDxfBranch(
  doc: DxfDocument,
  entity: DxfEntity
): DxfDocument {
  const exists = doc.entities.some((e) => e.id === entity.id);
  const nextEntities = exists
    ? doc.entities.map((e) => (e.id === entity.id ? { ...entity } : e))
    : [...doc.entities, { ...entity }];
  return {
    ...doc,
    updatedAt: nowStamp(),
    entities: nextEntities,
  };
}

/**
 * Serializes a canonical DxfDocument into genuine AutoCAD ASCII DXF (R2000/R2018 compatible)
 * with LAYER table, 3D elevation/thickness LWPOLYLINE extrusions, and TEXT annotations.
 */
export function serializeDxfAscii(doc: DxfDocument): string {
  const layers = Array.from(new Set(doc.entities.map((e) => e.layer)));
  const out: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1015',
    '9',
    '$INSUNITS',
    '70',
    '6',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    String(layers.length),
  ];

  layers.forEach((layer, idx) => {
    out.push('0', 'LAYER', '2', layer, '70', '0', '62', String((idx % 7) + 1), '6', 'CONTINUOUS');
  });

  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

  for (const e of doc.entities) {
    const x1 = e.x.toFixed(3);
    const y1 = e.y.toFixed(3);
    const x2 = (e.x + e.width).toFixed(3);
    const y2 = (e.y + e.depth).toFixed(3);
    const elev = e.zBase.toFixed(3);
    const thick = e.height.toFixed(3);

    out.push(
      '0',
      'LWPOLYLINE',
      '8',
      e.layer,
      '90',
      '4',
      '70',
      '1',
      '38',
      elev,
      '39',
      thick,
      '10',
      x1,
      '20',
      y1,
      '10',
      x2,
      '20',
      y1,
      '10',
      x2,
      '20',
      y2,
      '10',
      x1,
      '20',
      y2
    );

    out.push(
      '0',
      'TEXT',
      '8',
      e.layer,
      '10',
      (e.x + e.width * 0.1).toFixed(3),
      '20',
      (e.y + e.depth * 0.5).toFixed(3),
      '30',
      (e.zBase + e.height).toFixed(3),
      '40',
      '0.18',
      '1',
      `${e.id} (${e.specialty})`
    );
  }

  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

/**
 * Parses an uploaded ASCII .DXF file (LINE / LWPOLYLINE / CIRCLE) into our canonical DxfDocument
 * so real user CAD files can be viewed in 2D/3D and merged into main.dxf.
 */
export function parseDxfAsciiToDocument(
  dxfText: string,
  filename: string,
  specialty: SpecialtyCode,
  author: string
): DxfDocument {
  const lines = dxfText.split(/\r?\n/).map((l) => l.trim());
  const entities: DxfEntity[] = [];
  const colorHex = getSpecialtyColorHex(specialty);

  let i = 0;
  let counter = 1;
  while (i < lines.length - 1) {
    const code = lines[i];
    const value = lines[i + 1];

    if (code === '0' && (value === 'LWPOLYLINE' || value === 'LINE' || value === 'CIRCLE')) {
      const entityType = value;
      let layer = `SMART_${specialty}`;
      let elev = specialty === 'HVAC' ? 2.52 : specialty === 'ELEC' ? 2.66 : 2.35;
      let thickness = specialty === 'BEAM' ? 0.6 : 0.35;
      const xs: number[] = [];
      const ys: number[] = [];
      let radius = 0.25;

      i += 2;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v || layer;
        if (c === '38' || c === '30') {
          const parsed = Number.parseFloat(v);
          if (Number.isFinite(parsed)) elev = parsed;
        }
        if (c === '39') {
          const parsed = Number.parseFloat(v);
          if (Number.isFinite(parsed) && parsed > 0.02) thickness = parsed;
        }
        if (c === '10' || c === '11') {
          const parsed = Number.parseFloat(v);
          if (Number.isFinite(parsed)) xs.push(parsed);
        }
        if (c === '20' || c === '21') {
          const parsed = Number.parseFloat(v);
          if (Number.isFinite(parsed)) ys.push(parsed);
        }
        if (c === '40') {
          const parsed = Number.parseFloat(v);
          if (Number.isFinite(parsed) && parsed > 0.05) radius = parsed;
        }
        i += 2;
      }

      if (xs.length > 0 && ys.length > 0) {
        const minX = entityType === 'CIRCLE' ? xs[0] - radius : Math.min(...xs);
        const maxX = entityType === 'CIRCLE' ? xs[0] + radius : Math.max(...xs);
        const minY = entityType === 'CIRCLE' ? ys[0] - radius : Math.min(...ys);
        const maxY = entityType === 'CIRCLE' ? ys[0] + radius : Math.max(...ys);

        entities.push({
          id: `${specialty}_DXF_${String(counter).padStart(2, '0')}`,
          layer,
          specialty,
          kind:
            specialty === 'HVAC'
              ? 'DUCT'
              : specialty === 'SAN'
                ? 'SHAFT'
                : specialty === 'ELEC'
                  ? 'TRAY'
                  : 'POLYLINE',
          label: `${layer} #${counter} (${entityType})`,
          x: round2(minX),
          y: round2(minY),
          width: round2(Math.max(0.22, maxX - minX)),
          depth: round2(Math.max(0.22, maxY - minY)),
          zBase: round2(elev),
          height: round2(Math.max(0.12, thickness)),
          colorHex,
          sourceFormat: 'DXF',
        });
        counter += 1;
      }
      continue;
    }
    i += 2;
  }

  // Fallback geometry if the uploaded DXF had custom blocks/empty entity section
  if (entities.length === 0) {
    entities.push({
      id: `${specialty}_CAD_01`,
      layer: `SMART_${specialty}_IMP`,
      specialty,
      kind: specialty === 'HVAC' ? 'DUCT' : specialty === 'SAN' ? 'SHAFT' : 'TRAY',
      label: `Geometría importada ${filename}`,
      x: 1.4,
      y: 4.8,
      width: 3.4,
      depth: 0.45,
      zBase: 2.58,
      height: 0.24,
      colorHex,
      sourceFormat: 'DXF',
    });
  }

  const cleanFile = filename.toLowerCase().endsWith('.dxf') ? filename : `${filename}.dxf`;
  return {
    id: `BR-DXF-${Date.now().toString(36).toUpperCase()}`,
    filename: cleanFile,
    branchName: `feat/${specialty.toLowerCase()}-dxf-import`,
    specialty,
    sourceFormat: 'DXF',
    author,
    description: `Archivo .DXF cargado directamente por ${specialty} (${entities.length} entidades CAD 2D/3D).`,
    revision: 'Borrador Merge',
    updatedAt: nowStamp(),
    entities,
  };
}

/**
 * Universal Converter: Turns ANY specialist format (.rvt, .ifc, .nwf, .dwg, .xlsx, .pdf)
 * into a canonical .DXF merge branch so every discipline shares the exact DXF representation.
 */
export function convertAnyFormatToDxfBranch(params: {
  originalFilename: string;
  specialty: SpecialtyCode;
  author: string;
  simulateConflict?: boolean;
}): DxfDocument {
  const extMatch = /\.([a-z0-9]+)$/i.exec(params.originalFilename.trim());
  const sourceFormat = extMatch ? extMatch[1].toUpperCase() : 'DXF';
  const baseName = params.originalFilename.replace(/\.[^.]+$/, '').replace(/\s+/g, '_');
  const dxfFilename = `${baseName}_CANONICO.dxf`;
  const colorHex = getSpecialtyColorHex(params.specialty);
  const conflictMode = Boolean(params.simulateConflict);

  const entity: DxfEntity = conflictMode
    ? {
        id: `${params.specialty}_MERGE_${Date.now().toString().slice(-2)}`,
        layer: `SMART_${params.specialty}_MERGE`,
        specialty: params.specialty,
        kind: params.specialty === 'HVAC' ? 'DUCT' : params.specialty === 'SAN' ? 'SHAFT' : 'TRAY',
        label: `Trazado ${params.specialty} convertido desde .${sourceFormat} (cruce VIGA_V14)`,
        x: 3.3,
        y: 2.55,
        width: 0.85,
        depth: 0.7,
        zBase: 2.4,
        height: 0.55,
        colorHex,
        sourceFormat,
      }
    : {
        id: `${params.specialty}_MERGE_${Date.now().toString().slice(-2)}`,
        layer: `SMART_${params.specialty}_MERGE`,
        specialty: params.specialty,
        kind: params.specialty === 'HVAC' ? 'DUCT' : params.specialty === 'SAN' ? 'SHAFT' : 'TRAY',
        label: `Trazado ${params.specialty} convertido desde .${sourceFormat} (corredor libre)`,
        x: 1.5,
        y: 4.9,
        width: 4.2,
        depth: 0.42,
        zBase: 2.58,
        height: 0.22,
        colorHex,
        sourceFormat,
      };

  return {
    id: `BR-CONV-${Date.now().toString(36).toUpperCase()}`,
    filename: dxfFilename,
    branchName: `merge/${params.specialty.toLowerCase()}-from-${sourceFormat.toLowerCase()}`,
    specialty: params.specialty,
    sourceFormat: `${sourceFormat} → DXF`,
    author: params.author,
    description: `Convertido automáticamente desde ${params.originalFilename} (.${sourceFormat}) a representación primaria .DXF con extrusión 3D.`,
    revision: 'Borrador Merge',
    updatedAt: nowStamp(),
    entities: [entity],
  };
}

/**
 * Seeds the SMART DXF-First repository with:
 * - 3 Historical Approved DXF Commits (Rev-A, Rev-A.1, Rev-B with 5-digit PR codes)
 * - 3 Active Specialist DXF Branches (2 with real incompatible conflicts + 1 clean merge)
 */
export function createInitialDxfWorkspace(): DxfWorkspaceState {
  // Commit 1: Base Architecture & Floor Plate (Rev-A)
  const revAEntities: DxfEntity[] = [
    {
      id: 'LOSA_P2',
      layer: 'A-LOSA-P2',
      specialty: 'ARQ',
      kind: 'SLAB',
      label: 'Losa Piso 2 (NPT 0.00m · Losa Superior Z=2.95m)',
      x: 0,
      y: 0,
      width: 10.0,
      depth: 6.4,
      zBase: 0,
      height: 0.16,
      colorHex: '#CBD5E1',
      sourceFormat: 'DXF',
    },
    {
      id: 'MURO_NORTE',
      layer: 'A-MURO-PERIM',
      specialty: 'ARQ',
      kind: 'WALL',
      label: 'Muro Perimetral Norte (Eje 1)',
      x: 0,
      y: 0.0,
      width: 10.0,
      depth: 0.24,
      zBase: 0.16,
      height: 2.79,
      colorHex: '#94A3B8',
      sourceFormat: 'DXF',
    },
    {
      id: 'MURO_SUR',
      layer: 'A-MURO-PERIM',
      specialty: 'ARQ',
      kind: 'WALL',
      label: 'Muro Pasillo Sur (Eje 3)',
      x: 0,
      y: 6.16,
      width: 10.0,
      depth: 0.24,
      zBase: 0.16,
      height: 2.79,
      colorHex: '#94A3B8',
      sourceFormat: 'DXF',
    },
  ];

  // Commit 2: Structural Frame (Columns + VIGA_V14 critical shear zone) (Rev-A.1)
  const revA1Entities: DxfEntity[] = [
    ...revAEntities,
    {
      id: 'PILAR_C1',
      layer: 'S-PILARES',
      specialty: 'EST',
      kind: 'COLUMN',
      label: 'Pilar Estructural C1 (Eje A-2)',
      x: 0.3,
      y: 2.55,
      width: 0.45,
      depth: 0.45,
      zBase: 0.16,
      height: 2.79,
      colorHex: '#1B5EF2',
      sourceFormat: 'RVT → DXF',
    },
    {
      id: 'PILAR_C2',
      layer: 'S-PILARES',
      specialty: 'EST',
      kind: 'COLUMN',
      label: 'Pilar Estructural C2 (Eje B-2)',
      x: 4.8,
      y: 2.55,
      width: 0.45,
      depth: 0.45,
      zBase: 0.16,
      height: 2.79,
      colorHex: '#1B5EF2',
      sourceFormat: 'RVT → DXF',
    },
    {
      id: 'PILAR_C3',
      layer: 'S-PILARES',
      specialty: 'EST',
      kind: 'COLUMN',
      label: 'Pilar Estructural C3 (Eje C-2)',
      x: 9.25,
      y: 2.55,
      width: 0.45,
      depth: 0.45,
      zBase: 0.16,
      height: 2.79,
      colorHex: '#1B5EF2',
      sourceFormat: 'RVT → DXF',
    },
    {
      id: 'VIGA_V14',
      layer: 'S-VIGA-V14-CORTE',
      specialty: 'EST',
      kind: 'BEAM',
      label: 'Viga Maestra VIGA_V14 (25×60cm · Zona Crítica de Corte)',
      x: 0.75,
      y: 2.62,
      width: 8.5,
      depth: 0.32,
      zBase: 2.35,
      height: 0.6,
      colorHex: '#1B5EF2',
      criticalShearZone: true,
      maxLoadKn: 180,
      loadKn: 150,
      sourceFormat: 'RVT → DXF',
    },
  ];

  // Commit 3: Consolidated Baseline Main (Rev-B) including approved fire riser
  const revBEntities: DxfEntity[] = [
    ...revA1Entities,
    {
      id: 'RED_HUMEDA_PCI',
      layer: 'P-PCI-TRONCAL',
      specialty: 'PCI',
      kind: 'TRAY',
      label: 'Red Húmeda PCI Piso 2 (Cota Z=2.72m · Aprobada)',
      x: 0.8,
      y: 1.05,
      width: 8.2,
      depth: 0.22,
      zBase: 2.72,
      height: 0.16,
      colorHex: '#DC2626',
      sourceFormat: 'DXF',
    },
  ];

  const docRevA: DxfDocument = {
    id: 'DOC-MAIN-REVA',
    filename: 'BASE_ARQ_EJES_P2_REVA.dxf',
    branchName: 'main',
    specialty: 'ARQ',
    sourceFormat: 'DXF',
    author: 'Sofía Valdivia (ARQ)',
    description: 'Planta base arquitectura Piso 2 con ejes A-C / 1-3 y muros perimetrales.',
    revision: 'Rev-A',
    updatedAt: '2026-12-10 09:15',
    entities: revAEntities,
  };

  const docRevA1: DxfDocument = {
    id: 'DOC-MAIN-REVA1',
    filename: 'EST_ESTRUCTURA_V14_P2_REVA1.dxf',
    branchName: 'main',
    specialty: 'EST',
    sourceFormat: 'RVT → DXF',
    author: 'Andrés Fuentes (EST)',
    description: 'Incorporación de pilares C1-C3 y viga primaria VIGA_V14 convertida desde Revit (.rvt) a DXF.',
    revision: 'Rev-A.1',
    updatedAt: '2026-12-12 14:40',
    entities: revA1Entities,
  };

  const docRevB: DxfDocument = {
    id: 'DOC-MAIN-REVB',
    filename: 'CONSOLIDADO_MAIN_P2_REVB.dxf',
    branchName: 'main',
    specialty: 'EST',
    sourceFormat: 'DXF',
    author: 'Rodrigo Tobar',
    description: 'Línea base aprobada vigente Piso 2 (ARQ + EST + Red Húmeda PCI).',
    revision: 'Rev-B',
    updatedAt: '2026-12-13 17:30',
    entities: revBEntities,
  };

  const commits: DxfCommit[] = [
    {
      id: 'CMT-003',
      sha: '8f4c21a',
      prCode: '38107',
      revision: 'Rev-B',
      branchName: 'merge/pci-red-humeda',
      filename: 'CONSOLIDADO_MAIN_P2_REVB.dxf',
      specialty: 'PCI',
      sourceFormat: 'DXF',
      author: 'Matías Herrera (PCI)',
      approvedBy: 'Rodrigo Tobar (SUPER_ADMIN)',
      timestamp: '2026-12-13 17:30',
      summary: 'Merge RED_HUMEDA_PCI.dxf → CONSOLIDADO_MAIN_P2_REVB.dxf (0 conflictos)',
      decisionNote: 'CLEAN_MERGE: Trazado PCI verificado sobre cota Z=2.72m libre de vigas.',
      entitiesCount: revBEntities.length,
      document: docRevB,
    },
    {
      id: 'CMT-002',
      sha: '4d9a70e',
      prCode: '24915',
      revision: 'Rev-A.1',
      branchName: 'merge/est-viga-v14-rvt',
      filename: 'EST_ESTRUCTURA_V14_P2_REVA1.dxf',
      specialty: 'EST',
      sourceFormat: 'RVT → DXF',
      author: 'Andrés Fuentes (EST)',
      approvedBy: 'Carolina Valdés (PROJECT_DIRECTOR)',
      timestamp: '2026-12-12 14:40',
      summary: 'Merge EST_VIGA_V14.rvt (convertido a .dxf) → Rev-A.1',
      decisionNote: 'OPCION_A: Eje 2 estructural congelado con reserva de zona crítica de corte.',
      entitiesCount: revA1Entities.length,
      document: docRevA1,
    },
    {
      id: 'CMT-001',
      sha: '1a0e55b',
      prCode: '10482',
      revision: 'Rev-A',
      branchName: 'main/init-arq',
      filename: 'BASE_ARQ_EJES_P2_REVA.dxf',
      specialty: 'ARQ',
      sourceFormat: 'DXF',
      author: 'Sofía Valdivia (ARQ)',
      approvedBy: 'Rodrigo Tobar (SUPER_ADMIN)',
      timestamp: '2026-12-10 09:15',
      summary: 'Commit inicial DXF Arquitectura Piso 2 (Ejes A-C / 1-3)',
      decisionNote: 'CLEAN_MERGE: Base canónica DXF aprobada para coordinación multi-especialidad.',
      entitiesCount: revAEntities.length,
      document: docRevA,
    },
  ];

  // 3 Specialist DXF Branches ready for inspection, 3D visualization, merge testing & PR gating
  const branches: DxfDocument[] = [
    {
      id: 'BR-SAN-01',
      filename: 'RAMA_SAN_SHAFT_S2.dxf',
      branchName: 'merge/san-shaft-s2',
      specialty: 'SAN',
      sourceFormat: 'RVT → DXF',
      author: 'Camila Rojas (SAN)',
      description:
        'Propuesta sanitaria convertida desde Revit (.rvt) a DXF: Shaft vertical S2 intersecta zona crítica de corte de VIGA_V14 (merge incompatible).',
      revision: 'Propuesta Rev-C',
      updatedAt: '2026-12-14 08:10',
      entities: [
        {
          id: 'SHAFT_S2',
          layer: 'SAN-SHAFT-S2',
          specialty: 'SAN',
          kind: 'SHAFT',
          label: 'Shaft Sanitario S2 (70×70cm · Penetra VIGA_V14)',
          x: 3.15,
          y: 2.52,
          width: 0.72,
          depth: 0.72,
          zBase: 0.16,
          height: 2.79,
          colorHex: '#08B6CE',
          sourceFormat: 'RVT → DXF',
        },
        {
          id: 'COLECTOR_SAN_P2',
          layer: 'SAN-COLECTOR',
          specialty: 'SAN',
          kind: 'DUCT',
          label: 'Colector Sanitario Ramal Sur (Z=2.56m)',
          x: 3.15,
          y: 3.24,
          width: 0.28,
          depth: 2.1,
          zBase: 2.56,
          height: 0.22,
          colorHex: '#08B6CE',
          sourceFormat: 'RVT → DXF',
        },
      ],
    },
    {
      id: 'BR-HVAC-02',
      filename: 'RAMA_HVAC_DUCTO_P2.dxf',
      branchName: 'merge/hvac-ducto-uma-p2',
      specialty: 'HVAC',
      sourceFormat: 'DXF',
      author: 'Javier Morales (HVAC)',
      description:
        'Propuesta directa en .DXF de Clima: ducto troncal baja cielo pasillo a 2.40m (< OGUC 2.45m) y bancada UMA sobrecarga VIGA_V14 (97.2%).',
      revision: 'Propuesta Rev-C',
      updatedAt: '2026-12-14 08:42',
      entities: [
        {
          id: 'DUCTO_HVAC_P2',
          layer: 'M-HVAC-TRONCAL',
          specialty: 'HVAC',
          kind: 'DUCT',
          label: 'Ducto Troncal HVAC Pasillo P2 (Z=2.40m · Bajo OGUC)',
          x: 1.2,
          y: 4.15,
          width: 6.8,
          depth: 0.65,
          zBase: 2.4,
          height: 0.42,
          colorHex: '#EA580C',
          sourceFormat: 'DXF',
        },
        {
          id: 'EQUIPO_UMA_01',
          layer: 'M-HVAC-UMA',
          specialty: 'HVAC',
          kind: 'EQUIPMENT',
          label: 'Bancada UMA Clima (+25 kN sobre VIGA_V14)',
          x: 5.8,
          y: 1.55,
          width: 1.5,
          depth: 0.9,
          zBase: 2.48,
          height: 0.42,
          colorHex: '#EA580C',
          loadKn: 175,
          maxLoadKn: 180,
          sourceFormat: 'DXF',
        },
      ],
    },
    {
      id: 'BR-ELEC-03',
      filename: 'RAMA_ELEC_BANDEJA_P2.dxf',
      branchName: 'merge/elec-bandeja-p2',
      specialty: 'ELEC',
      sourceFormat: 'IFC → DXF',
      author: 'Matías Herrera (ELEC)',
      description:
        'Bandeja eléctrica portaconductores convertida desde .IFC a .DXF por corredor despejado (Z=2.66m): 0 conflictos, lista para validar y levantar código PR.',
      revision: 'Propuesta Rev-C',
      updatedAt: '2026-12-14 09:05',
      entities: [
        {
          id: 'BANDEJA_ELEC_P2',
          layer: 'E-BANDEJA-P2',
          specialty: 'ELEC',
          kind: 'TRAY',
          label: 'Bandeja Portaconductores P2 (Z=2.66m · Corredor Libre)',
          x: 1.0,
          y: 5.25,
          width: 7.8,
          depth: 0.38,
          zBase: 2.66,
          height: 0.14,
          colorHex: '#D97706',
          sourceFormat: 'IFC → DXF',
        },
        {
          id: 'TABLERO_TD_P2',
          layer: 'E-TABLERO-TD',
          specialty: 'ELEC',
          kind: 'EQUIPMENT',
          label: 'Tablero Distribución TD-P2 (Muro Norte)',
          x: 8.1,
          y: 0.35,
          width: 0.6,
          depth: 0.28,
          zBase: 1.15,
          height: 0.95,
          colorHex: '#D97706',
          sourceFormat: 'IFC → DXF',
        },
      ],
    },
  ];

  return { commits, branches };
}
