import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  PhoneCall,
  PhoneOutgoing,
  Search,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import { filterCommsContacts } from '../engine/commsLogic';
import { commsApi } from '../services/commsApi';
import type {
  CallLog,
  CommsContact,
  CommsMessage,
  CommsRuntimeStatus,
  CommsSpecialty,
  ProblemGroup,
  WhatsappTemplate,
} from '../types/comms';
import type { AuthContext } from '../types/smartcota';
import { ClashAlertModal } from './ClashAlertModal';
import { ClickToCallModal } from './ClickToCallModal';

interface CommsHubViewProps {
  auth: AuthContext;
  initialClashGroupId?: string | null;
  initialOpenClashModal?: boolean;
  onConsumedInitialIntent?: () => void;
}

type LeftPanelTab = 'CHATS' | 'CHOQUES' | 'LLAMADAS';

const SPECIALTY_TABS: Array<{ id: CommsSpecialty | 'ALL' | 'CLASH_ACTIVE'; label: string }> = [
  { id: 'ALL', label: 'Todos' },
  { id: 'CLASH_ACTIVE', label: 'Choques' },
  { id: 'EST', label: 'EST' },
  { id: 'HVAC', label: 'HVAC' },
  { id: 'SAN', label: 'SAN' },
  { id: 'ARQ', label: 'ARQ' },
  { id: 'ELEC', label: 'ELEC' },
  { id: 'UNCLASSIFIED', label: 'Sin clasificar' },
];

const QUICK_ATTACHMENTS = [
  {
    label: 'Captura VIGA_V14 (Rev-A vs Rev-B)',
    url: '/snapshots/clash-viga-v14.svg',
  },
  {
    label: 'Captura SHAFT_S2 × VIGA_V14',
    url: '/snapshots/clash-shaft-s2.svg',
  },
  {
    label: 'Corte Z Pasillo P2 (OGUC 2.45m)',
    url: '/snapshots/clash-cielo-p2.svg',
  },
];

function getSpecialtyAvatarBg(specialty: CommsSpecialty, classified: boolean): string {
  if (!classified || specialty === 'UNCLASSIFIED') return 'bg-slate-500';
  switch (specialty) {
    case 'EST':
      return 'bg-red-600';
    case 'HVAC':
      return 'bg-amber-600';
    case 'SAN':
      return 'bg-emerald-600';
    case 'ARQ':
      return 'bg-sky-600';
    case 'ELEC':
      return 'bg-yellow-600';
    case 'PCI':
      return 'bg-rose-600';
    default:
      return 'bg-teal-700';
  }
}

function getSpecialtyTextColor(specialty: CommsSpecialty, classified: boolean): string {
  if (!classified || specialty === 'UNCLASSIFIED') return 'text-amber-700';
  switch (specialty) {
    case 'EST':
      return 'text-red-700';
    case 'HVAC':
      return 'text-amber-700';
    case 'SAN':
      return 'text-emerald-700';
    case 'ARQ':
      return 'text-sky-700';
    case 'ELEC':
      return 'text-yellow-700';
    case 'PCI':
      return 'text-rose-700';
    default:
      return 'text-teal-700';
  }
}

function getContactInitials(contact: CommsContact): string {
  if (!contact.classified) return '?';
  return contact.name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function StatusTicks({ status }: { status: CommsMessage['status'] }) {
  if (status === 'READ') {
    return <CheckCheck className="w-3.5 h-3.5 text-[#08B6CE] inline-block" aria-label="Leído" />;
  }
  if (status === 'DELIVERED') {
    return (
      <CheckCheck className="w-3.5 h-3.5 text-[#667781] inline-block" aria-label="Entregado" />
    );
  }
  if (status === 'SENT') {
    return <Check className="w-3.5 h-3.5 text-[#667781] inline-block" aria-label="Enviado" />;
  }
  if (status === 'FAILED') {
    return (
      <span className="text-[10px] font-mono font-bold text-red-600" title="Error de envío">
        ! ERROR
      </span>
    );
  }
  return <Clock className="w-3 h-3 text-[#667781] inline-block" aria-label="En cola" />;
}

/** Subtle SVG blueprint/chat doodle pattern layered behind WhatsApp timeline */
function WhatsAppWallpaperPattern() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.06] text-[#54656F]"
    >
      <defs>
        <pattern
          id="wa-blueprint-doodle"
          width="64"
          height="64"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M10 14h14v10H10zM14 18h6M42 12l8 8-8 8-8-8zM12 46c0-4 3-7 7-7s7 3 7 7-3 7-7 7-7-3-7-7zm26 4l12-12m0 12L38 38"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="52" cy="52" r="2" fill="currentColor" />
          <circle cx="30" cy="28" r="1.5" fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#wa-blueprint-doodle)" />
    </svg>
  );
}

export function CommsHubView({
  auth,
  initialClashGroupId,
  initialOpenClashModal,
  onConsumedInitialIntent,
}: CommsHubViewProps) {
  const [loading, setLoading] = useState(true);
  const [runtimeStatus, setRuntimeStatus] = useState<CommsRuntimeStatus | null>(null);
  const [contacts, setContacts] = useState<CommsContact[]>([]);
  const [problemGroups, setProblemGroups] = useState<ProblemGroup[]>([]);
  const [messages, setMessages] = useState<CommsMessage[]>([]);
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([]);
  const [callLogs, setCallLogs] = useState<CallLog[]>([]);

  // WhatsApp Dual-Panel + Mobile Slide Navigation state
  const [leftTab, setLeftTab] = useState<LeftPanelTab>('CHATS');
  const [mobileShowChat, setMobileShowChat] = useState(false);

  // Filters & active chat
  const [specialtyFilter, setSpecialtyFilter] = useState<CommsSpecialty | 'ALL' | 'CLASH_ACTIVE'>(
    'ALL'
  );
  const [groupFilterId, setGroupFilterId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [draftMediaUrl, setDraftMediaUrl] = useState<string | null>(null);
  const [draftMediaCaption, setDraftMediaCaption] = useState<string>('');
  const [showAttachPicker, setShowAttachPicker] = useState(false);
  const [sending, setSending] = useState(false);

  // Quick classify unclassified contact
  const [classifyName, setClassifyName] = useState('');
  const [classifySpec, setClassifySpec] = useState<CommsSpecialty>('EST');
  const [classifyCompany, setClassifyCompany] = useState('');

  // Quick new contact
  const [showNewContact, setShowNewContact] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('+56 9 ');
  const [newSpec, setNewSpec] = useState<CommsSpecialty>('EST');

  // Modals & Notice
  const [callModalOpen, setCallModalOpen] = useState(false);
  const [clashModalOpen, setClashModalOpen] = useState(false);
  const [clashModalGroupId, setClashModalGroupId] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  const timelineEndRef = useRef<HTMLDivElement | null>(null);

  // Load initial server state & connect real-time SSE stream
  useEffect(() => {
    let active = true;
    commsApi
      .bootstrap()
      .then((data) => {
        if (!active) return;
        setRuntimeStatus(data.status);
        setContacts(data.contacts);
        setProblemGroups(data.problem_groups);
        setMessages(data.messages);
        setTemplates(data.templates);
        setCallLogs(data.call_logs);
        if (data.contacts.length > 0) {
          setSelectedContactId((prev) => prev || data.contacts[0].id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = commsApi.subscribeStream((ev) => {
      if (ev.type === 'message:created') {
        setMessages((prev) =>
          prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]
        );
        setContacts((prev) => {
          const exists = prev.some((c) => c.id === ev.contact.id);
          return exists
            ? prev.map((c) => (c.id === ev.contact.id ? ev.contact : c))
            : [ev.contact, ...prev];
        });
      } else if (ev.type === 'message:status') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === ev.message_id || (ev.twilio_sid && m.twilio_sid === ev.twilio_sid)
              ? { ...m, status: ev.status, error_message: ev.error_message }
              : m
          )
        );
      } else if (ev.type === 'contact:upserted') {
        setContacts((prev) => {
          const exists = prev.some((c) => c.id === ev.contact.id);
          return exists
            ? prev.map((c) => (c.id === ev.contact.id ? ev.contact : c))
            : [ev.contact, ...prev];
        });
      } else if (ev.type === 'call:created') {
        setCallLogs((prev) =>
          prev.some((l) => l.id === ev.call_log.id) ? prev : [ev.call_log, ...prev]
        );
        setMessages((prev) =>
          prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]
        );
        setContacts((prev) =>
          prev.map((c) => (c.id === ev.contact.id ? ev.contact : c))
        );
      } else if (ev.type === 'group:upserted') {
        setProblemGroups((prev) => {
          const exists = prev.some((g) => g.id === ev.group.id);
          return exists
            ? prev.map((g) => (g.id === ev.group.id ? ev.group : g))
            : [ev.group, ...prev];
        });
      } else if (ev.type === 'template:changed') {
        setTemplates(ev.templates);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Honor external navigation intents (e.g. clicking "Notificar Choque" from ApprovalInboxView)
  useEffect(() => {
    if (!initialClashGroupId) return;
    setClashModalGroupId(initialClashGroupId);
    if (initialOpenClashModal) {
      setClashModalOpen(true);
    }
    onConsumedInitialIntent?.();
  }, [initialClashGroupId, initialOpenClashModal, onConsumedInitialIntent]);

  const filteredContacts = useMemo(
    () =>
      filterCommsContacts(contacts, problemGroups, {
        specialtyFilter,
        problemGroupId: groupFilterId,
        searchQuery,
      }),
    [contacts, problemGroups, specialtyFilter, groupFilterId, searchQuery]
  );

  const selectedContact = useMemo(
    () => contacts.find((c) => c.id === selectedContactId) ?? filteredContacts[0] ?? null,
    [contacts, selectedContactId, filteredContacts]
  );

  const contactMessages = useMemo(
    () =>
      selectedContact ? messages.filter((m) => m.contact_id === selectedContact.id) : [],
    [messages, selectedContact]
  );

  const contactProblemGroups = useMemo(() => {
    if (!selectedContact) return [];
    return problemGroups.filter((g) => selectedContact.problem_group_ids.includes(g.id));
  }, [problemGroups, selectedContact]);

  const unclassifiedCount = useMemo(
    () => contacts.filter((c) => !c.classified || c.specialty === 'UNCLASSIFIED').length,
    [contacts]
  );

  const totalUnreadCount = useMemo(
    () => contacts.reduce((acc, c) => acc + c.unread_count, 0),
    [contacts]
  );

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [contactMessages.length, selectedContact?.id, mobileShowChat]);

  const handleSelectContact = (contact: CommsContact) => {
    setSelectedContactId(contact.id);
    setMobileShowChat(true);
    setLeftTab('CHATS');
    setShowAttachPicker(false);
    if (!contact.classified) {
      setClassifyName(contact.name.startsWith('Número no registrado') ? '' : contact.name);
      setClassifySpec('EST');
      setClassifyCompany('');
    }
    if (contact.unread_count > 0) {
      void commsApi.markContactRead(contact.id);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContact || (!draftText.trim() && !draftMediaUrl)) return;
    setSending(true);
    try {
      await commsApi.sendMessage({
        contact_id: selectedContact.id,
        body: draftText.trim() || draftMediaCaption || 'Plano adjunto para revisión',
        problem_group_id: contactProblemGroups[0]?.id,
        media_url: draftMediaUrl || undefined,
        media_caption: draftMediaCaption || undefined,
        actor_name: auth.full_name,
      });
      setDraftText('');
      setDraftMediaUrl(null);
      setDraftMediaCaption('');
    } finally {
      setSending(false);
    }
  };

  const handleClassifyContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContact || !classifyName.trim()) return;
    const res = await commsApi.updateContact(selectedContact.id, {
      name: classifyName.trim(),
      specialty: classifySpec,
      company: classifyCompany.trim() || `Subcontratista ${classifySpec}`,
      role_label: `Especialista ${classifySpec}`,
      classified: true,
    });
    setBannerNotice(
      `Contacto ${res.contact.name} clasificado y movido a la bandeja ${res.contact.specialty}.`
    );
  };

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;
    const res = await commsApi.createContact({
      name: newName.trim(),
      phone: newPhone.trim(),
      specialty: newSpec,
    });
    setSelectedContactId(res.contact.id);
    setMobileShowChat(true);
    setShowNewContact(false);
    setNewName('');
    setNewPhone('+56 9 ');
    setBannerNotice(`Contacto ${res.contact.name} (${res.contact.specialty}) registrado.`);
  };

  const openChatForGroup = (group: ProblemGroup) => {
    const firstContact = contacts.find((c) => group.contact_ids.includes(c.id));
    if (firstContact) {
      handleSelectContact(firstContact);
    }
  };

  return (
    <div className="space-y-3 min-w-0 max-w-full">
      {bannerNotice && (
        <div
          data-testid="comms-banner-notice"
          className="px-4 py-2.5 bg-[#EEF4FF] border border-[#BFD4FF] text-[#0E162B] rounded-xl text-xs flex items-center justify-between gap-2"
        >
          <span className="font-medium">{bannerNotice}</span>
          <button
            type="button"
            onClick={() => setBannerNotice(null)}
            className="font-bold hover:underline shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* WhatsApp Dual-Panel Interface (Default on Desktop; Slides Smoothly on Mobile) */}
      <section
        data-testid="whatsapp-dual-panel"
        className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-[calc(100dvh-158px)] min-h-[520px] lg:h-[calc(100vh-128px)] shadow-sm min-w-0 max-w-full"
      >
        {/* LEFT PANEL: WhatsApp Header + CHATS / CHOQUES / LLAMADAS + Contacts */}
        <aside
          className={`lg:col-span-4 border-r border-slate-200 flex flex-col min-h-0 min-w-0 max-w-full overflow-x-hidden bg-white relative ${
            mobileShowChat ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* SMART Branded WhatsApp App Bar (#0E162B Midnight Navy) */}
          <div className="bg-[#0E162B] text-white px-4 pt-3 pb-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h1 className="text-[17px] font-semibold tracking-tight leading-tight">
                  WhatsApp
                </h1>
                <p className="text-[11px] text-[#08B6CE] truncate">
                  SMART Obra ·{' '}
                  {runtimeStatus?.twilio_configured
                    ? `Twilio LIVE (${runtimeStatus.twilio_from_masked})`
                    : 'Sandbox Twilio'}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="open-clash-alert-btn"
                  onClick={() => {
                    setClashModalGroupId(
                      contactProblemGroups[0]?.id || problemGroups[0]?.id || null
                    );
                    setClashModalOpen(true);
                  }}
                  aria-label="Notificar Choque por WhatsApp"
                  title="Notificar Choque"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#08B6CE] hover:bg-white/10 transition-colors"
                >
                  <AlertTriangle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewContact((v) => !v)}
                  aria-label="Registrar nuevo contacto"
                  title="Nuevo contacto"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Native 3-Tab Strip (CHATS | CHOQUES | LLAMADAS) */}
          <div className="bg-[#0E162B] text-slate-300 grid grid-cols-3 text-xs font-semibold tracking-wide shrink-0 shadow-xs border-b border-[#1E2C4D]">
            <button
              type="button"
              data-testid="wa-tab-chats"
              onClick={() => setLeftTab('CHATS')}
              className={`py-2.5 flex items-center justify-center gap-1.5 border-b-[3px] transition-colors ${
                leftTab === 'CHATS'
                  ? 'border-[#08B6CE] text-white'
                  : 'border-transparent hover:text-white'
              }`}
            >
              <span>CHATS</span>
              {totalUnreadCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#1B5EF2] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {totalUnreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="wa-tab-choques"
              onClick={() => setLeftTab('CHOQUES')}
              className={`py-2.5 flex items-center justify-center gap-1.5 border-b-[3px] transition-colors ${
                leftTab === 'CHOQUES'
                  ? 'border-[#08B6CE] text-white'
                  : 'border-transparent hover:text-white'
              }`}
            >
              <span>CHOQUES</span>
              <span className="text-[10.5px] opacity-85 tabular-nums">
                ({problemGroups.length})
              </span>
            </button>

            <button
              type="button"
              data-testid="wa-tab-llamadas"
              onClick={() => setLeftTab('LLAMADAS')}
              className={`py-2.5 flex items-center justify-center gap-1.5 border-b-[3px] transition-colors ${
                leftTab === 'LLAMADAS'
                  ? 'border-[#08B6CE] text-white'
                  : 'border-transparent hover:text-white'
              }`}
            >
              <span>LLAMADAS</span>
              {callLogs.length > 0 && (
                <span className="text-[10.5px] opacity-85 tabular-nums">({callLogs.length})</span>
              )}
            </button>
          </div>

          {/* Quick Add Contact Inline Drawer */}
          {showNewContact && (
            <form
              onSubmit={handleCreateContact}
              className="p-3 bg-[#F0F2F5] border-b border-slate-200 space-y-2 text-xs shrink-0"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#111B21]">Nuevo contacto especialista</span>
                <button
                  type="button"
                  onClick={() => setShowNewContact(false)}
                  className="text-slate-500 hover:text-slate-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nombre completo"
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="tel"
                  required
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+56 9 ..."
                  className="w-full px-3 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                />
                <select
                  value={newSpec}
                  onChange={(e) => setNewSpec(e.target.value as CommsSpecialty)}
                  className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                >
                  {['EST', 'HVAC', 'SAN', 'ARQ', 'ELEC', 'PCI'].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewContact(false)}
                  className="px-3 py-1.5 text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 font-semibold bg-[#1B5EF2] hover:bg-[#154BD1] text-white rounded-full"
                >
                  Guardar
                </button>
              </div>
            </form>
          )}

          {/* TAB 1: CHATS LIST */}
          {leftTab === 'CHATS' && (
            <>
              <div className="px-3 pt-2.5 pb-2 bg-white border-b border-slate-100 space-y-2 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#54656F] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    data-testid="comms-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar o iniciar un chat..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-[#F2F5FA] rounded-full text-[#0E162B] placeholder:text-[#667781] focus:outline-none focus:ring-2 focus:ring-[#1B5EF2]/35"
                  />
                </div>

                {/* Interactive specialty filter buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {SPECIALTY_TABS.map((t) => {
                    const active = specialtyFilter === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        data-testid={`comms-filter-${t.id}`}
                        onClick={() => setSpecialtyFilter(t.id)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-full transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#EEF4FF] text-[#1B5EF2] font-semibold'
                            : 'bg-[#F2F5FA] text-[#54656F] hover:bg-[#E7EEF9]'
                        }`}
                      >
                        {t.label}
                        {t.id === 'UNCLASSIFIED' && unclassifiedCount > 0 && (
                          <span className="ml-1 font-mono font-bold text-amber-700">
                            ({unclassifiedCount})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <select
                  aria-label="Filtrar por Grupo de Problema"
                  value={groupFilterId}
                  onChange={(e) => setGroupFilterId(e.target.value)}
                  className="w-full max-w-full min-w-0 truncate px-3 py-1.5 text-[11.5px] bg-[#F2F5FA] text-[#0E162B] rounded-lg border-0 font-medium focus:outline-none focus:ring-2 focus:ring-[#1B5EF2]/35"
                >
                  <option value="ALL">
                    Todos los Grupos de Problema ({problemGroups.length})
                  </option>
                  {problemGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.clash_id} · {g.element_id} ({g.specialties.join('/')})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1 overflow-y-auto bg-white pb-16">
                {loading ? (
                  <div className="p-6 text-center text-xs text-[#667781]">
                    Sincronizando chats de WhatsApp...
                  </div>
                ) : filteredContacts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#667781]">
                    No hay conversaciones para este filtro.
                  </div>
                ) : (
                  filteredContacts.map((c) => {
                    const active = selectedContact?.id === c.id;
                    const linkedOpenClashes = problemGroups.filter(
                      (g) => c.problem_group_ids.includes(g.id) && g.status !== 'RESUELTO'
                    );

                    return (
                      <button
                        key={c.id}
                        type="button"
                        data-testid={`comms-contact-${c.id}`}
                        onClick={() => handleSelectContact(c)}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center gap-3 transition-colors ${
                          active ? 'bg-[#F0F2F5]' : 'hover:bg-[#F5F6F6] active:bg-[#E9EDEF]'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <div
                            className={`w-12 h-12 rounded-full flex items-center justify-center font-mono text-xs font-bold text-white ${getSpecialtyAvatarBg(
                              c.specialty,
                              c.classified
                            )}`}
                          >
                            {getContactInitials(c)}
                          </div>
                          {linkedOpenClashes.length > 0 && (
                            <span
                              title={`${linkedOpenClashes.length} choque(s) abierto(s)`}
                              className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-500 border-2 border-white flex items-center justify-center text-[9px] font-bold text-white"
                            >
                              !
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 border-b border-slate-100 pb-2.5 pt-0.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[14px] font-semibold text-[#111B21] truncate">
                              {c.name}
                            </span>
                            <span
                              className={`text-[11px] shrink-0 tabular-nums ${
                                c.unread_count > 0
                                  ? 'text-[#1B5EF2] font-semibold'
                                  : 'text-[#667781]'
                              }`}
                            >
                              {c.last_message_at.slice(11)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px] text-[#667781] truncate">
                            <span
                              className={`font-mono font-bold ${getSpecialtyTextColor(
                                c.specialty,
                                c.classified
                              )}`}
                            >
                              {c.classified ? c.specialty : 'Sin clasificar'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[10.5px] truncate">{c.phone}</span>
                            {linkedOpenClashes.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 font-semibold shrink-0">
                                  {linkedOpenClashes.length}{' '}
                                  {linkedOpenClashes.length === 1 ? 'choque' : 'choques'}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p className="text-[12.5px] text-[#667781] truncate">
                              {c.last_message_preview}
                            </p>
                            {c.unread_count > 0 && (
                              <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#1B5EF2] text-white text-[10.5px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                                {c.unread_count}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Floating Action Button (Broadcast Clash Alert) */}
              <button
                type="button"
                onClick={() => {
                  setClashModalGroupId(
                    contactProblemGroups[0]?.id || problemGroups[0]?.id || null
                  );
                  setClashModalOpen(true);
                }}
                aria-label="Nueva alerta de choque por WhatsApp"
                title="Notificar Choque a Grupo de Problema"
                className="absolute bottom-4 right-4 w-13 h-13 rounded-2xl bg-[#1B5EF2] hover:bg-[#154BD1] text-white shadow-lg flex items-center justify-center transition-transform active:scale-95"
              >
                <AlertTriangle className="w-5 h-5" />
              </button>
            </>
          )}

          {/* TAB 2: CHOQUES / GRUPOS DE PROBLEMA */}
          {leftTab === 'CHOQUES' && (
            <div className="flex-1 overflow-y-auto bg-[#F0F2F5] p-3 space-y-2.5">
              {problemGroups.map((g) => (
                <div
                  key={g.id}
                  className="bg-white rounded-xl overflow-hidden shadow-xs border border-slate-200/70"
                >
                  <img
                    src={g.snapshot_url}
                    alt={g.snapshot_label}
                    className="w-full h-28 object-cover bg-slate-950"
                  />
                  <div className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="font-bold text-amber-800">
                        {g.clash_id} · {g.revision_from} → {g.revision_to}
                      </span>
                      <span className="text-[#667781]">{g.specialties.join(' / ')}</span>
                    </div>
                    <h3 className="text-xs font-bold text-[#111B21] leading-snug">{g.title}</h3>
                    <p className="text-[11px] text-[#667781]">{g.bep_clause}</p>
                    <div className="flex items-center gap-2 pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setClashModalGroupId(g.id);
                          setClashModalOpen(true);
                        }}
                        className="flex-1 py-2 px-3 rounded-full bg-[#1B5EF2] hover:bg-[#154BD1] text-white text-[11.5px] font-semibold flex items-center justify-center gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Notificar Grupo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openChatForGroup(g)}
                        className="py-2 px-3 rounded-full bg-[#F2F5FA] hover:bg-[#E7EEF9] text-[#0E162B] text-[11.5px] font-semibold flex items-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#1B5EF2]" />
                        <span>Chat</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: LLAMADAS CLICK-TO-CALL */}
          {leftTab === 'LLAMADAS' && (
            <div className="flex-1 overflow-y-auto bg-white divide-y divide-slate-100">
              {callLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#667781]">
                  Aún no se registran llamadas puente Click-to-Call.
                </div>
              ) : (
                callLogs.map((call) => {
                  const relatedContact = contacts.find((c) => c.id === call.contact_id) ?? null;
                  return (
                    <div
                      key={call.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F5F8FC]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-[#E6F9FC] text-[#08B6CE] flex items-center justify-center shrink-0">
                          <PhoneOutgoing className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#0E162B] truncate">
                            {call.callee_label}
                          </div>
                          <div className="text-[11px] text-[#667781] font-mono truncate">
                            {call.phone_from} → {call.phone_to}
                          </div>
                          <div className="text-[10.5px] text-[#667781] tabular-nums">
                            {call.timestamp} · {call.status}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (relatedContact) setSelectedContactId(relatedContact.id);
                          setCallModalOpen(true);
                        }}
                        aria-label={`Volver a llamar a ${call.callee_label}`}
                        className="w-9 h-9 rounded-full text-[#1B5EF2] hover:bg-[#EEF4FF] flex items-center justify-center shrink-0"
                      >
                        <PhoneCall className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </aside>

        {/* RIGHT PANEL: SMART Branded WhatsApp Active Conversation */}
        <div
          className={`lg:col-span-8 flex flex-col min-h-0 min-w-0 max-w-full overflow-x-hidden bg-[#EEF3FA] relative ${
            mobileShowChat ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedContact ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-[#54656F] space-y-2">
              <MessageSquare className="w-8 h-8 text-[#1B5EF2]/50" />
              <p>
                Selecciona un especialista en la bandeja para coordinar por WhatsApp o Click-to-Call.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Top Bar (#0E162B Midnight Navy) */}
              <div className="bg-[#0E162B] text-white px-3 py-2.5 flex items-center justify-between gap-2 shrink-0 shadow-xs z-10 border-b border-[#1E2C4D]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    data-testid="wa-back-to-chats"
                    onClick={() => setMobileShowChat(false)}
                    aria-label="Volver a lista de chats"
                    className="inline-flex lg:hidden w-9 h-9 rounded-full items-center justify-center hover:bg-white/10 shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  <div className="relative shrink-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-mono text-xs font-bold text-white ${getSpecialtyAvatarBg(
                        selectedContact.specialty,
                        selectedContact.classified
                      )}`}
                    >
                      {getContactInitials(selectedContact)}
                    </div>
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#08B6CE] border-2 border-[#0E162B]" />
                  </div>

                  <div className="min-w-0">
                    <h2 className="text-[14.5px] font-semibold leading-tight truncate">
                      {selectedContact.name}
                    </h2>
                    <div className="text-[11.5px] text-cyan-200/90 truncate">
                      {selectedContact.classified ? selectedContact.specialty : 'Sin clasificar'} ·{' '}
                      {selectedContact.normalized_phone} · {selectedContact.company}
                      {contactProblemGroups.length > 0
                        ? ` · ${contactProblemGroups.map((g) => g.clash_id).join(', ')}`
                        : ''}
                    </div>
                  </div>
                </div>

                {/* Click-to-Call + Notify Clash Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="chat-click-to-call-btn"
                    onClick={() => setCallModalOpen(true)}
                    title="Llamada puente Click-to-Call"
                    aria-label="Iniciar llamada puente Click-to-Call"
                    className="inline-flex items-center gap-1.5 px-3 h-9 rounded-full bg-[#08B6CE] hover:bg-[#069FB5] text-[#0E162B] text-xs font-bold transition-colors"
                  >
                    <PhoneCall className="w-4 h-4" />
                    <span className="hidden sm:inline">Click-to-Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClashModalGroupId(
                        contactProblemGroups[0]?.id || problemGroups[0]?.id || null
                      );
                      setClashModalOpen(true);
                    }}
                    title="Enviar alerta de choque"
                    aria-label="Enviar alerta de choque"
                    className="inline-flex items-center gap-1.5 px-3 h-9 rounded-full bg-[#1B5EF2] hover:bg-[#154BD1] text-white text-xs font-bold transition-colors"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Notificar Choque</span>
                  </button>
                </div>
              </div>

              {/* Unclassified Quick Registration Banner */}
              {!selectedContact.classified && (
                <form
                  onSubmit={handleClassifyContact}
                  data-testid="classify-contact-bar"
                  className="px-3.5 py-2.5 bg-[#FFF8DB] border-b border-amber-200 flex flex-wrap items-center gap-2 text-xs shrink-0 z-10"
                >
                  <span className="font-semibold text-amber-950">
                    Número no registrado:
                  </span>
                  <input
                    type="text"
                    required
                    value={classifyName}
                    onChange={(e) => setClassifyName(e.target.value)}
                    placeholder="Nombre y apellido"
                    className="px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs"
                  />
                  <select
                    value={classifySpec}
                    onChange={(e) => setClassifySpec(e.target.value as CommsSpecialty)}
                    className="px-2 py-1.5 bg-white border border-amber-300 rounded-lg font-mono text-xs"
                  >
                    {['EST', 'HVAC', 'SAN', 'ARQ', 'ELEC', 'PCI'].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={classifyCompany}
                    onChange={(e) => setClassifyCompany(e.target.value)}
                    placeholder="Empresa / Subcontrato"
                    className="px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs"
                  />
                  <button
                    type="submit"
                    data-testid="classify-submit-btn"
                    className="px-3 py-1.5 font-semibold bg-[#1B5EF2] hover:bg-[#154BD1] text-white rounded-lg"
                  >
                    Guardar contacto
                  </button>
                </form>
              )}

              {/* WhatsApp Timeline over Cool Blueprint Doodle Wallpaper */}
              <div className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 space-y-2.5 relative">
                <WhatsAppWallpaperPattern />

                <div className="flex justify-center relative z-10">
                  <span className="px-3 py-1 rounded-lg bg-white/95 text-[#0E162B]/75 text-[10.5px] font-semibold tracking-wide shadow-[0_1px_0.5px_rgba(14,22,43,0.12)]">
                    HOY · COORDINACIÓN OBRA
                  </span>
                </div>

                {contactMessages.length === 0 ? (
                  <div className="relative z-10 text-center text-xs text-[#54656F] bg-white/90 rounded-xl p-4 max-w-xs mx-auto shadow-xs">
                    Sin mensajes aún. Escribe un mensaje abajo o despacha una alerta de choque.
                  </div>
                ) : (
                  contactMessages.map((msg) => {
                    if (msg.kind === 'CALL_EVENT') {
                      return (
                        <div key={msg.id} className="flex justify-center relative z-10">
                          <button
                            type="button"
                            onClick={() => setCallModalOpen(true)}
                            className="max-w-lg px-3.5 py-2.5 rounded-xl bg-white/95 hover:bg-white text-[#0E162B] text-xs flex items-center gap-3 shadow-[0_1px_1px_rgba(14,22,43,0.12)] text-left"
                          >
                            <span className="w-8 h-8 rounded-full bg-[#E6F9FC] text-[#08B6CE] flex items-center justify-center shrink-0">
                              <PhoneCall className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-xs leading-snug">
                                Llamada puente Click-to-Call
                              </div>
                              <div className="text-[11.5px] text-[#54656F] leading-snug">
                                {msg.body}
                              </div>
                            </div>
                            <span className="font-mono text-[10px] text-[#667781] shrink-0 self-end tabular-nums">
                              {msg.timestamp.slice(11)}
                            </span>
                          </button>
                        </div>
                      );
                    }

                    const isOut = msg.direction === 'OUTBOUND';
                    return (
                      <div
                        key={msg.id}
                        className={`flex relative z-10 ${isOut ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[86%] sm:max-w-[68%] px-3.5 py-2 shadow-[0_1px_0.5px_rgba(14,22,43,0.12)] space-y-1.5 ${
                            isOut
                              ? 'bg-[#DDEAFF] text-[#0E162B] rounded-2xl rounded-tr-xs'
                              : 'bg-white text-[#0E162B] rounded-2xl rounded-tl-xs'
                          }`}
                        >
                          {!isOut && (
                            <div
                              className={`text-[11px] font-bold leading-none ${getSpecialtyTextColor(
                                selectedContact.specialty,
                                selectedContact.classified
                              )}`}
                            >
                              {selectedContact.name}
                            </div>
                          )}

                          {msg.kind === 'CLASH_ALERT' && (
                            <div className="flex items-center justify-between gap-2 text-[10px] font-mono border-b border-black/10 pb-1">
                              <span className="font-bold text-[#1B5EF2]">ALERTA DE CHOQUE</span>
                              {msg.twilio_sid && (
                                <span className="text-[#667781]">
                                  {msg.twilio_sid.slice(0, 12)}
                                </span>
                              )}
                            </div>
                          )}

                          {msg.media_url && (
                            <div className="rounded-lg overflow-hidden bg-[#0E162B]">
                              {msg.media_type === 'PDF' ? (
                                <a
                                  href={msg.media_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-2 p-2.5 bg-slate-100 text-xs font-semibold text-[#1B5EF2] hover:underline"
                                >
                                  <FileText className="w-4 h-4 shrink-0" />
                                  <span>{msg.media_caption || 'Documento PDF adjunto'}</span>
                                </a>
                              ) : (
                                <img
                                  src={msg.media_url}
                                  alt={msg.media_caption || 'Captura de plano / choque'}
                                  className="w-full max-h-56 object-contain"
                                />
                              )}
                              {msg.media_caption && msg.media_type !== 'PDF' && (
                                <div className="px-2.5 py-1 bg-[#0E162B] text-[10.5px] font-mono text-slate-200">
                                  {msg.media_caption}
                                </div>
                              )}
                            </div>
                          )}

                          <p className="text-[13px] leading-[1.4] whitespace-pre-wrap break-words">
                            {msg.body}
                          </p>

                          <div className="flex items-center justify-end gap-1 text-[10px] text-[#54656F] tabular-nums -mt-0.5">
                            {msg.actor_name && isOut && (
                              <span className="truncate max-w-[120px]">{msg.actor_name} ·</span>
                            )}
                            <span>{msg.timestamp.slice(11)}</span>
                            {isOut && <StatusTicks status={msg.status} />}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={timelineEndRef} />
              </div>

              {/* Floating Composer Bar */}
              <div className="bg-[#EEF3FA] px-3 pb-3 pt-1.5 space-y-2 shrink-0 relative z-10">
                {showAttachPicker && (
                  <div className="p-2.5 bg-white rounded-2xl shadow-lg border border-slate-200/80 space-y-2 text-xs max-w-md">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0E162B]">Adjuntar Captura de Choque</span>
                      <button
                        type="button"
                        onClick={() => setShowAttachPicker(false)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="space-y-1">
                      {QUICK_ATTACHMENTS.map((att) => (
                        <button
                          key={att.url}
                          type="button"
                          onClick={() => {
                            setDraftMediaUrl(att.url);
                            setDraftMediaCaption(att.label);
                            setShowAttachPicker(false);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 bg-[#F2F5FA] hover:bg-[#EEF4FF] rounded-xl text-[11.5px] font-medium text-[#0E162B] text-left"
                        >
                          <ImageIcon className="w-4 h-4 text-[#1B5EF2] shrink-0" />
                          <span className="truncate">{att.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {draftMediaUrl && (
                  <div className="px-3 py-1.5 bg-white rounded-xl shadow-xs flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#1B5EF2] truncate">
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{draftMediaCaption || draftMediaUrl}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftMediaUrl(null);
                        setDraftMediaCaption('');
                      }}
                      className="text-slate-500 hover:text-slate-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                  <div className="flex-1 bg-white rounded-full shadow-sm px-3 py-1 flex items-center gap-1.5 min-h-[44px]">
                    <button
                      type="button"
                      onClick={() => setShowAttachPicker((v) => !v)}
                      title="Adjuntar captura de plano o choque"
                      aria-label="Adjuntar plano o captura"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#54656F] hover:bg-[#F2F5FA] shrink-0"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>

                    <input
                      type="text"
                      data-testid="chat-composer-input"
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder={`Escribe un mensaje a ${selectedContact.name}...`}
                      className="flex-1 min-w-0 px-1.5 py-1.5 text-[13px] text-[#0E162B] placeholder:text-[#667781] bg-transparent focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    data-testid="chat-send-btn"
                    disabled={sending || (!draftText.trim() && !draftMediaUrl)}
                    aria-label="Enviar mensaje WhatsApp"
                    className="w-11 h-11 rounded-full bg-[#1B5EF2] hover:bg-[#154BD1] disabled:opacity-45 text-white shadow-md flex items-center justify-center shrink-0 transition-transform active:scale-95"
                  >
                    <Send className="w-4 h-4 ml-0.5" />
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Modals */}
      <ClickToCallModal
        open={callModalOpen}
        onClose={() => setCallModalOpen(false)}
        defaultCallerPhone={runtimeStatus?.default_caller_phone || '+56991002026'}
        coordinatorName={auth.full_name}
        targetContact={selectedContact}
        contacts={contacts}
        activeGroup={contactProblemGroups[0] ?? null}
        clickToCallConfigured={Boolean(runtimeStatus?.click_to_call_configured)}
        onCallLogged={(summary) => setBannerNotice(summary)}
      />

      <ClashAlertModal
        open={clashModalOpen}
        onClose={() => setClashModalOpen(false)}
        problemGroups={problemGroups}
        initialGroupId={clashModalGroupId}
        contacts={contacts}
        templates={templates}
        actorName={auth.full_name}
        onDispatched={(summary, firstContactId) => {
          setBannerNotice(summary);
          if (firstContactId) {
            setSelectedContactId(firstContactId);
            setMobileShowChat(true);
            setLeftTab('CHATS');
          }
        }}
      />
    </div>
  );
}
