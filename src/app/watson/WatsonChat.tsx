'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import Markdown from './Markdown'
import Composer, { type Attachment, type ChatTools } from './Composer'
import { readDraft, writeDraft, type Skill } from './composerLogic'
import { useAutoTheme } from '@/lib/useAutoTheme'
import { parseLines, replyNote, type ChatEvent } from './stream'

type Message = { id: string; role: 'user' | 'assistant'; content: string; note?: string; at: string; attachments?: Attachment[] }
type Chat = { id: string; title: string; model: string; updated_at: string; session_id?: string; pinned?: boolean; archived?: boolean; messages: Message[] }
type Summary = Pick<Chat, 'id' | 'title' | 'model' | 'updated_at' | 'pinned' | 'archived'>
const GearIcon = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01A1.7 1.7 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01A1.7 1.7 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" /></svg>
type Model = { id: string; name: string; vision?: boolean }
type Recognition = { start: () => void; stop: () => void; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; continuous: boolean; interimResults: boolean }
type RecognitionWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }

const api = '/api/watson'
const now = () => new Date().toISOString()
const newChat = (model: string): Chat => ({ id: crypto.randomUUID(), title: 'New chat', model, updated_at: now(), session_id: crypto.randomUUID(), messages: [] })
const titleFor = (text: string) => text.trim().slice(0, 40).trim()

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init })
  if (!response.ok) throw new Error(`Watson returned ${response.status}`)
  return response.json() as Promise<T>
}

async function request(url: string, init: RequestInit): Promise<void> {
  const response = await fetch(url, { cache: 'no-store', ...init })
  if (!response.ok) throw new Error(`Watson returned ${response.status}`)
}

export default function WatsonChat() {
  useAutoTheme()
  const [summaries, setSummaries] = useState<Summary[]>([])
  const [chat, setChat] = useState<Chat | null>(null)
  const chatRef = useRef<Chat | null>(null)
  const [models, setModels] = useState<Model[]>([])
  const [skills, setSkills] = useState<Skill[]>([])
  const [identity, setIdentity] = useState('')
  const [readAloud, setReadAloud] = useState(false)
  const [settings, setSettings] = useState(false)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ id: string; title: string; snippet: string; archived: boolean }[] | null>(null)
  const [drawer, setDrawer] = useState(false)
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [uploading, setUploading] = useState(false)
  const [tools, setTools] = useState<ChatTools>({ web_search: true, thinking: false })
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const sendingRef = useRef(false)
  const [stream, setStream] = useState('')
  const [error, setError] = useState('')
  const [listening, setListening] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const selectedRef = useRef<string | null>(null)

  const showChat = (value: Chat | null) => {
    if (selectedRef.current !== (value?.id || null)) {
      setDraft(value ? readDraft(localStorage, value.id) : '')
      setAttachments([])
      setNotice('')
    }
    chatRef.current = value; selectedRef.current = value?.id || null; setChat(value)
  }
  const changeDraft = (value: string) => {
    setDraft(value)
    if (selectedRef.current) writeDraft(localStorage, selectedRef.current, value)
  }
  const refresh = useCallback(async () => {
    if (sendingRef.current) return
    try {
      const list = (await json<{ chats: Summary[] }>(`${api}/chats`)).chats
      if (sendingRef.current) return
      setSummaries(list)
      const id = selectedRef.current
      if (id) {
        if (list.some(item => item.id === id)) {
          const latest = await json<Chat>(`${api}/chats/${id}`)
          if (selectedRef.current === id && !sendingRef.current) showChat(latest)
        }
        else showChat(null)
      }
      setError('')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load chats') }
  }, [])

  const identityTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveSharedIdentity = useCallback((text: string) => {
    if (identityTimer.current) clearTimeout(identityTimer.current)
    identityTimer.current = setTimeout(() => {
      fetch(`${api}/identity`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identity: text }) }).catch(() => {})
    }, 600)
  }, [])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      json<{ identity: string; set: boolean }>(`${api}/identity`).then(shared => {
        if (shared.set) { setIdentity(shared.identity); localStorage.setItem('watson-identity', shared.identity) }
      }).catch(() => {})
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([json<Model[]>(`${api}/models`), json<{ identity: string }>(`${api}/identity/default`)]).then(([items, defaultIdentity]) => {
      if (!active) return
      setModels(items)
      const local = localStorage.getItem('watson-identity')
      json<{ identity: string; set: boolean }>(`${api}/identity`).then(shared => {
        if (!active) return
        if (shared.set) { setIdentity(shared.identity); localStorage.setItem('watson-identity', shared.identity) }
        else if (local) fetch(`${api}/identity`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identity: local }) }).catch(() => {})
      }).catch(() => {})
      setIdentity(local ?? defaultIdentity.identity)
      setReadAloud(localStorage.getItem('watson-read-aloud') === 'true')
    }).catch(() => { if (active) setError('Could not load Watson settings. Check Tailscale.') })
    json<{ skills: Skill[] }>(`${api}/skills`).then(data => { if (active) setSkills(data.skills) }).catch(() => { if (active) setSkills([]) })
    queueMicrotask(() => { if (active) void refresh() })
    const onFocus = () => { void refresh() }
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => { active = false; window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisible) }
  }, [refresh])

  useEffect(() => {
    const q = query.trim()
    if (!q) { queueMicrotask(() => setResults(null)); return }
    const timer = setTimeout(() => {
      json<{ results: { id: string; title: string; snippet: string; archived: boolean }[] }>(`${api}/chats-search?q=${encodeURIComponent(q)}`)
        .then(data => setResults(data.results)).catch(() => setResults([]))
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [chat?.messages.length, stream, sending])

  async function save(value: Chat) {
    await request(`${api}/chats/${value.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) })
    setSummaries(current => [{ id: value.id, title: value.title, model: value.model, updated_at: value.updated_at, pinned: value.pinned === true, archived: value.archived === true }, ...current.filter(item => item.id !== value.id)].sort((a, b) => b.updated_at.localeCompare(a.updated_at)))
  }

  async function create() {
    if (sendingRef.current) return
    const value = newChat(localStorage.getItem('watson-last-model') || models[0]?.id || '')
    try { await save(value); showChat(value); setDrawer(false); setError('') }
    catch { setError('Could not create chat') }
  }

  async function open(id: string) {
    if (sendingRef.current) return
    try { showChat(await json<Chat>(`${api}/chats/${id}`)); setDrawer(false); setError('') }
    catch { setError('Could not open chat') }
  }

  async function remove(id: string) {
    if (sendingRef.current || !window.confirm('Delete this chat?')) return
    try {
      await request(`${api}/chats/${id}`, { method: 'DELETE' })
      setSummaries(current => current.filter(item => item.id !== id))
      if (selectedRef.current === id) showChat(null)
      setError('')
    } catch { setError('Could not delete chat') }
  }

  async function patchChat(id: string, patch: Partial<Chat>) {
    if (sendingRef.current && selectedRef.current === id) return
    try {
      const base = chatRef.current?.id === id ? chatRef.current : await json<Chat>(`${api}/chats/${id}`)
      const updated = { ...base, ...patch, updated_at: now() }
      await save(updated)
      if (selectedRef.current === id) showChat(updated)
      setError('')
    } catch { setError('Could not update chat') }
  }

  function rename(item: Summary) {
    const title = window.prompt('Rename chat', item.title)?.trim()
    if (title) void patchChat(item.id, { title: title.slice(0, 200) })
  }

  async function changeModel(model: string) {
    const current = chatRef.current
    if (!current || sendingRef.current) return
    const updated = { ...current, model, updated_at: now() }
    try { await save(updated); showChat(updated); localStorage.setItem('watson-last-model', model) }
    catch { setError('Could not save model choice') }
  }

  async function addFiles(files: File[]) {
    const currentId = selectedRef.current
    if (!currentId || sendingRef.current) return
    setUploading(true)
    try {
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is larger than 25 MB`)
        const body = new FormData()
        body.append('file', file)
        const uploaded = await json<Attachment>(`${api}/uploads`, { method: 'POST', body })
        if (selectedRef.current !== currentId) return
        setAttachments(items => [...items, uploaded])
        if (uploaded.kind === 'image') {
          const current = chatRef.current
          if (current && !models.find(model => model.id === current.model)?.vision) {
            const vision = models.find(model => model.vision)
            if (vision) {
              const updated = { ...current, model: vision.id, updated_at: now() }
              await save(updated)
              showChat(updated)
              setNotice(`Switched to ${vision.name} for the image.`)
            } else setError('No vision model is available for this image.')
          }
        }
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not upload file') }
    finally { setUploading(false) }
  }

  function removeAttachment(id: string) {
    setAttachments(items => items.filter(item => item.id !== id))
    void request(`${api}/uploads/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  async function send(retry?: { text: string; base: Chat }) {
    const text = retry ? retry.text : draft.trim()
    const current = retry ? retry.base : chatRef.current
    const selectedAttachments = retry ? current?.messages.at(-1)?.attachments || [] : attachments
    if ((!text && !selectedAttachments.length) || !current || !current.model || sendingRef.current || listening || uploading) return
    let model = current.model
    if (selectedAttachments.some(item => item.kind === 'image') && !models.find(item => item.id === model)?.vision) {
      const vision = models.find(item => item.vision)
      if (!vision) { setError('No vision model is available for this image.'); return }
      model = vision.id
      setNotice(`Switched to ${vision.name} for the image.`)
    }
    // For a retry, base already ends with the user message, so history stops before it.
    const prior = retry ? current.messages.slice(0, -1) : current.messages
    const history = prior.slice(-20).map(({ role, content }) => ({ role, content }))
    const user: Message = { id: crypto.randomUUID(), role: 'user', content: text, at: now(), ...(selectedAttachments.length ? { attachments: selectedAttachments } : {}) }
    const pending: Chat = retry
      ? { ...current, model, session_id: crypto.randomUUID(), updated_at: now() }
      : { ...current, model, title: current.messages.length ? current.title : titleFor(text || selectedAttachments[0].name), updated_at: now(), messages: [...current.messages, user] }
    showChat(pending)
    if (!retry) { changeDraft(''); setAttachments([]) }
    setStream('')
    setError('')
    setSending(true)
    sendingRef.current = true
    let full = ''
    let done: Extract<ChatEvent, { type: 'done' }> | null = null
    let completed: Chat | null = null
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const response = await fetch(`${api}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ transcript: text, model: pending.model, session_id: pending.session_id, identity, history, attachments: selectedAttachments.map(({ id }) => ({ id })), tools }), signal: controller.signal })
      if (!response.ok || !response.body) throw new Error(`Watson returned ${response.status}`)
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let rest = ''
      const handle = (event: ChatEvent) => {
        if (event.type === 'token') { full += event.text; setStream(full) }
        if (event.type === 'done') { done = event; full = event.reply ?? full; setStream(full) }
        if (event.type === 'error') throw new Error(event.message)
      }
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        const parsed = parseLines(rest + decoder.decode(chunk.value, { stream: true }))
        rest = parsed.rest
        parsed.events.forEach(handle)
      }
      parseLines(rest + decoder.decode() + '\n').events.forEach(handle)
      if (!done) throw new Error('Watson ended the reply early')
      const result: Extract<ChatEvent, { type: 'done' }> = done
      completed = { ...pending, session_id: result.session_id || pending.session_id, updated_at: now(), messages: [...pending.messages, { id: crypto.randomUUID(), role: 'assistant', content: full, note: replyNote(result), at: now() }] }
      await save(completed)
      showChat(completed)
      setStream('')
      if (readAloud && full && 'speechSynthesis' in window) {
        speechSynthesis.cancel()
        speechSynthesis.speak(new SpeechSynthesisUtterance(full))
      }
    } catch (cause) {
      if (controller.signal.aborted) {
        setNotice('Reply stopped.')
        if (full) completed = { ...pending, updated_at: now(), messages: [...pending.messages, { id: crypto.randomUUID(), role: 'assistant', content: full, at: now() }] }
      } else setError(`Could not finish reply. ${cause instanceof Error ? cause.message : ''}`)
      try { await save(completed || pending); if (completed) showChat(completed) }
      catch { setError('Could not save chat. Check Tailscale.') }
    } finally { abortRef.current = null; sendingRef.current = false; setSending(false); setStream('') }
  }

  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [speakingId, setSpeakingId] = useState<string | null>(null)

  async function copyMessage(message: Message) {
    try { await navigator.clipboard.writeText(message.content) }
    catch {
      const area = document.createElement('textarea')
      area.value = message.content
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    setCopiedId(message.id)
    setTimeout(() => setCopiedId(current => current === message.id ? null : current), 1500)
  }

  function speakMessage(message: Message) {
    if (!('speechSynthesis' in window)) { setError('Reading aloud is unavailable in this browser.'); return }
    if (speakingId === message.id) { speechSynthesis.cancel(); setSpeakingId(null); return }
    speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(message.content.replace(/[#*_`>]/g, ''))
    utterance.onend = () => setSpeakingId(current => current === message.id ? null : current)
    utterance.onerror = utterance.onend
    setSpeakingId(message.id)
    speechSynthesis.speak(utterance)
  }

  function retryLast() {
    const current = chatRef.current
    if (!current || sendingRef.current || current.messages.length < 2) return
    const last = current.messages[current.messages.length - 1]
    const asked = current.messages[current.messages.length - 2]
    if (last.role !== 'assistant' || asked.role !== 'user') return
    speechSynthesis?.cancel()
    setSpeakingId(null)
    void send({ text: asked.content, base: { ...current, messages: current.messages.slice(0, -1) } })
  }

  function toggleMic() {
    if (listening) { recognition.current?.stop(); return }
    const browser = window as RecognitionWindow
    const SpeechRecognition = browser.SpeechRecognition || browser.webkitSpeechRecognition
    if (!SpeechRecognition) { setError('Speech recognition is unavailable in this browser.'); return }
    const instance = new SpeechRecognition()
    instance.continuous = false
    instance.interimResults = true
    instance.onresult = event => { setDraft(Array.from(event.results).map(item => item[0].transcript).join('')) }
    instance.onend = () => setListening(false)
    instance.onerror = () => { setListening(false); setError('Microphone could not start.') }
    recognition.current = instance
    setListening(true)
    instance.start()
  }

  return <div className="flex h-[calc(100dvh-3.5rem)] min-h-[340px] bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
    {drawer && <button className="fixed inset-0 z-20 bg-black/40 md:hidden" aria-label="Close chats" onClick={() => setDrawer(false)} />}
    <aside className={`${drawer ? 'translate-x-0' : '-translate-x-full'} fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-slate-200 bg-slate-50 pt-14 transition-transform dark:border-slate-800 dark:bg-slate-900 md:static md:translate-x-0 md:pt-0`}>
      <div className="flex items-center gap-2 p-3"><button onClick={create} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-left font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">+ New chat</button><button className="px-2 md:hidden" onClick={() => setDrawer(false)} aria-label="Close chats">✕</button></div>
      <div className="px-3 pb-2"><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search chats" aria-label="Search chats" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" /></div>
      {results !== null ? <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">{results.length === 0 ? <p className="px-3 py-2 text-sm text-slate-600 dark:text-slate-400">No matches.</p> : results.map(item => <button key={item.id} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setQuery(''); void open(item.id) }}><div className="truncate text-sm font-medium">{item.title || 'New chat'}{item.archived ? ' (archived)' : ''}</div>{item.snippet && <div className="truncate text-xs text-slate-600 dark:text-slate-400">{item.snippet}</div>}</button>)}</div> : <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">{[...summaries].filter(item => !item.archived).sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true) || b.updated_at.localeCompare(a.updated_at)).map(item => <div key={item.id} className={`relative flex items-center rounded-lg ${chat?.id === item.id ? 'bg-slate-200 dark:bg-slate-800' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}><button className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm" onClick={() => open(item.id)}>{item.pinned && <span aria-label="Pinned" title="Pinned">📌 </span>}{item.title || 'New chat'}</button><button className="px-3 py-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white" aria-label={`Menu for ${item.title}`} aria-haspopup="menu" aria-expanded={menuId === item.id} onClick={() => setMenuId(menuId === item.id ? null : item.id)}>⋯</button>{menuId === item.id && <><button className="fixed inset-0 z-40 cursor-default" aria-label="Close menu" onClick={() => setMenuId(null)} /><div role="menu" className="absolute right-2 top-full z-50 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900"><button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setMenuId(null); rename(item) }}>Rename</button><button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setMenuId(null); void patchChat(item.id, { pinned: !item.pinned }) }}>{item.pinned ? 'Unpin' : 'Pin'}</button><button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setMenuId(null); void patchChat(item.id, { archived: true, pinned: false }) }}>Archive</button><button role="menuitem" className="block w-full px-3 py-2 text-left text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setMenuId(null); void remove(item.id) }}>Delete</button></div></>}</div>)}</div>}
      <Link href="/watson/tools" onClick={() => setDrawer(false)} className="border-t border-slate-200 px-5 py-4 text-left text-sm hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-800">Tools and skills</Link>
      <button onClick={() => { setSettings(true); setDrawer(false) }} className="border-t border-slate-200 px-5 py-4 text-left text-sm dark:border-slate-800"><span className="inline-flex items-center gap-2"><GearIcon /> Settings</span></button>
    </aside>
    <main className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4 dark:border-slate-800"><button className="md:hidden" aria-label="Open chats" onClick={() => setDrawer(true)}>☰</button><span className="min-w-0 flex-1 truncate font-medium">{chat?.title || 'Watson chat'}</span>{chat && <select aria-label="Model" value={chat.model} onChange={event => changeModel(event.target.value)} className="max-w-36 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900 sm:max-w-64"><option value="">Choose model</option>{models.map(model => <option value={model.id} key={model.id}>{model.name}</option>)}</select>}<button aria-label="Settings" onClick={() => setSettings(true)} className="p-1"><GearIcon /></button></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6"><div className="mx-auto max-w-3xl space-y-6">{!chat && <div className="pt-[15vh] text-center"><h1 className="text-3xl font-semibold">Talk with Watson</h1><p className="mt-3 text-slate-600 dark:text-slate-400">Open a chat or start a new one.</p><button className="mt-5 rounded-xl bg-[#064C7C] px-5 py-2 text-white" onClick={create}>New chat</button></div>}{chat?.messages.map(message => <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : ''}><div className={message.role === 'user' ? 'max-w-[90%] whitespace-pre-wrap rounded-2xl bg-slate-100 px-4 py-3 dark:bg-slate-800' : 'max-w-full'}>{message.role === 'assistant' ? <><div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Watson</div><Markdown source={message.content} />{message.note && <div className="mt-2 text-xs text-slate-600 dark:text-slate-400">{message.note}</div>}<div className="mt-1 flex items-center gap-1 text-slate-600 dark:text-slate-400"><button className="rounded-md px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => void copyMessage(message)} aria-label="Copy reply">{copiedId === message.id ? 'Copied' : 'Copy'}</button><button className="rounded-md px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => speakMessage(message)} aria-label={speakingId === message.id ? 'Stop reading' : 'Read reply aloud'}>{speakingId === message.id ? 'Stop' : 'Read aloud'}</button>{message === chat.messages[chat.messages.length - 1] && !sending && <button className="rounded-md px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800" onClick={retryLast} aria-label="Retry reply">Retry</button>}</div></> : <>{message.content && <div>{message.content}</div>}{message.attachments?.map(item => <a key={item.id} href={`${api}/uploads/${item.id}`} target="_blank" rel="noreferrer" className="mt-2 block text-sm text-[#064C7C] underline dark:text-sky-300">{item.kind === "image" ? <Image unoptimized src={`${api}/uploads/${item.id}`} alt={item.name} width={320} height={192} className="max-h-48 max-w-full rounded-lg object-contain" /> : item.name}</a>)}</>}</div></div>)}{sending && <div><div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Watson</div>{stream ? <Markdown source={stream} /> : <span className="text-sm text-slate-600 dark:text-slate-400">Thinking...</span>}</div>}{notice && <p role="status" className="text-sm text-sky-700 dark:text-sky-300">{notice}</p>}{error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}<div ref={endRef} /></div></div>
      {chat && <><Composer draft={draft} onDraft={changeDraft} attachments={attachments} uploading={uploading} onFiles={files => void addFiles(files)} onRemove={removeAttachment} skills={skills} tools={tools} onTools={setTools} onNewChat={() => void create()} sending={sending} listening={listening} modelReady={!!chat.model} onSend={() => void send()} onStop={() => abortRef.current?.abort()} onMic={toggleMic} /></>}
    </main>
    {settings && <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"><section role="dialog" aria-modal="true" aria-label="Settings" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900"><div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-semibold">Settings</h2><button onClick={() => setSettings(false)} aria-label="Close settings">✕</button></div><label htmlFor="identity" className="mb-2 block text-sm font-medium">Identity</label><textarea id="identity" rows={5} value={identity} onChange={event => { setIdentity(event.target.value); localStorage.setItem('watson-identity', event.target.value); saveSharedIdentity(event.target.value) }} className="w-full rounded-lg border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950" /><label className="mt-4 flex items-center gap-3 text-sm"><input type="checkbox" checked={readAloud} onChange={event => { setReadAloud(event.target.checked); localStorage.setItem('watson-read-aloud', String(event.target.checked)); if (!event.target.checked) speechSynthesis.cancel() }} /> Read replies aloud</label>{(() => { const archived = summaries.filter(item => item.archived); return <div className="mt-5"><h3 className="mb-2 text-sm font-medium">Archived chats ({archived.length})</h3>{archived.length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-400">Nothing archived.</p> : <ul className="max-h-48 space-y-1 overflow-y-auto">{archived.map(item => <li key={item.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1 text-sm dark:bg-slate-800"><button className="min-w-0 flex-1 truncate py-1 text-left" onClick={() => { setSettings(false); void open(item.id) }}>{item.title || 'New chat'}</button><button className="py-1 text-[#064C7C] dark:text-sky-300" onClick={() => void patchChat(item.id, { archived: false })}>Unarchive</button><button className="py-1 text-red-600" onClick={() => void remove(item.id)}>Delete</button></li>)}</ul>}</div> })()}<button onClick={() => setSettings(false)} className="mt-6 rounded-lg bg-[#064C7C] px-4 py-2 text-white">Done</button></section></div>}
  </div>
}
