// Pure helpers for rich reply output: tables, code highlighting, and tool labels. No React, no network.
import hljs from 'highlight.js/lib/common'

export type Table = { header: string[]; align: ('left' | 'center' | 'right' | null)[]; rows: string[][] }

const SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/

export function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map(cell => cell.trim())
}

// A GitHub-style table: a header row, a separator row of dashes, then body rows. Returns null if the lines are not a table.
export function parseTable(lines: string[]): Table | null {
  if (lines.length < 2 || !lines[0].includes('|') || !SEPARATOR.test(lines[1]) || !lines[1].includes('-')) return null
  const header = splitRow(lines[0])
  const align = splitRow(lines[1]).map(cell => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    return left && right ? 'center' : right ? 'right' : left ? 'left' : null
  })
  const rows = lines.slice(2).map(line => {
    const cells = splitRow(line)
    return header.map((_, index) => cells[index] ?? '')
  })
  return { header, align: header.map((_, index) => align[index] ?? null), rows }
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

// Highlighted HTML for a code block. highlight.js escapes its input; unknown languages are escaped plain text.
export function highlightCode(code: string, language: string): { html: string; language: string } {
  const name = language.trim().toLowerCase().split(/\s+/)[0] ?? ''
  if (name && hljs.getLanguage(name)) {
    return { html: hljs.highlight(code, { language: name, ignoreIllegals: true }).value, language: name }
  }
  return { html: escapeHtml(code), language: '' }
}

// Short label for a tool event while the model works, e.g. "Searching the web...".
const TOOL_LABELS: Record<string, string> = {
  web_search: 'Searching the web...',
  read_webpage: 'Reading a web page...',
  get_weather: 'Checking the weather...',
  get_bible_passage: 'Looking up a Bible passage...',
  watson_calendar: 'Checking the calendar...',
}

export function toolLabel(name: string): string {
  if (TOOL_LABELS[name]) return TOOL_LABELS[name]
  const words = name.replace(/^watson_/, '').replace(/_/g, ' ').trim()
  return words ? `Using ${words}...` : 'Working...'
}

const PAST: Record<string, string> = {
  web_search: 'web search',
  read_webpage: 'a web page',
  get_weather: 'the weather',
  get_bible_passage: 'a Bible passage',
  watson_calendar: 'the calendar',
}

// Past-tense phrase for the "Used ..." line under a reply.
export function toolsUsedText(names: string[]): string {
  const seen = [...new Set(names)]
  if (!seen.length) return ''
  return `Used ${seen.map(name => PAST[name] ?? name.replace(/^watson_/, '').replace(/_/g, ' ')).join(', ')}`
}
