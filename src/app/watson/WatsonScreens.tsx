'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAutoTheme } from '@/lib/useAutoTheme'
import { errorText, formatTokens, formatUsd, notesFromText, textFromNotes, validProjectName, type Note, type Project } from './adminLogic'

const api = '/api/watson'
const field = 'w-full rounded-lg border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950'
const button = 'rounded-lg bg-[#064C7C] px-4 py-2 text-white disabled:opacity-40'
const quiet = 'text-sm text-slate-600 dark:text-slate-400'

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, { cache: 'no-store', ...init })
  if (!response.ok) throw new Error(errorText(response.status))
  return response.json() as Promise<T>
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  useAutoTheme()
  return <main className="mx-auto max-w-3xl space-y-6 bg-white p-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
    <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">{title}</h1><Link href="/watson" className="text-sm text-[#064C7C] underline dark:text-sky-300">Back to chat</Link></div>
    {children}
  </main>
}

export function ProjectsScreen() {
  const [projects, setProjects] = useState<Project[]>([])
  const [selected, setSelected] = useState<Project | null>(null)
  const [name, setName] = useState('')
  const [instructions, setInstructions] = useState('')
  const [notesText, setNotesText] = useState('')
  const [fileIds, setFileIds] = useState<string[]>([])
  const [files, setFiles] = useState<{ id: string; name: string }[]>([])
  const [newName, setNewName] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = () => call<{ projects: Project[] }>('/projects').then(data => setProjects(data.projects)).catch(cause => setError(cause.message))
  useEffect(() => { void load() }, [])

  function open(project: Project) {
    setSelected(project)
    setName(project.name)
    setInstructions(project.instructions)
    setNotesText(textFromNotes(project.notes as Note[]))
    setFileIds(project.file_ids)
    setFiles(project.files ?? [])
    setMessage('')
    setError('')
  }

  async function create() {
    if (!validProjectName(newName)) { setError('Give the project a name of 1 to 120 characters.'); return }
    try {
      const project = await call<Project>('/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: newName.trim() }) })
      setNewName('')
      await load()
      open(project)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create project') }
  }

  async function save() {
    if (!selected) return
    if (!validProjectName(name)) { setError('The name needs 1 to 120 characters.'); return }
    try {
      const updated = await call<Project>(`/projects/${selected.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name.trim(), instructions, notes: notesFromText(notesText), file_ids: fileIds }) })
      setMessage('Saved.')
      setError('')
      open(updated)
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save project') }
  }

  async function remove() {
    if (!selected || !window.confirm(`Delete the project "${selected.name}"? Its chats stay, but leave the project.`)) return
    try {
      await call(`/projects/${selected.id}`, { method: 'DELETE' })
      setSelected(null)
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete project') }
  }

  async function addFile(file: File) {
    const body = new FormData()
    body.append('file', file)
    try {
      const uploaded = await call<{ id: string; name: string }>('/uploads', { method: 'POST', body })
      setFileIds(current => [...current, uploaded.id])
      setFiles(current => [...current, { id: uploaded.id, name: uploaded.name }])
      setMessage('File added. Save to keep it in the project.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not upload file') }
  }

  return <Frame title="Projects">
    <p className={quiet}>A project holds instructions, notes and files. Its chats get all of them. Assign a chat to a project from the Project menu in the chat header.</p>
    <div className="flex gap-2"><input value={newName} onChange={event => setNewName(event.target.value)} placeholder="New project name" aria-label="New project name" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950" /><button className={button} onClick={() => void create()}>Create</button></div>
    <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">{projects.length === 0 && <li className={`px-4 py-3 ${quiet}`}>No projects yet.</li>}{projects.map(project => <li key={project.id}><button className={`w-full px-4 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-800 ${selected?.id === project.id ? 'bg-slate-100 dark:bg-slate-800' : ''}`} onClick={() => open(project)}>{project.name}<span className={`ml-2 ${quiet}`}>{project.notes.length} notes, {project.files?.length ?? project.file_ids.length} files</span></button></li>)}</ul>
    {selected && <section className="space-y-4" aria-label="Project details">
      <label className="block text-sm font-medium" htmlFor="project-name">Name</label>
      <input id="project-name" value={name} onChange={event => setName(event.target.value)} className={field} />
      <label className="block text-sm font-medium" htmlFor="project-instructions">Instructions</label>
      <textarea id="project-instructions" rows={6} value={instructions} onChange={event => setInstructions(event.target.value)} className={field} placeholder="How Watson should work on this project" />
      <label className="block text-sm font-medium" htmlFor="project-notes">Notes (one per line)</label>
      <textarea id="project-notes" rows={5} value={notesText} onChange={event => setNotesText(event.target.value)} className={field} />
      <div><h2 className="mb-2 text-sm font-medium">Files</h2>{files.length === 0 && fileIds.length === 0 && <p className={quiet}>No files.</p>}<ul className="space-y-1">{fileIds.map(id => { const file = files.find(item => item.id === id); return <li key={id} className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 truncate">{file?.name ?? id}</span><button className="text-red-600" onClick={() => setFileIds(current => current.filter(item => item !== id))}>Remove</button></li> })}</ul>
        <label className="mt-2 inline-block cursor-pointer text-sm text-[#064C7C] underline dark:text-sky-300">Add a file<input type="file" className="hidden" aria-label="Add project file" onChange={event => { const file = event.target.files?.[0]; if (file) void addFile(file); event.target.value = '' }} /></label></div>
      <div className="flex flex-wrap items-center gap-3"><button className={button} onClick={() => void save()}>Save project</button><button className="text-sm text-red-600" onClick={() => void remove()}>Delete project</button>{message && <span role="status" className={quiet}>{message}</span>}</div>
    </section>}
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
  </Frame>
}

export function MemoryScreen() {
  const [notes, setNotes] = useState<{ id?: string; text: string }[]>([])
  const [newNote, setNewNote] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    call<{ notes: Note[] }>('/memory').then(data => setNotes(data.notes.map(note => ({ id: note.id, text: note.text })))).catch(cause => setError(cause.message))
  }, [])

  async function save(next: { id?: string; text: string }[]) {
    try {
      const saved = await call<{ notes: Note[] }>('/memory', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ notes: next.map(note => ({ id: note.id, text: note.text })) }) })
      setNotes(saved.notes.map(note => ({ id: note.id, text: note.text })))
      setMessage('Saved.')
      setError('')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save memory') }
  }

  return <Frame title="Memory">
    <p className={quiet}>Things Watson remembers across every chat. Say &quot;remember that ...&quot; in a chat to add one, or edit and delete them here.</p>
    <ul className="space-y-3">{notes.length === 0 && <li className={quiet}>Nothing saved yet.</li>}{notes.map((note, index) => <li key={note.id ?? index} className="flex items-start gap-2"><textarea aria-label={`Memory note ${index + 1}`} rows={2} value={note.text} onChange={event => setNotes(current => current.map((item, i) => i === index ? { ...item, text: event.target.value } : item))} className={field} /><button className="pt-2 text-sm text-red-600" onClick={() => void save(notes.filter((_, i) => i !== index))}>Delete</button></li>)}</ul>
    <div className="flex gap-2"><input value={newNote} onChange={event => setNewNote(event.target.value)} placeholder="Add a note" aria-label="New memory note" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950" /><button className={button} disabled={!newNote.trim()} onClick={() => { const text = newNote.trim(); setNewNote(''); void save([...notes, { text }]) }}>Add</button></div>
    <div className="flex items-center gap-3"><button className={button} onClick={() => void save(notes.map(note => ({ ...note, text: note.text.trim() })).filter(note => note.text))}>Save changes</button>{message && <span role="status" className={quiet}>{message}</span>}</div>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
  </Frame>
}

type Usage = { month: { cost_usd: number; tokens: number; turns: number }; total: { cost_usd: number; tokens: number; turns: number }; by_chat: { id: string; title: string; cost_usd: number }[] }

export function UsageScreen() {
  const [usage, setUsage] = useState<Usage | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    call<Usage>('/usage').then(setUsage).catch(cause => setError(cause.message))
  }, [])
  const card = 'rounded-xl border border-slate-200 p-4 dark:border-slate-800'
  return <Frame title="Usage">
    {!usage && !error && <p className={quiet}>Loading...</p>}
    {usage && <>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['month', 'total'] as const).map(scope => <section key={scope} className={card} aria-label={scope === 'month' ? 'This month' : 'All time'}><h2 className="text-sm font-medium">{scope === 'month' ? 'This month' : 'All time'}</h2><p className="mt-2 text-2xl font-semibold">{formatUsd(usage[scope].cost_usd)}</p><p className={quiet}>{formatTokens(usage[scope].tokens)} tokens, {formatTokens(usage[scope].turns)} turns</p></section>)}
      </div>
      <section><h2 className="mb-2 text-sm font-medium">Most expensive chats</h2>{usage.by_chat.length === 0 ? <p className={quiet}>No chat spend recorded yet.</p> : <ol className="divide-y divide-slate-200 dark:divide-slate-800">{usage.by_chat.map(item => <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0 truncate">{item.title}</span><span className="shrink-0">{formatUsd(item.cost_usd)}</span></li>)}</ol>}</section>
    </>}
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
  </Frame>
}
