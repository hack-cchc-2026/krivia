import type {
  ChangeProposalRequest,
  DeterministicReport,
  ProjectState,
  SpecialtyCode,
} from '../types/smartcota';

export type BimFileFormat =
  | 'RVT'
  | 'RFA'
  | 'NWF'
  | 'NWD'
  | 'NWC'
  | 'IFC'
  | 'FBX'
  | 'GLB'
  | 'GLTF'
  | 'OBJ'
  | 'STL'
  | 'DXF';

export type BimElementCategory =
  | 'Structural Framing'
  | 'Structural Columns'
  | 'Floors'
  | 'Walls'
  | 'Ceilings'
  | 'Shaft Openings'
  | 'Plumbing Pipes'
  | 'HVAC Ducts'
  | 'Fire Protection'
  | 'Generic Model';

export interface Bim3DElement {
  id: string;
  name: string;
  sourceFile: string;
  specialty: SpecialtyCode;
  category: BimElementCategory;
  family: string;
  typeName: string;
  level: string;
  axesRef: string;
  material: string;
  /** World-space position of bottom-center in meters (X = plan X, Y = elevation Z, Z = plan Y) */
  position: { x: number; y: number; z: number };
  /** Dimensions in meters (width along X, height along Y, depth along Z) */
  dimensions: { w: number; h: number; d: number };
  shape: 'beam_i' | 'shaft_mep' | 'duct_rect' | 'pipe_run' | 'slab' | 'wall' | 'column' | 'ceiling_grid' | 'sprinkler_line' | 'box';
  status: 'OK' | 'CLASH' | 'WARNING';
  properties: Record<string, string>;
}

export interface BimLinkedModel {
  id: string;
  fileName: string;
  filePath: string;
  format: string;
  specialty: SpecialtyCode;
  elementCount: number;
  visible: boolean;
}

export interface BimClashMarker {
  id: string;
  title: string;
  severity: 'HARD_CLASH' | 'CLEARANCE' | 'LOAD';
  elementA: string;
  elementB: string;
  normRef: string;
  description: string;
  /** World-space center of clash bounding box */
  center: { x: number; y: number; z: number };
  /** World-space size of clash bounding box */
  size: { w: number; h: number; d: number };
}

export interface BimParsedMetadata {
  fileName: string;
  fileSizeBytes: number;
  format: BimFileFormat;
  engineMode: 'NATIVE_3D_MESH' | 'BINARY_FEDERATION_INSPECTOR' | 'SMARTCOTA_FEDERATED_SEED';
  hasNativeGeometry: boolean;
  isOle2Container?: boolean;
  softwareVersion?: string;
  revitBuild?: string;
  worksharing?: string;
  centralPath?: string;
  projectTitle?: string;
  author?: string;
  detectedStreams: string[];
  linkedModels: BimLinkedModel[];
  clashTestNames: string[];
  viewpointNames: string[];
  embeddedPreviewDataUrl?: string;
  warnings?: string[];
  technicalNotice: string;
}

export interface BimLoadedDocument {
  id: string;
  metadata: BimParsedMetadata;
  elements: Bim3DElement[];
  clashes: BimClashMarker[];
  bounds: {
    center: { x: number; y: number; z: number };
    size: { x: number; y: number; z: number };
  };
}

const SUPPORTED_EXTENSIONS: Record<string, BimFileFormat> = {
  rvt: 'RVT',
  rfa: 'RFA',
  nwf: 'NWF',
  nwd: 'NWD',
  nwc: 'NWC',
  ifc: 'IFC',
  fbx: 'FBX',
  glb: 'GLB',
  gltf: 'GLTF',
  obj: 'OBJ',
  stl: 'STL',
  dxf: 'DXF',
};

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function isProprietaryAutodeskFormat(format: BimFileFormat): boolean {
  return format === 'RVT' || format === 'RFA' || format === 'NWF' || format === 'NWD' || format === 'NWC';
}

export function detectBimFormat(fileName: string): BimFileFormat | null {
  const parts = fileName.trim().toLowerCase().split('.');
  if (parts.length < 2) return null;
  const ext = parts[parts.length - 1];
  return SUPPORTED_EXTENSIONS[ext] ?? null;
}

export function inferSpecialtyFromName(name: string): SpecialtyCode {
  const upper = name.toUpperCase();
  if (/((?:^|[^A-Z])EST(?:[^A-Z]|$)|ESTR|STRUCT|VIGA|PILAR|LOSA|CALC|HORMIG)/.test(upper)) return 'EST';
  if (/((?:^|[^A-Z])SAN(?:[^A-Z]|$)|PLUMB|ALCANT|AGUA|SHAFT|PIPE|SANIT|RIDAA)/.test(upper)) return 'SAN';
  if (/((?:^|[^A-Z])HVAC(?:[^A-Z]|$)|CLIMA|DUCT|MECH|MEC|VENT|AIRE)/.test(upper)) return 'HVAC';
  if (/((?:^|[^A-Z])PCI(?:[^A-Z]|$)|FIRE|INCEND|NFPA|SPRINK|ROCIAD)/.test(upper)) return 'PCI';
  if (/((?:^|[^A-Z])REG(?:[^A-Z]|$)|OGUC|NORM|PERM)/.test(upper)) return 'REG';
  if (/(COST|PRESUP|ITEMIZ)/.test(upper)) return 'COSTO';
  return 'ARQ';
}

export function hasOle2Signature(bytes: Uint8Array): boolean {
  if (bytes.length < OLE2_MAGIC.length) return false;
  for (let i = 0; i < OLE2_MAGIC.length; i++) {
    if (bytes[i] !== OLE2_MAGIC[i]) return false;
  }
  return true;
}

/**
 * Extracts readable ASCII and UTF-16LE strings from an arbitrary binary slice.
 * Caps scan length to keep parsing fast (<25ms) even on multi-hundred-MB .rvt files.
 */
export function extractReadableStrings(
  bytes: Uint8Array,
  minLength = 5,
  maxBytesToScan = 3_000_000
): string[] {
  const results = new Set<string>();
  const scanRanges: Array<[number, number]> = [];
  if (bytes.length <= maxBytesToScan) {
    scanRanges.push([0, bytes.length]);
  } else {
    const head = Math.floor(maxBytesToScan * 0.65);
    const tail = maxBytesToScan - head;
    scanRanges.push([0, head]);
    scanRanges.push([bytes.length - tail, bytes.length]);
  }

  for (const [start, end] of scanRanges) {
    // 1. ASCII printable scan
    let asciiRun = '';
    for (let i = start; i < end; i++) {
      const c = bytes[i];
      if ((c >= 0x20 && c <= 0x7e) || c === 0x0a || c === 0x0d) {
        asciiRun += String.fromCharCode(c);
      } else {
        if (asciiRun.trim().length >= minLength) {
          results.add(asciiRun.trim());
        }
        asciiRun = '';
      }
      if (results.size > 4000) break;
    }
    if (asciiRun.trim().length >= minLength) {
      results.add(asciiRun.trim());
    }

    // 2. UTF-16LE printable scan (common in Revit BasicFileInfo & Navisworks paths)
    for (let offset = 0; offset <= 1; offset++) {
      let utf16Run = '';
      for (let i = start + offset; i + 1 < end; i += 2) {
        const lo = bytes[i];
        const hi = bytes[i + 1];
        if (hi === 0 && ((lo >= 0x20 && lo <= 0x7e) || lo === 0x0a || lo === 0x0d)) {
          utf16Run += String.fromCharCode(lo);
        } else {
          if (utf16Run.trim().length >= minLength) {
            results.add(utf16Run.trim());
          }
          utf16Run = '';
        }
        if (results.size > 6000) break;
      }
      if (utf16Run.trim().length >= minLength) {
        results.add(utf16Run.trim());
      }
    }
  }

  return Array.from(results);
}

/**
 * Extracts the embedded PNG thumbnail (e.g., RevitPreview4.0 stream) as a base64 Data URL.
 * Uses fast native indexOf(0x89) jumps across the full buffer so previews stored late in
 * large 50–200 MB .rvt files are still located cleanly in milliseconds.
 */
export function extractEmbeddedPngDataUrl(bytes: Uint8Array, maxScanBytes?: number): string | undefined {
  const limit = maxScanBytes ? Math.min(bytes.length, maxScanBytes) : bytes.length;
  let cursor = 0;

  while (cursor <= limit - PNG_MAGIC.length) {
    const idx = bytes.indexOf(0x89, cursor);
    if (idx === -1 || idx > limit - PNG_MAGIC.length) break;

    let match = true;
    for (let j = 1; j < PNG_MAGIC.length; j++) {
      if (bytes[idx + j] !== PNG_MAGIC[j]) {
        match = false;
        break;
      }
    }

    if (match) {
      // Locate IEND chunk ('I', 'E', 'N', 'D') + 4-byte CRC
      const maxPngSize = Math.min(bytes.length, idx + 2_500_000);
      let endIdx = -1;
      let iendCursor = idx + 8;
      while (iendCursor <= maxPngSize - 8) {
        const iPos = bytes.indexOf(0x49, iendCursor);
        if (iPos === -1 || iPos > maxPngSize - 8) break;
        if (
          bytes[iPos + 1] === 0x45 && // E
          bytes[iPos + 2] === 0x4e && // N
          bytes[iPos + 3] === 0x44 // D
        ) {
          endIdx = iPos + 8;
          break;
        }
        iendCursor = iPos + 1;
      }

      if (endIdx !== -1 && endIdx - idx >= 32) {
        const slice = bytes.subarray(idx, endIdx);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < slice.length; i += chunkSize) {
          const sub = slice.subarray(i, Math.min(i + chunkSize, slice.length));
          binary += String.fromCharCode(...sub);
        }
        if (typeof btoa === 'function') {
          return `data:image/png;base64,${btoa(binary)}`;
        }
        if (typeof Buffer !== 'undefined') {
          return `data:image/png;base64,${Buffer.from(slice).toString('base64')}`;
        }
        return undefined;
      }
    }

    cursor = idx + 1;
  }

  return undefined;
}

/**
 * Reads OLE2 directory stream names when header is valid CFBF (Revit .rvt).
 */
export function parseOle2DirectoryNames(bytes: Uint8Array): string[] {
  if (!hasOle2Signature(bytes) || bytes.length < 512) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorShift = view.getUint16(30, true);
  const sectorSize = sectorShift >= 9 && sectorShift <= 16 ? 1 << sectorShift : 512;
  const firstDirSector = view.getUint32(48, true);

  if (firstDirSector === 0 || firstDirSector >= 0xfffffffe) return [];

  const names = new Set<string>();
  const dirOffset = (firstDirSector + 1) * sectorSize;
  const entrySize = 128;

  if (dirOffset >= 512 && dirOffset + entrySize <= bytes.length) {
    const maxEntries = Math.min(64, Math.floor((bytes.length - dirOffset) / entrySize));
    for (let idx = 0; idx < maxEntries; idx++) {
      const base = dirOffset + idx * entrySize;
      const nameLen = view.getUint16(base + 64, true);
      const entryType = bytes[base + 66];
      if ((entryType !== 1 && entryType !== 2 && entryType !== 5) || nameLen < 4 || nameLen > 64 || nameLen % 2 !== 0) {
        continue;
      }
      if (view.getUint16(base + nameLen - 2, true) !== 0) continue;
      let name = '';
      for (let j = 0; j < nameLen - 2; j += 2) {
        const ch = view.getUint16(base + j, true);
        if (ch >= 0x20 && ch <= 0x7e) name += String.fromCharCode(ch);
      }
      if (name.trim().length >= 3) names.add(name.trim());
    }
  }

  return Array.from(names);
}

/**
 * Generates synthetic discipline-aligned 3D BIM elements for an inspected RVT or NWF file
 * so the user immediately sees a navigable federated 3D assembly representing each linked file.
 */
function buildElementsForLinkedModels(
  linkedModels: BimLinkedModel[],
  projectState: ProjectState,
  proposal: ChangeProposalRequest,
  report: DeterministicReport
): { elements: Bim3DElement[]; clashes: BimClashMarker[] } {
  const baseDoc = buildDefaultSmartCotaBimDocument(projectState, proposal, report);
  if (linkedModels.length === 0) {
    return { elements: baseDoc.elements, clashes: baseDoc.clashes };
  }

  const specialtiesPresent = new Set<SpecialtyCode>(linkedModels.map((m) => m.specialty));
  const elements: Bim3DElement[] = [];

  // Map existing SmartCota calibrated geometry to the matching linked models
  for (const linked of linkedModels) {
    const matching = baseDoc.elements.filter((el) => el.specialty === linked.specialty);
    if (matching.length > 0) {
      for (const el of matching) {
        elements.push({
          ...el,
          id: `${linked.id}_${el.id}`,
          sourceFile: linked.fileName,
          properties: {
            ...el.properties,
            'Archivo Origen': linked.fileName,
            'Ruta Federada': linked.filePath,
          },
        });
      }
    } else {
      // Generate a contextual discipline assembly for additional linked files
      const idx = linkedModels.indexOf(linked);
      elements.push({
        id: `${linked.id}_ASSY`,
        name: `${linked.fileName} · Módulo ${linked.specialty}`,
        sourceFile: linked.fileName,
        specialty: linked.specialty,
        category:
          linked.specialty === 'PCI'
            ? 'Fire Protection'
            : linked.specialty === 'HVAC'
            ? 'HVAC Ducts'
            : linked.specialty === 'SAN'
            ? 'Plumbing Pipes'
            : linked.specialty === 'EST'
            ? 'Structural Framing'
            : 'Walls',
        family: `Federated_${linked.specialty}_Assembly`,
        typeName: linked.format,
        level: 'Piso 2 (+0.00 m)',
        axesRef: `Ejes B–C / 1–3`,
        material: linked.specialty === 'PCI' ? 'Acero Sch-40 Rojo NFPA' : 'Hormigón / Acero BIM',
        position: { x: 4.8 + (idx % 3) * 0.9, y: 2.75, z: 3.0 + (idx % 2) * 1.4 },
        dimensions: { w: 1.8, h: 0.25, d: 2.4 },
        shape: linked.specialty === 'PCI' ? 'sprinkler_line' : 'box',
        status: 'OK',
        properties: {
          'Archivo Origen': linked.fileName,
          'Ruta Federada': linked.filePath,
          Especialidad: linked.specialty,
        },
      });
    }
  }

  // Always preserve structural slab base context if missing so objects sit grounded
  if (!specialtiesPresent.has('ARQ') && !specialtiesPresent.has('EST')) {
    const slab = baseDoc.elements.find((e) => e.id === 'LOSA_PISO_2');
    if (slab) {
      elements.unshift({
        ...slab,
        sourceFile: linkedModels[0].fileName,
      });
    }
  }

  return {
    elements,
    clashes: baseDoc.clashes,
  };
}

/**
 * Parses an Autodesk Revit (.rvt / .rfa) binary buffer in pure TypeScript.
 */
export function parseRevitBinary(
  fileName: string,
  buffer: ArrayBuffer,
  projectState: ProjectState,
  proposal: ChangeProposalRequest,
  report: DeterministicReport,
  format: 'RVT' | 'RFA' = 'RVT'
): BimLoadedDocument {
  const bytes = new Uint8Array(buffer);
  const isOle2 = hasOle2Signature(bytes);
  const dirNames = parseOle2DirectoryNames(bytes);
  const strings = extractReadableStrings(bytes, 4);
  const previewUrl = extractEmbeddedPngDataUrl(bytes);

  const joined = strings.join('\n');
  const formatMatch = joined.match(/(?:Format|Revit\s*Format)\s*[:=]\s*(20\d{2})/i);
  const buildMatch = joined.match(/(?:Revit\s*Build|Build)\s*[:=]\s*([^\r\n]{4,80})/i);
  const worksharingMatch = joined.match(/Worksharing\s*[:=]\s*([^\r\n]{2,60})/i);
  const userMatch = joined.match(/(?:Username|Author)\s*[:=]\s*([^\r\n]{2,60})/i);
  const centralMatch = joined.match(/Central Model Path\s*[:=]\s*([^\r\n]{2,120})/i);
  const projectMatch = joined.match(/(?:Project Name|Project Title)\s*[:=]\s*([^\r\n]{2,80})/i);

  const knownStreams = [
    'BasicFileInfo',
    'RevitPreview4.0',
    'TransmissionData',
    'Global',
    'ElemTable',
    'Partitions',
    'Formats',
  ];
  const detectedStreams = Array.from(
    new Set([
      ...dirNames,
      ...knownStreams.filter((s) => joined.includes(s)),
    ])
  );

  // Extract any linked RVT/DWG/IFC references inside TransmissionData
  const refRegex = /[A-Za-z0-9_\-.\\/: ]+\.(?:rvt|rfa|dwg|ifc|nwc|dxf)\b/gi;
  const rawRefs = joined.match(refRegex) ?? [];
  const linkedMap = new Map<string, BimLinkedModel>();

  const primarySpecialty = inferSpecialtyFromName(fileName);
  linkedMap.set(fileName.toLowerCase(), {
    id: `${format}_MAIN`,
    fileName,
    filePath: centralMatch?.[1]?.trim() || fileName,
    format,
    specialty: primarySpecialty,
    elementCount: 1,
    visible: true,
  });

  for (const raw of rawRefs) {
    const clean = raw.trim();
    const base = clean.split(/[\\/]/).pop() || clean;
    const key = base.toLowerCase();
    if (key === fileName.toLowerCase() || linkedMap.has(key) || base.length < 5) continue;
    const ext = base.split('.').pop()?.toUpperCase() || 'RVT';
    linkedMap.set(key, {
      id: `LINK_${linkedMap.size}`,
      fileName: base,
      filePath: clean,
      format: ext,
      specialty: inferSpecialtyFromName(base),
      elementCount: 1,
      visible: true,
    });
    if (linkedMap.size >= 12) break;
  }

  const linkedModels = Array.from(linkedMap.values());
  const { elements, clashes } = buildElementsForLinkedModels(
    linkedModels.length > 1
      ? linkedModels
      : [
          ...linkedModels,
          {
            id: 'CONTEXT_BASE',
            fileName: `${fileName} (Referencia Coordinada SMART)`,
            filePath: fileName,
            format,
            specialty: primarySpecialty === 'EST' ? 'SAN' : 'EST',
            elementCount: 3,
            visible: true,
          },
        ],
    projectState,
    proposal,
    report
  );

  const warnings: string[] = [
    `Los archivos ${format} de Autodesk almacenan su geometría 3D B-Rep en streams propietarios comprimidos que ningún navegador puede renderizar 1:1 de forma local.`,
  ];
  if (!isOle2) {
    warnings.push('No se detectó cabecera OLE2/CFBF estándar de Revit en los primeros bytes del archivo.');
  }

  return {
    id: `${format}-${Date.now()}`,
    metadata: {
      fileName,
      fileSizeBytes: bytes.byteLength,
      format,
      engineMode: 'BINARY_FEDERATION_INSPECTOR',
      hasNativeGeometry: false,
      isOle2Container: isOle2,
      softwareVersion: formatMatch ? `Autodesk Revit ${formatMatch[1]}` : `Autodesk Revit (${format} OLE2/CFBF)`,
      revitBuild: buildMatch?.[1]?.trim(),
      worksharing: worksharingMatch?.[1]?.trim() || 'No especificado',
      centralPath: centralMatch?.[1]?.trim(),
      projectTitle: projectMatch?.[1]?.trim() || fileName.replace(/\.(?:rvt|rfa)$/i, ''),
      author: userMatch?.[1]?.trim(),
      detectedStreams: detectedStreams.length > 0 ? detectedStreams : ['Root Entry', 'BasicFileInfo'],
      linkedModels,
      clashTestNames: [],
      viewpointNames: ['{3D}', 'Nivel Piso 2 (+0.00 m)', 'Corte Pleno HVAC/SAN'],
      embeddedPreviewDataUrl: previewUrl,
      warnings,
      technicalNotice:
        `Archivo .${format} inspeccionado localmente (cabecera OLE2, BasicFileInfo, ${linkedModels.length} vínculo(s) y ${previewUrl ? 'miniatura RevitPreview extraída' : 'sin miniatura PNG legible'}). Para visualizar tu diseño 3D exacto en el visor, exporta desde Revit a .FBX, .IFC, .GLB u .OBJ (Archivo → Exportar), o conecta Autodesk Platform Services (APS SVF2) en modo LIVE.`,
    },
    elements,
    clashes,
    bounds: computeDocumentBounds(elements),
  };
}

/**
 * Parses an Autodesk Navisworks (.nwf / .nwd / .nwc) binary federation buffer in pure TypeScript.
 */
export function parseNavisworksBinary(
  fileName: string,
  format: 'NWF' | 'NWD' | 'NWC',
  buffer: ArrayBuffer,
  projectState: ProjectState,
  proposal: ChangeProposalRequest,
  report: DeterministicReport
): BimLoadedDocument {
  const bytes = new Uint8Array(buffer);
  const strings = extractReadableStrings(bytes, 4);
  const joined = strings.join('\n');
  const previewUrl = extractEmbeddedPngDataUrl(bytes);

  const verMatch = joined.match(/Navisworks[^\r\n]{0,40}(20\d{2}|v?\d+\.\d+)/i);
  const refRegex = /[A-Za-z0-9_\-.\\/: ]+\.(?:rvt|rfa|nwc|nwd|dwg|ifc|dxf|fbx)\b/gi;
  const rawRefs = joined.match(refRegex) ?? [];

  const linkedMap = new Map<string, BimLinkedModel>();
  for (const raw of rawRefs) {
    const clean = raw.trim();
    const base = clean.split(/[\\/]/).pop() || clean;
    const key = base.toLowerCase();
    if (key === fileName.toLowerCase() || linkedMap.has(key) || base.length < 5) continue;
    const ext = base.split('.').pop()?.toUpperCase() || 'NWC';
    linkedMap.set(key, {
      id: `${format}_${linkedMap.size + 1}`,
      fileName: base,
      filePath: clean,
      format: ext,
      specialty: inferSpecialtyFromName(base),
      elementCount: 4,
      visible: true,
    });
    if (linkedMap.size >= 16) break;
  }

  // Extract Clash Detective test names & saved viewpoints if present in binary strings
  const clashTests = strings
    .filter((s) => /clash|choque|interfer|hard\s*vs|est\s*vs|san\s*vs|hvac\s*vs/i.test(s) && s.length < 72)
    .slice(0, 8);
  const viewpoints = strings
    .filter((s) => /viewpoint|vista|corte|piso|nivel|eje|shaft|viga/i.test(s) && s.length < 60)
    .slice(0, 8);

  const extractedLinksCount = linkedMap.size;
  const linkedModels: BimLinkedModel[] =
    extractedLinksCount > 0
      ? Array.from(linkedMap.values())
      : [
          {
            id: `${format}_SELF`,
            fileName,
            filePath: fileName,
            format,
            specialty: inferSpecialtyFromName(fileName),
            elementCount: 1,
            visible: true,
          },
        ];

  const { elements, clashes } = buildElementsForLinkedModels(
    linkedModels,
    projectState,
    proposal,
    report
  );

  const warnings: string[] = [
    format === 'NWF'
      ? 'Un archivo .NWF es un índice de federación (no contiene geometría 3D incrustada, solo rutas a sus .RVT/.NWC/.IFC locales).'
      : `El archivo .${format} almacena la malla en formato binario propietario comprimido de Autodesk Navisworks.`,
  ];
  if (extractedLinksCount === 0) {
    warnings.push('No se encontraron rutas en texto plano dentro de este binario (puede estar comprimido con zlib).');
  }

  return {
    id: `${format}-${Date.now()}`,
    metadata: {
      fileName,
      fileSizeBytes: bytes.byteLength,
      format,
      engineMode: 'BINARY_FEDERATION_INSPECTOR',
      hasNativeGeometry: false,
      softwareVersion: verMatch ? `Autodesk Navisworks ${verMatch[1]}` : `Autodesk Navisworks (${format})`,
      projectTitle: fileName.replace(/\.(?:nwf|nwd|nwc)$/i, ''),
      detectedStreams:
        format === 'NWF'
          ? ['LcNwfHeader', 'LinkedSourceModels', 'ClashDetectiveSets', 'SavedViewpoints']
          : format === 'NWD'
          ? ['LcNwdHeader', 'PublishedGeometryCache', 'SelectionTree', 'ClashDetectiveSets']
          : ['LcNwcCacheHeader', 'GeometryStream', 'PropertyTable'],
      linkedModels,
      clashTestNames: clashTests,
      viewpointNames: viewpoints,
      embeddedPreviewDataUrl: previewUrl,
      warnings,
      technicalNotice:
        format === 'NWF'
          ? `Índice .NWF inspeccionado localmente (${extractedLinksCount} archivo(s) vinculado(s) detectado(s)). Un .NWF no contiene geometría 3D propia; para ver tu diseño real aquí, exporta desde Navisworks a .FBX (Salida → Exportar escena → FBX) o abre los archivos .IFC / .GLB / .OBJ.`
          : `Archivo .${format} inspeccionado localmente. Su geometría binaria propietaria de Navisworks requiere traducción APS SVF2 en servidor o exportación directa desde Navisworks a .FBX / .IFC / .GLB / .OBJ para renderizado 3D real en el navegador.`,
    },
    elements,
    clashes,
    bounds: computeDocumentBounds(elements),
  };
}

// --- STEP-21 IFC Helpers ---

function splitStepArgs(raw: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inStr = false;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "'") {
      if (inStr && raw[i + 1] === "'") {
        i++; // escaped single quote
      } else {
        inStr = !inStr;
      }
    } else if (!inStr) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) {
        args.push(raw.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  const tail = raw.slice(start).trim();
  if (tail.length > 0) args.push(tail);
  return args;
}

function unquoteStepString(token: string | undefined): string {
  if (!token || token === '$' || token === '*') return '';
  const trimmed = token.trim();
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed
      .slice(1, -1)
      .replace(/''/g, "'")
      .replace(/\\X2\\([0-9A-Fa-f]{4})\\X0\\/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }
  return trimmed;
}

function parseStepRef(token: string | undefined): number | null {
  if (!token) return null;
  const m = token.trim().match(/^#(\d+)$/);
  return m ? Number(m[1]) : null;
}

function parseStepRefList(token: string | undefined): number[] {
  if (!token) return [];
  const refs: number[] = [];
  const rx = /#(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(token)) !== null) {
    refs.push(Number(m[1]));
  }
  return refs;
}

function parseStepNumberTuple(token: string | undefined): number[] {
  if (!token) return [];
  const nums: number[] = [];
  const rx = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(token)) !== null) {
    const v = Number(m[0]);
    if (Number.isFinite(v)) nums.push(v);
  }
  return nums;
}

/**
 * Parses an Open BIM IFC (STEP ISO-10303-21) text file into real 3D Bim3DElements.
 * Resolves multi-line statements, IFCSIUNIT length scaling, IFCLOCALPLACEMENT chains,
 * and IFCEXTRUDEDAREASOLID / profile dimensions, and recenters UTM/shared coordinates.
 */
export function parseIfcText(fileName: string, text: string): BimLoadedDocument {
  const schemaMatch = text.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i);
  const warnings: string[] = [];

  // Strip block comments and unwrap multi-line STEP-21 DATA statements
  const dataIdx = text.search(/\bDATA\s*;/i);
  const dataSection = dataIdx !== -1 ? text.slice(dataIdx + 5) : text;
  const cleaned = dataSection.replace(/\/\*[\s\S]*?\*\//g, '');
  const rawStatements = cleaned.split(';');

  const entities = new Map<number, { type: string; argsRaw: string }>();
  const stmtRegex = /#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(([\s\S]*)\)$/i;

  for (const rawStmt of rawStatements) {
    const compact = rawStmt.replace(/[\r\n]+/g, ' ').trim();
    if (!compact.startsWith('#')) continue;
    const m = compact.match(stmtRegex);
    if (!m) continue;
    const id = Number(m[1]);
    entities.set(id, { type: m[2].toUpperCase(), argsRaw: m[3] });
  }

  // Detect IFC length unit scale to meters
  let lengthScale = 1.0;
  let explicitUnitFound = false;
  for (const ent of entities.values()) {
    if (ent.type === 'IFCSIUNIT' && ent.argsRaw.includes('.LENGTHUNIT.')) {
      explicitUnitFound = true;
      if (ent.argsRaw.includes('.MILLI.')) lengthScale = 0.001;
      else if (ent.argsRaw.includes('.CENTI.')) lengthScale = 0.01;
      else if (ent.argsRaw.includes('.DECI.')) lengthScale = 0.1;
      else lengthScale = 1.0;
      break;
    }
    if (ent.type === 'IFCCONVERSIONBASEDUNIT' && ent.argsRaw.includes('.LENGTHUNIT.')) {
      explicitUnitFound = true;
      if (/FOOT|FEET/i.test(ent.argsRaw)) lengthScale = 0.3048;
      else if (/INCH/i.test(ent.argsRaw)) lengthScale = 0.0254;
    }
  }

  // Extract project title & building storeys
  let projectTitle = fileName.replace(/\.ifc$/i, '');
  const storeys: Array<{ name: string; elevation: number }> = [];
  for (const ent of entities.values()) {
    if (ent.type === 'IFCPROJECT') {
      const args = splitStepArgs(ent.argsRaw);
      const name = unquoteStepString(args[2]);
      if (name) projectTitle = name;
    } else if (ent.type === 'IFCBUILDINGSTOREY') {
      const args = splitStepArgs(ent.argsRaw);
      const name = unquoteStepString(args[2]) || 'Nivel';
      const elev = Number(args[9]);
      storeys.push({ name, elevation: Number.isFinite(elev) ? elev * lengthScale : 0 });
    }
  }

  // Helper: resolve IFCCARTESIANPOINT(#id) in IFC (X, Y, Z) -> Three.js (x=X, y=Z, z=Y)
  const getCartesianPoint = (id: number | null): { x: number; y: number; z: number } | null => {
    if (id === null) return null;
    const ent = entities.get(id);
    if (!ent || ent.type !== 'IFCCARTESIANPOINT') return null;
    const nums = parseStepNumberTuple(ent.argsRaw);
    if (nums.length < 2) return null;
    const x = nums[0];
    const y = nums[1];
    const z = nums[2] ?? 0;
    const s = explicitUnitFound
      ? lengthScale
      : Math.abs(x) > 100 || Math.abs(y) > 100 || Math.abs(z) > 100
      ? 0.001
      : 1.0;
    return { x: x * s, y: z * s, z: y * s };
  };

  // Helper: recursively resolve IFCLOCALPLACEMENT(#parent, #axis2Placement3D)
  const resolvePlacement = (
    placementId: number | null,
    depth = 0
  ): { x: number; y: number; z: number } | null => {
    if (placementId === null || depth > 10) return null;
    const ent = entities.get(placementId);
    if (!ent) return null;
    if (ent.type === 'IFCLOCALPLACEMENT') {
      const args = splitStepArgs(ent.argsRaw);
      const parentRef = parseStepRef(args[0]);
      const relRef = parseStepRef(args[1]);
      const parentPos = resolvePlacement(parentRef, depth + 1) ?? { x: 0, y: 0, z: 0 };
      const relPos = resolvePlacement(relRef, depth + 1) ?? { x: 0, y: 0, z: 0 };
      return {
        x: parentPos.x + relPos.x,
        y: parentPos.y + relPos.y,
        z: parentPos.z + relPos.z,
      };
    }
    if (ent.type === 'IFCAXIS2PLACEMENT3D' || ent.type === 'IFCAXIS2PLACEMENT2D') {
      const args = splitStepArgs(ent.argsRaw);
      return getCartesianPoint(parseStepRef(args[0]));
    }
    return null;
  };

  // Helper: extract bounding dimensions (w, h, d in meters) from IFCPRODUCTDEFINITIONSHAPE
  const resolveShapeDimensions = (
    shapeRef: number | null
  ): { w: number; h: number; d: number; localOffset?: { x: number; y: number; z: number } } | null => {
    if (shapeRef === null) return null;
    const prodShape = entities.get(shapeRef);
    if (!prodShape || prodShape.type !== 'IFCPRODUCTDEFINITIONSHAPE') return null;
    const prodArgs = splitStepArgs(prodShape.argsRaw);
    const repRefs = parseStepRefList(prodArgs[2]);

    for (const repId of repRefs) {
      const rep = entities.get(repId);
      if (!rep || rep.type !== 'IFCSHAPEREPRESENTATION') continue;
      const repArgs = splitStepArgs(rep.argsRaw);
      const itemRefs = parseStepRefList(repArgs[3]);

      for (const itemId of itemRefs) {
        const item = entities.get(itemId);
        if (!item) continue;

        if (item.type === 'IFCEXTRUDEDAREASOLID') {
          const exArgs = splitStepArgs(item.argsRaw);
          const profileRef = parseStepRef(exArgs[0]);
          const posRef = parseStepRef(exArgs[1]);
          const depthRaw = Number(exArgs[3]);
          const localOffset = resolvePlacement(posRef) ?? undefined;
          const s = explicitUnitFound
            ? lengthScale
            : Math.abs(depthRaw) > 50
            ? 0.001
            : 1.0;
          const depthM = Number.isFinite(depthRaw) && depthRaw > 0 ? depthRaw * s : 0;

          if (profileRef !== null) {
            const prof = entities.get(profileRef);
            if (prof?.type === 'IFCRECTANGLEPROFILEDEF') {
              const pArgs = splitStepArgs(prof.argsRaw);
              const xDim = Number(pArgs[3]);
              const yDim = Number(pArgs[4]);
              if (Number.isFinite(xDim) && Number.isFinite(yDim) && xDim > 0 && yDim > 0) {
                const ps = explicitUnitFound ? lengthScale : xDim > 50 || yDim > 50 ? 0.001 : 1.0;
                return {
                  w: Math.max(0.08, xDim * ps),
                  h: Math.max(0.08, depthM || 0.3),
                  d: Math.max(0.08, yDim * ps),
                  localOffset,
                };
              }
            } else if (prof?.type === 'IFCCIRCLEPROFILEDEF' || prof?.type === 'IFCCIRCLEHOLLOWPROFILEDEF') {
              const pArgs = splitStepArgs(prof.argsRaw);
              const radius = Number(pArgs[3]);
              if (Number.isFinite(radius) && radius > 0) {
                const ps = explicitUnitFound ? lengthScale : radius > 25 ? 0.001 : 1.0;
                const dia = Math.max(0.06, radius * 2 * ps);
                return { w: dia, h: Math.max(0.08, depthM || 1.0), d: dia, localOffset };
              }
            } else if (prof?.type === 'IFCARBITRARYCLOSEDPROFILEDEF') {
              const pArgs = splitStepArgs(prof.argsRaw);
              const curveRef = parseStepRef(pArgs[2]);
              const curve = curveRef !== null ? entities.get(curveRef) : null;
              if (curve?.type === 'IFCPOLYLINE') {
                const ptIds = parseStepRefList(curve.argsRaw);
                let minX = Infinity;
                let maxX = -Infinity;
                let minZ = Infinity;
                let maxZ = -Infinity;
                for (const pid of ptIds) {
                  const pt = getCartesianPoint(pid);
                  if (!pt) continue;
                  minX = Math.min(minX, pt.x);
                  maxX = Math.max(maxX, pt.x);
                  minZ = Math.min(minZ, pt.z);
                  maxZ = Math.max(maxZ, pt.z);
                }
                if (Number.isFinite(minX) && maxX > minX && maxZ > minZ) {
                  return {
                    w: Math.max(0.1, maxX - minX),
                    h: Math.max(0.08, depthM || 0.25),
                    d: Math.max(0.1, maxZ - minZ),
                    localOffset: {
                      x: (localOffset?.x ?? 0) + (minX + maxX) / 2,
                      y: localOffset?.y ?? 0,
                      z: (localOffset?.z ?? 0) + (minZ + maxZ) / 2,
                    },
                  };
                }
              }
            }
          }
        } else if (item.type === 'IFCBOUNDINGBOX') {
          const bArgs = splitStepArgs(item.argsRaw);
          const corner = getCartesianPoint(parseStepRef(bArgs[0]));
          const xDim = Number(bArgs[1]);
          const yDim = Number(bArgs[2]);
          const zDim = Number(bArgs[3]);
          if (Number.isFinite(xDim) && Number.isFinite(yDim) && Number.isFinite(zDim)) {
            const ps = explicitUnitFound ? lengthScale : xDim > 50 || yDim > 50 ? 0.001 : 1.0;
            return {
              w: Math.max(0.08, xDim * ps),
              h: Math.max(0.08, zDim * ps),
              d: Math.max(0.08, yDim * ps),
              localOffset: corner
                ? { x: corner.x + (xDim * ps) / 2, y: corner.y, z: corner.z + (yDim * ps) / 2 }
                : undefined,
            };
          }
        }
      }
    }
    return null;
  };

  // Fallback raw Cartesian points if an IFC file omits ObjectPlacement references
  const fallbackPoints: Array<{ x: number; y: number; z: number }> = [];
  for (const [id, ent] of entities) {
    if (ent.type === 'IFCCARTESIANPOINT') {
      const pt = getCartesianPoint(id);
      if (pt && (pt.x !== 0 || pt.y !== 0 || pt.z !== 0)) {
        fallbackPoints.push(pt);
        if (fallbackPoints.length >= 400) break;
      }
    }
  }

  interface IfcEntitySpec {
    specialty: SpecialtyCode;
    category: BimElementCategory;
    shape: Bim3DElement['shape'];
    defaultDim: { w: number; h: number; d: number };
    material: string;
  }

  const IFC_TYPE_SPECS: Record<string, IfcEntitySpec> = {
    IFCBEAM: {
      specialty: 'EST',
      category: 'Structural Framing',
      shape: 'beam_i',
      defaultDim: { w: 0.35, h: 0.45, d: 4.2 },
      material: 'Hormigón Armado H30',
    },
    IFCBEAMSTANDARDCASE: {
      specialty: 'EST',
      category: 'Structural Framing',
      shape: 'beam_i',
      defaultDim: { w: 0.35, h: 0.45, d: 4.2 },
      material: 'Hormigón Armado H30',
    },
    IFCCOLUMN: {
      specialty: 'EST',
      category: 'Structural Columns',
      shape: 'column',
      defaultDim: { w: 0.45, h: 3.1, d: 0.45 },
      material: 'Hormigón Armado H30',
    },
    IFCCOLUMNSTANDARDCASE: {
      specialty: 'EST',
      category: 'Structural Columns',
      shape: 'column',
      defaultDim: { w: 0.45, h: 3.1, d: 0.45 },
      material: 'Hormigón Armado H30',
    },
    IFCFOOTING: {
      specialty: 'EST',
      category: 'Structural Columns',
      shape: 'slab',
      defaultDim: { w: 1.6, h: 0.5, d: 1.6 },
      material: 'Hormigón Fundación H25',
    },
    IFCMEMBER: {
      specialty: 'EST',
      category: 'Structural Framing',
      shape: 'beam_i',
      defaultDim: { w: 0.22, h: 0.25, d: 3.0 },
      material: 'Acero Estructural A36',
    },
    IFCPLATE: {
      specialty: 'EST',
      category: 'Structural Framing',
      shape: 'slab',
      defaultDim: { w: 2.0, h: 0.08, d: 2.0 },
      material: 'Placa Acero / Hormigón',
    },
    IFCSLAB: {
      specialty: 'EST',
      category: 'Floors',
      shape: 'slab',
      defaultDim: { w: 8.5, h: 0.22, d: 6.5 },
      material: 'Losa Hormigón H25',
    },
    IFCSLABSTANDARDCASE: {
      specialty: 'EST',
      category: 'Floors',
      shape: 'slab',
      defaultDim: { w: 8.5, h: 0.22, d: 6.5 },
      material: 'Losa Hormigón H25',
    },
    IFCROOF: {
      specialty: 'ARQ',
      category: 'Floors',
      shape: 'slab',
      defaultDim: { w: 8.5, h: 0.24, d: 6.5 },
      material: 'Cubierta Arquitectónica',
    },
    IFCWALL: {
      specialty: 'ARQ',
      category: 'Walls',
      shape: 'wall',
      defaultDim: { w: 4.0, h: 2.9, d: 0.2 },
      material: 'Muro / Tabique Arquitectónico',
    },
    IFCWALLSTANDARDCASE: {
      specialty: 'ARQ',
      category: 'Walls',
      shape: 'wall',
      defaultDim: { w: 4.0, h: 2.9, d: 0.2 },
      material: 'Muro / Tabique Arquitectónico',
    },
    IFCCURTAINWALL: {
      specialty: 'ARQ',
      category: 'Walls',
      shape: 'wall',
      defaultDim: { w: 4.5, h: 3.0, d: 0.14 },
      material: 'Muro Cortina Vidrio/Aluminio',
    },
    IFCDOOR: {
      specialty: 'ARQ',
      category: 'Walls',
      shape: 'box',
      defaultDim: { w: 0.95, h: 2.1, d: 0.12 },
      material: 'Puerta Madera / Aluminio',
    },
    IFCWINDOW: {
      specialty: 'ARQ',
      category: 'Walls',
      shape: 'box',
      defaultDim: { w: 1.4, h: 1.3, d: 0.12 },
      material: 'Ventana Termopanel',
    },
    IFCCOVERING: {
      specialty: 'ARQ',
      category: 'Ceilings',
      shape: 'ceiling_grid',
      defaultDim: { w: 4.0, h: 0.06, d: 3.5 },
      material: 'Cielo / Revestimiento',
    },
    IFCSTAIR: {
      specialty: 'ARQ',
      category: 'Generic Model',
      shape: 'box',
      defaultDim: { w: 1.4, h: 2.8, d: 3.2 },
      material: 'Escalera Hormigón',
    },
    IFCSTAIRFLIGHT: {
      specialty: 'ARQ',
      category: 'Generic Model',
      shape: 'box',
      defaultDim: { w: 1.3, h: 1.5, d: 2.6 },
      material: 'Tramo Escalera Hormigón',
    },
    IFCRAILING: {
      specialty: 'ARQ',
      category: 'Generic Model',
      shape: 'box',
      defaultDim: { w: 2.4, h: 1.05, d: 0.08 },
      material: 'Baranda Metálica',
    },
    IFCFURNISHINGELEMENT: {
      specialty: 'ARQ',
      category: 'Generic Model',
      shape: 'box',
      defaultDim: { w: 1.2, h: 0.85, d: 0.7 },
      material: 'Mobiliario BIM',
    },
    IFCBUILDINGELEMENTPROXY: {
      specialty: 'ARQ',
      category: 'Generic Model',
      shape: 'box',
      defaultDim: { w: 1.2, h: 1.2, d: 1.2 },
      material: 'Elemento Proxy IFC',
    },
    IFCPIPESEGMENT: {
      specialty: 'SAN',
      category: 'Plumbing Pipes',
      shape: 'pipe_run',
      defaultDim: { w: 3.0, h: 0.14, d: 0.14 },
      material: 'PVC Sanitario Ø110 mm',
    },
    IFCPIPEFITTING: {
      specialty: 'SAN',
      category: 'Plumbing Pipes',
      shape: 'box',
      defaultDim: { w: 0.24, h: 0.24, d: 0.24 },
      material: 'Fitting Sanitario',
    },
    IFCDUCTSEGMENT: {
      specialty: 'HVAC',
      category: 'HVAC Ducts',
      shape: 'duct_rect',
      defaultDim: { w: 3.4, h: 0.3, d: 0.45 },
      material: 'Acero Galvanizado HVAC',
    },
    IFCDUCTFITTING: {
      specialty: 'HVAC',
      category: 'HVAC Ducts',
      shape: 'duct_rect',
      defaultDim: { w: 0.55, h: 0.3, d: 0.55 },
      material: 'Pieza Especial HVAC',
    },
    IFCFLOWSEGMENT: {
      specialty: 'SAN',
      category: 'Plumbing Pipes',
      shape: 'pipe_run',
      defaultDim: { w: 2.8, h: 0.16, d: 0.16 },
      material: 'Tramo Instalaciones MEP',
    },
    IFCFLOWFITTING: {
      specialty: 'HVAC',
      category: 'HVAC Ducts',
      shape: 'box',
      defaultDim: { w: 0.35, h: 0.3, d: 0.35 },
      material: 'Fitting MEP',
    },
    IFCFLOWTERMINAL: {
      specialty: 'SAN',
      category: 'Plumbing Pipes',
      shape: 'box',
      defaultDim: { w: 0.65, h: 0.75, d: 0.55 },
      material: 'Artefacto / Terminal MEP',
    },
    IFCDISTRIBUTIONELEMENT: {
      specialty: 'HVAC',
      category: 'Generic Model',
      shape: 'box',
      defaultDim: { w: 0.9, h: 0.6, d: 0.6 },
      material: 'Equipo MEP',
    },
  };

  const elements: Bim3DElement[] = [];
  let entityIdx = 0;
  let resolvedPlacementCount = 0;
  let resolvedExtrusionCount = 0;

  for (const [id, ent] of entities) {
    if (elements.length >= 400) break;
    const spec = IFC_TYPE_SPECS[ent.type];
    if (!spec) continue;

    const args = splitStepArgs(ent.argsRaw);
    const guid = unquoteStepString(args[0]) || `GUID_${id}`;
    const rawName = unquoteStepString(args[2]) || `${spec.category} #${id}`;
    const placementRef = parseStepRef(args[5]);
    const shapeRef = parseStepRef(args[6]);

    const resolvedPlacement = resolvePlacement(placementRef);
    const resolvedShape = resolveShapeDimensions(shapeRef);

    if (resolvedPlacement) resolvedPlacementCount++;
    if (resolvedShape) resolvedExtrusionCount++;

    let pos: { x: number; y: number; z: number };
    if (resolvedPlacement) {
      pos = {
        x: resolvedPlacement.x + (resolvedShape?.localOffset?.x ?? 0),
        y: resolvedPlacement.y + (resolvedShape?.localOffset?.y ?? 0),
        z: resolvedPlacement.z + (resolvedShape?.localOffset?.z ?? 0),
      };
    } else {
      const pt = fallbackPoints[entityIdx % Math.max(fallbackPoints.length, 1)];
      const col = entityIdx % 5;
      const row = Math.floor(entityIdx / 5);
      pos = pt
        ? {
            x: pt.x,
            y: spec.shape === 'slab' ? 0 : spec.shape === 'beam_i' ? 2.75 : spec.shape === 'pipe_run' ? 2.85 : spec.shape === 'duct_rect' ? 2.65 : Math.max(0, pt.y),
            z: pt.z,
          }
        : {
            x: spec.shape === 'slab' ? 4.5 : 1.5 + col * 2.2,
            y: spec.shape === 'slab' ? 0 : spec.shape === 'beam_i' ? 2.75 : spec.shape === 'pipe_run' ? 2.88 : spec.shape === 'duct_rect' ? 2.62 : 0,
            z: spec.shape === 'slab' ? 3.5 : 1.2 + row * 2.0,
          };
    }

    const dims = resolvedShape
      ? {
          w: Math.min(80, Math.max(0.08, resolvedShape.w)),
          h: Math.min(40, Math.max(0.08, resolvedShape.h)),
          d: Math.min(80, Math.max(0.08, resolvedShape.d)),
        }
      : spec.defaultDim;

    elements.push({
      id: `IFC_${id}`,
      name: rawName,
      sourceFile: fileName,
      specialty: spec.specialty === 'ARQ' && /HVAC|DUCT|CLIMA/i.test(rawName)
        ? 'HVAC'
        : spec.specialty === 'ARQ' && /PIPE|SAN|AGUA|ALCANT/i.test(rawName)
        ? 'SAN'
        : spec.specialty === 'ARQ' && /VIGA|PILAR|LOSA|BEAM|COL|STRUCT/i.test(rawName)
        ? 'EST'
        : spec.specialty,
      category: spec.category,
      family: ent.type,
      typeName: `#${id}`,
      level: storeys[0]?.name || 'Nivel 0 (+0.00 m)',
      axesRef: `STEP #${id}`,
      material: spec.material,
      position: pos,
      dimensions: dims,
      shape: spec.shape,
      status: 'OK',
      properties: {
        'IFC GlobalId': guid,
        'Entidad IFC': ent.type,
        'STEP ID': `#${id}`,
        Esquema: schemaMatch?.[1] || 'IFC4',
        Geometría: resolvedShape ? 'Extrusión / BBox IFC' : 'Volumen paramétrico IFC',
        Archivo: fileName,
      },
    });
    entityIdx++;
  }

  // Recenter georeferenced / UTM coordinates near local origin so WebGL float32 precision stays sharp
  if (elements.length > 0) {
    const rawBounds = computeDocumentBounds(elements);
    const farFromOrigin =
      Math.abs(rawBounds.center.x) > 250 ||
      Math.abs(rawBounds.center.z) > 250 ||
      Math.abs(rawBounds.center.y) > 250;
    if (farFromOrigin) {
      const minY = Math.min(...elements.map((e) => e.position.y));
      for (const el of elements) {
        el.position = {
          x: el.position.x - rawBounds.center.x,
          y: el.position.y - minY,
          z: el.position.z - rawBounds.center.z,
        };
      }
      warnings.push(
        `Coordenadas georreferenciadas (origen ~${rawBounds.center.x.toFixed(0)}, ${rawBounds.center.z.toFixed(0)} m) recentradas automáticamente al origen local 3D para evitar pérdida de precisión.`
      );
    }
  } else {
    warnings.push(
      'No se encontraron entidades constructivas IFC reconocibles (muros, losas, vigas, pilares, ductos, tuberías o proxies) en este archivo.'
    );
  }

  // Group linked specialties cleanly
  const specCounts = new Map<SpecialtyCode, number>();
  for (const el of elements) {
    specCounts.set(el.specialty, (specCounts.get(el.specialty) ?? 0) + 1);
  }
  const linkedModels: BimLinkedModel[] = Array.from(specCounts.entries()).map(([sp, count]) => ({
    id: `IFC_${sp}`,
    fileName: `${fileName} (${sp})`,
    filePath: fileName,
    format: schemaMatch?.[1] || 'IFC4',
    specialty: sp,
    elementCount: count,
    visible: true,
  }));

  return {
    id: `IFC-${Date.now()}`,
    metadata: {
      fileName,
      fileSizeBytes: text.length,
      format: 'IFC',
      engineMode: 'NATIVE_3D_MESH',
      hasNativeGeometry: elements.length > 0,
      softwareVersion: schemaMatch ? `OpenBIM ${schemaMatch[1]}` : 'OpenBIM IFC (STEP-21)',
      projectTitle,
      detectedStreams: [
        'ISO-10303-21 HEADER',
        `${entities.size.toLocaleString('es-CL')} registros STEP`,
        `${resolvedPlacementCount} ubicaciones 3D`,
        ...(resolvedExtrusionCount > 0 ? [`${resolvedExtrusionCount} extrusiones`] : []),
        ...storeys.slice(0, 4).map((s) => `Nivel: ${s.name}`),
      ],
      linkedModels:
        linkedModels.length > 0
          ? linkedModels
          : [
              {
                id: 'IFC_MAIN',
                fileName,
                filePath: fileName,
                format: 'IFC',
                specialty: 'ARQ',
                elementCount: elements.length,
                visible: true,
              },
            ],
      clashTestNames: [],
      viewpointNames: ['Isométrica IFC', 'Planta General'],
      warnings: warnings.length > 0 ? warnings : undefined,
      technicalNotice:
        elements.length > 0
          ? `Archivo OpenBIM ${schemaMatch?.[1] || 'IFC'} decodificado nativamente (${elements.length} elementos 3D, ${resolvedPlacementCount} posiciones reales y ${resolvedExtrusionCount} sólidos extruidos).`
          : `El archivo ${fileName} no arrojó elementos constructivos 3D decodificables. Verifica que el IFC no esté vacío o exporta la vista 3D en formato .FBX / .GLB / .OBJ.`,
    },
    elements,
    clashes: [],
    bounds: computeDocumentBounds(elements),
  };
}

/**
 * Builds the default federated SmartCota BIM 3D document (Cordillera_Norte_Federado.nwf)
 * synced directly to the active ProjectState, ChangeProposalRequest, and DeterministicReport.
 */
export function buildDefaultSmartCotaBimDocument(
  projectState: ProjectState,
  proposal: ChangeProposalRequest,
  report: DeterministicReport
): BimLoadedDocument {
  const findEl = (id: string) => projectState.elements.find((e) => e.id === id);
  const room = findEl('REC_PASILLO_P2');
  const shaft = findEl('SHAFT_S2');
  const viga = findEl('VIGA_V14');
  const cielo = findEl('CIELO_PASILLO_P2');
  const ducto = findEl('DUCTO_HVAC_P2');

  const shaftDx = proposal.element_id === 'SHAFT_S2' ? proposal.delta_x_m : 0;
  const shaftDy = proposal.element_id === 'SHAFT_S2' ? proposal.delta_y_m : 0;
  const cieloDz = proposal.element_id === 'CIELO_PASILLO_P2' ? proposal.delta_z_m : 0;

  const shaftX = (shaft ? shaft.bbox_2d.x + shaft.bbox_2d.w / 2 : 12.4) + shaftDx;
  const shaftZ = (shaft ? shaft.bbox_2d.y + shaft.bbox_2d.h / 2 : 4.8) + shaftDy;
  const shaftW = shaft ? shaft.bbox_2d.w : 0.8;
  const shaftD = shaft ? shaft.bbox_2d.h : 0.6;

  const vigaX = viga ? viga.bbox_2d.x + viga.bbox_2d.w / 2 : 13.05;
  const vigaZ = viga ? viga.bbox_2d.y + viga.bbox_2d.h / 2 : 6.2;
  const vigaW = viga ? viga.bbox_2d.w : 0.35;
  const vigaD = viga ? viga.bbox_2d.h : 4.0;
  const vigaBottomY = viga ? viga.elevation_z_m : 2.75;
  const vigaH = viga ? viga.height_m : 0.45;

  const cieloX = cielo ? cielo.bbox_2d.x + cielo.bbox_2d.w / 2 : 11.95;
  const cieloZ = cielo ? cielo.bbox_2d.y + cielo.bbox_2d.h / 2 : 6.65;
  const cieloW = cielo ? cielo.bbox_2d.w : 1.7;
  const cieloD = cielo ? cielo.bbox_2d.h : 2.3;
  const cieloY = Math.max(2.1, (cielo ? cielo.elevation_z_m : 2.6) + cieloDz);

  const ductoX = ducto ? ducto.bbox_2d.x + ducto.bbox_2d.w / 2 : 11.98;
  const ductoZ = ducto ? ducto.bbox_2d.y + ducto.bbox_2d.h / 2 : 6.08;
  const ductoW = ducto ? ducto.bbox_2d.w : 1.35;
  const ductoD = ducto ? ducto.bbox_2d.h : 0.55;
  const ductoY = ducto ? ducto.elevation_z_m : 2.62;
  const ductoH = ducto ? ducto.height_m : 0.28;

  // Compute architectural bay envelope tightly around real SmartCota coordinates
  const bayMinX = room ? room.bbox_2d.x - 0.5 : 10.3;
  const bayMaxX = Math.max(room ? room.bbox_2d.x + room.bbox_2d.w + 0.5 : 15.1, vigaX + 1.8);
  const bayMinZ = room ? room.bbox_2d.y - 0.4 : 3.2;
  const bayMaxZ = Math.max(room ? room.bbox_2d.y + room.bbox_2d.h + 0.4 : 8.8, vigaZ + vigaD / 2 + 0.5);
  const bayCenterX = (bayMinX + bayMaxX) / 2;
  const bayCenterZ = (bayMinZ + bayMaxZ) / 2;
  const bayW = bayMaxX - bayMinX;
  const bayD = bayMaxZ - bayMinZ;

  const hasShaftClash = report.clashes.some((c) => c.overlaps);
  const hasLoadIssue = report.load.exceeds_limit;
  const hasPlenumIssue = report.plenum.invades_hvac_plenum || report.plenum.violates_oguc_height;

  const elements: Bim3DElement[] = [
    // 1. Structural Base Slab & Columns (EST_VigaV14.rvt)
    {
      id: 'LOSA_PISO_2',
      name: 'Losa Estructural Piso 2 (NPT +0.00 m)',
      sourceFile: 'EST_VigaV14.rvt',
      specialty: 'EST',
      category: 'Floors',
      family: 'Losa Hormigón Armado e=22 cm',
      typeName: 'H30-L220',
      level: 'Piso 2 (+0.00 m)',
      axesRef: 'Ejes A–C / 1–3',
      material: 'Hormigón Armado H30',
      position: { x: bayCenterX, y: -0.22, z: bayCenterZ },
      dimensions: { w: bayW, h: 0.22, d: bayD },
      shape: 'slab',
      status: 'OK',
      properties: {
        Espesor: '0.22 m',
        'Cota Superior': '+0.00 m',
        Resistencia: 'H30 (NCh 170)',
        Archivo: 'EST_VigaV14.rvt',
      },
    },
    {
      id: 'PILAR_B1',
      name: 'Pilar Estructural P-B1 (Eje B-1)',
      sourceFile: 'EST_VigaV14.rvt',
      specialty: 'EST',
      category: 'Structural Columns',
      family: 'Pilar Hormigón 40×40',
      typeName: 'P400x400-H30',
      level: 'Piso 2 (+0.00 m)',
      axesRef: 'Eje B / Eje 1',
      material: 'Hormigón Armado H30',
      position: { x: vigaX, y: 0, z: vigaZ - vigaD / 2 + 0.12 },
      dimensions: { w: 0.4, h: 3.2, d: 0.4 },
      shape: 'column',
      status: 'OK',
      properties: {
        Sección: '40 × 40 cm',
        Altura: '3.20 m',
        Norma: 'NCh 430 / NCh 433',
        Archivo: 'EST_VigaV14.rvt',
      },
    },
    {
      id: 'PILAR_B3',
      name: 'Pilar Estructural P-B3 (Eje B-3)',
      sourceFile: 'EST_VigaV14.rvt',
      specialty: 'EST',
      category: 'Structural Columns',
      family: 'Pilar Hormigón 40×40',
      typeName: 'P400x400-H30',
      level: 'Piso 2 (+0.00 m)',
      axesRef: 'Eje B / Eje 3',
      material: 'Hormigón Armado H30',
      position: { x: vigaX, y: 0, z: vigaZ + vigaD / 2 - 0.12 },
      dimensions: { w: 0.4, h: 3.2, d: 0.4 },
      shape: 'column',
      status: 'OK',
      properties: {
        Sección: '40 × 40 cm',
        Altura: '3.20 m',
        Norma: 'NCh 430 / NCh 433',
        Archivo: 'EST_VigaV14.rvt',
      },
    },
    {
      id: 'VIGA_V14',
      name: 'Viga Maestra V-14 (Zona Crítica de Corte)',
      sourceFile: 'EST_VigaV14.rvt',
      specialty: 'EST',
      category: 'Structural Framing',
      family: 'Viga Hormigón Armado 30×45',
      typeName: 'V300x450-CORTE',
      level: 'Piso 2 (+2.75 m)',
      axesRef: viga?.axes_ref || 'Eje B / Ejes 1–3',
      material: 'Hormigón Armado H30 + Acero A630-420H',
      position: { x: vigaX, y: vigaBottomY, z: vigaZ },
      dimensions: { w: vigaW, h: vigaH, d: vigaD },
      shape: 'beam_i',
      status: hasShaftClash || hasLoadIssue ? 'CLASH' : 'OK',
      properties: {
        'Fondo Viga Z': `${vigaBottomY.toFixed(2)} m`,
        Peralte: `${(vigaH * 100).toFixed(0)} cm`,
        'Demanda / Cap.': `${report.load.resulting_load_kn.toFixed(1)} / ${report.load.max_load_kn} kN (${report.load.utilization_pct.toFixed(1)}%)`,
        'Zona Crítica': 'Corte NCh 430 / ACI 318 §11.5',
        Archivo: 'EST_VigaV14.rvt',
      },
    },
    // 2. Architectural Cutaway Envelope & Ceiling (ARQ_Piso2.rvt) — placed on back edges (-X, -Z) so SE Iso view is 100% open
    {
      id: 'MURO_NORTE_ARQ',
      name: 'Muro Perimetral Norte Depto 204',
      sourceFile: 'ARQ_Piso2.rvt',
      specialty: 'ARQ',
      category: 'Walls',
      family: 'Muro Arquitectónico e=20 cm',
      typeName: 'M200-RF120',
      level: 'Piso 2 (+0.00 m)',
      axesRef: 'Eje 1 / A–C',
      material: 'Hormigón Visto / Estuco Blanco',
      position: { x: bayCenterX, y: 0, z: bayMinZ + 0.1 },
      dimensions: { w: bayW - 0.1, h: 3.2, d: 0.2 },
      shape: 'wall',
      status: 'OK',
      properties: {
        'Resistencia Fuego': 'F-120 (OGUC)',
        Altura: '3.20 m',
        Archivo: 'ARQ_Piso2.rvt',
      },
    },
    {
      id: 'MURO_OESTE_ARQ',
      name: 'Muro Pasillo Circulación Eje A',
      sourceFile: 'ARQ_Piso2.rvt',
      specialty: 'ARQ',
      category: 'Walls',
      family: 'Tabique Acústico Volcometal',
      typeName: 'T150-ACUST',
      level: 'Piso 2 (+0.00 m)',
      axesRef: 'Eje A / 1–3',
      material: 'Yeso-Cartón Doble 15 mm',
      position: { x: bayMinX + 0.1, y: 0, z: bayCenterZ },
      dimensions: { w: 0.2, h: 3.2, d: bayD - 0.2 },
      shape: 'wall',
      status: 'OK',
      properties: {
        Aislación: '48 dB',
        Altura: '3.20 m',
        Archivo: 'ARQ_Piso2.rvt',
      },
    },
    {
      id: 'CIELO_PASILLO_P2',
      name: 'Cielo Falso Pasillo Piso 2',
      sourceFile: 'ARQ_Piso2.rvt',
      specialty: 'ARQ',
      category: 'Ceilings',
      family: 'Cielo Modular Registrable 60×60',
      typeName: 'CF-MOD-600',
      level: 'Piso 2',
      axesRef: cielo?.axes_ref || 'Ejes A–B / 2–3',
      material: 'Fibra Mineral Acústica Blanca',
      position: { x: cieloX, y: cieloY, z: cieloZ },
      dimensions: { w: cieloW, h: 0.06, d: cieloD },
      shape: 'ceiling_grid',
      status: report.plenum.violates_oguc_height ? 'CLASH' : hasPlenumIssue ? 'WARNING' : 'OK',
      properties: {
        'Cota Libre Z': `${cieloY.toFixed(2)} m`,
        'Mínimo OGUC 4.1.1': '2.45 m',
        'Estado Normativo': report.plenum.violates_oguc_height ? 'INCUMPLE OGUC' : 'CUMPLE OGUC',
        Archivo: 'ARQ_Piso2.rvt',
      },
    },
    // 3. Sanitary Shaft & Sloped 2% Pipe Run (SAN_ShaftS2.rvt)
    {
      id: 'SHAFT_S2',
      name: 'Shaft Sanitario S2 (Descargas Ø110 + Vent.)',
      sourceFile: 'SAN_ShaftS2.rvt',
      specialty: 'SAN',
      category: 'Shaft Openings',
      family: 'Shaft Vertical Instalaciones Sanitarias',
      typeName: 'SH-110x60-RIDAA',
      level: 'Piso 2 (+0.00 a +3.20 m)',
      axesRef: shaft?.axes_ref || 'Eje B / 1–2',
      material: 'Montantes PVC Sanitario Ø110 + Tabique F-90',
      position: { x: shaftX, y: 0, z: shaftZ },
      dimensions: { w: shaftW, h: 3.2, d: shaftD },
      shape: 'shaft_mep',
      status: hasShaftClash ? 'CLASH' : 'OK',
      properties: {
        'Desplazamiento ΔX': `${(shaftDx * 100).toFixed(0)} cm`,
        Dimensiones: `${(shaftW * 100).toFixed(0)} × ${(shaftD * 100).toFixed(0)} cm`,
        'Bajada Pleno 2%': `${report.plenum.vertical_drop_cm.toFixed(1)} cm`,
        Norma: 'RIDAA DS N°50',
        Archivo: 'SAN_ShaftS2.rvt',
      },
    },
    {
      id: 'RAMAL_SAN_P2',
      name: 'Ramal Horizontal Sanitario Ø110 (Pendiente 2%)',
      sourceFile: 'SAN_ShaftS2.rvt',
      specialty: 'SAN',
      category: 'Plumbing Pipes',
      family: 'Tubería PVC Sanitario Ø110 mm',
      typeName: 'PVC-110-S2%',
      level: 'Pleno Piso 2 (+2.86 m)',
      axesRef: 'Ejes A–B / 1–2',
      material: 'PVC Sanitario Gris Ø110 mm',
      position: { x: (shaftX + ductoX) / 2 - 0.15, y: 2.84, z: (shaftZ + ductoZ) / 2 },
      dimensions: { w: 1.85, h: 0.13, d: 0.13 },
      shape: 'pipe_run',
      status: report.plenum.invades_hvac_plenum ? 'WARNING' : 'OK',
      properties: {
        Pendiente: '2.0% (RIDAA)',
        Diámetro: 'Ø110 mm',
        'Cota Pleno': '2.76–2.94 m',
        Archivo: 'SAN_ShaftS2.rvt',
      },
    },
    // 4. HVAC Trunk Duct (HVAC_PlenoP2.rvt)
    {
      id: 'DUCTO_HVAC_P2',
      name: 'Ducto Matriz HVAC Pasillo P2 (550×280 mm)',
      sourceFile: 'HVAC_PlenoP2.rvt',
      specialty: 'HVAC',
      category: 'HVAC Ducts',
      family: 'Ducto Rectangular Galvanizado Aislado',
      typeName: 'HVAC-550x280',
      level: 'Pleno Piso 2 (+2.62 m)',
      axesRef: ducto?.axes_ref || 'Ejes A–B / 2–3',
      material: 'Acero Galvanizado + Lana Mineral',
      position: { x: ductoX, y: ductoY, z: ductoZ },
      dimensions: { w: ductoW, h: ductoH, d: ductoD },
      shape: 'duct_rect',
      status: report.plenum.invades_hvac_plenum ? 'CLASH' : 'OK',
      properties: {
        'Franja Pleno': '2.60 – 2.90 m',
        Sección: '550 × 280 mm',
        'Caudal Diseño': '2.450 m³/h',
        Archivo: 'HVAC_PlenoP2.rvt',
      },
    },
  ];

  // Add PCI sprinkler branch if PCI is plugged into project elements
  const pciEl = projectState.elements.find((e) => e.specialty === 'PCI');
  if (pciEl) {
    elements.push({
      id: pciEl.id,
      name: pciEl.name,
      sourceFile: 'PCI_Rociadores_NFPA13.rvt',
      specialty: 'PCI',
      category: 'Fire Protection',
      family: 'Red Rociadores Acero Sch-40 Ø50',
      typeName: 'NFPA13-P2',
      level: 'Pleno Piso 2 (+2.94 m)',
      axesRef: pciEl.axes_ref,
      material: 'Acero Negro Sch-40 Rojo',
      position: {
        x: pciEl.bbox_2d.x + pciEl.bbox_2d.w / 2,
        y: pciEl.elevation_z_m,
        z: pciEl.bbox_2d.y + pciEl.bbox_2d.h / 2,
      },
      dimensions: { w: pciEl.bbox_2d.w, h: 0.12, d: 0.12 },
      shape: 'sprinkler_line',
      status: 'OK',
      properties: {
        Norma: 'NFPA 13 / OGUC',
        Diámetro: 'Ø50 mm',
        Archivo: 'PCI_Rociadores_NFPA13.rvt',
      },
    });
  }

  // Build 3D clash markers directly from the deterministic report
  const clashes: BimClashMarker[] = [];
  for (const c of report.clashes) {
    if (c.overlaps && c.overlap_bbox) {
      clashes.push({
        id: `CLASH_${c.target_element_id}_${c.colliding_element_id}`,
        title: `Choque Duro 2D/3D: ${c.target_element_id} × ${c.colliding_element_id}`,
        severity: 'HARD_CLASH',
        elementA: c.target_element_id,
        elementB: c.colliding_element_id,
        normRef: c.violates_critical_shear ? 'NCh 430 / ACI 318 §11.5' : 'CTR_GEO_P2',
        description: `Intersección física de ${c.overlap_x_cm.toFixed(0)} × ${c.overlap_y_cm.toFixed(0)} cm en zona crítica de corte de viga.`,
        center: {
          x: c.overlap_bbox.x + c.overlap_bbox.w / 2,
          y: vigaBottomY + vigaH / 2,
          z: c.overlap_bbox.y + c.overlap_bbox.h / 2,
        },
        size: {
          w: Math.max(c.overlap_bbox.w, 0.25),
          h: vigaH + 0.18,
          d: Math.max(c.overlap_bbox.h, 0.45),
        },
      });
    }
  }

  if (report.plenum.invades_hvac_plenum) {
    clashes.push({
      id: 'CLASH_PLENO_SAN_HVAC',
      title: 'Invasión Pleno Z: SAN Ø110 × Ducto HVAC',
      severity: 'CLEARANCE',
      elementA: 'RAMAL_SAN_P2',
      elementB: 'DUCTO_HVAC_P2',
      normRef: 'RIDAA DS N°50 / OGUC Art. 4.1.1',
      description: `Bajada sanitaria de ${report.plenum.vertical_drop_cm.toFixed(1)} cm invade franja reservada HVAC (2.60–2.90 m).`,
      center: {
        x: shaftX - 0.35,
        y: 2.78,
        z: (shaftZ + ductoZ) / 2,
      },
      size: { w: 1.2, h: 0.34, d: 0.85 },
    });
  }

  if (report.load.exceeds_limit) {
    clashes.push({
      id: 'CLASH_LOAD_VIGA_V14',
      title: `Sobrecarga Estructural: ${report.load.element_id} (${report.load.utilization_pct.toFixed(1)}%)`,
      severity: 'LOAD',
      elementA: report.load.element_id,
      elementB: 'CTR_EST_P3',
      normRef: 'NCh 430 · Límite 90%',
      description: `Demanda estructural alcanza ${report.load.resulting_load_kn.toFixed(1)} kN de ${report.load.max_load_kn} kN admisibles.`,
      center: { x: vigaX, y: vigaBottomY + vigaH / 2, z: vigaZ },
      size: { w: vigaW + 0.18, h: vigaH + 0.18, d: 1.8 },
    });
  }

  const linkedModels: BimLinkedModel[] = [
    {
      id: 'MOD_ARQ',
      fileName: 'ARQ_Piso2.rvt',
      filePath: '/Coordinacion/Rev-A/ARQ_Piso2.rvt',
      format: 'RVT',
      specialty: 'ARQ',
      elementCount: elements.filter((e) => e.specialty === 'ARQ').length,
      visible: true,
    },
    {
      id: 'MOD_EST',
      fileName: 'EST_VigaV14.rvt',
      filePath: '/Coordinacion/Rev-A/EST_VigaV14.rvt',
      format: 'RVT',
      specialty: 'EST',
      elementCount: elements.filter((e) => e.specialty === 'EST').length,
      visible: true,
    },
    {
      id: 'MOD_SAN',
      fileName: 'SAN_ShaftS2.rvt',
      filePath: '/Coordinacion/Rev-A/SAN_ShaftS2.rvt',
      format: 'RVT',
      specialty: 'SAN',
      elementCount: elements.filter((e) => e.specialty === 'SAN').length,
      visible: true,
    },
    {
      id: 'MOD_HVAC',
      fileName: 'HVAC_PlenoP2.rvt',
      filePath: '/Coordinacion/Rev-A/HVAC_PlenoP2.rvt',
      format: 'RVT',
      specialty: 'HVAC',
      elementCount: elements.filter((e) => e.specialty === 'HVAC').length,
      visible: true,
    },
  ];

  if (pciEl) {
    linkedModels.push({
      id: 'MOD_PCI',
      fileName: 'PCI_Rociadores_NFPA13.rvt',
      filePath: '/Coordinacion/Rev-A/PCI_Rociadores_NFPA13.rvt',
      format: 'RVT',
      specialty: 'PCI',
      elementCount: 1,
      visible: true,
    });
  }

  return {
    id: `SEED_NWF_${projectState.scenario_id}_${projectState.revision}`,
    metadata: {
      fileName: `${projectState.project_name.replace(/\s+/g, '_')}_Federado.nwf`,
      fileSizeBytes: 2_846_720,
      format: 'NWF',
      engineMode: 'SMARTCOTA_FEDERATED_SEED',
      hasNativeGeometry: true,
      softwareVersion: 'Autodesk Navisworks Manage 2025 · SMART Twin',
      projectTitle: `${projectState.project_name} (${projectState.revision})`,
      author: 'Coordinación BIM SMART',
      detectedStreams: ['LcNwfHeader', 'LinkedSourceModels', 'ClashDetectiveSets', 'SmartDeterministicSync'],
      linkedModels,
      clashTestNames: ['EST vs SAN · Zona Corte V14', 'SAN vs HVAC · Pleno Pasillo P2'],
      viewpointNames: ['Isométrica Piso 2', 'Foco Choque V14 × S2', 'Planta Estructural', 'Corte Pleno Z'],
      technicalNotice:
        'Modelo federado de referencia sincronizado en vivo con el escenario activo de SMART. Para abrir tu propio diseño en 3D directo, carga archivos .FBX, .IFC, .GLB, .GLTF, .OBJ, .STL o .DXF (o inspecciona metadatos/vínculos de .RVT, .RFA, .NWF, .NWD, .NWC).',
    },
    elements,
    clashes,
    bounds: computeDocumentBounds(elements),
  };
}

export function computeDocumentBounds(elements: Bim3DElement[]): BimLoadedDocument['bounds'] {
  if (elements.length === 0) {
    return {
      center: { x: 4.5, y: 1.6, z: 3.1 },
      size: { x: 9, y: 3.4, z: 6.4 },
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const el of elements) {
    minX = Math.min(minX, el.position.x - el.dimensions.w / 2);
    maxX = Math.max(maxX, el.position.x + el.dimensions.w / 2);
    minY = Math.min(minY, el.position.y);
    maxY = Math.max(maxY, el.position.y + el.dimensions.h);
    minZ = Math.min(minZ, el.position.z - el.dimensions.d / 2);
    maxZ = Math.max(maxZ, el.position.z + el.dimensions.d / 2);
  }

  return {
    center: {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      z: (minZ + maxZ) / 2,
    },
    size: {
      x: Math.max(1, maxX - minX),
      y: Math.max(1, maxY - minY),
      z: Math.max(1, maxZ - minZ),
    },
  };
}

/**
 * Formats byte sizes cleanly in Spanish engineering notation.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Computes exact 3D Euclidean distance and axis deltas between two 3D points (in meters).
 */
export function computeMeasure3D(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number }
): { total: number; dx: number; dy: number; dz: number } {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const dz = Math.abs(b.z - a.z);
  const total = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return { total, dx, dy, dz };
}
