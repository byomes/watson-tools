'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSmsTheme } from '@/lib/useSmsTheme'
import { useSmsPush } from '@/lib/useSmsPush'
import GifPicker from './GifPicker'
import { ContactEditor, ContactsPanel, type SmsContact } from './ContactsPanel'
import { ThreadFilters, ThreadRow } from './ThreadList'
import { selectThreads, type ThreadFilter } from './threadListLogic'
import { ThreadMessages } from './ThreadMessages'
import { SchedulePresets, SegmentCounter, TemplatePicker } from './ComposerExtras'

type Thread = {
  id: number
  phone: string
  contact_name: string | null
  member_id: number | null
  last_message_preview: string | null
  last_message_at: string | null
  unread: number
  state: 'open' | 'archived'
  muted: boolean
  snoozed_until: string | null
  draft_text: string | null
  highlight_note: string | null
  is_group: boolean
  participants: { phone: string; contact_name: string | null }[]
  group_name: string | null
}
type Message = {
  id: number
  direction: 'in' | 'out'
  body: string
  created_at: string
  media_url: string | null
  media_type: string | null
  status: 'sending' | 'stalled' | 'sent' | 'delivered' | 'failed' | null
  sender_phone: string | null
  sender_name: string | null
}
type ScheduledMessage = { id: number; body: string; send_at: string; status: 'pending' | 'failed'; error: string | null }
type Template = { id: string; label: string; body: string; updated_at: string }
type SearchHit = { message_id: number; thread_id: number; body: string; created_at: string; contact_name: string | null; phone: string }
type Contact = SmsContact
type Member = { id: number; name: string; phone: string | null }
type AttentionMember = {
  id: number
  name: string
  phone: string | null
  bucket: 'at_risk' | 'critical' | 'disconnected'
  weeks_absent: number
  thread_id: number | null
  dismissed?: boolean
}
type Context = {
  matched: boolean
  name?: string
  campus_preference?: string | null
  first_visit_date?: string | null
  deacon?: string | null
  last_attended_summary?: string
  weeks_attended_last_8?: number
  household?: { name: string; household_role: string | null }[]
  birthdate?: string | null
  anniversary?: string | null
  active_status?: string | null
  serving_teams?: { team_name: string; position: string | null }[]
  started_serving_date?: string | null
  connect_card?: {
    date: string
    source: string
    campus: string | null
    questions_comments: string | null
    next_steps: string | null
    prayer_request: string | null
    prayer_leadership_only: boolean
    newer_than_last_attended: boolean | null
  } | null
}

type View ='list' | 'thread' | 'templates' | 'settings' | 'broadcast' | 'broadcastHistory' | 'scheduledList' | 'contacts'

type GroupFilter = { deacons?: string[]; teams?: string[]; roles?: string[]; campuses?: string[]; events?: number[]; events_not?: number[]; gender?: 'male' | 'female'; attendance?: { mode: 'attended' | 'not_attended'; weeks: number } }
type SmsGroup = { id: number; name: string; filter: GroupFilter; active_only: boolean; manual_only: boolean; recipient_count: number }
type EventOption = { id: number; name: string; date: string; rsvp_tracking?: boolean; archived?: boolean }
type GroupOptions = { deacons: string[]; teams: string[]; roles: string[]; campuses: string[]; events: EventOption[] }
type BroadcastRecipient = { member_id: number | null; phone: string; contact_name: string | null }
type Broadcast = {
  id: number
  group_id: number | null
  group_name: string | null
  body: string
  send_at: string
  status: 'scheduled' | 'sending' | 'sent' | 'failed' | 'canceled'
  recipient_count: number
  sent_count: number
  failed_count: number
  spread_hours: number | null
  error: string | null
  created_at: string
}

const CONTEXT_FIELDS = [
  { key: 'last_attended', label: 'Last attended' },
  { key: 'household', label: 'Household' },
  { key: 'deacon', label: 'Deacon' },
  { key: 'campus', label: 'Campus preference' },
  { key: 'first_visit', label: 'First visit date' },
  { key: 'birthdate_anniversary', label: 'Birthdate / Anniversary' },
  { key: 'serving', label: 'Serving status' },
  { key: 'active_status', label: 'Active/inactive status' },
  { key: 'connect_card', label: 'Latest connect card' },
] as const
type ContextFieldKey = (typeof CONTEXT_FIELDS)[number]['key']

function loadContextSettings(): Record<ContextFieldKey, boolean> {
  const all = Object.fromEntries(CONTEXT_FIELDS.map((f) => [f.key, true])) as Record<ContextFieldKey, boolean>
  try {
    const raw = localStorage.getItem('sms_context_fields')
    if (!raw) return all
    return { ...all, ...JSON.parse(raw) }
  } catch {
    return all
  }
}

const LIGHT_COLORS = {
  moss: '#3C5C89',
  mossStrong: '#2A4666',
  clay: '#AD5F1B',
  claySoft: '#F3E2CE',
  tagblue: '#3C5C89',
  tagblueSoft: '#DCE5F1',
  neutral: '#8E8E93',
  neutralSoft: '#F2F2F7',
  line: '#C6C6C8',
  surface: '#FFFFFF',
  surfaceAlt: '#F2F2F7',
  bg: '#FFFFFF',
  ink: '#000000',
  inkSoft: '#8E8E93',
  red: '#FF3B30',
}

const DARK_COLORS = {
  moss: '#7FA1D4',
  mossStrong: '#9DBBE3',
  clay: '#DE8F41',
  claySoft: '#31240F',
  tagblue: '#7FA1D4',
  tagblueSoft: '#1B2739',
  neutral: '#8E8E93',
  neutralSoft: '#1C1C1E',
  line: '#38383A',
  surface: '#000000',
  surfaceAlt: '#1C1C1E',
  bg: '#000000',
  ink: '#FFFFFF',
  inkSoft: '#98989F',
  red: '#FF453A',
}

type Palette = typeof LIGHT_COLORS

// Accent themes: only the primary accent (moss/mossStrong, used for the
// send button, active states, links) changes -- surfaces/ink/etc. stay
// the same clean neutral scale in every theme, light and dark mode both
// still apply independently on top. "Ocean" matches the app icon and is
// the default.
const ACCENT_THEMES = [
  { key: 'ocean', label: 'Ocean', swatch: '#3C5C89', light: { moss: '#3C5C89', mossStrong: '#2A4666' }, dark: { moss: '#7FA1D4', mossStrong: '#9DBBE3' } },
  { key: 'violet', label: 'Violet', swatch: '#6B46A3', light: { moss: '#6B46A3', mossStrong: '#4F3379' }, dark: { moss: '#B794E6', mossStrong: '#CBAEF0' } },
  { key: 'teal', label: 'Teal', swatch: '#0F766E', light: { moss: '#0F766E', mossStrong: '#0B5A54' }, dark: { moss: '#4FD1C5', mossStrong: '#7EE8DC' } },
  { key: 'forest', label: 'Forest', swatch: '#2F6B4F', light: { moss: '#2F6B4F', mossStrong: '#204A37' }, dark: { moss: '#6FBE94', mossStrong: '#8ED1AC' } },
  { key: 'rose', label: 'Rose', swatch: '#A3405C', light: { moss: '#A3405C', mossStrong: '#7C2F46' }, dark: { moss: '#E38CA6', mossStrong: '#EDA8BD' } },
  { key: 'slate', label: 'Slate', swatch: '#475569', light: { moss: '#475569', mossStrong: '#334155' }, dark: { moss: '#94A3B8', mossStrong: '#B0BECC' } },
] as const
type AccentKey = (typeof ACCENT_THEMES)[number]['key'] | 'custom'
const DEFAULT_CUSTOM_HEX = '#3C5C89'

// Splits a message body on bare URLs and renders each as a clickable link,
// underlined in the bubble's own text color (currentColor) so it reads
// correctly against both the outbound (moss/white) and inbound
// (surfaceAlt/ink) bubble backgrounds without a separate per-theme link
// color. Plain-text segments pass through unchanged.
const _URL_RE = /(https?:\/\/[^\s<>"')\]]+)/gi
// iPhone tapbacks reach us as plain text ("Loved “original text”"). Show just
// the emoji instead of repeating the quoted message. Covers the six classic
// tapbacks, their "Removed a ..." forms, iOS 18 emoji reactions
// ("Reacted 😊 to ..."), and reactions to an image/video/etc. instead of text.
const TAPBACK_EMOJI: Record<string, string> = {
  Loved: '❤️',
  Liked: '👍',
  Disliked: '👎',
  'Laughed at': '😂',
  Emphasized: '‼️',
  Questioned: '❓',
}
const REMOVED_TAPBACK_EMOJI: Record<string, string> = {
  'a heart': '❤️',
  'a like': '👍',
  'a dislike': '👎',
  'a laugh': '😂',
  'an exclamation': '‼️',
  'a question mark': '❓',
}
const REACTION_TARGET = '(?:[“"][\\s\\S]*[”"]|an? (?:image|photo|video|movie|attachment|sticker|link|audio message|voice message|location|contact))'
const TAPBACK_RE = new RegExp(`^(Loved|Liked|Disliked|Laughed at|Emphasized|Questioned) ${REACTION_TARGET}$`)
const REMOVED_RE = new RegExp(`^Removed (an? [a-z ]+|an? \\S+) from ${REACTION_TARGET}$`)
const EMOJI_REACTION_RE = new RegExp(`^Reacted (\\S+) to ${REACTION_TARGET}$`)
function reactionEmoji(body: string): string | null {
  let m = body.match(TAPBACK_RE)
  if (m) return TAPBACK_EMOJI[m[1]]
  m = body.match(EMOJI_REACTION_RE)
  if (m) return m[1]
  m = body.match(REMOVED_RE)
  if (m) return `✖ ${REMOVED_TAPBACK_EMOJI[m[1]] || m[1]}`
  return null
}

// Stored previews are truncated, so the closing quote may be missing; match on
// the leading verb + opening quote instead of the whole message.
function previewText(preview: string | null): string | null {
  if (!preview) return preview
  const full = reactionEmoji(preview)
  if (full) return full
  const m = preview.match(/^(Loved|Liked|Disliked|Laughed at|Emphasized|Questioned) [“"]/)
  if (m) return TAPBACK_EMOJI[m[1]]
  const e = preview.match(/^Reacted (\S+) to [“"]/)
  return e ? e[1] : preview
}

function linkifyBody(body: string) {
  // split() with a capturing-group regex alternates [text, match, text,
  // match, ...] -- odd indices are always the matched URLs. Re-testing
  // each part against _URL_RE instead would be wrong: a global regex's
  // .test() is stateful (tracks lastIndex across calls), so repeated calls
  // here would silently skip or duplicate matches.
  const parts = body.split(_URL_RE)
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      // eslint-disable-next-line react/no-array-index-key
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>
        {part}
      </a>
    ) : (
      // eslint-disable-next-line react/no-array-index-key
      <span key={i}>{part}</span>
    )
  )
}

function loadAccentTheme(): AccentKey {
  try {
    const stored = localStorage.getItem('sms_accent_theme')
    if (stored === 'custom' || ACCENT_THEMES.some((t) => t.key === stored)) return stored as AccentKey
  } catch {
    // localStorage unavailable -- default accent
  }
  return 'ocean'
}

function loadCustomAccentHex(): string {
  try {
    const stored = localStorage.getItem('sms_accent_custom_hex')
    if (stored && /^#[0-9a-fA-F]{6}$/.test(stored)) return stored
  } catch {
    // localStorage unavailable -- default hex
  }
  return DEFAULT_CUSTOM_HEX
}

// Minimal hex<->HSL round trip -- no need for a full color library just to
// darken/lighten a single picked hue for the light/dark mossStrong pairs.
function hexToHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  let h = 0
  const l = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (d !== 0) {
    switch (max) {
      case r: h = ((g - b) / d) % 6; break
      case g: h = (b - r) / d + 2; break
      default: h = (r - g) / d + 4
    }
    h *= 60
    if (h < 0) h += 360
  }
  return [h, s, l]
}
function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let [r, g, b] = [0, 0, 0]
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}
function withLightness(hex: string, lightness: number): string {
  const [h, s] = hexToHsl(hex)
  return hslToHex(h, Math.max(s, 0.35), lightness)
}

function applyAccent(base: Palette, mode: 'light' | 'dark', accent: AccentKey, customHex: string): Palette {
  if (accent === 'custom') {
    const [, , l] = hexToHsl(customHex)
    const override = mode === 'dark'
      ? { moss: withLightness(customHex, Math.max(l, 0.68)), mossStrong: withLightness(customHex, Math.max(l, 0.68) + 0.1) }
      : { moss: customHex, mossStrong: withLightness(customHex, Math.max(l - 0.14, 0.15)) }
    return { ...base, moss: override.moss, mossStrong: override.mossStrong }
  }
  const found = ACCENT_THEMES.find((t) => t.key === accent) ?? ACCENT_THEMES[0]
  const override = mode === 'dark' ? found.dark : found.light
  return { ...base, moss: override.moss, mossStrong: override.mossStrong }
}

function fraunces(extra = '') {
  return `font-[family-name:var(--font-public-sans)] font-semibold ${extra}`
}
function mono(extra = '') {
  return `font-[family-name:var(--font-public-sans)] tabular-nums ${extra}`
}

// True on phones/tablets (primary pointer is a finger). There Enter should
// insert a newline; the Send button sends. Desktop keeps Enter = send.
function isTouchDevice() {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
}

// Auto-grows a textarea to fit its content (up to maxPx) instead of clipping
// to a fixed row count -- resetting height to 'auto' first is required so
// scrollHeight reports the content's real height rather than the previous
// expanded height (it would otherwise only ever grow, never shrink back
// down after deleting text).
function useAutoGrowTextarea(value: string, maxPx = 160) {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`
  }, [value, maxPx])
  return ref
}

function fmtTime(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return iso
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

// Arrival time shown on swipe, e.g. "3:42 PM".
function fmtClock(iso: string): string {
  const d = new Date(iso.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}
// Centered day header in a thread, e.g. "Sat, Dec 6".
function fmtDayLabel(iso: string): string {
  const d = new Date(iso.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

// Rough client-side estimate only (mirrors jobs/sms/broadcast_pacing.py's
// default 8-45s per-recipient gap, ~26.5s average) -- the real spread is
// randomized server-side at confirm time, this is just so Bill isn't
// guessing whether "142 recipients" means 2 minutes or 2 hours before he
// schedules it. Not shown as exact since the true value depends on the
// live env-tunable gap, which this doesn't fetch.
function estimateSpreadLabel(recipientCount: number, spreadHours: number | null): string {
  if (recipientCount <= 1) return ''
  const totalSeconds = spreadHours ? spreadHours * 3600 : (recipientCount - 1) * 26.5
  const minutes = Math.round(totalSeconds / 60)
  if (minutes < 1) return 'under a minute'
  if (minutes < 60) return `about ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const remMinutes = minutes % 60
  return remMinutes === 0 ? `about ${hours}h` : `about ${hours}h ${remMinutes}m`
}

function fmtScheduled(utc: string): string {
  const d = new Date(utc.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return utc
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (sameDay) return `today ${time}`
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${time}`
}

function draftKey(id: number): string {
  return `sms_draft_${id}`
}
function loadDraft(id: number): string {
  try {
    return localStorage.getItem(draftKey(id)) || ''
  } catch {
    return ''
  }
}
function saveDraft(id: number, text: string): void {
  try {
    if (text) localStorage.setItem(draftKey(id), text)
    else localStorage.removeItem(draftKey(id))
  } catch {
    // localStorage unavailable (private mode etc) -- draft just won't persist
  }
}

type ContextEntry = { key: string; label: string; value: string; full?: boolean }

function buildContextEntries(context: Context, fields: Record<ContextFieldKey, boolean>): ContextEntry[] {
  const entries: ContextEntry[] = []
  if (fields.deacon && context.deacon) entries.push({ key: 'deacon', label: 'Deacon', value: context.deacon })
  if (fields.campus && context.campus_preference) entries.push({ key: 'campus', label: 'Campus', value: context.campus_preference })
  if (fields.first_visit && context.first_visit_date) entries.push({ key: 'first_visit', label: 'First visit', value: context.first_visit_date })
  if (fields.birthdate_anniversary && context.birthdate) entries.push({ key: 'birthday', label: 'Birthday', value: context.birthdate })
  if (fields.birthdate_anniversary && context.anniversary) entries.push({ key: 'anniversary', label: 'Anniversary', value: context.anniversary })
  if (fields.active_status && context.active_status) entries.push({ key: 'status', label: 'Status', value: context.active_status })
  if (fields.household && context.household && context.household.length > 0) {
    entries.push({
      key: 'household',
      label: 'Household',
      value: context.household.map((h) => (h.household_role ? `${h.name} (${h.household_role})` : h.name)).join(', '),
      full: true,
    })
  }
  if (fields.connect_card && context.connect_card) {
    const card = context.connect_card
    const when = new Date(`${card.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    const lines = [
      `${when} (${card.source}${card.campus ? `, ${card.campus}` : ''})${
        card.newer_than_last_attended === true
          ? ', after last attendance'
          : card.newer_than_last_attended === false
            ? ', before last attendance'
            : ''
      }`,
    ]
    if (card.prayer_request) {
      lines.push(`Prayer${card.prayer_leadership_only ? ' (leadership only)' : ''}: ${card.prayer_request}`)
    }
    if (card.questions_comments) lines.push(`Question or comment: ${card.questions_comments}`)
    if (card.next_steps) lines.push(`Next step: ${card.next_steps}`)
    entries.push({ key: 'connect_card', label: 'Latest connect card', value: lines.join('\n'), full: true })
  }
  if (fields.serving && (context.serving_teams?.length || context.started_serving_date)) {
    const teams = context.serving_teams?.length
      ? context.serving_teams.map((t) => (t.position ? `${t.team_name} (${t.position})` : t.team_name)).join(', ')
      : ''
    const since = context.started_serving_date ? `since ${context.started_serving_date}` : ''
    entries.push({ key: 'serving', label: 'Serving', value: [teams, since].filter(Boolean).join(' — '), full: true })
  }
  return entries
}

function displayName(t: Thread): string {
  if (t.is_group) {
    if (t.group_name) return t.group_name
    if (t.participants?.length) {
      const names = t.participants.map((p) => p.contact_name || p.phone)
      return names.length <= 2 ? names.join(' & ') : `${names[0]} & ${names.length - 1} others`
    }
  }
  return t.contact_name || t.phone
}

function firstName(t: Thread | null): string {
  if (!t?.contact_name) return '{first_name}'
  return t.contact_name.split(' ')[0]
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  })
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`)
  return res.json()
}

export default function SmsApp() {
  const [theme, toggleTheme] = useSmsTheme()
  const { status: pushStatus, errorDetail: pushErrorDetail, stage: pushStage, enable: enablePush } = useSmsPush()
  const [showPushInfo, setShowPushInfo] = useState(false)
  const [accentTheme, setAccentTheme] = useState<AccentKey>('ocean')
  const [themeOpen, setThemeOpen] = useState(false)
  const [customAccentHex, setCustomAccentHex] = useState(DEFAULT_CUSTOM_HEX)
  const COLORS: Palette = applyAccent(theme === 'dark' ? DARK_COLORS : LIGHT_COLORS, theme, accentTheme, customAccentHex)
  const [view, setView] = useState<View>('list')
  const [threads, setThreads] = useState<Thread[]>([])
  const [query, setQuery] = useState('')
  const [threadFilter, setThreadFilter] = useState<ThreadFilter>('all')
  const [pinnedIds, setPinnedIds] = useState<number[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [editingGroupName, setEditingGroupName] = useState(false)
  // "Add person" panel in an open thread: adds to a group in place, or
  // turns a 1:1 into a new group (server decides, see add_participant).
  const [addPersonOpen, setAddPersonOpen] = useState(false)
  const [addPersonName, setAddPersonName] = useState('')
  const [addPersonPhone, setAddPersonPhone] = useState('')
  const [addPersonPicked, setAddPersonPicked] = useState(false)
  const [addPersonContacts, setAddPersonContacts] = useState<Contact[]>([])
  const [addPersonError, setAddPersonError] = useState('')
  const [addPersonBusy, setAddPersonBusy] = useState(false)
  const [composeError, setComposeError] = useState('')
  const [groupNameDraft, setGroupNameDraft] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [compose, setCompose] = useState('')
  const [scheduled, setScheduled] = useState<ScheduledMessage[]>([])
  const [showSchedule, setShowSchedule] = useState(false)
  const [scheduleAt, setScheduleAt] = useState('')
  const [scheduling, setScheduling] = useState(false)
  const [templates, setTemplates] = useState<Template[]>([])
  const [showTemplates, setShowTemplates] = useState(false)
  const [composerMenuOpen, setComposerMenuOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [injectOpen, setInjectOpen] = useState(false)
  const [injectPhone, setInjectPhone] = useState('')
  const [injectName, setInjectName] = useState('')
  const [injectText, setInjectText] = useState('')
  const [composeOpen, setComposeOpen] = useState(false)
  const [composePhone, setComposePhone] = useState('')
  const [composeName, setComposeName] = useState('')
  // Additional recipients beyond the primary phone/name fields above --
  // present, this becomes a "start a group text" send (see sendNewMessage).
  const [extraRecipients, setExtraRecipients] = useState<{ phone: string; name: string }[]>([])
  const [composeText, setComposeText] = useState('')
  const [composeSending, setComposeSending] = useState(false)
  const [composeContacts, setComposeContacts] = useState<Contact[]>([])
  const [composeContactPicked, setComposeContactPicked] = useState(false)
  const [phoneMatches, setPhoneMatches] = useState<Contact[]>([])
  const [checkedPhone, setCheckedPhone] = useState('')
  const [contactPhoneToSave, setContactPhoneToSave] = useState('')
  const [showAllRecipients, setShowAllRecipients] = useState(false)
  const [composeViewportHeight, setComposeViewportHeight] = useState<number | null>(null)
  const [composeViewportTop, setComposeViewportTop] = useState(0)
  // Which extra-recipient row (if any) currently has an open contact-picker
  // dropdown, mirroring composeContacts/composeContactPicked above but for
  // the "Add another person" rows used to start a group text.
  const [activeExtraContactIndex, setActiveExtraContactIndex] = useState<number | null>(null)
  const [extraContacts, setExtraContacts] = useState<Contact[]>([])
  const [composeShowSchedule, setComposeShowSchedule] = useState(false)
  const [composeScheduleAt, setComposeScheduleAt] = useState('')
  const [addingTemplate, setAddingTemplate] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [archivedThreads, setArchivedThreads] = useState<Thread[]>([])
  const [searchHits, setSearchHits] = useState<SearchHit[]>([])
  const [hitsOpen, setHitsOpen] = useState(false)
  const [context, setContext] = useState<Context | null>(null)
  const [showSnooze, setShowSnooze] = useState(false)
  const [snoozeAt, setSnoozeAt] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [showAttention, setShowAttention] = useState(false)
  const [attentionMembers, setAttentionMembers] = useState<AttentionMember[]>([])
  const [attentionLoading, setAttentionLoading] = useState(false)
  const [showDismissedAttention, setShowDismissedAttention] = useState(false)
  // The list-top banner shows only while someone is still waiting on the At Risk list.
  // Unknown (not loaded yet) counts as hidden, so it never flashes up and vanishes.
  const [attentionLoaded, setAttentionLoaded] = useState(false)
  const attentionCheckedAt = useRef(0)
  const [contextCollapsed, setContextCollapsed] = useState(false)
  const [showLinkMember, setShowLinkMember] = useState(false)
  const [linkMemberQuery, setLinkMemberQuery] = useState('')
  const [linkMemberResults, setLinkMemberResults] = useState<Member[]>([])
  const [linking, setLinking] = useState(false)
  const [linkConflict, setLinkConflict] = useState<{ memberId: number; memberName: string; existingPhone: string; newPhone: string } | null>(null)
  const [linkError, setLinkError] = useState<string | null>(null)
  const [vacationMode, setVacationMode] = useState(false)
  const [sabbathSilence, setSabbathSilence] = useState(true)
  const [sabbathAutoresponderOn, setSabbathAutoresponderOn] = useState(false)
  const [sabbathAutoresponderBody, setSabbathAutoresponderBody] = useState('')
  const [vacationAutoresponderOn, setVacationAutoresponderOn] = useState(false)
  const [vacationAutoresponderBody, setVacationAutoresponderBody] = useState('')
  const [savingSettings, setSavingSettings] = useState(false)
  const [contextFields, setContextFields] = useState<Record<ContextFieldKey, boolean>>(() =>
    Object.fromEntries(CONTEXT_FIELDS.map((f) => [f.key, true])) as Record<ContextFieldKey, boolean>,
  )
  const [attachedImage, setAttachedImage] = useState<{ dataUrl: string; mimeType: string } | null>(null)
  const [showGifs, setShowGifs] = useState(false)
  const [editingScheduledId, setEditingScheduledId] = useState<number | null>(null)
  const [gatewayOk, setGatewayOk] = useState<boolean | null>(null)
  const [batteryPct, setBatteryPct] = useState<number | null>(null)
  const [batteryCharging, setBatteryCharging] = useState(false)
  const [spellchecking, setSpellchecking] = useState(false)
  const messagesScrollRef = useRef<HTMLDivElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)

  // iOS shrinks only the *visual* viewport when the keyboard opens and then
  // scrolls the page to keep the focused input visible, which drags the top
  // controls off screen. Size the app to the visual viewport and pin the
  // page scroll at 0 so only the message list moves.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const fit = () => {
      if (rootRef.current) rootRef.current.style.height = `${vv.height}px`
      if (!composeOpen && window.scrollY !== 0) window.scrollTo(0, 0)
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
    }
  }, [composeOpen])
  const listScrollRef = useRef<HTMLDivElement | null>(null)
  const pullStartY = useRef<number | null>(null)
  const [pullDistance, setPullDistance] = useState(0)
  const [pullReleased, setPullReleased] = useState(false)
  const PULL_THRESHOLD = 64
  const composeGrowRef = useAutoGrowTextarea(compose)
  const composeTextGrowRef = useAutoGrowTextarea(composeText, Math.round((composeViewportHeight ?? 700) * 0.4))

  useEffect(() => {
    if (!composeOpen) return
    const vv = window.visualViewport
    const fit = () => {
      setComposeViewportHeight(vv?.height ?? window.innerHeight)
      setComposeViewportTop(vv?.offsetTop ?? 0)
    }
    fit()
    vv?.addEventListener('resize', fit)
    vv?.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)
    return () => {
      vv?.removeEventListener('resize', fit)
      vv?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
    }
  }, [composeOpen])

  // ---- Broadcast (group text-out) state ----
  const [broadcastStep, setBroadcastStep] = useState<'compose' | 'review'>('compose')
  // 'filtered': deacon/team/role/campus + active-only decide who's in.
  // 'manual': ignore all of that -- the hand-picked list below IS the
  // whole audience (an empty filter means "no restriction", i.e.
  // everyone, so there is no way to express "just these people" by
  // combining an empty filter with manual adds -- see manual_only in
  // jobs/sms/api.py's _resolve_adhoc).
  const [audienceMode, setAudienceMode] = useState<'filtered' | 'manual'>('filtered')
  const [groupOptions, setGroupOptions] = useState<GroupOptions | null>(null)
  const [savedGroups, setSavedGroups] = useState<SmsGroup[]>([])
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null)
  const [selDeacons, setSelDeacons] = useState<string[]>([])
  const [selTeams, setSelTeams] = useState<string[]>([])
  const [selRoles, setSelRoles] = useState<string[]>([])
  const [selCampuses, setSelCampuses] = useState<string[]>([])
  const [selEvents, setSelEvents] = useState<number[]>([])
  const [selEventsNot, setSelEventsNot] = useState<number[]>([])
  const [selGender, setSelGender] = useState<'' | 'male' | 'female'>('')
  const [attMode, setAttMode] = useState<'' | 'attended' | 'not_attended'>('')
  const [attWeeks, setAttWeeks] = useState(4)
  const [broadcastActiveOnly, setBroadcastActiveOnly] = useState(true)
  const [manualRecipients, setManualRecipients] = useState<{ member_id: number | null; phone: string; name: string }[]>([])
  const [manualQuery, setManualQuery] = useState('')
  const [manualResults, setManualResults] = useState<Contact[]>([])
  const [broadcastBody, setBroadcastBody] = useState('')
  const [broadcastSendAt, setBroadcastSendAt] = useState('')
  // null = quick (default 8-45s/recipient gap); a number = spread the
  // whole list evenly across that many hours instead, respecting quiet
  // hours (jobs/sms/broadcast_pacing.py) -- the more this looks like Bill
  // texting people one at a time over a day, the less any single-number
  // fan-out pattern stands out to carrier spam filters.
  const [spreadHours, setSpreadHours] = useState<number | null>(null)
  const [broadcastPreview, setBroadcastPreview] = useState<{ recipient_count: number; recipients: BroadcastRecipient[] } | null>(null)
  const [broadcastPreviewLoading, setBroadcastPreviewLoading] = useState(false)
  const [removedPhones, setRemovedPhones] = useState<Set<string>>(new Set())
  const [saveAsGroup, setSaveAsGroup] = useState(false)
  const [saveGroupName, setSaveGroupName] = useState('')
  const [broadcastScheduling, setBroadcastScheduling] = useState(false)
  const [broadcastError, setBroadcastError] = useState<string | null>(null)
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([])
  const [broadcastsLoading, setBroadcastsLoading] = useState(false)
  const broadcastBodyGrowRef = useAutoGrowTextarea(broadcastBody)
  const [editingBroadcastId, setEditingBroadcastId] = useState<number | null>(null)
  const [editBroadcastAt, setEditBroadcastAt] = useState('')
  const [editBroadcastSaving, setEditBroadcastSaving] = useState(false)
  const [editBroadcastError, setEditBroadcastError] = useState<string | null>(null)

  useEffect(() => {
    setContextFields(loadContextSettings())
    setAccentTheme(loadAccentTheme())
    setCustomAccentHex(loadCustomAccentHex())
    try {
      setContextCollapsed(localStorage.getItem('sms_context_collapsed') === 'true')
      setThemeOpen(localStorage.getItem('sms_theme_open') === 'true')
    } catch {
      // localStorage unavailable (private mode etc) -- stays expanded
    }
  }, [])

  function toggleThemeOpen() {
    setThemeOpen((o) => {
      const next = !o
      try {
        localStorage.setItem('sms_theme_open', String(next))
      } catch {
        // localStorage unavailable (private mode etc) -- setting just won't persist
      }
      return next
    })
  }

  function chooseAccentTheme(key: AccentKey) {
    setAccentTheme(key)
    try {
      localStorage.setItem('sms_accent_theme', key)
    } catch {
      // localStorage unavailable (private mode etc) -- setting just won't persist
    }
  }

  function chooseCustomAccentHex(hex: string) {
    setAccentTheme('custom')
    setCustomAccentHex(hex)
    try {
      localStorage.setItem('sms_accent_theme', 'custom')
      localStorage.setItem('sms_accent_custom_hex', hex)
    } catch {
      // localStorage unavailable (private mode etc) -- setting just won't persist
    }
  }

  function toggleContextCollapsed() {
    setContextCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('sms_context_collapsed', String(next))
      } catch {
        // localStorage unavailable (private mode etc) -- setting just won't persist
      }
      return next
    })
  }

  function saveContextFields(next: Record<ContextFieldKey, boolean>) {
    setContextFields(next)
    try {
      localStorage.setItem('sms_context_fields', JSON.stringify(next))
    } catch {
      // localStorage unavailable (private mode etc) -- setting just won't persist
    }
  }

  const isDev = process.env.NODE_ENV !== 'production'

  const activeThread = useMemo(() => threads.find((t) => t.id === activeId) ?? null, [threads, activeId])

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('sms_pinned_thread_ids') || '[]')
      if (Array.isArray(saved)) {
        const ids = saved.filter((id): id is number => Number.isSafeInteger(id) && id > 0)
        queueMicrotask(() => setPinnedIds(ids))
      }
    } catch {
      // Ignore invalid local storage.
    }
  }, [])

  function togglePin(id: number) {
    setPinnedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      try { localStorage.setItem('sms_pinned_thread_ids', JSON.stringify(next)) } catch { /* storage unavailable */ }
      return next
    })
  }

  async function loadThreads() {
    const data = await api<{ threads: Thread[] }>('/api/sms/threads')
    setThreads(data.threads)
  }

  async function loadTemplates() {
    const data = await api<{ templates: Template[] }>('/api/sms/templates')
    setTemplates(data.templates)
  }

  async function refreshActiveMessages(id: number) {
    const data = await api<{ thread: Thread; messages: Message[] }>(`/api/sms/threads/${id}/messages`)
    setMessages(data.messages)
  }

  async function loadScheduled(id: number) {
    const data = await api<{ scheduled: ScheduledMessage[] }>(`/api/sms/threads/${id}/scheduled`)
    setScheduled(data.scheduled)
  }

  async function loadArchived() {
    const data = await api<{ threads: Thread[] }>('/api/sms/threads?archived=1')
    setArchivedThreads(data.threads)
  }

  async function patchThread(id: number, patch: Partial<Pick<Thread, 'state' | 'muted' | 'snoozed_until' | 'unread' | 'draft_text' | 'highlight_note' | 'group_name'>>) {
    const data = await api<{ thread: Thread }>(`/api/sms/threads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    })
    setThreads((prev) => prev.map((t) => (t.id === id ? data.thread : t)).filter((t) => t.state !== 'archived'))
    setArchivedThreads((prev) => {
      const withoutIt = prev.filter((t) => t.id !== id)
      return data.thread.state === 'archived' ? [...withoutIt, data.thread] : withoutIt
    })
    return data.thread
  }

  async function loadHeartbeat() {
    const data = await api<{ heartbeat: { ok: boolean; battery_pct: number | null; charging?: boolean | null } | null }>('/api/sms/heartbeat')
    setGatewayOk(data.heartbeat?.ok ?? null)
    setBatteryPct(data.heartbeat?.battery_pct ?? null)
    setBatteryCharging(data.heartbeat?.charging === true)
  }

  function applyAppSettings(data: {
    vacation_mode: boolean
    sabbath_silence: boolean
    sabbath_autoresponder_on: boolean
    sabbath_autoresponder_body: string | null
    vacation_autoresponder_on: boolean
    vacation_autoresponder_body: string | null
  }) {
    setVacationMode(data.vacation_mode)
    setSabbathSilence(data.sabbath_silence)
    setSabbathAutoresponderOn(data.sabbath_autoresponder_on)
    setSabbathAutoresponderBody(data.sabbath_autoresponder_body ?? '')
    setVacationAutoresponderOn(data.vacation_autoresponder_on)
    setVacationAutoresponderBody(data.vacation_autoresponder_body ?? '')
  }

  async function loadAppSettings() {
    const data = await api<Parameters<typeof applyAppSettings>[0]>('/api/sms/settings')
    applyAppSettings(data)
  }

  async function updateAppSetting(patch: {
    vacation_mode?: boolean
    sabbath_silence?: boolean
    sabbath_autoresponder_on?: boolean
    sabbath_autoresponder_body?: string
    vacation_autoresponder_on?: boolean
    vacation_autoresponder_body?: string
  }) {
    setSavingSettings(true)
    try {
      const data = await api<Parameters<typeof applyAppSettings>[0]>('/api/sms/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      })
      applyAppSettings(data)
    } catch {
      // transient network hiccup -- toggle just won't visually update; user can retry
    } finally {
      setSavingSettings(false)
    }
  }

  async function loadContext(id: number) {
    const data = await api<Context>(`/api/sms/threads/${id}/context`)
    setContext(data)
  }

  // ---- Broadcast (group text-out) ----
  //
  // Bill authors the exact wording and defines the group; Watson only
  // resolves who's in it and fans the send out on schedule -- see
  // feedback_ai_never_originates_relational_language. Delivery is always
  // individual 1:1 texts (jobs/sms/broadcast_sender.py), never a group-MMS
  // thread, so no recipient sees anyone else's number.

  function resetBroadcastComposer() {
    setBroadcastStep('compose')
    setAudienceMode('filtered')
    setSelectedGroupId(null)
    setSelDeacons([])
    setSelTeams([])
    setSelRoles([])
    setSelCampuses([])
    setSelEvents([])
      setSelEventsNot([])
      setSelGender('')
      setAttMode('')
      setAttWeeks(4)
    setBroadcastActiveOnly(true)
    setManualRecipients([])
    setManualQuery('')
    setManualResults([])
    setBroadcastBody('')
    setBroadcastSendAt('')
    setSpreadHours(null)
    setBroadcastPreview(null)
    setRemovedPhones(new Set())
    setSaveAsGroup(false)
    setSaveGroupName('')
    setBroadcastError(null)
  }

  async function openBroadcast() {
    resetBroadcastComposer()
    setView('broadcast')
    try {
      const [opts, groups] = await Promise.all([
        api<GroupOptions>('/api/sms/groups/options'),
        api<{ groups: SmsGroup[] }>('/api/sms/groups'),
      ])
      setGroupOptions(opts)
      setSavedGroups(groups.groups)
    } catch {
      // transient -- the group builder just shows empty picker lists; Bill can retry by reopening
    }
  }

  async function pickSavedGroup(id: number | null) {
    setSelectedGroupId(id)
    setManualRecipients([])
    setRemovedPhones(new Set())
    if (id === null) {
      setAudienceMode('filtered')
      setSelDeacons([])
      setSelTeams([])
      setSelRoles([])
      setSelCampuses([])
      setSelEvents([])
      setSelEventsNot([])
      setSelGender('')
      setAttMode('')
      setAttWeeks(4)
      setBroadcastActiveOnly(true)
      return
    }
    const g = savedGroups.find((sg) => sg.id === id)
    if (!g) return
    setAudienceMode(g.manual_only ? 'manual' : 'filtered')
    setSelDeacons(g.filter.deacons ?? [])
    setSelTeams(g.filter.teams ?? [])
    setSelRoles(g.filter.roles ?? [])
    setSelCampuses(g.filter.campuses ?? [])
    setSelEvents(g.filter.events ?? [])
    setSelEventsNot(g.filter.events_not ?? [])
    setSelGender(g.filter.gender ?? '')
    setAttMode(g.filter.attendance?.mode ?? '')
    setAttWeeks(g.filter.attendance?.weeks ?? 4)
    setBroadcastActiveOnly(g.active_only)
    try {
      const data = await api<{ overrides: { member_id: number | null; phone: string; contact_name: string | null; mode: string }[] }>(
        `/api/sms/groups/${id}/members`,
      )
      setManualRecipients(
        data.overrides.filter((o) => o.mode === 'include').map((o) => ({ member_id: o.member_id, phone: o.phone, name: o.contact_name || '' })),
      )
    } catch {
      // transient -- hand-picked additions on this saved group just won't preload
    }
  }

  function toggleDim(list: string[], setList: (v: string[]) => void, value: string) {
    setSelectedGroupId(null) // editing filters starts a fresh (unsaved) group definition
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value])
  }

  function renderEventChips(selected: number[], toggle: (id: number) => void, prefix: string) {
    const all = groupOptions?.events ?? []
    const upcoming = all.filter((e) => !e.archived)
    const archived = all.filter((e) => e.archived)
    const chip = (ev: EventOption) => (
      <button
        key={`${prefix}-${ev.id}`}
        onClick={() => toggle(ev.id)}
        className="text-xs px-2.5 py-1 rounded-full border"
        style={
          selected.includes(ev.id)
            ? { background: COLORS.tagblueSoft, borderColor: COLORS.tagblue, color: COLORS.tagblue }
            : { borderColor: COLORS.line, color: COLORS.inkSoft }
        }
      >
        {ev.name}{ev.date ? ` — ${ev.date}` : ''}
      </button>
    )
    return (
      <>
        <div className="flex flex-wrap gap-1.5">{upcoming.map(chip)}</div>
        {archived.length > 0 && (
          <details open={archived.some((e) => selected.includes(e.id))}>
            <summary className="text-xs cursor-pointer" style={{ color: COLORS.inkSoft }}>
              Archive ({archived.length}) — past events
            </summary>
            <div className="flex flex-wrap gap-1.5 mt-1.5">{archived.map(chip)}</div>
          </details>
        )}
      </>
    )
  }

  function toggleEventNot(id: number) {
    setSelectedGroupId(null)
    setSelEventsNot((list) => (list.includes(id) ? list.filter((v) => v !== id) : [...list, id]))
  }

  function toggleEvent(id: number) {
    setSelectedGroupId(null) // editing filters starts a fresh (unsaved) group definition
    setSelEvents((list) => (list.includes(id) ? list.filter((v) => v !== id) : [...list, id]))
  }

  const currentFilter = useMemo<GroupFilter>(
    () => ({
      deacons: selDeacons,
      teams: selTeams,
      roles: selRoles,
      campuses: selCampuses,
      events: selEvents,
      events_not: selEventsNot,
      ...(selGender ? { gender: selGender } : {}),
      ...(attMode && attWeeks >= 1 ? { attendance: { mode: attMode, weeks: attWeeks } } : {}),
    }),
    [selDeacons, selTeams, selRoles, selCampuses, selEvents, selEventsNot, selGender, attMode, attWeeks],
  )

  const isEveryone =
    selDeacons.length === 0 && selTeams.length === 0 && selRoles.length === 0 && selCampuses.length === 0 && selEvents.length === 0 && selEventsNot.length === 0 && !selGender && !attMode

  // Live recipient-count preview as the group definition changes, debounced
  // so every checkbox click doesn't fire its own request.
  useEffect(() => {
    if (view !== 'broadcast' || broadcastStep !== 'compose') return
    const timer = setTimeout(async () => {
      setBroadcastPreviewLoading(true)
      try {
        const data = await api<{ recipient_count: number; recipients: BroadcastRecipient[] }>('/api/sms/groups/preview', {
          method: 'POST',
          body: JSON.stringify({
            filter: currentFilter,
            active_only: broadcastActiveOnly,
            manual_only: audienceMode === 'manual',
            manual: manualRecipients.map((m) => ({ member_id: m.member_id, phone: m.phone, name: m.name, mode: 'include' })),
          }),
        })
        setBroadcastPreview(data)
      } catch {
        // transient -- count just won't update this tick
      } finally {
        setBroadcastPreviewLoading(false)
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [view, broadcastStep, currentFilter, broadcastActiveOnly, manualRecipients, audienceMode])

  useEffect(() => {
    if (!manualQuery.trim()) {
      setManualResults([])
      return
    }
    const timer = setTimeout(async () => {
      try {
        const data = await api<{ contacts: Contact[] }>(`/api/sms/contacts?q=${encodeURIComponent(manualQuery)}`)
        setManualResults(data.contacts)
      } catch {
        setManualResults([])
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [manualQuery])

  // Editing the manual list after picking a saved group turns this into a
  // fresh (unsaved) one-off definition -- otherwise confirmBroadcast would
  // send only group_id and silently drop the edit (see the preview effect
  // above, which always includes manualRecipients regardless of
  // selectedGroupId; the confirm path has to match that).
  function addManualRecipient(c: Contact) {
    if (manualRecipients.some((m) => m.phone === c.phone)) return
    setSelectedGroupId(null)
    setManualRecipients((prev) => [...prev, { member_id: c.id, phone: c.phone, name: c.name }])
    setManualQuery('')
    setManualResults([])
  }

  function removeManualRecipient(phone: string) {
    setSelectedGroupId(null)
    setManualRecipients((prev) => prev.filter((m) => m.phone !== phone))
  }

  function goToReview() {
    setBroadcastError(null)
    if (!broadcastBody.trim()) {
      setBroadcastError('Write the message first.')
      return
    }
    if (!broadcastSendAt) {
      setBroadcastError('Pick a send time.')
      return
    }
    if (audienceMode === 'manual' && manualRecipients.length === 0) {
      setBroadcastError('Add at least one person.')
      return
    }
    if (!broadcastPreview || broadcastPreview.recipient_count === 0) {
      setBroadcastError('This group has no recipients yet (no phone on file, or everything filtered out).')
      return
    }
    setRemovedPhones(new Set())
    setBroadcastStep('review')
  }

  function toggleRemoved(phone: string) {
    setRemovedPhones((prev) => {
      const next = new Set(prev)
      if (next.has(phone)) next.delete(phone)
      else next.add(phone)
      return next
    })
  }

  const reviewRecipients = broadcastPreview?.recipients ?? []
  const finalRecipientCount = reviewRecipients.filter((r) => !removedPhones.has(r.phone)).length

  async function confirmBroadcast() {
    const localDate = new Date(broadcastSendAt)
    if (Number.isNaN(localDate.getTime()) || localDate <= new Date()) {
      setBroadcastError('Send time must be in the future.')
      return
    }
    const sendAt = localDate.toISOString().slice(0, 19).replace('T', ' ')

    setBroadcastScheduling(true)
    setBroadcastError(null)
    try {
      let groupId = selectedGroupId
      if (saveAsGroup && !groupId) {
        if (!saveGroupName.trim()) {
          setBroadcastError('Name this group to save it.')
          setBroadcastScheduling(false)
          return
        }
        const created = await api<{ group: SmsGroup }>('/api/sms/groups', {
          method: 'POST',
          body: JSON.stringify({
            name: saveGroupName.trim(),
            filter: currentFilter,
            active_only: broadcastActiveOnly,
            manual_only: audienceMode === 'manual',
            manual: manualRecipients.map((m) => ({ member_id: m.member_id, phone: m.phone, name: m.name, mode: 'include' })),
          }),
        })
        groupId = created.group.id
        setSavedGroups((prev) => [...prev, created.group])
      }

      await api<{ broadcast: Broadcast }>('/api/sms/broadcasts', {
        method: 'POST',
        body: JSON.stringify({
          body: broadcastBody.trim(),
          send_at: sendAt,
          ...(groupId
            ? { group_id: groupId }
            : {
                filter: currentFilter,
                active_only: broadcastActiveOnly,
                manual_only: audienceMode === 'manual',
                manual: manualRecipients.map((m) => ({ member_id: m.member_id, phone: m.phone, name: m.name, mode: 'include' })),
              }),
          exclude_phones: Array.from(removedPhones),
          spread_hours: spreadHours,
        }),
      })

      resetBroadcastComposer()
      await openBroadcastHistory()
    } catch (err) {
      setBroadcastError(err instanceof Error ? err.message : 'Failed to schedule broadcast.')
    } finally {
      setBroadcastScheduling(false)
    }
  }

  type AllScheduled = ScheduledMessage & { thread_name: string }
  const [allScheduled, setAllScheduled] = useState<AllScheduled[]>([])
  const [allScheduledLoaded, setAllScheduledLoaded] = useState(false)
  const [editAllId, setEditAllId] = useState<number | null>(null)
  const [editAllText, setEditAllText] = useState('')
  const [editAllAt, setEditAllAt] = useState('')
  const [editAllError, setEditAllError] = useState('')
  const [editAllSaving, setEditAllSaving] = useState(false)

  async function openScheduledList() {
    setView('scheduledList')
    setEditAllId(null)
    try {
      const data = await api<{ scheduled: AllScheduled[] }>('/api/sms/scheduled')
      setAllScheduled(data.scheduled)
    } catch {
      setAllScheduled([])
    } finally {
      setAllScheduledLoaded(true)
    }
  }

  function startEditAll(s: AllScheduled) {
    setEditAllId(s.id)
    setEditAllText(s.body)
    setEditAllError('')
    const local = new Date(s.send_at.replace(' ', 'T') + 'Z')
    setEditAllAt(new Date(local.getTime() - local.getTimezoneOffset() * 60000).toISOString().slice(0, 16))
  }

  async function saveEditAll() {
    const when = new Date(editAllAt)
    if (!editAllText.trim() || Number.isNaN(when.getTime()) || when <= new Date()) {
      setEditAllError('Enter text and a future time.')
      return
    }
    setEditAllSaving(true)
    try {
      await api(`/api/sms/scheduled/${editAllId}`, {
        method: 'PUT',
        body: JSON.stringify({ text: editAllText.trim(), send_at: when.toISOString().slice(0, 19).replace('T', ' ') }),
      })
      setEditAllId(null)
      await openScheduledList()
    } catch (e) {
      setEditAllError(e instanceof Error ? e.message : 'Could not save.')
    } finally {
      setEditAllSaving(false)
    }
  }

  async function deleteAll(id: number) {
    if (!window.confirm('Delete this scheduled message?')) return
    setAllScheduled((prev) => prev.filter((x) => x.id !== id))
    await api(`/api/sms/scheduled/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  async function openBroadcastHistory() {
    setView('broadcastHistory')
    setBroadcastsLoading(true)
    try {
      const data = await api<{ broadcasts: Broadcast[] }>('/api/sms/broadcasts')
      setBroadcasts(data.broadcasts)
    } catch {
      setBroadcasts([])
    } finally {
      setBroadcastsLoading(false)
    }
  }

  function startEditBroadcast(b: Broadcast) {
    // send_at is UTC "YYYY-MM-DD HH:MM:SS" -- back to a local datetime-local value.
    const local = new Date(b.send_at.replace(' ', 'T') + 'Z')
    const offsetMs = local.getTimezoneOffset() * 60000
    setEditBroadcastAt(new Date(local.getTime() - offsetMs).toISOString().slice(0, 16))
    setEditBroadcastError(null)
    setEditingBroadcastId(b.id)
  }

  async function saveBroadcastTime() {
    if (editingBroadcastId == null) return
    const localDate = new Date(editBroadcastAt)
    if (Number.isNaN(localDate.getTime()) || localDate <= new Date()) {
      setEditBroadcastError('Send time must be in the future.')
      return
    }
    const sendAt = localDate.toISOString().slice(0, 19).replace('T', ' ')
    setEditBroadcastSaving(true)
    setEditBroadcastError(null)
    try {
      const data = await api<{ broadcast: Broadcast }>(`/api/sms/broadcasts/${editingBroadcastId}`, {
        method: 'PATCH',
        body: JSON.stringify({ send_at: sendAt }),
      })
      setBroadcasts((prev) => prev.map((b) => (b.id === data.broadcast.id ? data.broadcast : b)))
      setEditingBroadcastId(null)
    } catch (err) {
      setEditBroadcastError(err instanceof Error ? err.message : 'Failed to reschedule.')
    } finally {
      setEditBroadcastSaving(false)
    }
  }

  async function cancelBroadcast(id: number) {
    setBroadcasts((prev) => prev.map((b) => (b.id === id ? { ...b, status: 'canceled' } : b)))
    await api(`/api/sms/broadcasts/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  async function openAttention() {
    setShowAttention(true)
    setAttentionLoading(true)
    try {
      const data = await api<{ members: AttentionMember[] }>('/api/sms/attention')
      setAttentionMembers(data.members)
      setAttentionLoaded(true)
    } catch {
      setAttentionMembers([])
    } finally {
      setAttentionLoading(false)
    }
  }

  // Quiet refresh for the banner: no spinner, at most once a minute unless forced, and a failed
  // fetch leaves the last known answer alone.
  async function refreshAttention(force = false) {
    if (!force && Date.now() - attentionCheckedAt.current < 60000) return
    attentionCheckedAt.current = Date.now()
    try {
      const data = await api<{ members: AttentionMember[] }>('/api/sms/attention')
      setAttentionMembers(data.members)
      setAttentionLoaded(true)
    } catch {
      /* keep what we had */
    }
  }

  // Remove (or bring back) a line in the At Risk / Critical / Disconnected panel.
  // Optimistic: flip the row first, undo it if the request fails.
  async function setAttentionDismissed(m: AttentionMember, dismissed: boolean) {
    setAttentionMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, dismissed } : x)))
    try {
      await api(`/api/sms/attention/${m.id}/${dismissed ? 'dismiss' : 'restore'}`, { method: 'POST' })
    } catch {
      setAttentionMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, dismissed: !dismissed } : x)))
    }
  }

  // Tap-to-text from the At Risk / Critical panel -- jumps straight into an
  // existing thread when the member already has one (thread_id from the
  // member_id soft cross-reference), otherwise prefills the New Message
  // modal so a first text to them still goes through the same send path.
  function textAttentionMember(m: AttentionMember) {
    setShowAttention(false)
    if (m.thread_id) {
      openThread(m.thread_id)
      return
    }
    if (!m.phone) return
    setComposeName(m.name)
    setComposePhone(m.phone)
    setComposeContactPicked(true)
    setComposeOpen(true)
  }

  // Same tap-to-text idea, but driven by a ?phone= deep link from outside
  // this app (e.g. the deacon app's text icon) instead of the Attention
  // panel -- match on the last 10 digits since the deacon roster and this
  // app format phone numbers differently ("(302) 559-3728" vs "+13025593728").
  function last10(phone: string): string {
    return phone.replace(/\D/g, '').slice(-10)
  }

  function openByPhone(phone: string, name: string) {
    const target = last10(phone)
    const match = target && threads.find((t) => !t.is_group && last10(t.phone) === target)
    if (match) {
      openThread(match.id)
      return
    }
    setComposeName(name)
    setComposePhone(phone)
    setComposeContactPicked(Boolean(name))
    setComposeOpen(true)
  }

  async function linkToMember(id: number, member: Member, action: 'ask' | 'overwrite' | 'keep_both') {
    setLinking(true)
    try {
      // Not the shared api() helper -- it throws away the response body on
      // any non-2xx status, but the 409 conflict response IS the useful
      // payload here (existing_phone/new_phone), not just an error to swallow.
      const res = await fetch(`/api/sms/threads/${id}/link-member`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          member_id: member.id,
          overwrite: action === 'overwrite',
          keep_both: action === 'keep_both',
        }),
      })
      const data: {
        ok?: boolean
        thread?: Thread
        error?: string
        existing_phone?: string
        new_phone?: string
      } = await res.json()
      if (data.error === 'phone_conflict') {
        setLinkConflict({
          memberId: member.id,
          memberName: member.name,
          existingPhone: data.existing_phone || '',
          newPhone: data.new_phone || '',
        })
        return
      }
      if (!res.ok || !data.thread) {
        setLinkError(data.error || `Failed (${res.status})`)
        return
      }
      setThreads((prev) => prev.map((t) => (t.id === id ? data.thread! : t)))
      setShowLinkMember(false)
      setLinkMemberQuery('')
      setLinkMemberResults([])
      setLinkConflict(null)
      setLinkError(null)
      await loadContext(id)
    } catch {
      setLinkError('Network error -- try again')
    } finally {
      setLinking(false)
    }
  }

  async function searchAcrossMessages(q: string) {
    if (!q.trim()) {
      setSearchHits([])
      return
    }
    const data = await api<{ results: SearchHit[] }>(`/api/sms/search?q=${encodeURIComponent(q.trim())}`)
    setSearchHits(data.results)
  }

  useEffect(() => {
    Promise.all([loadThreads(), loadTemplates(), loadHeartbeat().catch(() => {}), loadAppSettings().catch(() => {})])
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  // Always land on the newest message -- opening a thread, sending, or the
  // periodic poll picking up a reply should never leave you scrolled up.
  function scrollMessagesToBottom() {
    const el = messagesScrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }
  useEffect(() => {
    scrollMessagesToBottom()
  }, [messages])

  // The scroll pane is a flex-1 sibling of the scheduled-message chips,
  // context panel, and composer -- all of which load in or resize *after*
  // the effect above already ran (scheduled items and context arrive from
  // separate requests in openThread, the composer grows as a draft loads).
  // Each of those shrinks the pane's available height without changing
  // `messages`, which used to leave the newest message peeking out below
  // the fold, hidden under the composer. Re-pin on any such resize.
  useEffect(() => {
    const el = messagesScrollRef.current
    if (!el) return
    const observer = new ResizeObserver(scrollMessagesToBottom)
    observer.observe(el)
    scrollMessagesToBottom()
    return () => observer.disconnect()
  }, [view, activeThread?.id])

  // Debounced so a full search query doesn't fire one request per keystroke.
  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setSearchHits([])
      setHitsOpen(false)
      return
    }
    const timer = setTimeout(() => {
      searchAcrossMessages(q).catch(() => {})
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  // Contact-picker autocomplete on the compose window's Name field --
  // suppressed right after a pick so selecting a contact doesn't
  // immediately reopen its own dropdown.
  useEffect(() => {
    if (!composeOpen || composeContactPicked || !composeName.trim()) {
      setComposeContacts([])
      return
    }
    const timer = setTimeout(() => {
      api<{ contacts: Contact[] }>(`/api/sms/contacts?q=${encodeURIComponent(composeName.trim())}`)
        .then((data) => setComposeContacts(data.contacts))
        .catch(() => {})
    }, 250)
    return () => clearTimeout(timer)
  }, [composeName, composeOpen, composeContactPicked])

  useEffect(() => {
    if (!composeOpen || !/^\+?[\d\s().-]{7,}$/.test(composePhone.trim())) {
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      api<{ contacts: Contact[] }>(`/api/sms/contacts?q=${encodeURIComponent(composePhone.trim())}`)
        .then((data) => { if (!cancelled) { setPhoneMatches(data.contacts); setCheckedPhone(composePhone.trim()) } })
        .catch(() => {})
    }, 250)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [composePhone, composeOpen])

  useEffect(() => {
    if (!addPersonOpen || addPersonPicked || !addPersonName.trim()) {
      setAddPersonContacts([])
      return
    }
    const timer = setTimeout(() => {
      api<{ contacts: Contact[] }>(`/api/sms/contacts?q=${encodeURIComponent(addPersonName.trim())}`)
        .then((data) => setAddPersonContacts(data.contacts))
        .catch(() => {})
    }, 250)
    return () => clearTimeout(timer)
  }, [addPersonName, addPersonOpen, addPersonPicked])

  // Same contact-picker autocomplete as above, for whichever extra-recipient
  // row is currently being edited. activeExtraContactIndex is cleared on
  // pick (and on row removal) so it behaves like composeContactPicked.
  useEffect(() => {
    const row = activeExtraContactIndex === null ? null : extraRecipients[activeExtraContactIndex]
    if (!composeOpen || !row || !row.name.trim()) {
      setExtraContacts([])
      return
    }
    const timer = setTimeout(() => {
      api<{ contacts: Contact[] }>(`/api/sms/contacts?q=${encodeURIComponent(row.name.trim())}`)
        .then((data) => setExtraContacts(data.contacts))
        .catch(() => {})
    }, 250)
    return () => clearTimeout(timer)
  }, [extraRecipients, activeExtraContactIndex, composeOpen])

  // Member search for linking an unmatched thread's number to an existing
  // congregation.db profile -- unlike the compose contact-picker above,
  // this deliberately includes members with no phone on file yet, since
  // that's exactly who this feature is for.
  useEffect(() => {
    if (!showLinkMember || !linkMemberQuery.trim()) {
      setLinkMemberResults([])
      return
    }
    const timer = setTimeout(() => {
      api<{ members: Member[] }>(`/api/sms/members/search?q=${encodeURIComponent(linkMemberQuery.trim())}`)
        .then((data) => setLinkMemberResults(data.members))
        .catch(() => {})
    }, 250)
    return () => clearTimeout(timer)
  }, [linkMemberQuery, showLinkMember])

  // Deep-link from a push notification tap: the service worker navigates to
  // /sms?thread=<id>, so once threads are loaded, open that thread directly
  // instead of landing on the plain list.
  useEffect(() => {
    if (loading) return
    const params = new URLSearchParams(window.location.search)
    const threadId = Number(params.get('thread'))
    if (threadId && threads.some((t) => t.id === threadId)) {
      openThread(threadId)
      const url = new URL(window.location.href)
      url.searchParams.delete('thread')
      window.history.replaceState({}, '', url.toString())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  // Deep-link from an external "text this person" link, e.g. /sms?phone=...
  // &name=... from the deacon app's text icon -- jumps into their thread
  // (or prefills New Message if they don't have one yet) instead of landing
  // on the plain list.
  useEffect(() => {
    if (loading) return
    const params = new URLSearchParams(window.location.search)
    const phone = params.get('phone')
    if (phone) {
      openByPhone(phone, params.get('name') ?? '')
      const url = new URL(window.location.href)
      url.searchParams.delete('phone')
      url.searchParams.delete('name')
      window.history.replaceState({}, '', url.toString())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  // iOS suspends a web app's JavaScript the instant it's not on screen, so
  // there's no such thing as this app staying current "in the background" --
  // this polling only ever runs while the page is actually visible, plus one
  // immediate refresh the moment you switch back to it. Real background
  // updates (app closed or behind another app) need push notifications,
  // which is a separate, not-yet-built piece.
  useEffect(() => {
    async function tick() {
      if (document.visibilityState !== 'visible') return
      await loadThreads().catch(() => {})
      if (activeId) {
        await refreshActiveMessages(activeId).catch(() => {})
        await loadScheduled(activeId).catch(() => {})
      }
      await loadHeartbeat().catch(() => {})
      await refreshAttention().catch(() => {})
    }
    const interval = setInterval(tick, 25000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [activeId])

  useEffect(() => {
    refreshAttention(true).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [refreshing, setRefreshing] = useState(false)
  async function manualRefresh() {
    if (refreshing) return
    setRefreshing(true)
    try {
      await api('/api/sms/poll-now', { method: 'POST' }).catch(() => {})
      await loadThreads()
      if (activeId) await refreshActiveMessages(activeId)
    } catch {
      // transient network hiccup -- the reload below tries again anyway
    } finally {
      window.location.reload()
    }
  }

  // Pull-to-refresh on the thread list: iOS home-screen PWAs don't get
  // Safari's native pull-to-refresh (that's browser chrome, absent in
  // standalone mode), so this reimplements the gesture by hand. Only
  // starts tracking when the list is already scrolled to the very top,
  // so an ordinary scroll-down-then-up doesn't accidentally trigger it.
  function handleListTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (listScrollRef.current && listScrollRef.current.scrollTop <= 0) {
      pullStartY.current = e.touches[0].clientY
    }
  }
  function handleListTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (pullStartY.current === null) return
    const delta = e.touches[0].clientY - pullStartY.current
    if (delta <= 0 || (listScrollRef.current && listScrollRef.current.scrollTop > 0)) {
      pullStartY.current = null
      setPullDistance(0)
      return
    }
    setPullDistance(Math.min(delta * 0.5, 90))
  }
  function handleListTouchEnd() {
    if (pullStartY.current === null) return
    pullStartY.current = null
    if (pullDistance >= PULL_THRESHOLD) {
      setPullReleased(true)
      manualRefresh()
    } else {
      setPullDistance(0)
    }
  }

  // Home-screen icon badge (iOS 16.4+ Badging API, standalone/installed PWA
  // only). Syncs to the real unread count whenever it changes -- covers
  // initial load, opening a thread, sending, and a mock-injected text.
  // This only updates while the app can run JS -- it will NOT appear the
  // instant a text arrives with the app closed, since that needs a service
  // worker responding to a push notification, which isn't built yet. The
  // badge just reflects reality again the next time the app is opened.
  useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>
      clearAppBadge?: () => Promise<void>
    }
    if (!nav.setAppBadge || !nav.clearAppBadge) return

    const unreadCount = threads.filter((t) => t.unread).length
    const sync = unreadCount > 0 ? nav.setAppBadge(unreadCount) : nav.clearAppBadge()
    sync.catch(() => {
      // Badging API not permitted in this context (e.g. not installed to
      // the home screen yet) -- fine, just no badge until it is.
    })
  }, [threads])

  async function openThread(id: number) {
    // A search is done once a chat has been opened (same as the iPhone app).
    setQuery('')
    setActiveId(id)
    setView('thread')
    setCompose(loadDraft(id))
    setShowTemplates(false)
    setShowSchedule(false)
    setScheduleAt('')
    setShowSnooze(false)
    setSnoozeAt('')
    setAttachedImage(null)
    setEditingScheduledId(null)
    setEditingGroupName(false)
    closeAddPerson()
    setContext(null)
    setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, unread: 0 } : t)))
    patchThread(id, { unread: 0 }).catch(() => {})
    const data = await api<{ thread: Thread; messages: Message[] }>(`/api/sms/threads/${id}/messages`)
    setMessages(data.messages)
    if (data.thread.draft_text) {
      // Watson-prepped draft (see "prep a text") -- takes priority over any
      // local in-progress draft, and is cleared server-side once loaded so
      // it doesn't reappear on a later open.
      updateCompose(data.thread.draft_text)
      patchThread(id, { draft_text: null }).catch(() => {})
    }
    await Promise.all([
      loadScheduled(id).catch(() => {}),
      loadContext(id).catch(() => {}),
    ])
  }

  function updateCompose(text: string) {
    setCompose(text)
    if (activeId) saveDraft(activeId, text)
  }

  async function fixSpelling() {
    if (!compose.trim() || spellchecking) return
    setSpellchecking(true)
    try {
      const data = await api<{ text: string }>('/api/sms/spellcheck', {
        method: 'POST',
        body: JSON.stringify({ text: compose }),
      })
      updateCompose(data.text)
    } catch {
      // transient/offline -- leave the compose text untouched
    } finally {
      setSpellchecking(false)
    }
  }

  async function attachImage(file: File) {
    // MMS carriers cap messages around 1 MB and Vercel caps request bodies at
    // 4.5 MB, so full-size phone photos (often HEIC or 3-6 MB) fail. Downscale
    // to a JPEG under ~900 KB before attaching. Falls back to the original
    // file if the browser cannot decode it.
    const readAsDataUrl = (blob: Blob) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
    // Redrawing a GIF would freeze it, so one small enough for a text message goes as it is.
    if (file.type === 'image/gif' && file.size <= 1_000_000) {
      setAttachedImage({ dataUrl: await readAsDataUrl(file), mimeType: file.type })
      return
    }
    try {
      const bitmap = await createImageBitmap(file)
      const MAX_BYTES = 900 * 1024
      let maxDim = 1600
      let blob: Blob | null = null
      for (let attempt = 0; attempt < 5; attempt++) {
        const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(bitmap.width * scale))
        canvas.height = Math.max(1, Math.round(bitmap.height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) break
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', attempt < 2 ? 0.82 : 0.65))
        if (blob && blob.size <= MAX_BYTES) break
        maxDim = Math.round(maxDim * 0.75)
      }
      bitmap.close?.()
      if (blob) {
        setAttachedImage({ dataUrl: await readAsDataUrl(blob), mimeType: 'image/jpeg' })
        return
      }
    } catch {
      // fall through to the original file
    }
    if (file.size > 3 * 1024 * 1024) {
      window.alert('That photo is too large and could not be shrunk. Try a different one.')
      return
    }
    setAttachedImage({ dataUrl: await readAsDataUrl(file), mimeType: file.type })
  }

  async function send() {
    const text = compose.trim()
    if ((!text && !attachedImage) || !activeId || sending) return
    setSending(true)
    try {
      const data = await api<{ message: Message }>(`/api/sms/threads/${activeId}/send`, {
        method: 'POST',
        body: JSON.stringify({
          text,
          ...(attachedImage
            ? { media_base64: attachedImage.dataUrl.split(',')[1], media_type: attachedImage.mimeType }
            : {}),
        }),
      })
      setMessages((prev) => [...prev, data.message])
      updateCompose('')
      setAttachedImage(null)
      await loadThreads()
    } catch (err) {
      window.alert(`Message did not send: ${err instanceof Error ? err.message : 'unknown error'}`)
    } finally {
      setSending(false)
    }
  }

  async function scheduleSend() {
    const text = compose.trim()
    if (!text || !activeId || !scheduleAt || scheduling) return
    const localDate = new Date(scheduleAt)
    if (Number.isNaN(localDate.getTime()) || localDate <= new Date()) return
    // Convert the datetime-local (browser-local wall clock) value to the UTC
    // "YYYY-MM-DD HH:MM:SS" form jobs/sms/scheduled_sender.py's
    // `send_at <= datetime('now')` cron compares against directly.
    const sendAt = localDate.toISOString().slice(0, 19).replace('T', ' ')
    setScheduling(true)
    try {
      if (editingScheduledId) {
        const data = await api<{ scheduled: ScheduledMessage }>(`/api/sms/scheduled/${editingScheduledId}`, {
          method: 'PUT',
          body: JSON.stringify({ text, send_at: sendAt }),
        })
        setScheduled((prev) =>
          prev.map((s) => (s.id === editingScheduledId ? data.scheduled : s)).sort((a, b) => a.send_at.localeCompare(b.send_at)),
        )
        setEditingScheduledId(null)
      } else {
        const data = await api<{ scheduled: ScheduledMessage }>(`/api/sms/threads/${activeId}/scheduled`, {
          method: 'POST',
          body: JSON.stringify({ text, send_at: sendAt }),
        })
        setScheduled((prev) => [...prev, data.scheduled].sort((a, b) => a.send_at.localeCompare(b.send_at)))
      }
      updateCompose('')
      setShowSchedule(false)
      setScheduleAt('')
    } finally {
      setScheduling(false)
    }
  }

  function editScheduled(s: ScheduledMessage) {
    setEditingScheduledId(s.id)
    setCompose(s.body)
    // send_at is UTC "YYYY-MM-DD HH:MM:SS" -- back to a local datetime-local value.
    const local = new Date(s.send_at.replace(' ', 'T') + 'Z')
    const offsetMs = local.getTimezoneOffset() * 60000
    setScheduleAt(new Date(local.getTime() - offsetMs).toISOString().slice(0, 16))
    setShowSchedule(true)
  }

  async function cancelScheduled(id: number) {
    setScheduled((prev) => prev.filter((s) => s.id !== id))
    if (editingScheduledId === id) {
      setEditingScheduledId(null)
      setShowSchedule(false)
      setScheduleAt('')
    }
    await api(`/api/sms/scheduled/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  function applyTemplate(t: Template) {
    updateCompose(t.body.replaceAll('{first_name}', firstName(activeThread)))
    setShowTemplates(false)
  }

  async function saveTemplate(id: string, body: string) {
    const data = await api<Template>(`/api/sms/templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ body }),
    })
    setTemplates((prev) => prev.map((t) => (t.id === id ? data : t)))
  }

  async function createTemplate(label: string, body: string) {
    const data = await api<Template>('/api/sms/templates', {
      method: 'POST',
      body: JSON.stringify({ label, body }),
    })
    setTemplates((prev) => [...prev, data])
  }

  async function runInject() {
    if (!injectPhone.trim() || !injectText.trim()) return
    await api('/api/sms/mock/inject', {
      method: 'POST',
      body: JSON.stringify({ phone: injectPhone.trim(), name: injectName.trim() || undefined, text: injectText.trim() }),
    })
    setInjectPhone('')
    setInjectName('')
    setInjectText('')
    setInjectOpen(false)
    await loadThreads()
  }

  function closeCompose() {
    setComposeOpen(false)
    setComposePhone('')
    setComposeName('')
    setExtraRecipients([])
    setComposeText('')
    setComposeContacts([])
    setPhoneMatches([])
    setCheckedPhone('')
    setComposeContactPicked(false)
    setComposeShowSchedule(false)
    setComposeScheduleAt('')
    setActiveExtraContactIndex(null)
    setExtraContacts([])
  }

  function pickContact(c: Contact) {
    setComposeName(c.name)
    setComposePhone(c.phone)
    setComposeContactPicked(true)
    setComposeContacts([])
  }

  function contactSaved(saved: SmsContact) {
    const update = (items: Thread[]) => items.map((thread) => {
      if (thread.is_group || thread.phone.replace(/\D/g, '') !== saved.phone.replace(/\D/g, '')) return thread
      return { ...thread, contact_name: saved.name }
    })
    setThreads(update)
    setArchivedThreads(update)
    if (composePhone.replace(/\D/g, '') === saved.phone.replace(/\D/g, '')) {
      setComposeName(saved.name)
      setComposeContactPicked(true)
    }
    setContactPhoneToSave('')
  }

  function contactDeleted(deleted: SmsContact) {
    const update = (items: Thread[]) => items.map((thread) =>
      !thread.is_group && thread.phone.replace(/\D/g, '') === deleted.phone.replace(/\D/g, '')
        ? { ...thread, contact_name: null } : thread)
    setThreads(update)
    setArchivedThreads(update)
  }

  function pickExtraContact(i: number, c: Contact) {
    setExtraRecipients((prev) => prev.map((p, idx) => (idx === i ? { name: c.name, phone: c.phone } : p)))
    setActiveExtraContactIndex(null)
    setExtraContacts([])
  }

  function closeAddPerson() {
    setAddPersonOpen(false)
    setAddPersonName('')
    setAddPersonPhone('')
    setAddPersonPicked(false)
    setAddPersonContacts([])
    setAddPersonError('')
  }

  async function addPersonToThread() {
    if (!activeThread || !addPersonPhone.trim() || addPersonBusy) return
    setAddPersonBusy(true)
    setAddPersonError('')
    try {
      const data = await api<{ thread: Thread; created: boolean }>(`/api/sms/threads/${activeThread.id}/participants`, {
        method: 'POST',
        body: JSON.stringify({ phone: addPersonPhone.trim(), name: addPersonName.trim() || undefined }),
      })
      setThreads((prev) =>
        prev.some((t) => t.id === data.thread.id)
          ? prev.map((t) => (t.id === data.thread.id ? data.thread : t))
          : [data.thread, ...prev],
      )
      const switching = data.thread.id !== activeThread.id
      closeAddPerson()
      if (switching) await openThread(data.thread.id)
    } catch (err) {
      setAddPersonError(err instanceof Error ? err.message : 'Could not add that person')
    } finally {
      setAddPersonBusy(false)
    }
  }

  async function sendNewMessage() {
    if (!composePhone.trim() || !composeText.trim() || composeSending) return
    // A row with a name but no phone used to be dropped silently, sending
    // the group text without that person. Refuse instead and say which.
    const incomplete = extraRecipients.findIndex((r) => !r.phone.trim() && r.name.trim())
    if (incomplete >= 0) {
      setComposeError(
        `"${extraRecipients[incomplete].name.trim()}" has no phone number yet. Pick them from the dropdown or type their number, or remove that row.`,
      )
      return
    }
    setComposeError('')
    if (composeShowSchedule && !composeScheduleAt) return
    setComposeSending(true)
    try {
      // More than one person -> a group text, resolved server-side the
      // same way an inbound group message is (matched by participant set,
      // see jobs/sms/bridge.py's get_or_create_thread_multi) so it merges
      // correctly with that group's replies either way. One person keeps
      // sending the original phone/name shape unchanged.
      const others = extraRecipients.filter((r) => r.phone.trim())
      const recipientsPayload =
        others.length > 0
          ? {
              recipients: [
                { phone: composePhone.trim(), name: composeName.trim() || undefined },
                ...others.map((r) => ({ phone: r.phone.trim(), name: r.name.trim() || undefined })),
              ],
            }
          : { phone: composePhone.trim(), name: composeName.trim() || undefined }

      if (composeShowSchedule) {
        const localDate = new Date(composeScheduleAt)
        if (Number.isNaN(localDate.getTime()) || localDate <= new Date()) return
        const sendAt = localDate.toISOString().slice(0, 19).replace('T', ' ')
        await api<{ thread: Thread }>('/api/sms/schedule', {
          method: 'POST',
          body: JSON.stringify({ ...recipientsPayload, text: composeText.trim(), send_at: sendAt }),
        })
      } else {
        await api<{ thread: Thread }>('/api/sms/send', {
          method: 'POST',
          body: JSON.stringify({ ...recipientsPayload, text: composeText.trim() }),
        })
      }
      // Stay on the main list after sending; don't open the thread.
      closeCompose()
      await loadThreads()
    } finally {
      setComposeSending(false)
    }
  }

  const visibleThreads = selectThreads(threads, threadFilter, query, pinnedIds, displayName)

  return (
    <div ref={rootRef} className="h-[100dvh] overflow-hidden flex flex-col pt-[env(safe-area-inset-top)]" style={{ background: COLORS.bg, color: COLORS.ink }}>
      {/* ---- LIST VIEW ---- */}
      {view === 'list' && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Top controls + search stay pinned while the thread list scrolls behind them. */}
          <div className="sticky top-0 z-30" style={{ background: COLORS.bg }}>
          <div className="px-4 pt-3 pb-2">
            <h1 className="text-[34px] font-bold tracking-tight leading-tight mb-1" style={{ color: COLORS.ink }}>{showArchived ? 'Archived' : 'Messages'}</h1>
            <div className="flex items-center gap-2 w-full">
              {isDev && (
                <button
                  onClick={() => setInjectOpen(true)}
                  className="text-xs px-2 py-1 rounded-md border"
                  style={{ color: COLORS.moss }}
                >
                  + test text
                </button>
              )}
              {batteryPct !== null && (
                <div
                  aria-label={`Gateway phone battery ${batteryPct}%${batteryCharging ? ', charging' : ''}${gatewayOk === false ? ', unreachable' : ''}`}
                  className="ml-auto h-9 px-1 flex items-center gap-1 text-[13px] font-medium tabular-nums"
                  style={{ color: batteryPct < 20 || gatewayOk === false ? COLORS.red : COLORS.inkSoft }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="7" width="18" height="10" rx="2" />
                    <path d="M22 10v4" />
                    <rect
                      x="4"
                      y="9"
                      width={Math.max(1, Math.round((Math.min(100, Math.max(0, batteryPct)) / 100) * 14))}
                      height="6"
                      fill="currentColor"
                      stroke="none"
                    />
                    {batteryCharging && (
                      <path d="M12.5 8 8.5 12.8h3L10.5 16.5l4.2-5h-3z" fill="currentColor" stroke={COLORS.surface} strokeWidth="1.2" strokeLinejoin="round" paintOrder="stroke" />
                    )}
                  </svg>
                  {batteryPct}%
                </div>
              )}
              <button
                onClick={manualRefresh}
                disabled={refreshing}
                aria-label="Refresh messages"
                className="w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-50"
                style={{ color: COLORS.moss }}
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={refreshing ? 'animate-spin' : ''}
                >
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <path d="M21 3v6h-6" />
                </svg>
              </button>
              {pushStatus !== 'granted' && (
              <div className="relative">
                <button
                  onClick={() => setShowPushInfo((s) => !s)}
                  aria-label="Notifications"
                  className="w-9 h-9 rounded-full flex items-center justify-center"
                  style={{ color: COLORS.moss }}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </button>
                {showPushInfo && (
                  <div
                    className="absolute left-1/2 -translate-x-1/2 top-11 z-10 w-64 max-w-[calc(100vw-2.5rem)] rounded-xl border p-3 flex flex-col gap-2 text-xs"
                    style={{ background: COLORS.surface, borderColor: COLORS.line, color: COLORS.ink }}
                  >
                    {pushStatus === 'default' && (
                      <>
                        <p>Get notified here when a new text comes in, even if the app isn&rsquo;t open.</p>
                        <button
                          onClick={enablePush}
                          className="text-xs px-2.5 py-1.5 rounded-lg text-white self-start"
                          style={{ background: COLORS.moss }}
                        >
                          Turn on notifications
                        </button>
                      </>
                    )}
                    {pushStatus === 'busy' && <p style={{ color: COLORS.inkSoft }}>{pushStage || 'Working on it…'}</p>}
                    {pushStatus === 'error' && (
                      <>
                        <p style={{ color: COLORS.clay }}>Couldn&rsquo;t turn it on: {pushErrorDetail || 'something went wrong'}.</p>
                        <button
                          onClick={enablePush}
                          className="text-xs px-2.5 py-1.5 rounded-lg text-white self-start"
                          style={{ background: COLORS.moss }}
                        >
                          Try again
                        </button>
                      </>
                    )}
                    {pushStatus === 'denied' && (
                      <p>Notifications were turned off for this app in iOS Settings &rarr; Notifications &rarr; Watson SMS. They have to be re-enabled there, not here.</p>
                    )}
                    {pushStatus === 'not-standalone' && (
                      <p>Add this app to your home screen first (Share &rarr; Add to Home Screen), then open it from there to turn on notifications.</p>
                    )}
                    {pushStatus === 'unsupported' && <p>Notifications aren&rsquo;t supported in this browser.</p>}
                  </div>
                )}
              </div>
              )}
              <button
                onClick={() => {
                  const next = !showArchived
                  setShowArchived(next)
                  if (next) loadArchived().catch(() => {})
                }}
                aria-label="Show archived conversations"
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ background: showArchived ? COLORS.tagblueSoft : undefined, color: COLORS.moss }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="5" rx="1" />
                  <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
                  <path d="M10 13h4" />
                </svg>
              </button>
              <button
                onClick={() => setComposeOpen(true)}
                aria-label="New message"
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ color: COLORS.moss }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
              <button
                onClick={() => setView('settings')}
                aria-label="Settings"
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ color: COLORS.moss }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
            </div>
          </div>

          <div className="px-5 pb-3">
            <div
              className="flex items-center gap-2 rounded-[10px] px-2.5 py-1.5"
              style={{ background: COLORS.surfaceAlt }}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" style={{ color: COLORS.inkSoft }} className="flex-none"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                className="bg-transparent outline-none flex-1 text-[17px]"
                style={{ color: COLORS.ink }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="flex-none"
                  style={{ color: COLORS.inkSoft }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.3 13-1.3 1.3-3-3-3 3L7.7 15l3-3-3-3L9 7.7l3 3 3-3L16.3 9l-3 3z" /></svg>
                </button>
              )}
            </div>
          </div>
          {!showArchived && <ThreadFilters value={threadFilter} onChange={setThreadFilter} colors={COLORS} />}
          </div>

          <div
            ref={listScrollRef}
            className="flex-1 overflow-y-auto relative"
            onTouchStart={handleListTouchStart}
            onTouchMove={handleListTouchMove}
            onTouchEnd={handleListTouchEnd}
          >
            <div
              className="absolute left-0 right-0 flex items-center justify-center"
              style={{
                top: 0,
                height: 56,
                transform: `translateY(${pullDistance - 56}px)`,
                transition: pullStartY.current === null ? 'transform 0.2s' : 'none',
              }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke={pullDistance >= PULL_THRESHOLD || refreshing ? COLORS.moss : COLORS.inkSoft}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={refreshing || pullReleased ? 'animate-spin' : ''}
                style={{ transform: refreshing || pullReleased ? undefined : `rotate(${Math.min(pullDistance / PULL_THRESHOLD, 1) * 180}deg)` }}
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </div>
            <div
              style={{
                transform: `translateY(${pullDistance}px)`,
                transition: pullStartY.current === null ? 'transform 0.2s' : 'none',
              }}
            >
            {!showArchived && !query.trim() && attentionLoaded && attentionMembers.some((m) => !m.dismissed) && (
              <button
                onClick={openAttention}
                className="w-full flex items-center gap-3 px-5 py-3 border-b text-left"
                style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: COLORS.clay }} className="flex-none">
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                  <path d="M12 9v4M12 17h.01" />
                </svg>
                <span className="flex-1 text-[17px] font-semibold">At Risk, Critical &amp; Disconnected</span>
                <span aria-hidden="true" style={{ color: COLORS.inkSoft }}>&rsaquo;</span>
              </button>
            )}
            {loading && <div className="px-5 py-6 text-sm" style={{ color: COLORS.inkSoft }}>Loading…</div>}

            {!loading && query.trim() && searchHits.length > 0 && (
              <div className="pb-2">
                <button
                  onClick={() => setHitsOpen((o) => !o)}
                  aria-expanded={hitsOpen}
                  className="w-full flex items-center gap-2 px-5 py-2 text-sm font-medium border-b"
                  style={{ color: COLORS.ink, borderColor: COLORS.line }}
                >
                  <span aria-hidden="true" style={{ color: COLORS.inkSoft }}>{hitsOpen ? '▾' : '▸'}</span>
                  <span className="flex-1 text-left">Keyword matches in messages</span>
                  <span className="text-xs" style={{ color: COLORS.inkSoft }}>{searchHits.length}</span>
                </button>
                {hitsOpen && searchHits.map((h) => (
                  <button
                    key={h.message_id}
                    onClick={() => openThread(h.thread_id)}
                    className="w-full text-left px-5 py-2 border-b flex flex-col gap-0.5"
                    style={{ borderColor: COLORS.line }}
                  >
                    <span className="text-sm font-medium">{h.contact_name || h.phone}</span>
                    <span className="text-xs truncate" style={{ color: COLORS.inkSoft }}>
                      {h.body}
                    </span>
                  </button>
                ))}
                <div className="px-5 pt-2 pb-1 text-xs font-medium" style={{ color: COLORS.inkSoft }}>
                  Conversations
                </div>
              </div>
            )}

            {!loading && (showArchived ? archivedThreads : visibleThreads).length === 0 && (
              <div className="px-5 py-10 text-sm text-center" style={{ color: COLORS.inkSoft }}>
                {showArchived ? 'No archived conversations.' : 'No conversations yet.'}
                {!showArchived && isDev ? ' Use "+ test text" to simulate one.' : ''}
              </div>
            )}
            {(showArchived ? archivedThreads : visibleThreads).map((t) => (
              <ThreadRow
                dark={theme === 'dark'}
                key={t.id}
                thread={t}
                pinned={pinnedIds.includes(t.id)}
                colors={COLORS}
                displayName={displayName}
                fmtTime={fmtTime}
                previewText={previewText}
                onOpen={() => openThread(t.id)}
                onPin={() => togglePin(t.id)}
                onPatch={(patch) => { patchThread(t.id, patch).catch(() => {}) }}
                onAddContact={() => setContactPhoneToSave(t.phone)}
              />
            ))}
            </div>
          </div>
        </div>
      )}

      {/* ---- THREAD VIEW ---- */}
      {view === 'thread' && activeThread && (
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-none flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: COLORS.line }}>
            <button onClick={() => setView('list')} style={{ color: COLORS.moss }} className="flex items-center gap-0.5 text-[17px]" aria-label="Back to Messages">
              <svg width="13" height="22" viewBox="0 0 13 22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M11 2L2 11l9 9" /></svg>
              Messages
            </button>
            <div className="flex-1 text-center">
              {editingGroupName ? (
                <input
                  autoFocus
                  value={groupNameDraft}
                  onChange={(e) => setGroupNameDraft(e.target.value)}
                  onBlur={() => {
                    patchThread(activeThread.id, { group_name: groupNameDraft.trim() || null }).catch(() => {})
                    setEditingGroupName(false)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                    if (e.key === 'Escape') setEditingGroupName(false)
                  }}
                  placeholder="Name this group"
                  className="text-sm font-semibold text-center border-b bg-transparent outline-none w-full"
                  style={{ borderColor: COLORS.line, color: COLORS.ink }}
                />
              ) : (
                <button
                  onClick={() => {
                    if (!activeThread.is_group) return
                    setGroupNameDraft(activeThread.group_name ?? '')
                    setEditingGroupName(true)
                  }}
                  className="text-sm font-semibold"
                  disabled={!activeThread.is_group}
                >
                  {displayName(activeThread)}
                </button>
              )}
              <div className={mono('text-xs')} style={{ color: COLORS.inkSoft }}>
                {activeThread.is_group ? `${activeThread.participants.length} people` : activeThread.phone}
              </div>
              {!activeThread.is_group && !activeThread.contact_name && (
                <button onClick={() => setContactPhoneToSave(activeThread.phone)} className="text-xs font-medium" style={{ color: COLORS.moss }}>Add contact</button>
              )}
              <button
                onClick={() => setAddPersonOpen((o) => !o)}
                className="text-xs font-medium"
                style={{ color: COLORS.moss }}
              >
                + Add person
              </button>
            </div>
            <button
              onClick={manualRefresh}
              disabled={refreshing}
              aria-label="Refresh messages"
              className="w-[45px] h-[45px] rounded-lg flex items-center justify-center disabled:opacity-50 flex-none"
              style={{ color: COLORS.inkSoft }}
            >
              <svg
                width="23"
                height="23"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={refreshing ? 'animate-spin' : ''}
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>
          </div>

          {addPersonOpen && (
            <div className="flex flex-col gap-2 px-4 py-3 border-b" style={{ borderColor: COLORS.line }}>
              <div className="text-xs" style={{ color: COLORS.inkSoft }}>
                {activeThread.is_group
                  ? 'Adds them to this group. They will only see messages sent from now on.'
                  : 'Starts a new group text with this person and the new one.'}
              </div>
              <div className="relative">
                <input
                  value={addPersonName}
                  onChange={(e) => {
                    setAddPersonName(e.target.value)
                    setAddPersonPicked(false)
                  }}
                  placeholder="Name -- search contacts or type your own"
                  className="w-full border rounded-lg px-3 py-2 text-sm"
                  style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
                />
                {addPersonContacts.length > 0 && (
                  <div
                    className="absolute left-0 right-0 top-full mt-1 z-10 rounded-lg border max-h-40 overflow-y-auto flex flex-col"
                    style={{ background: COLORS.surface, borderColor: COLORS.line }}
                  >
                    {addPersonContacts.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => {
                          setAddPersonName(c.name)
                          setAddPersonPhone(c.phone)
                          setAddPersonPicked(true)
                          setAddPersonContacts([])
                        }}
                        className="text-left px-3 py-2 text-sm flex flex-col"
                        style={{ borderBottom: `1px solid ${COLORS.line}` }}
                      >
                        <span>{c.name}</span>
                        <span className={mono('text-xs')} style={{ color: COLORS.inkSoft }}>
                          {c.phone}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                value={addPersonPhone}
                onChange={(e) => setAddPersonPhone(e.target.value)}
                placeholder="Phone number"
                inputMode="tel"
                className="w-full border rounded-lg px-3 py-2 text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
              />
              {addPersonError && (
                <div className="text-xs" style={{ color: COLORS.clay }}>
                  {addPersonError}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  onClick={addPersonToThread}
                  disabled={!addPersonPhone.trim() || addPersonBusy}
                  className="text-sm font-medium px-3 py-2 rounded-lg disabled:opacity-50"
                  style={{ background: COLORS.moss, color: '#fff' }}
                >
                  {addPersonBusy ? 'Adding...' : 'Add'}
                </button>
                <button onClick={closeAddPerson} className="text-sm px-3 py-2" style={{ color: COLORS.inkSoft }}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 px-4 py-2 border-b" style={{ borderColor: COLORS.line }}>
            <button
              onClick={() => patchThread(activeThread.id, { muted: !activeThread.muted })}
              className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border"
              style={{ borderColor: COLORS.line, color: activeThread.muted ? COLORS.clay : COLORS.inkSoft }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                {activeThread.muted && <path d="M2 2l20 20" />}
              </svg>
              {activeThread.muted ? 'Muted' : 'Mute'}
            </button>
            <div className="relative">
              <button
                onClick={() => setShowSnooze((s) => !s)}
                className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border"
                style={{
                  borderColor: COLORS.line,
                  color: activeThread.snoozed_until ? COLORS.tagblue : COLORS.inkSoft,
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 3" />
                </svg>
                {activeThread.snoozed_until ? `Snoozed till ${fmtScheduled(activeThread.snoozed_until)}` : 'Snooze'}
              </button>
              {showSnooze && (
                <div
                  className="absolute left-0 top-9 z-10 w-60 max-w-[calc(100vw-2.5rem)] rounded-xl border p-2 flex flex-col gap-1 text-xs"
                  style={{ background: COLORS.surface, borderColor: COLORS.line, color: COLORS.ink }}
                >
                  {activeThread.snoozed_until && (
                    <button
                      className="text-left px-2 py-1.5 rounded-md"
                      style={{ background: COLORS.tagblueSoft, color: COLORS.ink }}
                      onClick={() => {
                        patchThread(activeThread.id, { snoozed_until: null })
                        setShowSnooze(false)
                      }}
                    >
                      Clear snooze
                    </button>
                  )}
                  {[
                    { label: '3 hours', ms: 3 * 60 * 60 * 1000 },
                    { label: 'Tomorrow 9am', tomorrow9am: true },
                    { label: 'Next week', ms: 7 * 24 * 60 * 60 * 1000 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      className="text-left px-2 py-1.5 rounded-md"
                      style={{ background: COLORS.tagblueSoft, color: COLORS.ink }}
                      onClick={() => {
                        let target: Date
                        if (opt.tomorrow9am) {
                          target = new Date()
                          target.setDate(target.getDate() + 1)
                          target.setHours(9, 0, 0, 0)
                        } else {
                          target = new Date(Date.now() + (opt.ms as number))
                        }
                        patchThread(activeThread.id, { snoozed_until: target.toISOString().slice(0, 19).replace('T', ' ') })
                        setShowSnooze(false)
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                  <input
                    type="datetime-local"
                    value={snoozeAt}
                    min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                    onChange={(e) => setSnoozeAt(e.target.value)}
                    className="rounded-md border px-2 py-1.5"
                    style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                  />
                  <button
                    disabled={!snoozeAt}
                    className="text-left px-2 py-1.5 rounded-md text-white disabled:opacity-40"
                    style={{ background: COLORS.moss }}
                    onClick={() => {
                      const d = new Date(snoozeAt)
                      if (Number.isNaN(d.getTime())) return
                      patchThread(activeThread.id, { snoozed_until: d.toISOString().slice(0, 19).replace('T', ' ') })
                      setShowSnooze(false)
                      setSnoozeAt('')
                    }}
                  >
                    Snooze until picked time
                  </button>
                </div>
              )}
            </div>
            <button
              onClick={() => patchThread(activeThread.id, { state: activeThread.state === 'archived' ? 'open' : 'archived' })}
              className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border"
              style={{ color: COLORS.moss }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="5" rx="1" />
                <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
                <path d="M10 13h4" />
              </svg>
              {activeThread.state === 'archived' ? 'Unarchive' : 'Archive'}
            </button>
          </div>

          {context?.matched && (
            <div
              className="mx-4 mt-2 rounded-2xl border overflow-hidden relative"
              style={{ borderColor: COLORS.line, background: COLORS.surface }}
            >
              <button
                onClick={toggleContextCollapsed}
                className="w-full flex items-center gap-2 px-3 py-2"
                aria-expanded={!contextCollapsed}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="flex-none transition-transform"
                  style={{ color: COLORS.inkSoft, transform: contextCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)' }}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
                <span
                  className="text-[10px] font-semibold uppercase tracking-wide"
                  style={{ color: COLORS.inkSoft, letterSpacing: '0.06em' }}
                >
                  Pastoral context
                </span>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setShowSettings((s) => !s)
                }}
                aria-label="Choose what shows here"
                className="absolute right-2 top-2 w-7 h-7 rounded-full flex items-center justify-center"
                style={{ color: COLORS.inkSoft }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
              {!contextCollapsed && (
                <div
                  className="px-3 pb-3 pt-1 grid grid-cols-2 gap-x-3 gap-y-2 text-xs border-t"
                  style={{ borderColor: COLORS.line }}
                >
                  {((contextFields.last_attended && context.last_attended_summary) || typeof context.weeks_attended_last_8 === 'number') && (
                    <div className="col-span-2 text-sm" style={{ color: COLORS.ink }}>
                      {contextFields.last_attended && context.last_attended_summary}
                      {typeof context.weeks_attended_last_8 === 'number' &&
                        ` ${context.name?.split(' ')[0] ?? 'They'} ${
                          context.weeks_attended_last_8 === 0
                            ? "hasn't attended any of the last 8 weeks."
                            : `has attended ${context.weeks_attended_last_8} of the last 8 weeks.`
                        }`}
                    </div>
                  )}
                  {buildContextEntries(context, contextFields).map((entry) => (
                    <div key={entry.key} className={entry.full ? 'col-span-2' : undefined}>
                      <div
                        className="text-[10px] font-medium uppercase tracking-wide mb-0.5"
                        style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}
                      >
                        {entry.label}
                      </div>
                      <div className="whitespace-pre-line" style={{ color: COLORS.ink }}>{entry.value}</div>
                    </div>
                  ))}
                </div>
              )}
              {showSettings && (
                <div
                  className="absolute right-2 top-8 z-10 w-52 rounded-xl border p-2 flex flex-col gap-1 text-xs"
                  style={{ background: COLORS.surface, borderColor: COLORS.line, color: COLORS.ink }}
                >
                  <span className="px-1 pb-1 font-medium">Show in this panel:</span>
                  {CONTEXT_FIELDS.map((f) => (
                    <label key={f.key} className="flex items-center gap-2 px-1 py-1">
                      <input
                        type="checkbox"
                        checked={contextFields[f.key]}
                        onChange={(e) => saveContextFields({ ...contextFields, [f.key]: e.target.checked })}
                      />
                      {f.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          {context && !context.matched && !activeThread.is_group && (
            <div
              className="mx-4 mt-2 rounded-2xl border px-3 py-2 relative"
              style={{ borderColor: COLORS.line, background: COLORS.surface }}
            >
              {!showLinkMember ? (
                <button
                  onClick={() => setShowLinkMember(true)}
                  className="w-full flex items-center gap-2 text-xs"
                  style={{ color: COLORS.inkSoft }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M22 11h-6M19 8v6" />
                  </svg>
                  This number isn&rsquo;t linked to anyone &mdash; link to a member
                </button>
              ) : (
                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium" style={{ color: COLORS.ink }}>
                      Link this number to
                    </span>
                    <button
                      onClick={() => {
                        setShowLinkMember(false)
                        setLinkMemberQuery('')
                        setLinkMemberResults([])
                        setLinkConflict(null)
                        setLinkError(null)
                      }}
                      style={{ color: COLORS.inkSoft }}
                    >
                      Cancel
                    </button>
                  </div>
                  {linkError && <div style={{ color: COLORS.clay }}>{linkError}</div>}
                  {linkConflict ? (
                    <div className="flex flex-col gap-2">
                      <div style={{ color: COLORS.ink }}>
                        <strong>{linkConflict.memberName}</strong> already has {linkConflict.existingPhone} on file. Replace it with {linkConflict.newPhone}, or keep both?
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          disabled={linking}
                          onClick={() =>
                            activeThread &&
                            linkToMember(activeThread.id, { id: linkConflict.memberId, name: linkConflict.memberName, phone: linkConflict.existingPhone }, 'overwrite')
                          }
                          className="px-2.5 py-1 rounded-lg text-white disabled:opacity-50"
                          style={{ background: COLORS.clay }}
                        >
                          Replace it
                        </button>
                        <button
                          disabled={linking}
                          onClick={() =>
                            activeThread &&
                            linkToMember(activeThread.id, { id: linkConflict.memberId, name: linkConflict.memberName, phone: linkConflict.existingPhone }, 'keep_both')
                          }
                          className="px-2.5 py-1 rounded-lg text-white disabled:opacity-50"
                          style={{ background: COLORS.moss }}
                        >
                          Keep both
                        </button>
                        <button onClick={() => setLinkConflict(null)} style={{ color: COLORS.inkSoft }}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <input
                        autoFocus
                        value={linkMemberQuery}
                        onChange={(e) => setLinkMemberQuery(e.target.value)}
                        placeholder="Search members by name"
                        className="rounded-lg border px-2.5 py-1.5 outline-none"
                        style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                      />
                      {linkMemberResults.length > 0 && (
                        <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
                          {linkMemberResults.map((m) => (
                            <button
                              key={m.id}
                              disabled={linking}
                              onClick={() => activeThread && linkToMember(activeThread.id, m, 'ask')}
                              className="text-left px-2 py-1.5 rounded-lg disabled:opacity-50"
                              style={{ background: COLORS.surfaceAlt, color: COLORS.ink }}
                            >
                              {m.name}
                              {m.phone && <span style={{ color: COLORS.inkSoft }}> &middot; has {m.phone} on file</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {activeThread.highlight_note && (
            <div
              className="flex items-center justify-between gap-2 px-4 py-2 text-sm font-medium border-b"
              style={{ background: COLORS.claySoft, color: COLORS.clay, borderColor: COLORS.line }}
            >
              <span>{activeThread.highlight_note}</span>
              <button
                onClick={() => patchThread(activeThread.id, { highlight_note: null })}
                aria-label="Dismiss note"
                className="text-xs font-semibold flex-none px-1.5"
                style={{ color: COLORS.clay }}
              >
                Dismiss
              </button>
            </div>
          )}

          <ThreadMessages
            key={activeThread.id}
            messages={messages}
            phone={activeThread.phone}
            isGroup={activeThread.is_group}
            colors={COLORS}
            scrollRef={messagesScrollRef}
            outgoingInk={theme === 'dark' ? '#000000' : '#FFFFFF'}
            formatTime={fmtClock}
            formatDay={fmtDayLabel}
            renderBody={(message) => (message.direction === 'in' && reactionEmoji(message.body)) || linkifyBody(message.body)}
            onImageLoad={scrollMessagesToBottom}
          />

          {scheduled.length > 0 && (
            <div className="px-4 pb-2 flex flex-col gap-1.5">
              {scheduled.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-1.5 text-xs"
                  style={{
                    borderColor: s.status === 'failed' ? COLORS.clay : COLORS.tagblue,
                    color: s.status === 'failed' ? COLORS.clay : COLORS.tagblue,
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden>
                    {s.status === 'failed' ? (
                      <>
                        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                        <path d="M12 9v4M12 17h.01" />
                      </>
                    ) : (
                      <>
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7v5l3 3" />
                      </>
                    )}
                  </svg>
                  <span className="flex-1 truncate" style={{ color: COLORS.ink }}>
                    {s.body}
                  </span>
                  <span className="flex-none">
                    {s.status === 'failed' ? `failed: ${s.error || 'send failed'}` : fmtScheduled(s.send_at)}
                  </span>
                  <button onClick={() => editScheduled(s)} aria-label="Edit scheduled message" className="flex-none px-1">
                    ✎
                  </button>
                  <button onClick={() => cancelScheduled(s.id)} aria-label="Cancel scheduled message" className="flex-none px-1">
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col gap-2">
            <TemplatePicker body={compose} open={showTemplates} templates={templates} colors={COLORS} onPick={applyTemplate} />
            {!editingScheduledId && showSchedule && <SchedulePresets
              onSelect={(value) => { setScheduleAt(value); setShowSchedule(true) }}
              onPickTime={() => { setScheduleAt(''); setShowSchedule(true) }}
              colors={COLORS}
            />}
            {showSchedule && (
              <div className="flex flex-col gap-2 rounded-lg border p-2" style={{ borderColor: COLORS.line }}>
                <label className="text-xs" style={{ color: COLORS.inkSoft }}>
                  {editingScheduledId ? 'Edit send time:' : 'Send this message at:'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="sms-schedule-time"
                    type="datetime-local"
                    value={scheduleAt}
                    min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                    onChange={(e) => setScheduleAt(e.target.value)}
                    className="flex-1 rounded-lg border px-2 py-1.5 text-sm"
                    style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                  />
                  <button
                    onClick={scheduleSend}
                    disabled={!compose.trim() || !scheduleAt || scheduling}
                    className="text-xs font-medium px-3 py-1.5 rounded-lg text-white disabled:opacity-40 flex-none"
                    style={{ background: COLORS.moss }}
                  >
                    {editingScheduledId ? 'Save' : 'Schedule'}
                  </button>
                </div>
              </div>
            )}
            {attachedImage && (
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={attachedImage.dataUrl} alt="Attached" className="w-14 h-14 rounded-lg object-cover" />
                <button onClick={() => setAttachedImage(null)} className="text-xs" style={{ color: COLORS.inkSoft }}>
                  Remove photo
                </button>
              </div>
            )}
            {showGifs && (
              <GifPicker colors={COLORS} onClose={() => setShowGifs(false)} onPick={(image) => { setAttachedImage(image); setShowGifs(false) }} />
            )}
            <div className="flex items-end gap-2">
            <div className="relative flex items-center gap-2">
              <button
                type="button"
                onClick={() => setComposerMenuOpen((o) => !o)}
                aria-label="Add photo, template, or schedule"
                aria-expanded={composerMenuOpen}
                className="w-9 h-9 rounded-full flex-none flex items-center justify-center"
                style={{ background: COLORS.surfaceAlt, color: COLORS.moss }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              </button>
              {composerMenuOpen && (
                <div className="absolute bottom-11 left-0 z-20 w-52 rounded-2xl overflow-hidden shadow-lg text-[17px]" style={{ background: COLORS.surface, color: COLORS.moss }}>
                  <label className="flex items-center w-full px-4 py-3 cursor-pointer" style={{ borderBottom: `0.5px solid ${COLORS.line}` }}>
                    Photo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        setComposerMenuOpen(false)
                        if (file) attachImage(file)
                        e.target.value = ''
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => { setComposerMenuOpen(false); setShowGifs(true) }}
                    className="flex items-center w-full px-4 py-3 text-left"
                    style={{ borderBottom: `0.5px solid ${COLORS.line}` }}
                  >
                    GIF
                  </button>
                  <button
                    type="button"
                    onClick={() => { setComposerMenuOpen(false); setShowTemplates((s) => !s) }}
                    className="flex items-center w-full px-4 py-3 text-left"
                    style={{ borderBottom: `0.5px solid ${COLORS.line}` }}
                  >
                    Template
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setComposerMenuOpen(false)
                      if (editingScheduledId) {
                        setEditingScheduledId(null)
                        setScheduleAt('')
                        updateCompose('')
                      }
                      setShowSchedule((s) => !s)
                    }}
                    aria-label="Schedule for later"
                    className="flex items-center w-full px-4 py-3 text-left"
                  >
                    Schedule
                  </button>
                </div>
              )}
            </div>
              <textarea
                ref={composeGrowRef}
                value={compose}
                onChange={(e) => updateCompose(e.target.value)}
                onKeyDown={(e) => {
                  // Desktop-browser convenience: Enter sends, Shift+Enter
                  // still inserts a newline. isComposing guards against IME
                  // (e.g. Japanese/Chinese input) committing text with Enter.
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !isTouchDevice()) {
                    e.preventDefault()
                    if ((compose.trim() || attachedImage) && !sending) send()
                  }
                }}
                placeholder="Message"
                rows={1}
                className="flex-1 rounded-[18px] px-3.5 py-[7px] text-[17px] leading-[1.3] outline-none resize-none overflow-y-auto"
                style={{ border: `0.5px solid ${COLORS.line}`, background: COLORS.surfaceAlt, color: COLORS.ink, maxHeight: 132 }}
              />
              <button
                onClick={fixSpelling}
                disabled={!compose.trim() || spellchecking}
                aria-label="Fix spelling"
                className="w-9 h-9 rounded-full flex-none flex items-center justify-center disabled:opacity-40"
                style={{ color: COLORS.moss }}
              >
                {spellchecking ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="animate-spin">
                    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </button>
              {(compose.trim() || attachedImage) && (
                <button
                  onClick={send}
                  disabled={sending}
                  className="w-9 h-9 rounded-full flex-none flex items-center justify-center text-white disabled:opacity-40"
                  style={{ background: COLORS.moss }}
                  aria-label="Send"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                </button>
              )}
            </div>
            <SegmentCounter body={compose} color={COLORS.inkSoft} />
          </div>
        </div>
      )}

      {/* ---- BROADCAST VIEW ---- */}
      {view === 'broadcast' && broadcastStep === 'compose' && (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: COLORS.line }}>
            <button onClick={() => setView('settings')} style={{ color: COLORS.moss }} className="font-medium text-sm">
              ← Settings
            </button>
            <h2 className={fraunces('flex-1 text-center text-sm font-semibold')}>Broadcast</h2>
            <div className="w-16" />
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5">
            {savedGroups.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                  Saved groups
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => pickSavedGroup(null)}
                    className="text-xs font-medium px-2.5 py-1 rounded-full border"
                    style={
                      selectedGroupId === null
                        ? { background: COLORS.moss, borderColor: COLORS.moss, color: 'white' }
                        : { borderColor: COLORS.line, color: COLORS.ink }
                    }
                  >
                    New group
                  </button>
                  {savedGroups.map((g) => (
                    <button
                      key={g.id}
                      onClick={() => pickSavedGroup(g.id)}
                      className="text-xs font-medium px-2.5 py-1 rounded-full border"
                      style={
                        selectedGroupId === g.id
                          ? { background: COLORS.moss, borderColor: COLORS.moss, color: 'white' }
                          : { borderColor: COLORS.line, color: COLORS.ink }
                      }
                    >
                      {g.name} ({g.recipient_count})
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                Who gets it
              </h3>
              <div className="flex gap-1.5">
                <button
                  onClick={() => {
                    setSelectedGroupId(null)
                    setAudienceMode('filtered')
                  }}
                  className="flex-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border"
                  style={
                    audienceMode === 'filtered'
                      ? { background: COLORS.moss, borderColor: COLORS.moss, color: 'white' }
                      : { borderColor: COLORS.line, color: COLORS.ink }
                  }
                >
                  Filtered group
                </button>
                <button
                  onClick={() => {
                    setSelectedGroupId(null)
                    setAudienceMode('manual')
                  }}
                  className="flex-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border"
                  style={
                    audienceMode === 'manual'
                      ? { background: COLORS.moss, borderColor: COLORS.moss, color: 'white' }
                      : { borderColor: COLORS.line, color: COLORS.ink }
                  }
                >
                  Just these people
                </button>
              </div>
              {audienceMode === 'filtered' && isEveryone && (
                <p className="text-xs" style={{ color: COLORS.inkSoft }}>
                  No filters selected — this is everyone (active members with a phone on file).
                </p>
              )}
              {audienceMode === 'filtered' && (['deacons', 'teams', 'roles', 'campuses'] as const).map((dim) => {
                const labels: Record<typeof dim, string> = {
                  deacons: 'Deacon group',
                  teams: 'Serving team',
                  roles: 'Leadership role',
                  campuses: 'Campus',
                } as Record<typeof dim, string>
                const selected = { deacons: selDeacons, teams: selTeams, roles: selRoles, campuses: selCampuses }[dim]
                const setSelected = { deacons: setSelDeacons, teams: setSelTeams, roles: setSelRoles, campuses: setSelCampuses }[dim]
                const options = groupOptions?.[dim] ?? []
                if (options.length === 0) return null
                return (
                  <div key={dim} className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium" style={{ color: COLORS.inkSoft }}>{labels[dim]}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {options.map((opt) => (
                        <button
                          key={opt}
                          onClick={() => toggleDim(selected, setSelected, opt)}
                          className="text-xs px-2.5 py-1 rounded-full border"
                          style={
                            selected.includes(opt)
                              ? { background: COLORS.tagblueSoft, borderColor: COLORS.tagblue, color: COLORS.tagblue }
                              : { borderColor: COLORS.line, color: COLORS.inkSoft }
                          }
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
              {audienceMode === 'filtered' && (groupOptions?.events?.length ?? 0) > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium" style={{ color: COLORS.inkSoft }}>Event: RSVP'd / signed up</span>
                  {renderEventChips(selEvents, toggleEvent, 'rsvp')}
                  {selEvents.length > 0 && (
                    <p className="text-xs" style={{ color: COLORS.inkSoft }}>
                      Signups for the selected event(s) are included regardless of active/inactive status.
                    </p>
                  )}
                  <span className="text-xs font-medium mt-1" style={{ color: COLORS.inkSoft }}>Event: NOT RSVP'd yet</span>
                  {renderEventChips(selEventsNot, toggleEventNot, 'not')}
                  {selEventsNot.length > 0 && (
                    <p className="text-xs" style={{ color: COLORS.inkSoft }}>
                      Invited people with no RSVP on file (a "no" counts as a response). The banquet uses the active servant roster.
                    </p>
                  )}
                </div>
              )}
              {audienceMode === 'filtered' && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium" style={{ color: COLORS.inkSoft }}>Gender (narrows the above)</span>
                  <div className="flex flex-wrap gap-1.5">
                    {([['', 'Everyone'], ['male', 'Males only'], ['female', 'Females only']] as const).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => {
                          setSelectedGroupId(null)
                          setSelGender(val)
                        }}
                        className="text-xs px-2.5 py-1 rounded-full border"
                        style={
                          selGender === val
                            ? { background: COLORS.tagblueSoft, borderColor: COLORS.tagblue, color: COLORS.tagblue }
                            : { borderColor: COLORS.line, color: COLORS.inkSoft }
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {audienceMode === 'filtered' && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium" style={{ color: COLORS.inkSoft }}>Attendance (narrows the above)</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {([['', 'Any'], ['attended', 'Attended'], ['not_attended', 'Have not attended']] as const).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => {
                          setSelectedGroupId(null)
                          setAttMode(val)
                        }}
                        className="text-xs px-2.5 py-1 rounded-full border"
                        style={
                          attMode === val
                            ? { background: COLORS.tagblueSoft, borderColor: COLORS.tagblue, color: COLORS.tagblue }
                            : { borderColor: COLORS.line, color: COLORS.inkSoft }
                        }
                      >
                        {label}
                      </button>
                    ))}
                    {attMode && (
                      <span className="flex items-center gap-1 text-xs" style={{ color: COLORS.inkSoft }}>
                        in the last
                        <input
                          type="number"
                          min={1}
                          max={104}
                          value={attWeeks}
                          onChange={(e) => {
                            setSelectedGroupId(null)
                            setAttWeeks(Math.max(1, Math.min(104, parseInt(e.target.value) || 1)))
                          }}
                          className="w-14 text-xs px-1.5 py-1 rounded border"
                          style={{ borderColor: COLORS.line, color: COLORS.ink }}
                        />
                        weeks
                      </span>
                    )}
                  </div>
                </div>
              )}
              {audienceMode === 'filtered' && (
                <label className="flex items-center gap-2 text-xs" style={{ color: COLORS.inkSoft }}>
                  <input
                    type="checkbox"
                    checked={broadcastActiveOnly}
                    onChange={(e) => {
                      setSelectedGroupId(null)
                      setBroadcastActiveOnly(e.target.checked)
                    }}
                  />
                  Active members only
                </label>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                {audienceMode === 'manual' ? 'People to text' : 'Add specific people to the group'}
              </h3>
              <div className="relative">
                <input
                  value={manualQuery}
                  onChange={(e) => setManualQuery(e.target.value)}
                  placeholder="Search by name…"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                />
                {manualResults.length > 0 && (
                  <div
                    className="absolute z-10 mt-1 w-full rounded-lg border shadow-sm max-h-48 overflow-y-auto"
                    style={{ borderColor: COLORS.line, background: COLORS.surface }}
                  >
                    {manualResults.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => addManualRecipient(c)}
                        className="w-full text-left px-3 py-2 text-sm"
                        style={{ color: COLORS.ink }}
                      >
                        {c.name} <span style={{ color: COLORS.inkSoft }}>{c.phone}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {manualRecipients.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {manualRecipients.map((m) => (
                    <span
                      key={m.phone}
                      className="text-xs px-2.5 py-1 rounded-full border flex items-center gap-1.5"
                      style={{ borderColor: COLORS.line, color: COLORS.ink }}
                    >
                      {m.name || m.phone}
                      <button onClick={() => removeManualRecipient(m.phone)} aria-label={`Remove ${m.name || m.phone}`}>✕</button>
                    </span>
                  ))}
                </div>
              )}
            </section>

            <div
              className="rounded-2xl border p-3 flex items-center justify-between text-sm font-medium"
              style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
            >
              <span>Recipients</span>
              <span style={{ color: COLORS.moss }}>
                {broadcastPreviewLoading ? '…' : (broadcastPreview?.recipient_count ?? 0)}
              </span>
            </div>

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                Message
              </h3>
              <textarea
                ref={broadcastBodyGrowRef}
                value={broadcastBody}
                onChange={(e) => setBroadcastBody(e.target.value)}
                placeholder="Write your own exact wording — this goes out as-is, to every recipient"
                rows={3}
                className="rounded-2xl border px-3.5 py-2.5 text-sm outline-none resize-none overflow-y-auto"
                style={{ borderColor: broadcastBody ? COLORS.moss : COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
              />
              <span
                className="self-end text-xs"
                style={{ color: broadcastBody.length > 160 ? COLORS.clay : COLORS.inkSoft }}
              >
                {broadcastBody.length} / 160 characters
              </span>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                Send at
              </h3>
              <input
                type="datetime-local"
                value={broadcastSendAt}
                min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                onChange={(e) => setBroadcastSendAt(e.target.value)}
                className="rounded-lg border px-3 py-2 text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
              />
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                How fast
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { label: 'Quick', value: null, hint: 'a few minutes' },
                  { label: 'A few hours', value: 4, hint: '~4h' },
                  { label: 'Across the day', value: 10, hint: '~10h, quiet hours respected' },
                ] as const).map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => setSpreadHours(opt.value)}
                    className="text-xs font-medium px-2.5 py-1.5 rounded-lg border"
                    style={
                      spreadHours === opt.value
                        ? { background: COLORS.moss, borderColor: COLORS.moss, color: 'white' }
                        : { borderColor: COLORS.line, color: COLORS.ink }
                    }
                  >
                    {opt.label}
                  </button>
                ))}
                <div className="flex items-center gap-1.5 text-xs" style={{ color: COLORS.inkSoft }}>
                  <span>or</span>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    max={72}
                    placeholder="hours"
                    value={spreadHours !== null && spreadHours !== 4 && spreadHours !== 10 ? spreadHours : ''}
                    onChange={(e) => {
                      const raw = e.target.value
                      if (raw === '') {
                        setSpreadHours(null)
                        return
                      }
                      const n = Number(raw)
                      if (!Number.isFinite(n) || n <= 0) return
                      setSpreadHours(n)
                    }}
                    className="w-16 rounded-lg border px-2 py-1 text-xs"
                    style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                  />
                  <span>custom hours</span>
                </div>
              </div>
              <p className="text-xs" style={{ color: COLORS.inkSoft }}>
                {spreadHours
                  ? `Sent one at a time, spread over about ${spreadHours}h, never between 9pm-8am — the more this reads as you individually texting people through the day, the less it looks like a mass blast to your carrier.`
                  : 'Sent one at a time, a few seconds to under a minute apart — fine for a small group, but a big send this fast can start to look like bulk messaging.'}
              </p>
            </section>

            {broadcastError && (
              <p className="text-xs font-medium" style={{ color: '#B4443A' }}>{broadcastError}</p>
            )}

            <button
              onClick={goToReview}
              className="text-sm font-semibold px-4 py-3 rounded-2xl text-white"
              style={{ background: COLORS.moss }}
            >
              Review recipients →
            </button>
          </div>
        </div>
      )}

      {view === 'broadcast' && broadcastStep === 'review' && (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: COLORS.line }}>
            <button onClick={() => setBroadcastStep('compose')} style={{ color: COLORS.moss }} className="font-medium text-sm">
              ← Edit
            </button>
            <h2 className={fraunces('flex-1 text-center text-sm font-semibold')}>Confirm broadcast</h2>
            <div className="w-16" />
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
            <div className="rounded-2xl border p-3 flex flex-col gap-2" style={{ borderColor: COLORS.line, background: COLORS.surface }}>
              <p className="text-sm whitespace-pre-wrap" style={{ color: COLORS.ink }}>{broadcastBody}</p>
              <p className="text-xs" style={{ color: COLORS.inkSoft }}>
                Sends {broadcastSendAt ? fmtScheduled(new Date(broadcastSendAt).toISOString().slice(0, 19).replace('T', ' ')) : ''}
              </p>
            </div>

            <div className="flex items-center justify-between text-sm font-medium">
              <span style={{ color: COLORS.ink }}>{finalRecipientCount} recipients</span>
              {removedPhones.size > 0 && (
                <span className="text-xs" style={{ color: COLORS.inkSoft }}>{removedPhones.size} removed</span>
              )}
            </div>
            {finalRecipientCount > 1 && (
              <p className="text-xs -mt-2" style={{ color: COLORS.inkSoft }}>
                Sent one at a time, at random intervals, over {estimateSpreadLabel(finalRecipientCount, spreadHours)} — not all at
                once, so this doesn&rsquo;t read as a mass text.
              </p>
            )}

            <div className="flex flex-col gap-1 rounded-2xl border p-2 max-h-80 overflow-y-auto" style={{ borderColor: COLORS.line }}>
              {reviewRecipients.map((r) => {
                const removed = removedPhones.has(r.phone)
                return (
                  <div
                    key={r.phone}
                    className="flex items-center justify-between px-2 py-1.5 text-sm rounded-lg"
                    style={{ opacity: removed ? 0.45 : 1 }}
                  >
                    <span style={{ color: COLORS.ink, textDecoration: removed ? 'line-through' : 'none' }}>
                      {r.contact_name || r.phone}
                    </span>
                    <button
                      onClick={() => toggleRemoved(r.phone)}
                      className="text-xs font-medium px-2 py-0.5 rounded-full border"
                      style={{ color: COLORS.moss }}
                    >
                      {removed ? 'Undo' : 'Remove'}
                    </button>
                  </div>
                )
              })}
            </div>

            {!selectedGroupId && (
              <label className="flex flex-col gap-2 rounded-2xl border p-3" style={{ borderColor: COLORS.line }}>
                <span className="flex items-center gap-2 text-sm" style={{ color: COLORS.ink }}>
                  <input type="checkbox" checked={saveAsGroup} onChange={(e) => setSaveAsGroup(e.target.checked)} />
                  Save this group for reuse
                </span>
                {saveAsGroup && (
                  <input
                    value={saveGroupName}
                    onChange={(e) => setSaveGroupName(e.target.value)}
                    placeholder="Group name"
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                  />
                )}
              </label>
            )}

            {broadcastError && (
              <p className="text-xs font-medium" style={{ color: '#B4443A' }}>{broadcastError}</p>
            )}

            <button
              onClick={confirmBroadcast}
              disabled={broadcastScheduling || finalRecipientCount === 0}
              className="text-sm font-semibold px-4 py-3 rounded-2xl text-white disabled:opacity-40"
              style={{ background: COLORS.moss }}
            >
              {broadcastScheduling ? 'Scheduling…' : `Schedule broadcast to ${finalRecipientCount}`}
            </button>
          </div>
        </div>
      )}

      {/* ---- SCHEDULED MESSAGES VIEW ---- */}
      {view === 'scheduledList' && (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: COLORS.line }}>
            <button onClick={() => setView('settings')} style={{ color: COLORS.moss }} className="font-medium text-sm">
              ← Settings
            </button>
            <h2 className={fraunces('flex-1 text-center text-sm font-semibold')}>Scheduled messages</h2>
            <div className="w-16" />
          </div>
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2">
            {allScheduledLoaded && allScheduled.length === 0 && (
              <p className="text-sm text-center py-8" style={{ color: COLORS.inkSoft }}>No scheduled messages.</p>
            )}
            {allScheduled.map((s) => (
              <div key={s.id} className="rounded-2xl border p-3 flex flex-col gap-1.5" style={{ borderColor: COLORS.line, background: COLORS.surface }}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold" style={{ color: COLORS.ink }}>{s.thread_name}</span>
                  <span className="text-xs" style={{ color: COLORS.inkSoft }}>{fmtScheduled(s.send_at)}</span>
                </div>
                {editAllId === s.id ? (
                  <div className="flex flex-col gap-2">
                    <textarea
                      value={editAllText}
                      onChange={(e) => setEditAllText(e.target.value)}
                      rows={3}
                      className="rounded-lg border px-3 py-2 text-sm"
                      style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                    />
                    <input
                      type="datetime-local"
                      value={editAllAt}
                      onChange={(e) => setEditAllAt(e.target.value)}
                      className="rounded-lg border px-3 py-2 text-sm"
                      style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                    />
                    {editAllError && <p className="text-xs" style={{ color: '#B4443A' }}>{editAllError}</p>}
                    <div className="flex items-center gap-3 text-xs">
                      <button onClick={saveEditAll} disabled={editAllSaving} className="font-medium px-3 py-1.5 rounded-lg" style={{ background: COLORS.moss, color: '#fff' }}>
                        {editAllSaving ? 'Saving…' : 'Save'}
                      </button>
                      <button onClick={() => setEditAllId(null)} style={{ color: COLORS.inkSoft }}>Never mind</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-sm" style={{ color: COLORS.ink }}>{s.body}</p>
                    {s.status === 'failed' && <p className="text-xs" style={{ color: '#B4443A' }}>{s.error || 'Send failed'}</p>}
                    <div className="flex items-center gap-4 text-xs">
                      <button onClick={() => startEditAll(s)} className="font-medium" style={{ color: COLORS.moss }}>Edit</button>
                      <button onClick={() => deleteAll(s.id)} className="font-medium" style={{ color: '#B4443A' }}>Delete</button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---- BROADCAST HISTORY VIEW ---- */}
      {view === 'broadcastHistory' && (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: COLORS.line }}>
            <button onClick={() => setView('settings')} style={{ color: COLORS.moss }} className="font-medium text-sm">
              ← Settings
            </button>
            <h2 className={fraunces('flex-1 text-center text-sm font-semibold')}>Broadcast history</h2>
            <div className="w-16" />
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2">
            {broadcastsLoading && <p className="text-sm text-center py-8" style={{ color: COLORS.inkSoft }}>Loading…</p>}
            {!broadcastsLoading && broadcasts.length === 0 && (
              <p className="text-sm text-center py-8" style={{ color: COLORS.inkSoft }}>No broadcasts yet.</p>
            )}
            {broadcasts.map((b) => {
              const statusColor =
                b.status === 'sent' ? COLORS.moss
                : b.status === 'failed' ? '#B4443A'
                : b.status === 'canceled' ? COLORS.inkSoft
                : COLORS.clay
              return (
                <div key={b.id} className="rounded-2xl border p-3 flex flex-col gap-1.5" style={{ borderColor: COLORS.line, background: COLORS.surface }}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: statusColor }}>{b.status}</span>
                    <span className="text-xs" style={{ color: COLORS.inkSoft }}>{fmtScheduled(b.send_at)}</span>
                  </div>
                  <p className="text-sm line-clamp-2" style={{ color: COLORS.ink }}>{b.body}</p>
                  <div className="flex items-center justify-between text-xs" style={{ color: COLORS.inkSoft }}>
                    <span>
                      {b.group_name || 'Ad-hoc group'} · {b.recipient_count} recipients
                      {(b.status === 'sending' || b.status === 'sent' || b.status === 'failed') && ` (${b.sent_count} sent${b.failed_count ? `, ${b.failed_count} failed` : ''})`}
                    </span>
                    {b.status === 'scheduled' && (
                      <span className="flex items-center gap-3">
                        <button onClick={() => startEditBroadcast(b)} className="font-medium" style={{ color: COLORS.moss }}>
                          Edit time
                        </button>
                        <button onClick={() => cancelBroadcast(b.id)} className="font-medium" style={{ color: '#B4443A' }}>
                          Cancel
                        </button>
                      </span>
                    )}
                  </div>
                  {b.status === 'scheduled' && editingBroadcastId === b.id && (
                    <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: COLORS.line }}>
                      <input
                        type="datetime-local"
                        value={editBroadcastAt}
                        min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                        onChange={(e) => setEditBroadcastAt(e.target.value)}
                        className="rounded-lg border px-3 py-2 text-sm"
                        style={{ borderColor: COLORS.line, background: COLORS.surfaceAlt, color: COLORS.ink }}
                      />
                      {editBroadcastError && <p className="text-xs" style={{ color: '#B4443A' }}>{editBroadcastError}</p>}
                      <div className="flex items-center gap-3 text-xs">
                        <button
                          onClick={saveBroadcastTime}
                          disabled={editBroadcastSaving}
                          className="font-medium px-3 py-1.5 rounded-lg"
                          style={{ background: COLORS.moss, color: '#fff' }}
                        >
                          {editBroadcastSaving ? 'Saving…' : 'Save time'}
                        </button>
                        <button onClick={() => setEditingBroadcastId(null)} style={{ color: COLORS.inkSoft }}>
                          Never mind
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ---- TEMPLATES VIEW ---- */}
      {view === 'templates' && (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: COLORS.line }}>
            <button
              onClick={() => {
                setView('settings')
                setAddingTemplate(false)
              }}
              style={{ color: COLORS.moss }}
              className="font-medium text-sm"
            >
              ← Settings
            </button>
            <h2 className={fraunces('flex-1 text-center text-sm font-semibold')}>Saved templates</h2>
            <button
              onClick={() => setAddingTemplate((s) => !s)}
              aria-label="Add a new template"
              className="text-xs font-medium px-2.5 py-1.5 rounded-lg border"
              style={{ borderColor: COLORS.moss, color: COLORS.moss }}
            >
              + New
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
            <p className="text-xs" style={{ color: COLORS.inkSoft }}>
              These are your words. Watson only merges a name into them when you choose to use one — it never writes new phrasing.
            </p>
            {addingTemplate && (
              <NewTemplateCard
                colors={COLORS}
                onCreate={async (label, body) => {
                  await createTemplate(label, body)
                  setAddingTemplate(false)
                }}
                onCancel={() => setAddingTemplate(false)}
              />
            )}
            {templates.map((t) => (
              <TemplateCard key={t.id} colors={COLORS} template={t} onSave={(body) => saveTemplate(t.id, body)} />
            ))}
          </div>
        </div>
      )}

      {/* ---- SETTINGS VIEW ---- */}
      {view === 'contacts' && <ContactsPanel colors={COLORS} onBack={() => setView('list')} onSaved={contactSaved} onDeleted={contactDeleted} />}

      {view === 'settings' && (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: COLORS.line }}>
            <button onClick={() => setView('list')} style={{ color: COLORS.moss }} className="flex items-center gap-0.5 text-[17px]" aria-label="Back to Messages">
              <svg width="13" height="22" viewBox="0 0 13 22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M11 2L2 11l9 9" /></svg>
              Messages
            </button>
            <h2 className={fraunces('flex-1 text-center text-sm font-semibold')}>Settings</h2>
            <div className="w-16" />
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-6">
            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                Appearance
              </h3>
              <div className="rounded-2xl border p-3 flex flex-col gap-3" style={{ borderColor: COLORS.line, background: COLORS.surface }}>
                <div className="flex items-center justify-between">
                  <span className="text-sm">Mode</span>
                  <button
                    onClick={toggleTheme}
                    className="flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full border"
                    style={{ color: COLORS.moss }}
                  >
                    {theme === 'dark' ? (
                      <>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="4" />
                          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                        </svg>
                        Dark
                      </>
                    ) : (
                      <>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
                        </svg>
                        Light
                      </>
                    )}
                  </button>
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    onClick={toggleThemeOpen}
                    aria-expanded={themeOpen}
                    className="flex items-center justify-between text-sm w-full"
                  >
                    <span>Theme</span>
                    <span className="flex items-center gap-2" style={{ color: COLORS.inkSoft }}>
                      <span
                        className="w-4 h-4 rounded-full"
                        style={{
                          background: accentTheme === 'custom'
                            ? customAccentHex
                            : (ACCENT_THEMES.find((t) => t.key === accentTheme)?.swatch ?? COLORS.line),
                        }}
                      />
                      <svg
                        width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
                        strokeLinecap="round" strokeLinejoin="round"
                        style={{ transform: themeOpen ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }}
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </span>
                  </button>
                  {themeOpen && (
                  <div className="grid grid-cols-3 gap-2">
                    {ACCENT_THEMES.map((t) => (
                      <button
                        key={t.key}
                        onClick={() => chooseAccentTheme(t.key)}
                        className="flex flex-col items-center gap-1.5 rounded-xl border py-2.5"
                        style={{
                          borderColor: accentTheme === t.key ? t.swatch : COLORS.line,
                          borderWidth: accentTheme === t.key ? 2 : 1,
                        }}
                      >
                        <span
                          className="w-7 h-7 rounded-full flex items-center justify-center"
                          style={{ background: t.swatch }}
                        >
                          {accentTheme === t.key && (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          )}
                        </span>
                        <span className="text-[11px]" style={{ color: COLORS.inkSoft }}>{t.label}</span>
                      </button>
                    ))}
                    <label
                      className="flex flex-col items-center gap-1.5 rounded-xl border py-2.5 cursor-pointer relative"
                      style={{
                        borderColor: accentTheme === 'custom' ? customAccentHex : COLORS.line,
                        borderWidth: accentTheme === 'custom' ? 2 : 1,
                      }}
                    >
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center flex-none"
                        style={{
                          background: accentTheme === 'custom'
                            ? customAccentHex
                            : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)',
                        }}
                      >
                        {accentTheme === 'custom' && (
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </span>
                      <span className="text-[11px]" style={{ color: COLORS.inkSoft }}>Custom</span>
                      <input
                        type="color"
                        value={customAccentHex}
                        onChange={(e) => chooseCustomAccentHex(e.target.value)}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        aria-label="Pick a custom accent color"
                      />
                    </label>
                  </div>
                  )}
                </div>
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                Messaging
              </h3>
              <button onClick={() => setView('contacts')} className="rounded-2xl border p-3 flex items-center justify-between text-sm" style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}>
                <span>Contacts</span><span style={{ color: COLORS.inkSoft }}>&rsaquo;</span>
              </button>
              <button
                onClick={() => setView('templates')}
                className="rounded-2xl border p-3 flex items-center justify-between text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
              >
                <span className="flex items-center gap-2">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="9 11 12 14 22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                  Saved templates
                </span>
                <span style={{ color: COLORS.inkSoft }}>{templates.length} &rsaquo;</span>
              </button>
              <button
                onClick={openBroadcast}
                className="rounded-2xl border p-3 flex items-center justify-between text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
              >
                <span className="flex items-center gap-2">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="2" />
                    <path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14" />
                  </svg>
                  Broadcast a message
                </span>
                <span style={{ color: COLORS.inkSoft }}>&rsaquo;</span>
              </button>
              <button
                onClick={openBroadcastHistory}
                className="rounded-2xl border p-3 flex items-center justify-between text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
              >
                <span className="flex items-center gap-2">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 3" />
                  </svg>
                  Broadcast history
                </span>
                <span style={{ color: COLORS.inkSoft }}>&rsaquo;</span>
              </button>
              <button
                onClick={openScheduledList}
                className="rounded-2xl border p-3 flex items-center justify-between text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
              >
                <span className="flex items-center gap-2">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="5" width="18" height="16" rx="2" />
                    <path d="M3 10h18M8 3v4M16 3v4" />
                  </svg>
                  Scheduled messages
                </span>
                <span style={{ color: COLORS.inkSoft }}>&rsaquo;</span>
              </button>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                Pastoral
              </h3>
              <button
                onClick={openAttention}
                className="rounded-2xl border p-3 flex items-center justify-between text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
              >
                <span className="flex items-center gap-2">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                    <path d="M12 9v4" />
                    <path d="M12 17h.01" />
                  </svg>
                  At Risk, Critical &amp; Disconnected
                </span>
                <span style={{ color: COLORS.inkSoft }}>&rsaquo;</span>
              </button>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                Availability
              </h3>
              <div className="rounded-2xl border p-3 flex flex-col gap-3" style={{ borderColor: COLORS.line, background: COLORS.surface }}>
                <label className="flex items-start justify-between gap-3">
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm">Disable Friday Sabbath silence</span>
                    <span className="text-xs" style={{ color: COLORS.inkSoft }}>
                      Sabbath silence is automatic every Friday, 12:00am&ndash;11:59pm. Check this to turn it off.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    disabled={savingSettings}
                    checked={!sabbathSilence}
                    onChange={(e) => updateAppSetting({ sabbath_silence: !e.target.checked })}
                    className="mt-1 flex-none"
                  />
                </label>
                <div className="h-px" style={{ background: COLORS.line }} />
                <label className="flex items-start justify-between gap-3">
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm">Vacation mode</span>
                    <span className="text-xs" style={{ color: COLORS.inkSoft }}>
                      Silences all calls and texts until you turn this back off.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    disabled={savingSettings}
                    checked={vacationMode}
                    onChange={(e) => updateAppSetting({ vacation_mode: e.target.checked })}
                    className="mt-1 flex-none"
                  />
                </label>
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLORS.inkSoft, letterSpacing: '0.05em' }}>
                Auto-reply
              </h3>
              <p className="text-xs" style={{ color: COLORS.inkSoft }}>
                When filled in and turned on, this exact text sends automatically to a first-time texter during that silence window &mdash; no tap needed. Each sender only gets it once per Sabbath or per vacation.
              </p>
              <AutoresponderCard
                colors={COLORS}
                label="Sabbath auto-reply"
                enabled={sabbathAutoresponderOn}
                body={sabbathAutoresponderBody}
                saving={savingSettings}
                onToggle={(checked) => updateAppSetting({ sabbath_autoresponder_on: checked })}
                onSaveBody={(text) => updateAppSetting({ sabbath_autoresponder_body: text })}
              />
              <AutoresponderCard
                colors={COLORS}
                label="Vacation auto-reply"
                enabled={vacationAutoresponderOn}
                body={vacationAutoresponderBody}
                saving={savingSettings}
                onToggle={(checked) => updateAppSetting({ vacation_autoresponder_on: checked })}
                onSaveBody={(text) => updateAppSetting({ vacation_autoresponder_body: text })}
              />
            </section>
          </div>
        </div>
      )}

      {/* ---- NEW MESSAGE MODAL ---- */}
      {composeOpen && (
        <div className="fixed left-0 right-0 z-50 flex flex-col" style={{ top: composeViewportTop, height: composeViewportHeight ? `${composeViewportHeight}px` : '100dvh', background: COLORS.surface, color: COLORS.ink }}>
          <div className="w-full max-w-md mx-auto flex flex-col min-h-0 flex-1">
            <div className="flex-none flex items-center justify-between px-4 border-b" style={{ borderColor: COLORS.line, paddingTop: 'max(10px, env(safe-area-inset-top))', paddingBottom: 10 }}>
              <button onClick={closeCompose} className="text-sm px-2 py-1.5" style={{ color: COLORS.inkSoft }}>
                Cancel
              </button>
              <h3 className="text-sm font-semibold">New message</h3>
              <button
                onClick={sendNewMessage}
                disabled={!composePhone.trim() || !composeText.trim() || (composeShowSchedule && !composeScheduleAt) || composeSending}
                className="text-sm px-3 py-1.5 rounded-lg text-white disabled:opacity-40"
                style={{ background: COLORS.moss }}
              >
                {composeShowSchedule ? 'Schedule' : 'Send'}
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-4" style={{ WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
            <div className="relative">
              <input
                autoFocus
                value={composeName}
                onChange={(e) => {
                  setComposeName(e.target.value)
                  setComposeContactPicked(false)
                }}
                placeholder="Name -- search contacts or type your own"
                className="w-full border rounded-lg px-3 py-2 text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
              />
              {composeContacts.length > 0 && (
                <div
                  className="absolute left-0 right-0 top-full mt-1 z-10 rounded-lg border max-h-40 overflow-y-auto flex flex-col"
                  style={{ background: COLORS.surface, borderColor: COLORS.line }}
                >
                  {composeContacts.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => pickContact(c)}
                      className="text-left px-3 py-2 text-sm flex flex-col"
                      style={{ borderBottom: `1px solid ${COLORS.line}` }}
                    >
                      <span>{c.name}</span>
                      <span className={mono('text-xs')} style={{ color: COLORS.inkSoft }}>
                        {c.phone}
                      </span>
                      <span className="text-xs" style={{ color: COLORS.inkSoft }}>{c.source === 'church' ? 'Church' : 'Mine'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <input
              value={composePhone}
              onChange={(e) => { setComposePhone(e.target.value); setPhoneMatches([]); setCheckedPhone('') }}
              placeholder="Phone number"
              inputMode="tel"
              className="border rounded-lg px-3 py-2 text-sm"
              style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
            />
            {/^\+?[\d\s().-]{7,}$/.test(composePhone.trim()) && checkedPhone === composePhone.trim() && !composeName.trim() && phoneMatches.length === 0 && (
              <button onClick={() => setContactPhoneToSave(composePhone.trim())} className="text-xs font-medium self-start" style={{ color: COLORS.moss }}>Save as contact</button>
            )}
            {extraRecipients.length > 0 && (
              <div className="flex flex-wrap gap-1 overflow-y-auto" style={{ maxHeight: showAllRecipients ? '20vh' : 30, WebkitOverflowScrolling: 'touch' }}>
                {extraRecipients.slice(0, showAllRecipients ? undefined : 2).map((r, i) => <span key={i} className="rounded-full border px-2 py-1 text-xs truncate max-w-[45%]" style={{ borderColor: COLORS.line }}>{r.name || r.phone || 'New recipient'}</span>)}
                {!showAllRecipients && extraRecipients.length > 2 && <button onClick={() => setShowAllRecipients(true)} className="text-xs" style={{ color: COLORS.moss }}>+{extraRecipients.length - 2} more</button>}
                {showAllRecipients && extraRecipients.length > 2 && <button onClick={() => setShowAllRecipients(false)} className="text-xs" style={{ color: COLORS.moss }}>Show less</button>}
              </div>
            )}
            <div className="overflow-y-auto flex flex-col gap-2" style={{ maxHeight: showAllRecipients ? '34vh' : 96, WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
            {extraRecipients.map((r, i) => (
              <div key={i} className="flex gap-2 items-start">
                <div className="flex flex-col gap-2 flex-1">
                  <div className="relative">
                    <input
                      value={r.name}
                      onChange={(e) => {
                        const val = e.target.value
                        setExtraRecipients((prev) => prev.map((p, idx) => (idx === i ? { ...p, name: val } : p)))
                        setActiveExtraContactIndex(i)
                      }}
                      placeholder="Name -- search contacts or type your own"
                      className="w-full border rounded-lg px-3 py-2 text-sm"
                      style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
                    />
                    {activeExtraContactIndex === i && extraContacts.length > 0 && (
                      <div
                        className="absolute left-0 right-0 top-full mt-1 z-10 rounded-lg border max-h-40 overflow-y-auto flex flex-col"
                        style={{ background: COLORS.surface, borderColor: COLORS.line }}
                      >
                        {extraContacts.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => pickExtraContact(i, c)}
                            className="text-left px-3 py-2 text-sm flex flex-col"
                            style={{ borderBottom: `1px solid ${COLORS.line}` }}
                          >
                            <span>{c.name}</span>
                            <span className={mono('text-xs')} style={{ color: COLORS.inkSoft }}>
                              {c.phone}
                            </span>
                          <span className="text-xs" style={{ color: COLORS.inkSoft }}>{c.source === 'church' ? 'Church' : 'Mine'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <input
                    value={r.phone}
                    onChange={(e) =>
                      setExtraRecipients((prev) => prev.map((p, idx) => (idx === i ? { ...p, phone: e.target.value } : p)))
                    }
                    placeholder="Phone number"
                    inputMode="tel"
                    className="w-full border rounded-lg px-3 py-2 text-sm"
                    style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
                  />
                </div>
                <button
                  onClick={() => {
                    setExtraRecipients((prev) => prev.filter((_, idx) => idx !== i))
                    setActiveExtraContactIndex(null)
                    setExtraContacts([])
                  }}
                  className="text-xs px-2 py-2"
                  style={{ color: COLORS.inkSoft }}
                  aria-label="Remove recipient"
                >
                  ✕
                </button>
              </div>
            ))}
            </div>
            {extraRecipients.length > 1 && <button onClick={() => setShowAllRecipients((v) => !v)} className="text-xs self-start" style={{ color: COLORS.moss }}>{showAllRecipients ? 'Collapse recipients' : `+${extraRecipients.length - 1} more recipients`}</button>}
            {composeError && (
              <div className="text-xs" style={{ color: COLORS.clay }}>
                {composeError}
              </div>
            )}
            <button
              onClick={() => { setExtraRecipients((prev) => [...prev, { phone: '', name: '' }]); setShowAllRecipients(true) }}
              className="text-xs font-medium self-start"
              style={{ color: COLORS.moss }}
            >
              + Add another person
            </button>
            <textarea
              ref={composeTextGrowRef}
              value={composeText}
              onChange={(e) => setComposeText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !isTouchDevice()) {
                  e.preventDefault()
                  const disabled = !composePhone.trim() || !composeText.trim() || (composeShowSchedule && !composeScheduleAt) || composeSending
                  if (!disabled) sendNewMessage()
                }
              }}
              placeholder="Message text"
              rows={3}
              className="border rounded-lg px-3 py-2 text-sm resize-none overflow-y-auto"
              style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink, maxHeight: '40vh', minHeight: 80, flexShrink: 0, WebkitOverflowScrolling: 'touch' }}
            />
            <button
              onClick={() => setComposeShowSchedule((s) => !s)}
              className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border self-start"
              style={{ borderColor: COLORS.tagblue, color: COLORS.tagblue }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 3" />
              </svg>
              {composeShowSchedule ? 'Sending later' : 'Send now'}
            </button>
            {composeShowSchedule && (
              <input
                type="datetime-local"
                value={composeScheduleAt}
                min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                onChange={(e) => setComposeScheduleAt(e.target.value)}
                className="border rounded-lg px-3 py-2 text-sm"
                style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
              />
            )}
            </div>
          </div>
        </div>
      )}

      {contactPhoneToSave && <ContactEditor key={contactPhoneToSave} colors={COLORS} phone={contactPhoneToSave} onClose={() => setContactPhoneToSave('')} onSaved={contactSaved} />}

      {/* ---- DEV MOCK INJECT MODAL ---- */}
      {injectOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-6 z-50">
          <div className="w-full max-w-sm rounded-2xl p-5 flex flex-col gap-3" style={{ background: COLORS.surface, color: COLORS.ink }}>
            <h3 className="text-sm font-semibold">Simulate an inbound text (dev only)</h3>
            <input
              value={injectPhone}
              onChange={(e) => setInjectPhone(e.target.value)}
              placeholder="Phone number"
              className="border rounded-lg px-3 py-2 text-sm"
              style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
            />
            <input
              value={injectName}
              onChange={(e) => setInjectName(e.target.value)}
              placeholder="Name (optional)"
              className="border rounded-lg px-3 py-2 text-sm"
              style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
            />
            <textarea
              value={injectText}
              onChange={(e) => setInjectText(e.target.value)}
              placeholder="Message text"
              rows={3}
              className="border rounded-lg px-3 py-2 text-sm"
              style={{ borderColor: COLORS.line, background: COLORS.surface, color: COLORS.ink }}
            />
            <div className="flex gap-2 justify-end">
              <button onClick={() => setInjectOpen(false)} className="text-sm px-3 py-1.5" style={{ color: COLORS.inkSoft }}>
                Cancel
              </button>
              <button
                onClick={runInject}
                className="text-sm px-3 py-1.5 rounded-lg text-white"
                style={{ background: COLORS.moss }}
              >
                Send test
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- AT RISK / CRITICAL MODAL ---- */}
      {showAttention && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-6 z-50">
          <div className="w-full max-w-sm max-h-[80vh] rounded-2xl p-5 flex flex-col gap-3" style={{ background: COLORS.surface, color: COLORS.ink }}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">At Risk, Critical &amp; Disconnected</h3>
              <button onClick={() => { setShowAttention(false); refreshAttention(true) }} className="text-sm px-1" style={{ color: COLORS.inkSoft }}>
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto flex flex-col gap-2">
              {attentionLoading && (
                <div className="text-sm py-4 text-center" style={{ color: COLORS.inkSoft }}>Loading…</div>
              )}
              {!attentionLoading && attentionMembers.filter((m) => !m.dismissed).length === 0 && (
                <div className="text-sm py-4 text-center" style={{ color: COLORS.inkSoft }}>
                  {attentionMembers.length === 0 ? 'Nobody\u2019s at risk, critical, or disconnected right now.' : 'Nothing left on the list.'}
                </div>
              )}
              {!attentionLoading && attentionMembers.filter((m) => !m.dismissed).map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border p-3 flex items-center gap-3"
                  style={{ borderColor: COLORS.line }}
                >
                  <div className="flex-1 flex flex-col gap-0.5 min-w-0">
                    <span className="text-sm font-medium truncate">{m.name}</span>
                    <span className="text-xs font-medium" style={{ color: m.bucket === 'critical' ? COLORS.clay : m.bucket === 'disconnected' ? COLORS.ink : COLORS.inkSoft }}>
                      {m.bucket === 'critical' ? '\u{1F534} Critical' : m.bucket === 'disconnected' ? '⚫ Disconnected' : '⚠️ At Risk'} &middot; {m.weeks_absent} {m.weeks_absent === 1 ? 'week' : 'weeks'} absent
                    </span>
                  </div>
                  <button
                    onClick={() => textAttentionMember(m)}
                    disabled={!m.phone && !m.thread_id}
                    className="text-xs px-3 py-1.5 rounded-lg text-white flex-none disabled:opacity-40"
                    style={{ background: COLORS.moss }}
                  >
                    Text
                  </button>
                  <button
                    onClick={() => setAttentionDismissed(m, true)}
                    aria-label={`Remove ${m.name} from this list`}
                    title="Remove from list"
                    className="text-xs px-2 py-1.5 rounded-lg border flex-none"
                    style={{ color: COLORS.moss }}
                  >
                    Remove
                  </button>
                </div>
              ))}
              {!attentionLoading && attentionMembers.some((m) => m.dismissed) && (
                <div className="pt-2 border-t" style={{ borderColor: COLORS.line }}>
                  <button
                    onClick={() => setShowDismissedAttention((v) => !v)}
                    className="text-xs font-medium"
                    style={{ color: COLORS.moss }}
                  >
                    {showDismissedAttention ? 'Hide' : 'Show'} removed ({attentionMembers.filter((m) => m.dismissed).length})
                  </button>
                  {showDismissedAttention && attentionMembers.filter((m) => m.dismissed).map((m) => (
                    <div key={m.id} className="flex items-center gap-3 py-2">
                      <span className="flex-1 text-sm truncate" style={{ color: COLORS.inkSoft }}>
                        {m.name} &middot; {m.weeks_absent} {m.weeks_absent === 1 ? 'week' : 'weeks'}
                      </span>
                      <button
                        onClick={() => setAttentionDismissed(m, false)}
                        className="text-xs px-2 py-1 rounded-lg border flex-none"
                        style={{ borderColor: COLORS.line, color: COLORS.ink }}
                      >
                        Put back
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewTemplateCard({
  colors,
  onCreate,
  onCancel,
}: {
  colors: Palette
  onCreate: (label: string, body: string) => Promise<void>
  onCancel: () => void
}) {
  const [label, setLabel] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const canCreate = label.trim().length > 0 && body.trim().length > 0

  return (
    <div className="rounded-xl border p-3 flex flex-col gap-2" style={{ borderColor: colors.moss }}>
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Name this template (e.g. Follow-up after a hospital visit)"
        className="text-sm border rounded-lg px-3 py-2 outline-none font-semibold"
        style={{ borderColor: colors.line, background: colors.surface, color: colors.ink }}
      />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write the message — use {first_name} anywhere you want their name merged in"
        rows={4}
        className="text-sm border rounded-lg px-3 py-2 outline-none"
        style={{ borderColor: colors.line, background: colors.surface, color: colors.ink }}
      />
      <div className="flex items-center justify-end gap-2">
        <button onClick={onCancel} className="text-xs px-3 py-1.5" style={{ color: colors.inkSoft }}>
          Cancel
        </button>
        <button
          onClick={async () => {
            setSaving(true)
            try {
              await onCreate(label.trim(), body.trim())
            } finally {
              setSaving(false)
            }
          }}
          disabled={!canCreate || saving}
          className="text-xs px-3 py-1.5 rounded-lg text-white disabled:opacity-40"
          style={{ background: colors.moss }}
        >
          Create
        </button>
      </div>
    </div>
  )
}

function AutoresponderCard({
  colors,
  label,
  enabled,
  body,
  saving,
  onToggle,
  onSaveBody,
}: {
  colors: Palette
  label: string
  enabled: boolean
  body: string
  saving: boolean
  onToggle: (checked: boolean) => void
  onSaveBody: (text: string) => Promise<void>
}) {
  const [draft, setDraft] = useState(body)
  const [savingBody, setSavingBody] = useState(false)
  const dirty = draft !== body

  useEffect(() => {
    if (!dirty) setDraft(body)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body])

  return (
    <div className="rounded-2xl border p-3 flex flex-col gap-2" style={{ borderColor: colors.line, background: colors.surface }}>
      <label className="flex items-center justify-between gap-3">
        <span className="text-sm">{label}</span>
        <input
          type="checkbox"
          disabled={saving}
          checked={enabled}
          onChange={(e) => onToggle(e.target.checked)}
          className="flex-none"
        />
      </label>
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="e.g. Thanks for reaching out -- I'm off the grid for Sabbath today and will reply tomorrow."
        rows={3}
        className="text-sm border rounded-lg px-3 py-2 outline-none"
        style={{ borderColor: colors.line, background: colors.bg, color: colors.ink }}
      />
      <div className="flex justify-end">
        <button
          onClick={async () => {
            setSavingBody(true)
            try {
              await onSaveBody(draft)
            } finally {
              setSavingBody(false)
            }
          }}
          disabled={!dirty || savingBody}
          className="text-xs px-3 py-1.5 rounded-lg text-white disabled:opacity-40"
          style={{ background: colors.moss }}
        >
          Save
        </button>
      </div>
    </div>
  )
}

function TemplateCard({
  colors,
  template,
  onSave,
}: {
  colors: Palette
  template: Template
  onSave: (body: string) => Promise<void>
}) {
  const [body, setBody] = useState(template.body)
  const [saving, setSaving] = useState(false)
  const dirty = body !== template.body

  return (
    <div className="rounded-xl border p-3 flex flex-col gap-2" style={{ borderColor: colors.line }}>
      <div className="text-xs font-semibold">{template.label}</div>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={4}
        className="text-sm border rounded-lg px-3 py-2 outline-none"
        style={{ borderColor: colors.line, background: colors.surface, color: colors.ink }}
      />
      <div className="flex items-center justify-between">
        <span className={mono('text-xs')} style={{ color: colors.inkSoft }}>
          Updated {template.updated_at}
        </span>
        <button
          onClick={async () => {
            setSaving(true)
            try {
              await onSave(body)
            } finally {
              setSaving(false)
            }
          }}
          disabled={!dirty || saving}
          className="text-xs px-3 py-1.5 rounded-lg text-white disabled:opacity-40"
          style={{ background: colors.moss }}
        >
          Save
        </button>
      </div>
    </div>
  )
}
