'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useAutoTheme } from '@/lib/useAutoTheme'
import {
  badgesFor, filterSkills, filterTools, groupTools, isCapabilities, plainName, ttlNote,
  type Badge, type Capabilities, type Tool,
} from './capabilitiesLogic'

const BADGE_TONE: Record<Badge['tone'], string> = {
  read: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200',
  action: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
  yes: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100',
  ready: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100',
}

function Badges({ tool }: { tool: Tool }) {
  return <div className="flex flex-wrap gap-1.5">{badgesFor(tool).map(badge => (
    <span key={badge.label} className={`rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_TONE[badge.tone]}`}>{badge.label}</span>
  ))}</div>
}

function ExampleButton({ phrase }: { phrase: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    const text = `"${phrase}"`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button type="button" onClick={copy} className="mt-2 block w-full rounded-lg border border-dashed border-slate-300 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
      <span className="text-xs text-slate-600 dark:text-slate-400">{copied ? 'Copied. Say it to Watson.' : 'Tap to copy. Say it to Watson:'}</span>
      <span className="mt-0.5 block">{phrase}</span>
    </button>
  )
}

function ToolCard({ tool }: { tool: Tool }) {
  const note = ttlNote(tool)
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-2">
        <h3 className="font-medium">{plainName(tool.name)}</h3>
        <Badges tool={tool} />
        <p className="text-sm text-slate-600 dark:text-slate-300">{tool.description}</p>
        {note && <p className="text-xs text-slate-600 dark:text-slate-400">{note}</p>}
      </div>
      <ExampleButton phrase={tool.example} />
    </li>
  )
}

export default function ToolsPage() {
  useAutoTheme()
  const [data, setData] = useState<Capabilities | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')

  async function load() {
    setFailed(false)
    try {
      const response = await fetch('/api/watson/capabilities', { cache: 'no-store' })
      const body: unknown = await response.json()
      if (!response.ok || !isCapabilities(body)) throw new Error('bad response')
      setData(body)
    } catch {
      setFailed(true)
    }
  }

  useEffect(() => { void load() }, [])

  const sections = useMemo(() => {
    if (!data) return []
    return groupTools(filterTools(data.tools, query), data.groups)
  }, [data, query])

  const skills = useMemo(() => (data ? filterSkills(data.skills, query) : []), [data, query])
  const shown = sections.reduce((sum, section) => sum + section.tools.length, 0)

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Tools and skills</h1>
          <Link href="/watson" className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">Back to chat</Link>
        </div>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">What Watson can do for you. Tap an example to copy it.</p>

        {data && (
          <div className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="Counts">
            <span className="rounded-lg bg-slate-100 px-3 py-1 dark:bg-slate-800">{data.counts.tools} tools</span>
            <span className="rounded-lg bg-slate-100 px-3 py-1 dark:bg-slate-800">{data.counts.skills} skills</span>
            <span className="rounded-lg bg-slate-100 px-3 py-1 dark:bg-slate-800">{data.counts.read} read</span>
            <span className="rounded-lg bg-slate-100 px-3 py-1 dark:bg-slate-800">{data.counts.action} actions</span>
            <span className="rounded-lg bg-slate-100 px-3 py-1 dark:bg-slate-800">{data.counts.two_step} need your yes</span>
            <span className="rounded-lg bg-slate-100 px-3 py-1 dark:bg-slate-800">{data.counts.ready_in_background} ready in background</span>
          </div>
        )}

        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
         placeholder="Search tools and skills"
          aria-label="Search tools and skills"
          className="mt-4 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base placeholder:text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:placeholder:text-slate-400"
        />

        {failed && (
          <div className="mt-6 rounded-lg border border-red-200 p-4 text-sm text-red-700 dark:border-red-900 dark:text-red-400" role="alert">
            Could not load the tools list. <button type="button" className="underline" onClick={() => void load()}>Try again</button>
          </div>
        )}
        {!data && !failed && <p className="mt-6 text-sm text-slate-600 dark:text-slate-400">Loading...</p>}

        {data && query.trim() !== '' && <p className="mt-4 text-sm text-slate-600 dark:text-slate-400">{shown} tools and {skills.length} skills match.</p>}

        {data && sections.map(section => (
          <details key={section.group} open className="group mt-6">
            <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg bg-slate-100 px-4 py-3 font-semibold dark:bg-slate-800">
              <span>{section.group} <span className="font-normal text-slate-600 dark:text-slate-400">({section.tools.length})</span></span>
              <span aria-hidden="true" className="text-slate-600 dark:text-slate-400 transition-transform group-open:rotate-90">›</span>
            </summary>
            <ul className="mt-3 space-y-3">
              {section.tools.map(tool => <ToolCard key={tool.name} tool={tool} />)}
            </ul>
          </details>
        ))}

        {data && (
          <details open={query.trim() !== '' || skills.length > 0} className="group mt-6">
            <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg bg-slate-100 px-4 py-3 font-semibold dark:bg-slate-800">
              <span>Skills <span className="font-normal text-slate-600 dark:text-slate-400">({data.skills_available ? skills.length : 'unavailable'})</span></span>
              <span aria-hidden="true" className="text-slate-600 dark:text-slate-400 transition-transform group-open:rotate-90">›</span>
            </summary>
            {!data.skills_available && <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Skills are unavailable right now. Try again in a minute.</p>}
            <ul className="mt-3 space-y-3">
              {skills.map(skill => (
                <li key={skill.slug} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="font-medium">{skill.name}</h3>
                  {skill.description && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{skill.description}</p>}
                </li>
              ))}
            </ul>
          </details>
        )}

        {data && shown === 0 && skills.length === 0 && <p className="mt-6 text-sm text-slate-600 dark:text-slate-400">Nothing matches that search.</p>}

        {data && (
          <div className="mt-8 space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <p><strong>Read</strong> looks something up. <strong>Action</strong> changes or saves something. <strong>Needs your yes</strong> waits for you to confirm first.</p>
            <p><strong>Ready in background</strong> means Watson keeps the answer warm, so it comes back faster.</p>
          </div>
        )}
      </div>
    </div>
  )
}
