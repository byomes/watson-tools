'use client'

import { useEffect, useRef, useState } from 'react'
import { isUnknownNumber, type ListThread, type ThreadFilter } from './threadListLogic'
import { AVATAR_COLORS, avatarColorIndex, avatarInitials } from './avatarLogic'

type Thread = ListThread & {
  last_message_at: string | null
  muted: boolean
  snoozed_until: string | null
  highlight_note: string | null
  state: 'open' | 'archived'
  participants: { phone: string; contact_name: string | null }[]
  group_name: string | null
}
type Colors = { line: string; ink: string; inkSoft: string; moss: string; clay: string; claySoft: string; tagblueSoft: string; surface: string; surfaceAlt?: string }

function oneHourFromNow(): string {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
}

// Plain-list layout from the iPhone app: the text column starts 16pt in, after the
// 10pt unread dot, the 12pt gap, the 44pt avatar and another 12pt gap (78pt total).
const TEXT_COLUMN_OFFSET = 16 + 78

export function ThreadFilters({ value, onChange, colors }: { value: ThreadFilter; onChange: (value: ThreadFilter) => void; colors: Colors }) {
  const choices: { value: ThreadFilter; label: string }[] = [
    { value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' },
    { value: 'groups', label: 'Groups' }, { value: 'unknown', label: 'Unknown numbers' },
  ]
  return <div className="flex gap-2 overflow-x-auto px-4 pb-2" aria-label="Conversation filters">
    {choices.map((choice) => {
      const selected = value === choice.value
      return <button key={choice.value} type="button" aria-pressed={selected} onClick={() => onChange(choice.value)} className="flex-none rounded-full px-3.5 py-1 text-[15px] font-medium" style={{ background: selected ? colors.moss : colors.surfaceAlt ?? colors.surface, color: selected ? '#FFFFFF' : colors.ink }}>{choice.label}</button>
    })}
  </div>
}

function AvatarCircle({ name, isGroup, dark }: { name: string; isGroup: boolean; dark: boolean }) {
  const palette = dark ? AVATAR_COLORS.dark : AVATAR_COLORS.light
  const color = palette[avatarColorIndex(name)]
  return <div aria-hidden="true" className="w-11 h-11 rounded-full flex-none flex items-center justify-center text-[17px] font-semibold overflow-hidden" style={{ background: `${color}29`, color }}>
    {isGroup ? <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 19.5c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6z" /><circle cx="17" cy="9" r="2.8" /><path d="M16 13.2c3.1.2 5.5 2.4 5.5 5.3h-4.1c0-2-.5-3.9-1.4-5.3z" /></svg> : avatarInitials(name)}
  </div>
}

export function ThreadRow({ thread, pinned, colors, displayName, fmtTime, previewText, onOpen, onPin, onPatch, onAddContact, dark = false }: {
  thread: Thread; pinned: boolean; colors: Colors; displayName: (thread: Thread) => string
  fmtTime: (value: string | null) => string; previewText: (value: string | null) => string | null
  onOpen: () => void; onPin: () => void
  onPatch: (patch: { unread?: number; muted?: boolean; snoozed_until?: string | null; state?: 'open' | 'archived' }) => void
  onAddContact: () => void; dark?: boolean
}) {
  const [side, setSide] = useState<'left' | 'right' | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  // 'h' once the gesture is clearly sideways, 'v' once it is clearly vertical. Locking the axis
  // early lets a sideways swipe stop the list from scrolling up and down underneath the finger.
  const lock = useRef<'h' | 'v' | null>(null)
  // Long press (about half a second without moving) opens the same actions as a right swipe.
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressed = useRef(false)
  const cancelPress = () => { if (pressTimer.current) { clearTimeout(pressTimer.current); pressTimer.current = null } }
  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    function onStart(event: TouchEvent) {
      start.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
      lock.current = null
      longPressed.current = false
      cancelPress()
      pressTimer.current = setTimeout(() => { longPressed.current = true; setSide('right') }, 550)
    }
    function onMove(event: TouchEvent) {
      if (!start.current) return
      const dx = event.touches[0].clientX - start.current.x
      const dy = event.touches[0].clientY - start.current.y
      if (Math.abs(dx) >= 6 || Math.abs(dy) >= 6) cancelPress()
      if (!lock.current) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
        // Slightly biased to sideways: only a clearly up-or-down drag scrolls the list.
        lock.current = Math.abs(dx) > Math.abs(dy) * 0.8 ? 'h' : 'v'
      }
      if (lock.current === 'h' && event.cancelable) event.preventDefault()
    }
    function onEnd(event: TouchEvent) {
      cancelPress()
      const origin = start.current
      const locked = lock.current
      start.current = null
      lock.current = null
      if (!origin || locked !== 'h') return
      const dx = event.changedTouches[0].clientX - origin.x
      if (Math.abs(dx) > 40) setSide(dx > 0 ? 'right' : 'left')
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      cancelPress()
    }
  }, [])
  function action(label: string, run: () => void) {
    return <button type="button" className="rounded-full px-3.5 py-1.5 text-[15px] font-medium" style={{ background: colors.surfaceAlt ?? colors.surface, color: colors.moss }} onClick={() => { run(); setSide(null) }}>{label}</button>
  }
  function toggleSnooze() {
    onPatch({ snoozed_until: thread.snoozed_until ? null : oneHourFromNow() })
  }
  const name = displayName(thread)
  const preview = thread.draft_text ? null : previewText(thread.last_message_preview)
  return <div ref={rowRef} className="relative" onContextMenu={(event) => { event.preventDefault(); setSide('right') }}>
    <button type="button" onClick={() => { if (longPressed.current) { longPressed.current = false; return } onOpen() }} className="w-full text-left pl-4 pr-4 py-2 flex items-center gap-3">
      <span aria-hidden="true" className="flex-none w-2.5 h-2.5 rounded-full" style={{ background: thread.unread ? colors.moss : 'transparent' }} />
      <AvatarCircle name={name} isGroup={thread.is_group} dark={dark} />
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-2">
          <span className={`inline-flex items-center gap-1 min-w-0 text-[17px] ${thread.unread ? 'font-bold' : 'font-semibold'}`} style={{ color: colors.ink }}>
            {pinned && <svg aria-label="Pinned" width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style={{ color: colors.inkSoft }} className="flex-none"><path d="M16 3l5 5-2 1-3 3 1 5-2 2-3-3-5 5-1-1 5-5-3-3 2-2 5 1 3-3z" /></svg>}
            {thread.muted && <span aria-label="Muted" title="Muted" className="text-[13px]">🔕</span>}
            {thread.snoozed_until && <span aria-label="Snoozed" title="Snoozed" className="text-[13px]">◷</span>}
            <span className="truncate">{name}</span>
          </span>
          <span className="text-[15px] flex-none" style={{ color: thread.unread ? colors.moss : colors.inkSoft }}>{fmtTime(thread.last_message_at)}</span>
        </div>
        {thread.highlight_note && <div className="text-[13px] leading-snug" style={{ color: colors.clay }}>{thread.highlight_note}</div>}
        <div className="text-[15px] leading-snug line-clamp-2" style={{ color: thread.unread ? colors.ink : colors.inkSoft }}>
          {thread.draft_text ? <><strong style={{ color: colors.clay }}>Draft</strong> · {thread.draft_text}</> : preview}
        </div>
      </div>
    </button>
    {/* Separator starts at the text column, like Messages. */}
    <div aria-hidden="true" className="absolute bottom-0 right-0 h-px" style={{ left: TEXT_COLUMN_OFFSET, background: colors.line }} />
    {side && <div className="flex flex-wrap gap-2 px-4 pb-2" aria-label="Conversation actions">
      {side === 'right' ? <>{action(pinned ? 'Unpin' : 'Pin', onPin)}{thread.unread ? action('Mark read', () => onPatch({ unread: 0 })) : action('Mark unread', () => onPatch({ unread: 1 }))}</> : <>
        {action(thread.muted ? 'Unmute' : 'Mute', () => onPatch({ muted: !thread.muted }))}
        {action(thread.snoozed_until ? 'Clear snooze' : 'Snooze 1 hour', toggleSnooze)}
        {action(thread.state === 'archived' ? 'Unarchive' : 'Archive', () => onPatch({ state: thread.state === 'archived' ? 'open' : 'archived' }))}
      </>}
      {action('Close', () => {})}
    </div>}
    {isUnknownNumber(thread) && <div className="pl-4 pb-2"><button type="button" onClick={onAddContact} className="text-[15px] font-medium" style={{ color: colors.moss }}>+ Add Contact</button></div>}
  </div>
}
