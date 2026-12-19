import type {
  BBox2D,
  ChangeProposalRequest,
  DeterministicReport,
  IngestionResult,
  LoadCheck,
  PlenumCheck,
  ProjectElement,
  ProjectState,
  RankedOption,
  ShapelyClash,
} from '../types/smartcota';
import { CLASH_CRIMSON, getSpecialtyPalette, PROPOSAL_AMBER } from './colors';

export interface BBoxIntersectionResult {
  overlaps: boolean;
  overlap_x_cm: number;
  overlap_y_cm: number;
  clearance_cm: number;
  overlap_bbox: BBox2D | null;
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * Exact 2D rectangle intersection replicating Shapely Box intersection logic.
 */
export function computeBBoxIntersection(a: BBox2D, b: BBox2D): BBoxIntersectionResult {
  const ax1 = a.x;
  const ay1 = a.y;
  const ax2 = a.x + a.w;
  const ay2 = a.y + a.h;

  const bx1 = b.x;
  const by1 = b.y;
  const bx2 = b.x + b.w;
  const by2 = b.y + b.h;

  const ix1 = Math.max(ax1, bx1);
  const iy1 = Math.max(ay1, by1);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);

  const overlapX = ix2 - ix1;
  const overlapY = iy2 - iy1;

  if (overlapX > 1e-6 && overlapY > 1e-6) {
    return {
      overlaps: true,
      overlap_x_cm: round2(overlapX * 100),
      overlap_y_cm: round2(overlapY * 100),
      clearance_cm: 0,
      overlap_bbox: {
        x: round2(ix1),
        y: round2(iy1),
        w: round2(overlapX),
        h: round2(overlapY),
      },
    };
  }

  const gapX = Math.max(0, Math.max(ax1 - bx2, bx1 - ax2));
  const gapY = Math.max(0, Math.max(ay1 - by2, by1 - ay2));
  const distM = Math.hypot(gapX, gapY);

  return {
    overlaps: false,
    overlap_x_cm: 0,
    overlap_y_cm: 0,
    clearance_cm: round2(distM * 100),
    overlap_bbox: null,
  };
}

/**
 * Sanitary slope (2%), pipe diameter (0.11m), fitting allowance (0.06m), and direct Z drop check
 * against OGUC minimum clear height (2.45m) and HVAC plenum range (2.60-2.90m).
 */
export function evaluateSanitaryPlenum(params: {
  element: ProjectElement;
  delta_x_m: number;
  delta_y_m: number;
  delta_z_m: number;
  min_clear_height_m: number;
  hvac_plenum_range_m?: [number, number];
}): PlenumCheck {
  const {
    element,
    delta_x_m,
    delta_y_m,
    delta_z_m,
    min_clear_height_m,
    hvac_plenum_range_m = [2.6, 2.9],
  } = params;

  const slopePct = 2.0;
  const pipeDiameterM = 0.11;
  const fittingAllowanceM = 0.06;

  const isCeilingOrDuct = element.kind === 'ceiling' || element.kind === 'duct';
  const isShaft = element.kind === 'shaft';

  const horizontalRunM = Math.hypot(delta_x_m, delta_y_m);
  let verticalDropM = 0;
  let resultingClearHeightM = element.clear_height_min_m
    ? Math.max(element.elevation_z_m, 2.6)
    : 2.6;

  if (isCeilingOrDuct) {
    // Direct vertical ceiling / duct shift
    const baseClear = element.elevation_z_m;
    verticalDropM = Math.abs(Math.min(0, delta_z_m));
    resultingClearHeightM = round2(baseClear + delta_z_m);
  } else if (isShaft && (horizontalRunM > 0.001 || Math.abs(delta_z_m) > 0.001)) {
    // Horizontal sanitary reroute drop: diameter + fittings + 2% slope * run + direct deltaZ
    const slopeDrop = horizontalRunM * (slopePct / 100);
    const rerouteDrop = horizontalRunM > 0.001 ? pipeDiameterM + fittingAllowanceM + slopeDrop : 0;
    verticalDropM = rerouteDrop + Math.abs(Math.min(0, delta_z_m));
    // Under slab 3.20m -> sanitary band drops below 2.90m into HVAC plenum and potentially ceiling
    const baseCeilingZ = 2.6;
    const sanitaryBottomZ = round2(3.05 - verticalDropM);
    // If sanitary reroute dips below 2.60m, ceiling must drop with it
    resultingClearHeightM =
      sanitaryBottomZ < baseCeilingZ
        ? round2(sanitaryBottomZ - 0.05)
        : round2(baseCeilingZ + Math.min(0, delta_z_m));
  } else {
    resultingClearHeightM = round2(2.6 + Math.min(0, delta_z_m));
    verticalDropM = Math.abs(Math.min(0, delta_z_m));
  }

  const violatesOguc = resultingClearHeightM < min_clear_height_m - 1e-6;
  const invadesHvac =
    (isCeilingOrDuct && delta_z_m < -0.02) ||
    (isShaft && horizontalRunM > 0.05) ||
    resultingClearHeightM < hvac_plenum_range_m[0];

  let invasionBand: [number, number] | null = null;
  if (violatesOguc) {
    invasionBand = [resultingClearHeightM, min_clear_height_m];
  } else if (invadesHvac) {
    invasionBand = [
      Math.max(resultingClearHeightM, hvac_plenum_range_m[0]),
      Math.min(hvac_plenum_range_m[1], hvac_plenum_range_m[0] + Math.max(0.12, verticalDropM)),
    ];
  }

  return {
    evaluated: isCeilingOrDuct || isShaft || Math.abs(delta_z_m) > 0.001,
    slope_pct: slopePct,
    pipe_diameter_m: pipeDiameterM,
    fitting_allowance_m: fittingAllowanceM,
    vertical_drop_cm: round2(verticalDropM * 100),
    resulting_clear_height_m: resultingClearHeightM,
    min_clear_height_m,
    hvac_plenum_range_m,
    invades_hvac_plenum: invadesHvac,
    violates_oguc_height: violatesOguc,
    invasion_band_z_m: invasionBand,
  };
}

/**
 * Structural load check: (current_load_kn + delta_load_kn) / max_load_kn > 0.90
 */
export function evaluateStructuralLoad(params: {
  element_id: string;
  current_load_kn: number;
  delta_load_kn: number;
  max_load_kn: number;
  limit_pct?: number;
}): LoadCheck {
  const { element_id, current_load_kn, delta_load_kn, max_load_kn, limit_pct = 90 } = params;
  const resulting = round2(current_load_kn + delta_load_kn);
  const utilization = max_load_kn > 0 ? round2((resulting / max_load_kn) * 100) : 0;
  return {
    evaluated: max_load_kn > 0,
    element_id,
    current_load_kn,
    delta_load_kn,
    resulting_load_kn: resulting,
    max_load_kn,
    utilization_pct: utilization,
    limit_pct,
    exceeds_limit: utilization > limit_pct,
  };
}

/**
 * Deterministic scoring and ranking for engineering resolution options.
 */
export function rankEngineeringOptions(options: Omit<RankedOption, 'rank' | 'score'>[]): RankedOption[] {
  const viabilityScore: Record<RankedOption['technical_viability'], number> = {
    ALTA: 50,
    MEDIA: 30,
    BAJA: 10,
  };
  const regScore: Record<RankedOption['regulatory_status'], number> = {
    COMPLIANT: 40,
    CONDITIONAL: 20,
    NON_COMPLIANT: -25,
  };

  const scored = options.map((opt) => {
    const costPenalty = Math.min(25, opt.cost_usd / 300);
    const delayPenalty = Math.min(20, opt.delay_days * 2.2);
    const score = round2(
      viabilityScore[opt.technical_viability] +
        regScore[opt.regulatory_status] -
        costPenalty -
        delayPenalty
    );
    return { ...opt, score, rank: 1 };
  });

  scored.sort((a, b) => b.score - a.score || a.cost_usd - b.cost_usd || a.delay_days - b.delay_days);
  return scored.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Full deterministic audit for a ChangeProposalRequest against current ProjectState.
 */
export function runDeterministicAudit(
  state: ProjectState,
  proposal: ChangeProposalRequest
): DeterministicReport {
  const target =
    state.elements.find((el) => el.id === proposal.element_id) ?? state.elements[0];

  const proposedBBox: BBox2D = {
    x: round2(target.bbox_2d.x + proposal.delta_x_m),
    y: round2(target.bbox_2d.y + proposal.delta_y_m),
    w: target.bbox_2d.w,
    h: target.bbox_2d.h,
  };

  const clashes: ShapelyClash[] = [];
  for (const other of state.elements) {
    if (other.id === target.id || other.kind === 'room' || other.kind === 'wall') continue;
    // Only check 2D clash with physical objects in overlapping horizontal plane or structural beams/ducts
    const isSameLevelOrStructural =
      other.level === target.level || other.kind === 'beam' || target.kind === 'shaft';
    if (!isSameLevelOrStructural) continue;
    if (target.kind === 'ceiling' && other.kind === 'beam') continue;

    const inter = computeBBoxIntersection(proposedBBox, other.bbox_2d);
    const zTargetBottom = target.elevation_z_m + proposal.delta_z_m;
    const zTargetTop = zTargetBottom + target.height_m;
    const zOtherBottom = other.elevation_z_m;
    const zOtherTop = zOtherBottom + other.height_m;
    const zOverlaps = Math.min(zTargetTop, zOtherTop) - Math.max(zTargetBottom, zOtherBottom) > 0.005;

    // For shaft vs beam (2D plan intersection across vertical shaft) always evaluate 2D clash
    const effectiveOverlap =
      inter.overlaps && (target.kind === 'shaft' || other.kind === 'beam' || zOverlaps);

    if (effectiveOverlap || (other.kind === 'beam' && target.kind === 'shaft')) {
      clashes.push({
        target_element_id: target.id,
        colliding_element_id: other.id,
        colliding_specialty: other.specialty,
        overlaps: effectiveOverlap,
        overlap_x_cm: effectiveOverlap ? inter.overlap_x_cm : 0,
        overlap_y_cm: effectiveOverlap ? inter.overlap_y_cm : 0,
        clearance_cm: effectiveOverlap ? 0 : inter.clearance_cm,
        overlap_bbox: effectiveOverlap ? inter.overlap_bbox : null,
        violates_critical_shear: Boolean(effectiveOverlap && other.critical_shear_zone),
      });
    }
  }

  const plenum = evaluateSanitaryPlenum({
    element: target,
    delta_x_m: proposal.delta_x_m,
    delta_y_m: proposal.delta_y_m,
    delta_z_m: proposal.delta_z_m,
    min_clear_height_m: state.oguc_clear_height_min_m,
  });

  // Load evaluation: target itself if structural, or colliding beam / VIGA_V14
  const beamRef =
    (target.max_load_kn ? target : null) ??
    state.elements.find((e) => e.id === 'VIGA_V14') ??
    state.elements.find((e) => Boolean(e.max_load_kn));

  const inducedLoad =
    target.max_load_kn
      ? proposal.delta_load_kn
      : clashes.some((c) => c.violates_critical_shear)
        ? Math.max(proposal.delta_load_kn, 18)
        : proposal.delta_load_kn;

  const load = evaluateStructuralLoad({
    element_id: beamRef ? beamRef.id : target.id,
    current_load_kn: beamRef?.current_load_kn ?? 0,
    delta_load_kn: inducedLoad,
    max_load_kn: beamRef?.max_load_kn ?? 180,
    limit_pct: 90,
  });

  const violatedContracts = new Set<string>();
  const hasPhysicalClash = clashes.some((c) => c.overlaps);
  if (hasPhysicalClash || load.exceeds_limit) {
    state.contracts
      .filter((c) => c.owner_specialty === 'EST' || c.element_ids.includes('VIGA_V14'))
      .forEach((c) => violatedContracts.add(c.id));
  }
  if (plenum.violates_oguc_height || plenum.invades_hvac_plenum) {
    state.contracts
      .filter((c) => c.id === 'CTR_CIELO_P2' || c.parameter.includes('altura'))
      .forEach((c) => violatedContracts.add(c.id));
  }

  const hasHardConflict = hasPhysicalClash || plenum.violates_oguc_height || load.exceeds_limit;

  const summaryParts: string[] = [];
  const mainClash = clashes.find((c) => c.overlaps);
  if (mainClash) {
    summaryParts.push(
      `Choque 2D entre ${mainClash.target_element_id} y ${mainClash.colliding_element_id} (${mainClash.overlap_x_cm}×${mainClash.overlap_y_cm} cm${mainClash.violates_critical_shear ? ', zona crítica de corte' : ''}).`
    );
  }
  if (plenum.violates_oguc_height) {
    summaryParts.push(
      `Altura libre resultante ${plenum.resulting_clear_height_m.toFixed(2)} m incumple mínimo OGUC (${plenum.min_clear_height_m.toFixed(2)} m).`
    );
  } else if (plenum.invades_hvac_plenum) {
    summaryParts.push(
      `Desvío sanitario/cielo invade pleno HVAC (${plenum.hvac_plenum_range_m[0].toFixed(2)}–${plenum.hvac_plenum_range_m[1].toFixed(2)} m, bajada ${plenum.vertical_drop_cm} cm).`
    );
  }
  if (load.exceeds_limit) {
    summaryParts.push(
      `Sobrecarga en ${load.element_id}: ${load.resulting_load_kn}/${load.max_load_kn} kN (${load.utilization_pct}% > límite ${load.limit_pct}%).`
    );
  }
  if (summaryParts.length === 0) {
    summaryParts.push(
      `Sin choque físico duro ni sobrecarga sobre el 90%. Holguras y cota libre (${plenum.resulting_clear_height_m.toFixed(2)} m) dentro de tolerancia.`
    );
  }

  const reportBase: DeterministicReport = {
    verdict: hasHardConflict ? 'CONFLICTO FÍSICO' : 'SIN CHOQUE DURO',
    has_hard_conflict: hasHardConflict,
    clashes,
    plenum,
    load,
    violated_contract_ids: Array.from(violatedContracts),
    conflict_svg: '',
    summary_text: summaryParts.join(' '),
  };

  reportBase.conflict_svg = generateConflictSvg(state, proposal, reportBase);
  return reportBase;
}

/**
 * Generates an official, self-contained architectural SVG conflict diagram
 * (2D plan + vertical Z elevation) suitable for viewing and `.svg` download.
 */
export function generateConflictSvg(
  state: ProjectState,
  proposal: ChangeProposalRequest,
  report: DeterministicReport
): string {
  const scale = 95;
  const originX = 10.4;
  const originY = 3.2;
  const toX = (m: number) => round2((m - originX) * scale);
  const toY = (m: number) => round2((m - originY) * scale);

  const target = state.elements.find((e) => e.id === proposal.element_id);

  const elementsMarkup = state.elements
    .filter((e) => e.kind !== 'room' && e.kind !== 'wall')
    .map((el) => {
      const color = getSpecialtyPalette(el.specialty).hex;
      const rx = toX(el.bbox_2d.x);
      const ry = toY(el.bbox_2d.y);
      const rw = round2(el.bbox_2d.w * scale);
      const rh = round2(el.bbox_2d.h * scale);
      const hatch = el.critical_shear_zone ? 'url(#shearHatch)' : `${color}22`;
      return `
      <g>
        <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${hatch}" stroke="${color}" stroke-width="2" />
        <text x="${rx + 4}" y="${ry + 14}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="${color}">${el.id}</text>
      </g>`;
    })
    .join('');

  let proposalMarkup = '';
  if (target) {
    const px = toX(target.bbox_2d.x + proposal.delta_x_m);
    const py = toY(target.bbox_2d.y + proposal.delta_y_m);
    const pw = round2(target.bbox_2d.w * scale);
    const ph = round2(target.bbox_2d.h * scale);
    const cx1 = toX(target.bbox_2d.x + target.bbox_2d.w / 2);
    const cy1 = toY(target.bbox_2d.y + target.bbox_2d.h / 2);
    const cx2 = px + pw / 2;
    const cy2 = py + ph / 2;
    proposalMarkup = `
      <rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="rgba(217,119,6,0.16)" stroke="${PROPOSAL_AMBER}" stroke-width="2" stroke-dasharray="6 4" />
      <line x1="${cx1}" y1="${cy1}" x2="${cx2}" y2="${cy2}" stroke="${PROPOSAL_AMBER}" stroke-width="2" marker-end="url(#arrowAmber)" />
      <text x="${px + 4}" y="${py - 6}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="${PROPOSAL_AMBER}">PROPUESTA REV-B</text>
    `;
  }

  const clashMarkup = report.clashes
    .filter((c) => c.overlaps && c.overlap_bbox)
    .map((c) => {
      const b = c.overlap_bbox!;
      const cx = toX(b.x);
      const cy = toY(b.y);
      const cw = round2(b.w * scale);
      const ch = round2(b.h * scale);
      return `
      <rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" fill="url(#clashHatch)" stroke="${CLASH_CRIMSON}" stroke-width="2.5" />
      <rect x="${cx - 4}" y="${cy - 24}" width="155" height="19" rx="2" fill="${CLASH_CRIMSON}" />
      <text x="${cx + 4}" y="${cy - 11}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="#FFFFFF">CHOQUE ${c.overlap_x_cm}×${c.overlap_y_cm} cm${c.violates_critical_shear ? ' (CORTE)' : ''}</text>
      `;
    })
    .join('');

  // Elevation Z cut on the right
  const zToY = (z: number) => round2(410 - z * 105);
  const slabY = zToY(state.slab_top_z_m);
  const ogucY = zToY(state.oguc_clear_height_min_m);
  const resY = zToY(report.plenum.resulting_clear_height_m);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 460" width="880" height="460" style="background:#FFFFFF">
  <defs>
    <pattern id="shearHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="8" stroke="#DC2626" stroke-width="1.5" stroke-opacity="0.38" />
    </pattern>
    <pattern id="clashHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <rect width="6" height="6" fill="rgba(220,38,38,0.22)" />
      <line x1="0" y1="0" x2="0" y2="6" stroke="#DC2626" stroke-width="2" />
    </pattern>
    <marker id="arrowAmber" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
      <path d="M0,0 L8,4 L0,8 Z" fill="#D97706" />
    </marker>
  </defs>
  <rect x="0" y="0" width="880" height="36" fill="#0F172A" />
  <text x="16" y="23" font-family="JetBrains Mono, monospace" font-size="12" font-weight="600" fill="#F8FAFC">SMARTCOTA CROQUIS DE CONFLICTO · ${state.project_name} (${state.revision}) · ${report.verdict}</text>
  <rect x="12" y="48" width="540" height="398" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1" />
  <g stroke="#E2E8F0" stroke-width="1">
    <line x1="80" y1="48" x2="80" y2="446" />
    <line x1="220" y1="48" x2="220" y2="446" />
    <line x1="360" y1="48" x2="360" y2="446" />
    <line x1="12" y1="140" x2="552" y2="140" />
    <line x1="12" y1="280" x2="552" y2="280" />
  </g>
  <g transform="translate(30, 50)">
    ${elementsMarkup}
    ${proposalMarkup}
    ${clashMarkup}
  </g>
  <rect x="566" y="48" width="302" height="398" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1" />
  <text x="580" y="70" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600" fill="#0F172A">CORTE VERTICAL (Z)</text>
  <rect x="580" y="${slabY}" width="270" height="16" fill="#334155" />
  <text x="586" y="${slabY - 4}" font-family="JetBrains Mono, monospace" font-size="10" fill="#334155">Losa Superior +${state.slab_top_z_m.toFixed(2)} m</text>
  <rect x="580" y="${zToY(2.9)}" width="270" height="${round2((2.9 - 2.6) * 105)}" fill="rgba(217,119,6,0.16)" stroke="#D97706" stroke-dasharray="4 3" />
  <text x="588" y="${zToY(2.74)}" font-family="JetBrains Mono, monospace" font-size="10" fill="#B45309">Pleno HVAC 2.60–2.90 m</text>
  <line x1="580" y1="${ogucY}" x2="850" y2="${ogucY}" stroke="#DC2626" stroke-width="1.5" stroke-dasharray="5 4" />
  <text x="584" y="${ogucY - 5}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="#DC2626">OGUC Mín. ${state.oguc_clear_height_min_m.toFixed(2)} m</text>
  <line x1="580" y1="${resY}" x2="850" y2="${resY}" stroke="#0284C7" stroke-width="2" />
  <text x="584" y="${resY + 14}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="#0284C7">Cota Resultante: ${report.plenum.resulting_clear_height_m.toFixed(2)} m</text>
  <text x="580" y="432" font-family="JetBrains Mono, monospace" font-size="10" fill="#475569">Carga ${report.load.element_id}: ${report.load.resulting_load_kn}/${report.load.max_load_kn} kN (${report.load.utilization_pct}%)</text>
</svg>`;
}

/**
 * Multi-document / RDI text parser with Anti-Hallucination Guard (RF-01).
 * Flags NEEDS_CLARIFICATION whenever concrete numeric deltas or target elements are missing.
 */
export function parseRdiText(
  text: string,
  sourceLabel = 'RDI Texto Directo',
  requestedBy = 'Coordinación Obra'
): IngestionResult {
  const clean = text.trim();
  const upper = clean.toUpperCase();

  let elementId: string | undefined;
  let level = 'Piso 2';
  let axesRef = 'Eje B / 2-3';
  let discipline: IngestionResult['extracted_entities']['discipline'] = 'ARQ';

  if (upper.includes('SHAFT') || upper.includes('S2') || upper.includes('S-2')) {
    elementId = 'SHAFT_S2';
    level = 'Piso 2–3';
    axesRef = 'Eje B / 2';
    discipline = 'SAN';
  } else if (upper.includes('CIELO') || upper.includes('PASILLO') || upper.includes('HVAC')) {
    elementId = 'CIELO_PASILLO_P2';
    level = 'Piso 2';
    axesRef = 'Pasillo Central A-B';
    discipline = 'ARQ';
  } else if (upper.includes('VIGA') || upper.includes('V14') || upper.includes('V-14')) {
    elementId = 'VIGA_V14';
    level = 'Piso 2';
    axesRef = 'Eje B / 1-3';
    discipline = 'EST';
  }

  // Extract explicit numeric quantities with units (cm, mm, m, kN)
  const cmMatch = clean.match(/([+-]?\d+(?:[.,]\d+)?)\s*cm/i);
  const mmMatch = clean.match(/([+-]?\d+(?:[.,]\d+)?)\s*mm/i);
  const mMatch = clean.match(/([+-]?\d+(?:[.,]\d+)?)\s*m(?![a-z])/i);
  const knMatch = clean.match(/([+-]?\d+(?:[.,]\d+)?)\s*kn/i);

  const parseNum = (raw?: string) => (raw ? parseFloat(raw.replace(',', '.')) : 0);

  let distM = 0;
  let hasSpatialValue = false;
  if (cmMatch) {
    distM = round2(parseNum(cmMatch[1]) / 100);
    hasSpatialValue = true;
  } else if (mmMatch) {
    distM = round2(parseNum(mmMatch[1]) / 1000);
    hasSpatialValue = true;
  } else if (mMatch) {
    distM = round2(parseNum(mMatch[1]));
    hasSpatialValue = true;
  }

  let deltaLoadKn = 0;
  const hasLoadValue = Boolean(knMatch);
  if (knMatch) {
    deltaLoadKn = round2(parseNum(knMatch[1]));
  }

  // Anti-hallucination guard: if element is unknown OR neither spatial delta nor load delta was specified
  if (!elementId || (!hasSpatialValue && !hasLoadValue)) {
    const questions: string[] = [];
    if (!elementId) {
      questions.push(
        '¿Qué elemento específico del proyecto se modifica (ej. SHAFT_S2, CIELO_PASILLO_P2 o VIGA_V14) y en qué eje estructural?'
      );
    }
    if (!hasSpatialValue && !hasLoadValue) {
      questions.push(
        'No se detectaron cotas numéricas (cm/m) ni variación de carga (kN). Indique magnitud exacta y signo del desplazamiento (ΔX, ΔY, ΔZ) o sobrecarga.'
      );
    }
    if (!upper.includes('PISO') && !upper.includes('NIVEL') && !upper.includes('P2')) {
      questions.push('Confirme nivel/piso afectado y si la modificación altera el pleno de instalaciones o la altura libre OGUC.');
    }

    return {
      status: 'NEEDS_CLARIFICATION',
      confidence_pct: elementId ? 48 : 31,
      source_label: sourceLabel,
      extracted_entities: {
        element_id: elementId,
        level: elementId ? level : undefined,
        axes_ref: elementId ? axesRef : undefined,
        discipline,
      },
      clarification_questions: questions,
      raw_excerpt: clean.slice(0, 220),
    };
  }

  let deltaX = 0;
  let deltaY = 0;
  let deltaZ = 0;

  const isLowering =
    upper.includes('BAJAR') ||
    upper.includes('DESCENDER') ||
    upper.includes('REBAJAR') ||
    upper.includes('CIELO') ||
    upper.includes('EJE Z') ||
    upper.includes('COTA Z') ||
    upper.includes('ALTURA');

  if (hasSpatialValue) {
    if (isLowering || elementId === 'CIELO_PASILLO_P2') {
      deltaZ = distM > 0 && upper.includes('BAJAR') ? -distM : distM;
    } else if (upper.includes('EJE Y') || upper.includes('NORTE') || upper.includes('SUR')) {
      deltaY = distM;
    } else {
      deltaX = distM;
    }
  }

  return {
    status: 'EXTRACTED',
    confidence_pct: 94,
    source_label: sourceLabel,
    extracted_entities: {
      element_id: elementId,
      level,
      axes_ref: axesRef,
      discipline,
    },
    extracted_proposal: {
      element_id: elementId,
      delta_x_m: deltaX,
      delta_y_m: deltaY,
      delta_z_m: deltaZ,
      delta_load_kn: deltaLoadKn,
      reason: clean,
      requested_by: requestedBy,
      source_rdi: sourceLabel,
    },
    raw_excerpt: clean.slice(0, 220),
  };
}

/**
 * Generates clean RDI Markdown resolution document for download or inspection.
 */
export function generateRdiMarkdown(params: {
  pr_id: string;
  project_name: string;
  revision: string;
  proposal: ChangeProposalRequest;
  report: DeterministicReport;
  options: RankedOption[];
  selectedOptionId?: string;
  status: string;
  approver?: string;
  justification?: string;
}): string {
  const {
    pr_id,
    project_name,
    revision,
    proposal,
    report,
    options,
    selectedOptionId,
    status,
    approver,
    justification,
  } = params;

  const chosen = options.find((o) => o.option_id === selectedOptionId) ?? options[0];

  return `# RDI de Coordinación Técnica — ${pr_id}

- **Proyecto:** ${project_name} (${revision})
- **Estado PR:** ${status}
- **Elemento Objetivo:** \`${proposal.element_id}\`
- **Propuesta Evaluada:** ΔX=${proposal.delta_x_m} m · ΔY=${proposal.delta_y_m} m · ΔZ=${proposal.delta_z_m} m · ΔCarga=${proposal.delta_load_kn} kN
- **Motivo:** ${proposal.reason}

## 1. Auditoría Determinista (Motor Shapely / Pleno / kN)
- **Veredicto:** **${report.verdict}**
- **Resumen Técnico:** ${report.summary_text}
- **Altura Libre Resultante:** ${report.plenum.resulting_clear_height_m.toFixed(2)} m (Mínimo OGUC: ${report.plenum.min_clear_height_m.toFixed(2)} m)
- **Utilización Estructural (${report.load.element_id}):** ${report.load.resulting_load_kn}/${report.load.max_load_kn} kN (${report.load.utilization_pct}% vs límite ${report.load.limit_pct}%)
- **Contratos Afectados:** ${report.violated_contract_ids.length ? report.violated_contract_ids.join(', ') : 'Ninguno'}

## 2. Matriz de Opciones Rankeadas
| Rank | Opción | Descripción | Viabilidad | Regulatorio | Impacto USD | Atraso |
| --- | --- | --- | --- | --- | ---: | ---: |
${options
  .map(
    (o) =>
      `| #${o.rank} | ${o.option_id} | ${o.title} | ${o.technical_viability} | ${o.regulatory_status} | $${o.cost_usd.toLocaleString('en-US')} | ${o.delay_days} d |`
  )
  .join('\n')}

## 3. Resolución Recomendada / Adoptada
- **Opción Seleccionada:** ${chosen.option_id} — ${chosen.title}
- **Detalle Técnico:** ${chosen.technical_description}
- **Partidas Afectadas:** ${chosen.partidas_afectadas.join(', ')}
${approver ? `- **Aprobador:** ${approver}\n- **Justificación:** ${justification ?? 'Aprobado conforme a evaluación técnica y normativa.'}` : '- **Compuerta Human-in-the-Loop:** Pendiente de firma técnica.'}
`;
}
