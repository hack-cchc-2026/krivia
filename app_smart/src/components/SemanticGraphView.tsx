import { Network } from 'lucide-react';
import { getSpecialtyPalette } from '../engine/colors';
import type { ElementDependencyView, ProjectElement } from '../types/smartcota';

interface SemanticGraphViewProps {
  elements: ProjectElement[];
  selectedElementId: string;
  dependencies: ElementDependencyView | null;
  onSelectElement: (elementId: string) => void;
  expanded?: boolean;
}

const RELATION_STYLE: Record<
  ElementDependencyView['edges'][number]['relation'],
  { stroke: string; label: string }
> = {
  location: { stroke: '#0284C7', label: 'location (2D)' },
  elevation: { stroke: '#D97706', label: 'elevation (Z)' },
  capacity: { stroke: '#DC2626', label: 'capacity (kN)' },
  contract: { stroke: '#7C3AED', label: 'contract (RF-03)' },
};

export function SemanticGraphView({
  elements,
  selectedElementId,
  dependencies,
  onSelectElement,
  expanded = false,
}: SemanticGraphViewProps) {
  const nodes = dependencies?.nodes ?? [];
  const edges = dependencies?.edges ?? [];
  const centerX = 330;
  const centerY = 195;
  const radiusX = expanded ? 235 : 210;
  const radiusY = expanded ? 140 : 125;

  const positioned = nodes.map((node, idx) => {
    if (idx === 0) return { ...node, x: centerX, y: centerY, isCenter: true };
    const total = Math.max(1, nodes.length - 1);
    const angle = ((idx - 1) / total) * Math.PI * 2 - Math.PI / 2;
    return {
      ...node,
      x: Math.round(centerX + Math.cos(angle) * radiusX),
      y: Math.round(centerY + Math.sin(angle) * radiusY),
      isCenter: false,
    };
  });

  const posMap = new Map(positioned.map((n) => [n.id, n]));

  return (
    <div className="bg-white border border-slate-200 rounded overflow-hidden flex flex-col">
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-slate-700" />
          <h3 className="text-xs font-semibold text-slate-900">
            Grafo Semántico Neo4j (RF-02)
          </h3>
          {dependencies && (
            <span className="text-[11px] font-mono text-slate-500">
              · {dependencies.backend} · {dependencies.tenant_id}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="graph-element-select" className="text-[11px] text-slate-600">
            Nodo foco:
          </label>
          <select
            id="graph-element-select"
            value={selectedElementId}
            onChange={(e) => onSelectElement(e.target.value)}
            className="text-xs font-mono border border-slate-300 rounded px-2 py-1 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            {elements.map((el) => (
              <option key={el.id} value={el.id}>
                {el.id} ({el.specialty})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Legend */}
      <div className="px-3.5 py-1.5 border-b border-slate-100 bg-white flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-600">
        {Object.entries(RELATION_STYLE).map(([key, cfg]) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 inline-block" style={{ backgroundColor: cfg.stroke }} />
            <span>{cfg.label}</span>
          </span>
        ))}
      </div>

      {/* Interactive SVG Graph */}
      <div className={`w-full ${expanded ? 'h-[420px]' : 'h-[350px]'} bg-[#FAFBFD]`}>
        <svg viewBox="0 0 660 390" className="w-full h-full" aria-label="Grafo de dependencias semánticas">
          <defs>
            <marker id="edgeArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <path d="M0,0 L7,3.5 L0,7 Z" fill="#64748B" />
            </marker>
          </defs>

          {/* Edges */}
          {edges.map((edge) => {
            const from = posMap.get(edge.from);
            const to = posMap.get(edge.to);
            if (!from || !to) return null;
            const style = RELATION_STYLE[edge.relation];
            const mx = (from.x + to.x) / 2;
            const my = (from.y + to.y) / 2;
            return (
              <g key={edge.id}>
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={style.stroke}
                  strokeWidth={edge.critical ? 2.2 : 1.4}
                  strokeDasharray={edge.relation === 'contract' ? '5 3' : undefined}
                  markerEnd="url(#edgeArrow)"
                />
                <rect
                  x={mx - 48}
                  y={my - 9}
                  width="96"
                  height="16"
                  rx="2"
                  fill="#FFFFFF"
                  fillOpacity="0.92"
                  stroke="#E2E8F0"
                />
                <text
                  x={mx}
                  y={my + 2.5}
                  textAnchor="middle"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="8.5"
                  fill={style.stroke}
                  fontWeight="600"
                >
                  {edge.relation}
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {positioned.map((node) => {
            const pal = getSpecialtyPalette(node.specialty);
            const clickable = elements.some((e) => e.id === node.id);
            const w = node.isCenter ? 148 : 132;
            const h = node.isCenter ? 46 : 40;
            return (
              <g
                key={node.id}
                transform={`translate(${node.x - w / 2}, ${node.y - h / 2})`}
                onClick={() => clickable && onSelectElement(node.id)}
                className={clickable ? 'cursor-pointer' : 'cursor-default'}
              >
                <rect
                  width={w}
                  height={h}
                  rx="4"
                  fill={node.isCenter ? '#0F172A' : '#FFFFFF'}
                  stroke={pal.hex}
                  strokeWidth={node.isCenter ? 2.5 : 1.75}
                />
                <text
                  x="8"
                  y="16"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="9.5"
                  fontWeight="600"
                  fill={node.isCenter ? '#F8FAFC' : pal.hex}
                >
                  {node.id}
                </text>
                <text
                  x="8"
                  y="30"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="8.5"
                  fill={node.isCenter ? '#CBD5E1' : '#475569'}
                >
                  {node.label.slice(0, 22)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Dependency Table Details */}
      <div className="border-t border-slate-200 divide-y divide-slate-100 max-h-48 overflow-y-auto">
        {edges.map((edge) => {
          const targetNode = nodes.find((n) => n.id === edge.to);
          return (
            <div
              key={edge.id}
              className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
            >
              <div className="min-w-0">
                <span className="font-mono font-semibold text-slate-900">{edge.to}</span>
                <span className="text-slate-400 mx-1.5">·</span>
                <span className="text-slate-700">{edge.label}</span>
                {targetNode && (
                  <p className="text-[11px] text-slate-500 truncate">{targetNode.detail}</p>
                )}
              </div>
              <span
                className="font-mono text-[11px] font-medium shrink-0"
                style={{ color: RELATION_STYLE[edge.relation].stroke }}
              >
                {edge.relation}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
