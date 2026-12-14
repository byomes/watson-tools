'use client'

import { useEffect, useState } from 'react'

type Gif = { id: string; preview_url: string; gif_url: string }
type Colors = { surface: string; surfaceAlt: string; ink: string; inkSoft: string; line: string; moss: string }

// GIF search, matching the iPhone app. Search words go through our own server.
export default function GifPicker({ colors, onPick, onClose }: {
  colors: Colors
  onPick: (image: { dataUrl: string; mimeType: string }) => void
  onClose: () => void
}) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<Gif[]>([])
  const [note, setNote] = useState('Loading…')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/sms/gif/search?q=${encodeURIComponent(term.trim())}`)
        const data = await res.json()
        if (!live) return
        if (!res.ok) return setNote(data.error || 'GIF search failed')
        setResults(data.results)
        setNote(data.configured === false ? 'GIF search needs its Klipy key added.' : data.results.length ? '' : 'No GIFs found')
      } catch {
        if (live) setNote('GIF search failed')
      }
    }, 300)
    return () => { live = false; clearTimeout(timer) }
  }, [term])

  async function pick(gif: Gif) {
    setBusy(true)
    try {
      const res = await fetch(`/api/sms/gif/fetch?url=${encodeURIComponent(gif.gif_url)}`)
      const data = await res.json()
      if (!res.ok) return setNote(data.error || 'Could not load that GIF')
      onPick({ dataUrl: `data:${data.media_type};base64,${data.media_base64}`, mimeType: data.media_type })
    } catch {
      setNote('Could not load that GIF')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center" style={{ background: 'rgba(0,0,0,0.4)' }} onClick={onClose}>
      <div className="w-full sm:max-w-md h-[70vh] flex flex-col rounded-t-2xl sm:rounded-2xl p-3 gap-2" style={{ background: colors.surface, color: colors.ink }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <input
            autoFocus
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search KLIPY"
            className="flex-1 rounded-[10px] px-3 py-2 text-[17px] outline-none"
            style={{ background: colors.surfaceAlt, color: colors.ink }}
          />
          <button type="button" onClick={onClose} className="px-2 text-[17px]" style={{ color: colors.moss }}>Cancel</button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {note && <div className="py-6 text-center text-sm" style={{ color: colors.inkSoft }}>{note}</div>}
          <div className="grid grid-cols-3 gap-1">
            {results.map((g) => (
              <button key={g.id} type="button" disabled={busy} onClick={() => pick(g)} aria-label="Attach this GIF">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.preview_url} alt="" loading="lazy" className="w-full h-24 object-cover rounded-md" />
              </button>
            ))}
          </div>
        </div>
        <div className="text-center text-xs" style={{ color: colors.inkSoft }}>Powered by KLIPY</div>
      </div>
    </div>
  )
}
