import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject, type TouchEvent as ReactTouchEvent } from 'react'
import { MessageStatus } from './MessageStatus'

type Message = {
  id: number; direction: 'in' | 'out'; body: string; media_url: string | null
  status: 'sending' | 'stalled' | 'sent' | 'delivered' | 'failed' | null; sender_name: string | null; sender_phone: string | null
  created_at?: string
}
type Colors = { moss: string; surfaceAlt: string; ink: string; inkSoft: string; line: string; clay: string; surface?: string }

// Same reveal distance as the iPhone app (SmsTimeReveal.width = 64).
const TIME_REVEAL = 64
// Bubble corner radius, and the squared corner used as a tail on the last bubble of a run.
const BUBBLE_RADIUS = 16

function highlightedBody(body: string, query: string) {
  const parts: ReactNode[] = []
  const lower = body.toLocaleLowerCase()
  const needle = query.toLocaleLowerCase()
  let start = 0
  let index = lower.indexOf(needle)
  while (index !== -1) {
    parts.push(body.slice(start, index))
    parts.push(<mark key={index} className="rounded-sm bg-yellow-300 text-black">{body.slice(index, index + needle.length)}</mark>)
    start = index + needle.length
    index = lower.indexOf(needle, start)
  }
  parts.push(body.slice(start))
  return parts
}

export function ThreadMessages({ messages, phone, isGroup, colors, scrollRef, renderBody, onImageLoad, outgoingInk = '#FFFFFF', formatTime, formatDay }: {
  messages: Message[]; phone: string; isGroup: boolean; colors: Colors
  scrollRef: RefObject<HTMLDivElement | null>; renderBody: (message: Message) => ReactNode; onImageLoad: () => void
  outgoingInk?: string; formatTime?: (value: string) => string; formatDay?: (value: string) => string
}) {
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [menuId, setMenuId] = useState<number | null>(null)
  const [reveal, setReveal] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const swipe = useRef<{ x: number; y: number; axis: 'h' | 'v' | null } | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const matches = query.trim() ? messages.filter((message) => message.body.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) : messages
  const stopTimer = () => { if (timer.current) clearTimeout(timer.current) }
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setMenuId(null) } catch { /* Clipboard unavailable */ }
  }
  // The last outgoing message carries the status line; failed or stalled ones always show it.
  let lastOutId: number | null = null
  for (const message of messages) if (message.direction === 'out') lastOutId = message.id

  // Swipe left anywhere on the thread slides every message aside and reveals its time, then snaps back.
  function onSwipeStart(event: ReactTouchEvent<HTMLDivElement>) {
    swipe.current = { x: event.touches[0].clientX, y: event.touches[0].clientY, axis: null }
  }
  function onSwipeMove(event: ReactTouchEvent<HTMLDivElement>) {
    const origin = swipe.current
    if (!origin || !formatTime) return
    const dx = event.touches[0].clientX - origin.x
    const dy = event.touches[0].clientY - origin.y
    if (!origin.axis) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return
      origin.axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'
    }
    if (origin.axis === 'h') setReveal(Math.max(-TIME_REVEAL, Math.min(0, dx)))
  }
  function onSwipeEnd() {
    swipe.current = null
    setReveal(0)
  }

  return <>
    <div className="flex-none px-4 py-1" style={{ borderColor: colors.line }}>
      {searchOpen ? <div className="flex items-center gap-2">
        <input autoFocus aria-label="Search this thread" value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder="Search this thread" className="flex-1 min-w-0 rounded-xl px-3 py-1.5 text-[17px] outline-none"
          style={{ background: colors.surfaceAlt, color: colors.ink }} />
        <span className="text-[13px]" style={{ color: colors.inkSoft }}>{query.trim() ? `${matches.length} found` : ''}</span>
        <button type="button" onClick={() => { setSearchOpen(false); setQuery('') }} className="text-[17px]" style={{ color: colors.moss }}>Done</button>
      </div> : <button type="button" onClick={() => setSearchOpen(true)} className="text-[15px]" style={{ color: colors.moss }}>Search thread</button>}
    </div>
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 py-2 flex flex-col gap-1"
      onTouchStart={onSwipeStart} onTouchMove={onSwipeMove} onTouchEnd={onSwipeEnd} onTouchCancel={onSwipeEnd}>
      {matches.map((message, index) => {
        const number = message.direction === 'in' ? (message.sender_phone || (!isGroup ? phone : '')) : (!isGroup ? phone : '')
        const previous = matches[index - 1]
        const next = matches[index + 1]
        const startsDay = !!message.created_at && !!formatDay && (!previous?.created_at || formatDay(previous.created_at) !== formatDay(message.created_at))
        const isLastInRun = !next || next.direction !== message.direction
        const outgoing = message.direction === 'out'
        const tail: CSSProperties = isLastInRun
          ? (outgoing ? { borderBottomRightRadius: 4 } : { borderBottomLeftRadius: 4 })
          : {}
        const showStatus = outgoing && (message.id === lastOutId || message.status === 'failed' || message.status === 'stalled')
        return <div key={message.id} className="flex flex-col">
          {startsDay && message.created_at && <div className="text-center text-[13px] font-semibold py-2.5" style={{ color: colors.inkSoft }}>{formatDay?.(message.created_at)}</div>}
          <div className="relative flex flex-col gap-0.5" style={{ alignItems: outgoing ? 'flex-end' : 'flex-start', marginTop: isLastInRun ? 6 : 0 }}>
            {isGroup && message.direction === 'in' && <span className="text-[13px] px-1" style={{ color: colors.inkSoft }}>
              {message.sender_name || message.sender_phone || 'Someone in this group'}
            </span>}
            <div className="max-w-[75%]" style={{ transform: `translateX(${reveal}px)`, transition: reveal === 0 ? 'transform 250ms ease' : 'none' }}
              onTouchStart={() => { stopTimer(); timer.current = setTimeout(() => setMenuId(message.id), 550) }}
              onTouchEnd={stopTimer} onTouchMove={stopTimer}
              onContextMenu={(event) => { event.preventDefault(); setMenuId(message.id) }}>
              <div className="px-3 py-2 text-[17px] leading-[1.3] flex flex-col gap-1.5"
                style={{ borderRadius: BUBBLE_RADIUS, ...tail, ...(outgoing ? { background: colors.moss, color: outgoingInk } : { background: colors.surfaceAlt, color: colors.ink }) }}>
                {message.media_url && /\.(mp4|webm|mov|3gp)$/i.test(message.media_url) && (
                  <video src={message.media_url} controls playsInline preload="metadata" className="rounded-lg max-w-full" onLoadedMetadata={onImageLoad} />
                )}
                {message.media_url && !/\.(mp4|webm|mov|3gp)$/i.test(message.media_url) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={message.media_url} alt="Attachment" className="rounded-lg max-w-full" onLoad={onImageLoad} />
                )}
                {message.body && <span className="whitespace-pre-wrap break-words">{query.trim() ? highlightedBody(message.body, query.trim()) : renderBody(message)}</span>}
              </div>
              {menuId === message.id && <div className="flex gap-2 mt-1 rounded-lg p-1 text-[13px]" style={{ background: colors.surfaceAlt, color: colors.ink }}>
                <button type="button" onClick={() => copy(message.body)} disabled={!message.body} className="px-2 py-1 disabled:opacity-40">Copy text</button>
                {number && <button type="button" onClick={() => copy(number)} className="px-2 py-1">Copy phone number</button>}
                <button type="button" onClick={() => setMenuId(null)} className="px-2 py-1">Close</button>
              </div>}
            </div>
            {/* Arrival time, revealed by swiping left. Sits just past the right edge and slides in. */}
            {formatTime && message.created_at && <span aria-hidden="true" className="absolute right-0 inset-y-0 flex items-center text-[13px] pointer-events-none whitespace-nowrap"
              style={{ width: TIME_REVEAL, color: colors.inkSoft, opacity: Math.min(1, -reveal / TIME_REVEAL), transform: `translateX(${TIME_REVEAL + reveal}px)`, transition: reveal === 0 ? 'transform 250ms ease, opacity 250ms ease' : 'none' }}>
              {formatTime(message.created_at)}
            </span>}
            {showStatus && <MessageStatus direction={message.direction} status={message.status} colors={colors} />}
          </div>
        </div>
      })}
      {query.trim() && matches.length === 0 && <div className="text-center text-[15px]" style={{ color: colors.inkSoft }}>No matching messages</div>}
    </div>
  </>
}
