'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import Markdown from './Markdown'
import Composer, { type Attachment, type ChatTools } from './Composer'
import { readDraft, writeDraft, type Skill } from './composerLogic'
import {
  activeIndex, addVersion, branchChat, editLastUser, groupChats, lastUserIndex, queueNext, setFeedback,
  shortcutAction, showVersion, STARTERS, suggestFollowUps, toggleStar, versionsOf, type ChatLike, type MessageLike,
} from './chatLogic'
import { useAutoTheme } from '@/lib/useAutoTheme'
import { parseLines, replyNote, type ChatEvent } from './stream'
import { toolLabel, toolsUsedText } from './richLogic'
import { FONT_KEY, THEME_KEY, fontClass, parseFont, parseTheme, themeIsDark, type FontSize, type ThemeChoice } from './adminLogic'

type Message = MessageLike & { attachments?: Attachment[] }
type Chat = ChatLike<Message> & { session_id?: string; temporary?: boolean }
type Summary = Pick<Chat, 'id' | 'title' | 'model' | 'updated_at' | 'pinned' | 'archived'>
const GearIcon = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01A1.7 1.7 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01A1.7 1.7 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" /></svg>
type Model = { id: string; name: string; vision?: boolean }
type Recognition = { start: () => void; stop: () => void; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; continuous: boolean; interimResults: boolean }
type RecognitionWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
type Turn = { base: Chat; text: string; model: string; attachments: Attachment[]; replacing?: Message; sessionId: string }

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
  const [status, setStatus] = useState('')
  const [thinkingText, setThinkingText] = useState('')
  const [error, setError] = useState('')
  const [listening, setListening] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const selectedRef = useRef<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([])
  const [theme, setTheme] = useState<ThemeChoice>('system')
  const [font, setFont] = useState<FontSize>('medium')
  const [retryModel, setRetryModel] = useState('')
  const [queue, setQueue] = useState<string[]>([])
  const queueRef = useRef<string[]>([])

  const showChat = (value: Chat | null) => {
    if (selectedRef.current !== (value?.id || null)) {
      setDraft(value && !value.temporary ? readDraft(localStorage, value.id) : '')
      setAttachments([])
      setNotice('')
      setEditingId(null)
    }
    chatRef.current = value; selectedRef.current = value?.id || null; setChat(value)
  }
  const changeDraft = (value: string) => {
    setDraft(value)
    if (selectedRef.current && !chatRef.current?.temporary) writeDraft(localStorage, selectedRef.current, value)
  }
  const refresh = useCallback(async () => {
    if (sendingRef.current) return
    try {
      const list = (await json<{ chats: Summary[] }>(`${api}/chats`)).chats
      if (sendingRef.current) return
      setSummaries(list)
      const id = selectedRef.current
      if (id && !chatRef.current?.temporary) {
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
      setTheme(parseTheme(localStorage.getItem(THEME_KEY)))
      setFont(parseFont(localStorage.getItem(FONT_KEY)))
    }).catch(() => { if (active) setError('Could not load Watson settings. Check Tailscale.') })
    json<{ skills: Skill[] }>(`${api}/skills`).then(data => { if (active) setSkills(data.skills) }).catch(() => { if (active) setSkills([]) })
    json<{ projects: { id: string; name: string }[] }>(`${api}/projects`).then(data => { if (active) setProjects(data.projects) }).catch(() => {})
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

  // Keyboard shortcuts: Ctrl/Cmd+Shift+O new chat, Ctrl/Cmd+K search, Ctrl/Cmd+, settings, Escape closes panels.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (settings) setSettings(false)
        else if (drawer) setDrawer(false)
        return
      }
      const action = shortcutAction(event)
      if (!action) return
      event.preventDefault()
      if (action === 'new') void create()
      if (action === 'search') { setDrawer(true); setTimeout(() => searchRef.current?.focus(), 0) }
      if (action === 'settings') setSettings(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // create reads refs and models only; re-binding on every render is unnecessary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, drawer, models])

  async function save(value: Chat) {
    if (value.temporary) return // Temporary chats never reach the server.
    await request(`${api}/chats/${value.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) })
    setSummaries(current => [{ id: value.id, title: value.title, model: value.model, updated_at: value.updated_at, pinned: value.pinned === true, archived: value.archived === true }, ...current.filter(item => item.id !== value.id)].sort((a, b) => b.updated_at.localeCompare(a.updated_at)))
  }

  async function create(temporary = false) {
    if (sendingRef.current) return
    const value = { ...newChat(localStorage.getItem('watson-last-model') || models[0]?.id || ''), ...(temporary ? { temporary: true, title: 'Temporary chat' } : {}) }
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

  // One model turn. `base` ends with the user message being answered. `replacing` is an assistant message
  // that gets a new version (retry) instead of a new reply.
  async function runTurn({ base, text, model: wanted, attachments: sent, replacing, sessionId }: Turn) {
    let model = wanted
    if (sent.some(item => item.kind === 'image') && !models.find(item => item.id === model)?.vision) {
      const vision = models.find(item => item.vision)
      if (!vision) { setError('No vision model is available for this image.'); return }
      model = vision.id
      setNotice(`Switched to ${vision.name} for the image.`)
    }
    const history = base.messages.slice(0, -1).slice(-20).map(({ role, content }) => ({ role, content }))
    const pending: Chat = { ...base, model, session_id: sessionId, updated_at: now() }
    showChat(pending)
    setStream('')
    setError('')
    setSending(true)
    sendingRef.current = true
    let full = ''
    let thinking = ''
    let done: Extract<ChatEvent, { type: 'done' }> | null = null
    let completed: Chat | null = null
    const controller = new AbortController()
    abortRef.current = controller
    const attach = (reply: Message, content: string, note?: string): Message => replacing
      ? { ...addVersion(replacing, { content, note, at: now() }), ...(reply.tools ? { tools: reply.tools } : {}), ...(reply.thinking ? { thinking: reply.thinking } : {}) }
      : reply
    try {
      const response = await fetch(`${api}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ transcript: text, model, session_id: sessionId, identity, history, attachments: sent.map(({ id }) => ({ id })), tools, ...(base.id ? { chat_id: base.id } : {}), ...(base.project_id ? { project_id: base.project_id } : {}) }), signal: controller.signal })
      if (!response.ok || !response.body) throw new Error(`Watson returned ${response.status}`)
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let rest = ''
      const handle = (event: ChatEvent) => {
        if (event.type === 'token') { full += event.text; setStream(full); setStatus('') }
        if (event.type === 'tool') setStatus(toolLabel(event.name))
        if (event.type === 'thinking') { thinking += event.text; setThinkingText(thinking) }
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
      const reply: Message = { id: replacing?.id ?? crypto.randomUUID(), role: 'assistant', content: full, note: replyNote(result), at: now(), ...(result.tools?.length ? { tools: result.tools } : {}), ...(thinking ? { thinking } : {}) }
      completed = { ...pending, session_id: result.session_id || sessionId, updated_at: now(), messages: [...base.messages, attach(reply, full, reply.note)] }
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
        if (full) {
          const partial: Message = { id: replacing?.id ?? crypto.randomUUID(), role: 'assistant', content: full, at: now() }
          completed = { ...pending, updated_at: now(), messages: [...base.messages, replacing ? attach(partial, full) : partial] }
        }
      } else setError(`Could not finish reply. ${cause instanceof Error ? cause.message : ''}`)
      try { await save(completed || pending); if (completed) showChat(completed) }
      catch { setError('Could not save chat. Check Tailscale.') }
    } finally {
      abortRef.current = null
      sendingRef.current = false
      setSending(false)
      setStream('')
      setStatus('')
      setThinkingText('')
      const { next, rest } = queueNext(queueRef.current)
      queueRef.current = rest
      setQueue(rest)
      if (next !== undefined) setTimeout(() => { void send(next) }, 0)
    }
  }

  // Send from the composer. While a reply streams, the text is queued and goes out after that reply.
  async function send(queued?: string) {
    const text = queued ?? draft.trim()
    const current = chatRef.current
    if (sendingRef.current && !queued) {
      if (text && !attachments.length) {
        queueRef.current = [...queueRef.current, text]
        setQueue(queueRef.current)
        changeDraft('')
      }
      return
    }
    const selectedAttachments = queued ? [] : attachments
    if ((!text && !selectedAttachments.length) || !current || !current.model || sendingRef.current || listening || uploading) return
    if (editingId) {
      const edited = editLastUser(current.messages, text)
      if (!edited) return
      setEditingId(null)
      if (!queued) { changeDraft(''); setAttachments([]) }
      await runTurn({ base: { ...current, messages: edited }, text, model: current.model, attachments: edited[edited.length - 1].attachments ?? [], sessionId: crypto.randomUUID() })
      return
    }
    const user: Message = { id: crypto.randomUUID(), role: 'user', content: text, at: now(), ...(selectedAttachments.length ? { attachments: selectedAttachments } : {}) }
    const base: Chat = { ...current, title: current.messages.length ? current.title : titleFor(text || selectedAttachments[0].name), updated_at: now(), messages: [...current.messages, user] }
    if (!queued) { changeDraft(''); setAttachments([]) }
    await runTurn({ base, text, model: current.model, attachments: selectedAttachments, sessionId: current.session_id || crypto.randomUUID() })
  }

  function editMessage(message: Message) {
    if (sendingRef.current) return
    setEditingId(message.id)
    changeDraft(message.content)
  }

  // Retry the reply to the user message just before `message`, on `model`. The old reply stays as a version.
  function retryReply(message: Message) {
    const current = chatRef.current
    if (!current || sendingRef.current) return
    const index = current.messages.indexOf(message)
    const asked = index > 0 ? current.messages[index - 1] : null
    if (!asked || asked.role !== 'user' || message.role !== 'assistant') return
    speechSynthesis?.cancel()
    setSpeakingId(null)
    const model = retryModel || current.model
    void runTurn({ base: { ...current, messages: current.messages.slice(0, index) }, text: asked.content, model, attachments: asked.attachments ?? [], replacing: message, sessionId: crypto.randomUUID() })
  }

  function showReplyVersion(message: Message, index: number) {
    const current = chatRef.current
    if (!current) return
    const updated = { ...current, messages: current.messages.map(item => item.id === message.id ? showVersion(item, index) : item) }
    showChat(updated)
    void save(updated).catch(() => setError('Could not save version choice'))
  }

  function updateMessage(message: Message, change: (item: Message) => Message) {
    const current = chatRef.current
    if (!current || sendingRef.current) return
    const updated = { ...current, updated_at: now(), messages: current.messages.map(item => item.id === message.id ? change(item) : item) }
    showChat(updated)
    void save(updated).catch(() => setError('Could not save message'))
  }

  async function branchFrom(message: Message) {
    const current = chatRef.current
    if (!current || sendingRef.current || current.temporary) return
    const branch = branchChat(current, message.id, { id: crypto.randomUUID(), now: now(), makeId: () => crypto.randomUUID() })
    if (!branch) return
    const value = { ...branch, session_id: crypto.randomUUID() } as Chat
    try { await save(value); showChat(value); setDrawer(false); setError(''); setNotice('Branched into a new chat.') }
    catch { setError('Could not branch chat') }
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

  const lastIndex = chat ? chat.messages.length - 1 : -1
  const lastUser = chat ? lastUserIndex(chat.messages) : -1
  const groups = groupChats(summaries, new Date())
  const actionClass = 'rounded-md px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800'

  function chooseTheme(value: ThemeChoice) {
    setTheme(value)
    if (value === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, value)
    document.documentElement.classList.toggle('dark', themeIsDark(value, window.matchMedia('(prefers-color-scheme: dark)').matches))
  }

  function chooseFont(value: FontSize) {
    setFont(value)
    localStorage.setItem(FONT_KEY, value)
  }

  // Download the saved chat as Markdown through the Watson proxy.
  async function exportChat() {
    const current = chatRef.current
    if (!current || current.temporary) return
    try {
      const response = await fetch(`${api}/chats/${current.id}/export?format=md`, { cache: 'no-store' })
      if (!response.ok) throw new Error(`Watson returned ${response.status}`)
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = `${(current.title || 'chat').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'chat'}.md`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) { setError(cause instanceof Error ? `Could not export. ${cause.message}` : 'Could not export') }
  }

  return <div className={`flex h-[calc(100dvh-3.5rem)] min-h-[340px] bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 ${fontClass(font)}`}>
    {drawer && <button className="fixed inset-0 z-20 bg-black/40 md:hidden" aria-label="Close chats" onClick={() => setDrawer(false)} />}
    <aside className={`${drawer ? 'translate-x-0' : '-translate-x-full'} fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-slate-200 bg-slate-50 pt-14 transition-transform dark:border-slate-800 dark:bg-slate-900 md:static md:translate-x-0 md:pt-0`}>
      <div className="flex items-center gap-2 p-3"><button onClick={() => void create()} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-left font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800" title="New chat (Ctrl or Cmd + Shift + O)">+ New chat</button><button className="px-2 md:hidden" onClick={() => setDrawer(false)} aria-label="Close chats">✕</button></div>
      <div className="px-3 pb-2"><input ref={searchRef} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search chats (Ctrl or Cmd + K)" aria-label="Search chats" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" /></div>
      {results !== null ? <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">{results.length === 0 ? <p className="px-3 py-2 text-sm text-slate-600 dark:text-slate-400">No matches.</p> : results.map(item => <button key={item.id} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setQuery(''); void open(item.id) }}><div className="truncate text-sm font-medium">{item.title || 'New chat'}{item.archived ? ' (archived)' : ''}</div>{item.snippet && <div className="truncate text-xs text-slate-600 dark:text-slate-400">{item.snippet}</div>}</button>)}</div> : <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">{groups.map(group => <div key={group.name} className="mb-2"><h2 className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">{group.name}</h2>{group.items.map(item => <div key={item.id} className={`relative flex items-center rounded-lg ${chat?.id === item.id ? 'bg-slate-200 dark:bg-slate-800' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}><button className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm" onClick={() => open(item.id)}>{item.pinned && <span aria-label="Pinned" title="Pinned">📌 </span>}{item.title || 'New chat'}</button><button className="px-3 py-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white" aria-label={`Menu for ${item.title}`} aria-haspopup="menu" aria-expanded={menuId === item.id} onClick={() => setMenuId(menuId === item.id ? null : item.id)}>⋯</button>{menuId === item.id && <><button className="fixed inset-0 z-40 cursor-default" aria-label="Close menu" onClick={() => setMenuId(null)} /><div role="menu" className="absolute right-2 top-full z-50 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900"><button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setMenuId(null); rename(item) }}>Rename</button><button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setMenuId(null); void patchChat(item.id, { pinned: !item.pinned }) }}>{item.pinned ? 'Unpin' : 'Pin'}</button><button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setMenuId(null); void patchChat(item.id, { archived: true, pinned: false }) }}>Archive</button><button role="menuitem" className="block w-full px-3 py-2 text-left text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { setMenuId(null); void remove(item.id) }}>Delete</button></div></>}</div>)}</div>)}</div>}
      <Link href="/watson/projects" onClick={() => setDrawer(false)} className="border-t border-slate-200 px-5 py-4 text-left text-sm hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-800">Projects</Link>
      <Link href="/watson/memory" onClick={() => setDrawer(false)} className="border-t border-slate-200 px-5 py-4 text-left text-sm hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-800">Memory</Link>
      <Link href="/watson/usage" onClick={() => setDrawer(false)} className="border-t border-slate-200 px-5 py-4 text-left text-sm hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-800">Usage</Link>
      <Link href="/watson/tools" onClick={() => setDrawer(false)} className="border-t border-slate-200 px-5 py-4 text-left text-sm hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-800">Tools and skills</Link>
      <button onClick={() => { setSettings(true); setDrawer(false) }} className="border-t border-slate-200 px-5 py-4 text-left text-sm dark:border-slate-800"><span className="inline-flex items-center gap-2"><GearIcon /> Settings</span></button>
    </aside>
    <main className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4 dark:border-slate-800"><button className="md:hidden" aria-label="Open chats" onClick={() => setDrawer(true)}>☰</button><span className="min-w-0 flex-1 truncate font-medium">{chat?.title || 'Watson chat'}</span>{chat?.temporary && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">Temporary, not saved</span>}{chat && !chat.temporary && <button className="shrink-0 rounded-lg px-2 py-1 text-sm hover:bg-slate-100 dark:hover:bg-slate-800 sm:px-3" onClick={() => void create(true)} disabled={sending} title="A chat that is not saved">Temporary</button>}{chat && !chat.temporary && <select aria-label="Project" value={chat.project_id || ''} onChange={event => void patchChat(chat.id, { project_id: event.target.value || null })} className="max-w-28 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900 sm:max-w-40"><option value="">No project</option>{projects.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}</select>}{chat && !chat.temporary && <button className="shrink-0 rounded-lg px-2 py-1 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => void exportChat()} title="Download this chat as Markdown">Export</button>}{chat && <select aria-label="Model" value={chat.model} onChange={event => changeModel(event.target.value)} className="max-w-36 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900 sm:max-w-64"><option value="">Choose model</option>{models.map(model => <option value={model.id} key={model.id}>{model.name}</option>)}</select>}<button aria-label="Settings" onClick={() => setSettings(true)} className="p-1"><GearIcon /></button></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6"><div className="mx-auto max-w-3xl space-y-6">{!chat && <div className="pt-[15vh] text-center"><h1 className="text-3xl font-semibold">Talk with Watson</h1><p className="mt-3 text-slate-600 dark:text-slate-400">Open a chat or start a new one.</p><button className="mt-5 rounded-xl bg-[#064C7C] px-5 py-2 text-white" onClick={() => void create()}>New chat</button></div>}
        {chat && chat.messages.length === 0 && !sending && <div className="pt-[10vh] text-center"><h1 className="text-2xl font-semibold">{chat.temporary ? 'Temporary chat' : 'What can Watson help with?'}</h1><div className="mt-5 flex flex-wrap justify-center gap-2">{STARTERS.map(text => <button key={text} className="rounded-full border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800" onClick={() => changeDraft(text)}>{text}</button>)}</div></div>}
        {chat?.messages.map((message, index) => { const versions = versionsOf(message); const active = activeIndex(message); return <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : ''}><div className={message.role === 'user' ? 'max-w-[90%] whitespace-pre-wrap rounded-2xl bg-slate-100 px-4 py-3 dark:bg-slate-800' : 'max-w-full'}>{message.role === 'assistant' ? <><div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Watson{message.starred && <span aria-label="Starred" title="Starred"> ★</span>}</div><Markdown source={message.content} />{message.thinking && <details className="mb-2 text-sm text-slate-600 dark:text-slate-400"><summary className="cursor-pointer">Thinking</summary><div className="mt-1 whitespace-pre-wrap border-l-2 border-slate-300 pl-3 dark:border-slate-700">{message.thinking}</div></details>}{message.tools?.length ? <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">{toolsUsedText(message.tools)}</div> : null}{message.note && <div className="mt-2 text-xs text-slate-600 dark:text-slate-400">{message.note}</div>}<div className="mt-1 flex flex-wrap items-center gap-1 text-slate-600 dark:text-slate-400"><button className={actionClass} onClick={() => void copyMessage(message)} aria-label="Copy reply">{copiedId === message.id ? 'Copied' : 'Copy'}</button><button className={actionClass} onClick={() => speakMessage(message)} aria-label={speakingId === message.id ? 'Stop reading' : 'Read reply aloud'}>{speakingId === message.id ? 'Stop' : 'Read aloud'}</button><button className={`${actionClass} ${message.feedback === 'up' ? 'text-[#064C7C] dark:text-sky-300' : ''}`} aria-pressed={message.feedback === 'up'} aria-label="Thumbs up" onClick={() => updateMessage(message, item => setFeedback(item, 'up'))}>👍</button><button className={`${actionClass} ${message.feedback === 'down' ? 'text-[#064C7C] dark:text-sky-300' : ''}`} aria-pressed={message.feedback === 'down'} aria-label="Thumbs down" onClick={() => updateMessage(message, item => setFeedback(item, 'down'))}>👎</button><button className={actionClass} aria-pressed={message.starred === true} aria-label={message.starred ? 'Unstar reply' : 'Star reply'} onClick={() => updateMessage(message, toggleStar)}>{message.starred ? '★' : '☆'}</button><button className={actionClass} onClick={() => void branchFrom(message)} aria-label="Branch chat from this reply">Branch</button>{versions.length > 1 && <span className="flex items-center gap-1 text-xs" aria-label="Reply versions"><button className={actionClass} disabled={active === 0} onClick={() => showReplyVersion(message, active - 1)} aria-label="Previous version">‹</button>{active + 1}/{versions.length}<button className={actionClass} disabled={active === versions.length - 1} onClick={() => showReplyVersion(message, active + 1)} aria-label="Next version">›</button></span>}{index === lastIndex && !sending && index > 0 && <span className="flex items-center gap-1"><button className={actionClass} onClick={() => retryReply(message)} aria-label="Retry reply">Retry</button><select aria-label="Retry with model" value={retryModel || chat.model} onChange={event => setRetryModel(event.target.value)} className="max-w-32 rounded-md border border-slate-300 bg-white px-1 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-900">{models.map(model => <option value={model.id} key={model.id}>{model.name}</option>)}</select></span>}</div></> : <>{message.content && <div>{message.content}</div>}{message.attachments?.map(item => <a key={item.id} href={`${api}/uploads/${item.id}`} target="_blank" rel="noreferrer" className="mt-2 block text-sm text-[#064C7C] underline dark:text-sky-300">{item.kind === "image" ? <Image unoptimized src={`${api}/uploads/${item.id}`} alt={item.name} width={320} height={192} className="max-h-48 max-w-full rounded-lg object-contain" /> : item.name}</a>)}{index === lastUser && !sending && <div className="mt-1 flex justify-end"><button className={actionClass} onClick={() => editMessage(message)} aria-label="Edit last message">Edit</button></div>}</>}</div></div> })}
        {chat && !sending && lastIndex >= 0 && chat.messages[lastIndex].role === 'assistant' && <div className="flex flex-wrap gap-2" aria-label="Follow-up suggestions">{suggestFollowUps(chat.messages[lastIndex].content).map(text => <button key={text} className="rounded-full border border-slate-300 px-3 py-1 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800" onClick={() => void send(text)}>{text}</button>)}</div>}
        {sending && <div><div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Watson</div>{thinkingText && <details className="mb-2 text-sm text-slate-600 dark:text-slate-400"><summary className="cursor-pointer">Thinking</summary><div className="mt-1 whitespace-pre-wrap border-l-2 border-slate-300 pl-3 dark:border-slate-700">{thinkingText}</div></details>}{stream ? <Markdown source={stream} /> : <span className="text-sm text-slate-600 dark:text-slate-400">{status || 'Thinking...'}</span>}{stream && status && <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">{status}</div>}</div>}
        {notice && <p role="status" className="text-sm text-sky-700 dark:text-sky-300">{notice}</p>}{error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}<div ref={endRef} /></div></div>
      {chat && <>{editingId && <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-3 pt-2 text-sm text-sky-800 dark:text-sky-200"><span className="flex-1">Editing your last message. Sending re-runs the reply.</span><button className="underline" onClick={() => { setEditingId(null); changeDraft('') }}>Cancel edit</button></div>}{queue.length > 0 && <div className="mx-auto w-full max-w-3xl space-y-1 px-3 pt-2 text-sm text-slate-600 dark:text-slate-400" aria-label="Queued messages">{queue.map((item, index) => <div key={`${index}-${item}`} className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1 dark:bg-slate-800"><span className="min-w-0 flex-1 truncate">Queued: {item}</span><button className="underline" onClick={() => { queueRef.current = queueRef.current.filter((_, i) => i !== index); setQueue(queueRef.current) }}>Remove</button></div>)}</div>}<Composer draft={draft} onDraft={changeDraft} attachments={attachments} uploading={uploading} onFiles={files => void addFiles(files)} onRemove={removeAttachment} skills={skills} tools={tools} onTools={setTools} onNewChat={() => void create()} sending={sending} listening={listening} modelReady={!!chat.model} onSend={() => void send()} onStop={() => abortRef.current?.abort()} onMic={toggleMic} /></>}
    </main>
    {settings && <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"><section role="dialog" aria-modal="true" aria-label="Settings" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900"><div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-semibold">Settings</h2><button onClick={() => setSettings(false)} aria-label="Close settings">✕</button></div><label htmlFor="identity" className="mb-2 block text-sm font-medium">Identity</label><textarea id="identity" rows={5} value={identity} onChange={event => { setIdentity(event.target.value); localStorage.setItem('watson-identity', event.target.value); saveSharedIdentity(event.target.value) }} className="w-full rounded-lg border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950" /><label className="mt-4 flex items-center gap-3 text-sm"><input type="checkbox" checked={readAloud} onChange={event => { setReadAloud(event.target.checked); localStorage.setItem('watson-read-aloud', String(event.target.checked)); if (!event.target.checked) speechSynthesis.cancel() }} /> Read replies aloud</label>{(() => { const archived = summaries.filter(item => item.archived); return <div className="mt-5"><h3 className="mb-2 text-sm font-medium">Archived chats ({archived.length})</h3>{archived.length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-400">Nothing archived.</p> : <ul className="max-h-48 space-y-1 overflow-y-auto">{archived.map(item => <li key={item.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1 text-sm dark:bg-slate-800"><button className="min-w-0 flex-1 truncate py-1 text-left" onClick={() => { setSettings(false); void open(item.id) }}>{item.title || 'New chat'}</button><button className="py-1 text-[#064C7C] dark:text-sky-300" onClick={() => void patchChat(item.id, { archived: false })}>Unarchive</button><button className="py-1 text-red-600" onClick={() => void remove(item.id)}>Delete</button></li>)}</ul>}</div> })()}<div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="flex flex-col gap-1 text-sm font-medium">Theme<select aria-label="Theme" value={theme} onChange={event => chooseTheme(event.target.value as ThemeChoice)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 font-normal dark:border-slate-700 dark:bg-slate-950"><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></select></label><label className="flex flex-col gap-1 text-sm font-medium">Text size<select aria-label="Text size" value={font} onChange={event => chooseFont(event.target.value as FontSize)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 font-normal dark:border-slate-700 dark:bg-slate-950"><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label></div>
        <p className="mt-5 text-xs text-slate-600 dark:text-slate-400">Shortcuts: Ctrl or Cmd + Shift + O new chat, Ctrl or Cmd + K search, Ctrl or Cmd + , settings, Esc closes.</p><button onClick={() => setSettings(false)} className="mt-6 rounded-lg bg-[#064C7C] px-4 py-2 text-white">Done</button></section></div>}
  </div>
}
