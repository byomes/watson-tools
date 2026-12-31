'use client'

import { useState } from 'react'
import { highlightCode } from './richLogic'

// A fenced code block: highlighted, with a copy button that shows "Copied" for a moment.
export default function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false)
  const { html, language: detected } = highlightCode(code, language)

  async function copy() {
    try { await navigator.clipboard.writeText(code) }
    catch {
      const area = document.createElement('textarea')
      area.value = code
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return <div className="my-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-sm dark:border-slate-700 dark:bg-slate-900">
    <div className="flex items-center justify-between px-3 py-1 text-xs text-slate-600 dark:text-slate-400">
      <span>{language.trim() || detected || 'text'}</span>
      <button type="button" onClick={() => void copy()} className="rounded px-2 py-0.5 hover:bg-slate-200 dark:hover:bg-slate-800" aria-label="Copy code">{copied ? 'Copied' : 'Copy code'}</button>
    </div>
    <pre className="overflow-x-auto p-3"><code className="hljs" dangerouslySetInnerHTML={{ __html: html }} /></pre>
  </div>
}
