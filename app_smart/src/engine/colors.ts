import type { KnownSpecialtyCode, SpecialtyCode } from '../types/smartcota';

export interface SpecialtyPalette {
  code: SpecialtyCode;
  label: string;
  hex: string;
  softBg: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
}

export const SPECIALTY_COLORS: Record<KnownSpecialtyCode, SpecialtyPalette> = {
  ARQ: {
    code: 'ARQ',
    label: 'Arquitectura',
    hex: '#0284C7',
    softBg: 'rgba(2, 132, 199, 0.12)',
    textClass: 'text-sky-700',
    borderClass: 'border-sky-300',
    bgClass: 'bg-sky-600',
  },
  EST: {
    code: 'EST',
    label: 'Estructuras',
    hex: '#DC2626',
    softBg: 'rgba(220, 38, 38, 0.12)',
    textClass: 'text-red-700',
    borderClass: 'border-red-300',
    bgClass: 'bg-red-600',
  },
  SAN: {
    code: 'SAN',
    label: 'Sanitario',
    hex: '#16A34A',
    softBg: 'rgba(22, 163, 74, 0.12)',
    textClass: 'text-emerald-700',
    borderClass: 'border-emerald-300',
    bgClass: 'bg-emerald-600',
  },
  HVAC: {
    code: 'HVAC',
    label: 'Climatización',
    hex: '#D97706',
    softBg: 'rgba(217, 119, 6, 0.12)',
    textClass: 'text-amber-700',
    borderClass: 'border-amber-300',
    bgClass: 'bg-amber-600',
  },
  PCI: {
    code: 'PCI',
    label: 'Prot. Incendio',
    hex: '#DB2777',
    softBg: 'rgba(219, 39, 119, 0.12)',
    textClass: 'text-pink-700',
    borderClass: 'border-pink-300',
    bgClass: 'bg-pink-600',
  },
  REG: {
    code: 'REG',
    label: 'Regulatorio',
    hex: '#7C3AED',
    softBg: 'rgba(124, 58, 237, 0.12)',
    textClass: 'text-violet-700',
    borderClass: 'border-violet-300',
    bgClass: 'bg-violet-600',
  },
  COSTO: {
    code: 'COSTO',
    label: 'Costos y Prog.',
    hex: '#334155',
    softBg: 'rgba(51, 65, 85, 0.10)',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-300',
    bgClass: 'bg-slate-700',
  },
  ELEC: {
    code: 'ELEC',
    label: 'Electricidad (SEC)',
    hex: '#CA8A04',
    softBg: 'rgba(202, 138, 4, 0.12)',
    textClass: 'text-yellow-700',
    borderClass: 'border-yellow-300',
    bgClass: 'bg-yellow-600',
  },
};

const DYNAMIC_PALETTES: Array<Omit<SpecialtyPalette, 'code' | 'label'>> = [
  {
    hex: '#0D9488',
    softBg: 'rgba(13, 148, 136, 0.12)',
    textClass: 'text-teal-700',
    borderClass: 'border-teal-300',
    bgClass: 'bg-teal-600',
  },
  {
    hex: '#4F46E5',
    softBg: 'rgba(79, 70, 229, 0.12)',
    textClass: 'text-indigo-700',
    borderClass: 'border-indigo-300',
    bgClass: 'bg-indigo-600',
  },
  {
    hex: '#EA580C',
    softBg: 'rgba(234, 88, 12, 0.12)',
    textClass: 'text-orange-700',
    borderClass: 'border-orange-300',
    bgClass: 'bg-orange-600',
  },
  {
    hex: '#0891B2',
    softBg: 'rgba(8, 145, 178, 0.12)',
    textClass: 'text-cyan-700',
    borderClass: 'border-cyan-300',
    bgClass: 'bg-cyan-600',
  },
];

export function getSpecialtyPalette(code: string): SpecialtyPalette {
  const upper = code.toUpperCase();
  if (upper in SPECIALTY_COLORS) {
    return SPECIALTY_COLORS[upper as KnownSpecialtyCode];
  }
  let hash = 0;
  for (let i = 0; i < upper.length; i++) {
    hash = (hash * 31 + upper.charCodeAt(i)) >>> 0;
  }
  const picked = DYNAMIC_PALETTES[hash % DYNAMIC_PALETTES.length];
  return {
    code: upper as SpecialtyCode,
    label: upper,
    ...picked,
  };
}

export const GHOST_FILL = 'rgba(16, 185, 129, 0.28)';
export const GHOST_STROKE = '#059669';
export const PROPOSAL_AMBER = '#D97706';
export const CLASH_CRIMSON = '#DC2626';
