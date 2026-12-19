import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultSmartCotaBimDocument,
  computeMeasure3D,
  detectBimFormat,
  extractEmbeddedPngDataUrl,
  isProprietaryAutodeskFormat,
  parseIfcText,
  parseNavisworksBinary,
  parseRevitBinary,
} from './bimFileParser';
import { runDeterministicAudit } from './deterministic';
import { createProjectState, SCENARIOS } from './seedData';

function toUtf16LeBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[i * 2] = code & 0xff;
    out[i * 2 + 1] = (code >> 8) & 0xff;
  }
  return out;
}

function concatBytes(...arrays: Uint8Array[]): ArrayBuffer {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    combined.set(a, offset);
    offset += a.length;
  }
  return combined.buffer;
}

const MINIMAL_VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

test('detectBimFormat recognizes Revit, Navisworks, IFC, FBX, DXF, and 3D mesh formats and rejects unsupported files', () => {
  assert.equal(detectBimFormat('Torre_Norte.rvt'), 'RVT');
  assert.equal(detectBimFormat('Puerta_Tipo.rfa'), 'RFA');
  assert.equal(detectBimFormat('Coordinacion_P2.NWF'), 'NWF');
  assert.equal(detectBimFormat('Entrega_Obra.nwd'), 'NWD');
  assert.equal(detectBimFormat('Cache_EST.nwc'), 'NWC');
  assert.equal(detectBimFormat('Estructura.ifc'), 'IFC');
  assert.equal(detectBimFormat('Export_Revit.fbx'), 'FBX');
  assert.equal(detectBimFormat('Modelo.glb'), 'GLB');
  assert.equal(detectBimFormat('Malla.obj'), 'OBJ');
  assert.equal(detectBimFormat('Pieza.stl'), 'STL');
  assert.equal(detectBimFormat('Planta_P2.dxf'), 'DXF');
  assert.equal(detectBimFormat('planilla.xlsx'), null);
  assert.equal(detectBimFormat('sin_extension'), null);

  assert.equal(isProprietaryAutodeskFormat('RVT'), true);
  assert.equal(isProprietaryAutodeskFormat('NWF'), true);
  assert.equal(isProprietaryAutodeskFormat('NWC'), true);
  assert.equal(isProprietaryAutodeskFormat('FBX'), false);
  assert.equal(isProprietaryAutodeskFormat('IFC'), false);
});

test('parseRevitBinary extracts OLE2 signature, UTF-16LE BasicFileInfo metadata, linked files, and embedded PNG preview beyond 4 MB', () => {
  const oleHeader = new Uint8Array(512);
  oleHeader.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);

  const basicFileInfo = toUtf16LeBytes(
    [
      'Worksharing: Local',
      'Username: rodrigo.tobar',
      'Central Model Path: \\\\BIM-SRV\\Cordillera\\EST_Torre_Norte.rvt',
      'Format: 2024',
      'Revit Build: Autodesk Revit 2024.2 (20240408_1515)',
      'Project Name: Edificio Cordillera Norte',
      'BasicFileInfo',
      'TransmissionData',
      'ARQ_Base_P2.rvt',
      'SAN_Descargas.rvt',
    ].join('\n')
  );

  const buffer = concatBytes(oleHeader, basicFileInfo, MINIMAL_VALID_PNG);
  const state = createProjectState('shaft_s2');
  const proposal = SCENARIOS[0].default_proposal;
  const report = runDeterministicAudit(state, proposal);

  const doc = parseRevitBinary('EST_Torre_Norte.rvt', buffer, state, proposal, report);
  assert.equal(doc.metadata.format, 'RVT');
  assert.equal(doc.metadata.hasNativeGeometry, false);
  assert.equal(doc.metadata.isOle2Container, true);
  assert.equal(doc.metadata.softwareVersion, 'Autodesk Revit 2024');
  assert.match(doc.metadata.revitBuild || '', /20240408/);
  assert.equal(doc.metadata.author, 'rodrigo.tobar');
  assert.ok(doc.metadata.embeddedPreviewDataUrl?.startsWith('data:image/png;base64,'));
  assert.ok(doc.metadata.linkedModels.some((m) => m.fileName === 'ARQ_Base_P2.rvt'));
  assert.ok(doc.metadata.linkedModels.some((m) => m.fileName === 'SAN_Descargas.rvt'));
  assert.ok(doc.elements.length > 0);

  // Verify PNG preview stored past 5 MB offset (typical in real 30-200 MB .rvt files) is still extracted
  const bigBuf = new Uint8Array(5_200_000 + MINIMAL_VALID_PNG.length);
  bigBuf.set(MINIMAL_VALID_PNG, 5_100_000);
  const latePreview = extractEmbeddedPngDataUrl(bigBuf);
  assert.ok(latePreview?.startsWith('data:image/png;base64,'));
});

test('parseNavisworksBinary extracts linked discipline models and clash tests from .nwf binary buffer', () => {
  const payload = new TextEncoder().encode(
    [
      'LcNwc Autodesk Navisworks Manage 2025',
      'C:\\Proyectos\\Cordillera\\ARQ_Piso2.rvt',
      'C:\\Proyectos\\Cordillera\\EST_Estructura.nwc',
      'C:\\Proyectos\\Cordillera\\SAN_Instalaciones.rvt',
      'C:\\Proyectos\\Cordillera\\HVAC_Ductos.ifc',
      'Clash Test: EST vs SAN Hard Clash 0.01m',
      'Vista Corte Pleno Piso 2',
    ].join('\0')
  );

  const state = createProjectState('shaft_s2');
  const proposal = SCENARIOS[0].default_proposal;
  const report = runDeterministicAudit(state, proposal);

  const doc = parseNavisworksBinary('Cordillera_Coord.nwf', 'NWF', payload.buffer, state, proposal, report);
  assert.equal(doc.metadata.format, 'NWF');
  assert.equal(doc.metadata.hasNativeGeometry, false);
  assert.equal(doc.metadata.linkedModels.length, 4);
  const specialties = doc.metadata.linkedModels.map((m) => m.specialty).sort();
  assert.deepEqual(specialties, ['ARQ', 'EST', 'HVAC', 'SAN']);
  assert.ok(doc.metadata.clashTestNames.some((c) => /EST vs SAN/i.test(c)));
  assert.ok(doc.elements.length >= 4);
});

test('parseIfcText resolves multi-line STEP-21 placement chains, millimeter units, extruded dimensions, UTM recentering, and empty-file warnings', () => {
  const sampleIfc = `
ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#10=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLOH',#5,'Proyecto Demo IFC',$,$,$,$,$,#9);
#15=IFCBUILDINGSTOREY('3O2Fr$t4X7Zf8NOew3FLOH',#5,'Piso 2',$,$,$,$,$,.ELEMENT.,3200.0);
#20=IFCCARTESIANPOINT((345000000.0,6295000000.0,0.0));
#21=IFCAXIS2PLACEMENT3D(#20,$,$);
#22=IFCLOCALPLACEMENT($,#21);
#23=IFCCARTESIANPOINT((4500.0,2000.0,2750.0));
#24=IFCAXIS2PLACEMENT3D(#23,$,$);
#25=IFCLOCALPLACEMENT(#22,#24);
#26=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,400.0,5200.0);
#27=IFCEXTRUDEDAREASOLID(#26,$,$,550.0);
#28=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#27));
#29=IFCPRODUCTDEFINITIONSHAPE($,$,(#28));
#30=IFCBEAM(
  '1BeamGuid001',#5,'Viga Maestra V14',$,$,#25,#29,$
);
#31=IFCWALLSTANDARDCASE('1WallGuid002',#5,'Muro Perimetral Norte',$,$,#22,$,$);
#32=IFCDUCTSEGMENT('1DuctGuid003',#5,'Ducto Matriz HVAC',$,$,#25,$,$);
ENDSEC;
END-ISO-10303-21;
`;

  const doc = parseIfcText('Estructura_Demo.ifc', sampleIfc);
  assert.equal(doc.metadata.format, 'IFC');
  assert.equal(doc.metadata.engineMode, 'NATIVE_3D_MESH');
  assert.equal(doc.metadata.hasNativeGeometry, true);
  assert.equal(doc.metadata.projectTitle, 'Proyecto Demo IFC');
  assert.equal(doc.elements.length, 3);
  assert.equal(doc.elements[0].specialty, 'EST');
  // Verify extruded dimensions resolved in meters (400mm x 550mm x 5200mm)
  assert.ok(Math.abs(doc.elements[0].dimensions.w - 0.4) < 0.01);
  assert.ok(Math.abs(doc.elements[0].dimensions.h - 0.55) < 0.01);
  assert.ok(Math.abs(doc.elements[0].dimensions.d - 5.2) < 0.01);
  // Verify UTM coordinates (~345000 m, ~6295000 m) were recentered near local origin
  assert.ok(Math.abs(doc.bounds.center.x) < 10);
  assert.ok(Math.abs(doc.bounds.center.z) < 10);
  assert.ok((doc.metadata.warnings?.length ?? 0) > 0);

  // Verify empty IFC returns hasNativeGeometry = false and warning
  const emptyDoc = parseIfcText('Vacio.ifc', 'ISO-10303-21;\nDATA;\nENDSEC;\n');
  assert.equal(emptyDoc.elements.length, 0);
  assert.equal(emptyDoc.metadata.hasNativeGeometry, false);
  assert.ok((emptyDoc.metadata.warnings?.length ?? 0) > 0);
});

test('buildDefaultSmartCotaBimDocument reflects live deterministic clash markers and measure3D math is accurate', () => {
  const state = createProjectState('shaft_s2');
  const proposal = SCENARIOS[0].default_proposal;
  const report = runDeterministicAudit(state, proposal);

  const doc = buildDefaultSmartCotaBimDocument(state, proposal, report);
  assert.equal(doc.metadata.format, 'NWF');
  assert.equal(doc.metadata.hasNativeGeometry, true);
  assert.ok(doc.elements.some((e) => e.id === 'VIGA_V14' && e.status === 'CLASH'));
  assert.ok(doc.elements.some((e) => e.id === 'SHAFT_S2' && e.status === 'CLASH'));
  assert.ok(doc.clashes.length >= 2);

  const dist = computeMeasure3D({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 });
  assert.equal(dist.total, 5);
  assert.equal(dist.dx, 3);
  assert.equal(dist.dy, 4);
  assert.equal(dist.dz, 0);
});
