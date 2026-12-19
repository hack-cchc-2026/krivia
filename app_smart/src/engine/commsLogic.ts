import type {
  CommsContact,
  CommsSpecialty,
  ProblemGroup,
  TwilioMessageStatus,
} from '../types/comms.ts';

/**
 * Normalizes any phone string (including Twilio `whatsapp:+569...` format)
 * into clean E.164 format (defaulting 9-digit Chilean mobile numbers to `+56...`).
 */
export function normalizePhoneNumber(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  const withoutPrefix = trimmed.replace(/^whatsapp:/i, '').trim();
  const hasPlus = withoutPrefix.startsWith('+');
  const digits = withoutPrefix.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) return `+${digits}`;
  if (digits.startsWith('56') && digits.length >= 11) return `+${digits}`;
  if (digits.length === 9 && digits.startsWith('9')) return `+56${digits}`;
  return `+${digits}`;
}

/**
 * Validates that an external URL uses safe http/https protocols
 * and does not point to cloud metadata or unsafe browser schemes.
 */
export function isSafeMediaOrWebhookUrl(raw: string, allowRelative = false): boolean {
  const value = String(raw ?? '').trim();
  if (!value) return false;
  if (allowRelative && value.startsWith('/') && !value.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0' ||
      host === 'metadata.google.internal' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Extracts all unique `{{var}}` placeholders from a WhatsApp HSM template body.
 */
export function extractTemplateVariables(body: string): string[] {
  const matches = body.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const m of matches) {
    const key = m[1];
    if (key && !seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }
  return ordered;
}

/**
 * Renders a WhatsApp template body by replacing `{{key}}` placeholders and sanitizing
 * newlines/tabs inside variable values per Meta HSM validation rules.
 */
export function renderTemplateBody(
  body: string,
  variables: Record<string, string | number | undefined>
): string {
  return body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_full, key: string) => {
    const raw = variables[key];
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return `{{${key}}}`;
    }
    return String(raw)
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, 180);
  });
}

/**
 * Maps Twilio Delivery Status callbacks (`queued`, `sent`, `delivered`, `read`, `failed`, `undelivered`)
 * into SmartCota's canonical status enum.
 */
export function mapTwilioStatus(rawStatus: string | undefined): TwilioMessageStatus {
  const normalized = String(rawStatus ?? '').trim().toLowerCase();
  switch (normalized) {
    case 'queued':
    case 'accepted':
    case 'sending':
      return 'QUEUED';
    case 'sent':
      return 'SENT';
    case 'delivered':
      return 'DELIVERED';
    case 'read':
      return 'READ';
    case 'failed':
    case 'undelivered':
    case 'canceled':
      return 'FAILED';
    case 'received':
      return 'RECEIVED';
    default:
      return 'SENT';
  }
}

export interface InboundRoutingResult {
  matched: boolean;
  normalized_phone: string;
  contact: CommsContact | null;
  target_specialty: CommsSpecialty;
  linked_problem_group_ids: string[];
}

/**
 * Matches an incoming phone number from Twilio against registered contacts
 * and determines specialty inbox + active Problem Groups.
 */
export function routeInboundPhone(
  rawPhone: string,
  contacts: CommsContact[],
  problemGroups: ProblemGroup[]
): InboundRoutingResult {
  const normalized = normalizePhoneNumber(rawPhone);
  const matchedContact =
    contacts.find((c) => normalizePhoneNumber(c.normalized_phone || c.phone) === normalized) ??
    null;

  if (!matchedContact) {
    return {
      matched: false,
      normalized_phone: normalized,
      contact: null,
      target_specialty: 'UNCLASSIFIED',
      linked_problem_group_ids: [],
    };
  }

  const activeGroups = problemGroups
    .filter(
      (g) =>
        g.status !== 'RESUELTO' &&
        (g.contact_ids.includes(matchedContact.id) ||
          g.specialties.includes(matchedContact.specialty) ||
          matchedContact.extra_specialties.some((s) => g.specialties.includes(s)))
    )
    .map((g) => g.id);

  return {
    matched: true,
    normalized_phone: normalized,
    contact: matchedContact,
    target_specialty: matchedContact.classified ? matchedContact.specialty : 'UNCLASSIFIED',
    linked_problem_group_ids: Array.from(
      new Set([...matchedContact.problem_group_ids, ...activeGroups])
    ),
  };
}

export interface CommsFilterCriteria {
  specialtyFilter: CommsSpecialty | 'ALL' | 'CLASH_ACTIVE';
  problemGroupId?: string | 'ALL';
  searchQuery: string;
}

/**
 * Filters and sorts contacts for the WhatsApp Web–style sidebar by specialty,
 * active problem groups, unclassified bucket, and text search (including clash/plan codes).
 */
export function filterCommsContacts(
  contacts: CommsContact[],
  problemGroups: ProblemGroup[],
  criteria: CommsFilterCriteria
): CommsContact[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  const groupById = new Map(problemGroups.map((g) => [g.id, g]));

  return contacts
    .filter((c) => {
      const contactGroups = c.problem_group_ids
        .map((id) => groupById.get(id))
        .filter((g): g is ProblemGroup => Boolean(g));
      const hasActiveClash = contactGroups.some((g) => g.status !== 'RESUELTO');

      if (criteria.specialtyFilter === 'UNCLASSIFIED') {
        if (c.classified && c.specialty !== 'UNCLASSIFIED') return false;
      } else if (criteria.specialtyFilter === 'CLASH_ACTIVE') {
        if (!hasActiveClash) return false;
      } else if (criteria.specialtyFilter !== 'ALL') {
        const hasSpec =
          c.specialty === criteria.specialtyFilter ||
          c.extra_specialties.includes(criteria.specialtyFilter);
        if (!hasSpec) return false;
      }

      if (criteria.problemGroupId && criteria.problemGroupId !== 'ALL') {
        if (!c.problem_group_ids.includes(criteria.problemGroupId)) return false;
      }

      if (!q) return true;

      const groupSearchHaystack = contactGroups
        .map((g) => `${g.clash_id} ${g.element_id} ${g.plan_code} ${g.title} ${g.revision_to}`)
        .join(' ')
        .toLowerCase();

      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.normalized_phone.toLowerCase().includes(q) ||
        c.specialty.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.last_message_preview.toLowerCase().includes(q) ||
        groupSearchHaystack.includes(q)
      );
    })
    .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
}
