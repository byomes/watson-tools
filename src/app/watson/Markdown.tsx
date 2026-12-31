import type { ReactNode } from 'react'
import CodeBlock from './CodeBlock'
import { parseTable } from './richLogic'

function inline(source: string): ReactNode[] {
  const parts: ReactNode[] = []
  const pattern = /(`[^`]+`|\[([^\]]+)\]\(([^)]+)\)|\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_)/g
  let start = 0
  for (const match of source.matchAll(pattern)) {
    const index = match.index
    if (index > start) parts.push(source.slice(start, index))
    const value = match[0]
    const key = `${index}-${value}`
    if (value.startsWith('`')) parts.push(<code key={key} className="rounded bg-slate-200 px-1 dark:bg-slate-700">{value.slice(1, -1)}</code>)
    else if (value.startsWith('[')) {
      const href = match[3].trim()
      if (/^(https?:\/\/|mailto:)/i.test(href)) parts.push(<a key={key} href={href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline dark:text-blue-300">{match[2]}</a>)
      else parts.push(value)
    } else if (value.startsWith('**')) parts.push(<strong key={key}>{value.slice(2, -2)}</strong>)
    else parts.push(<em key={key}>{value.slice(1, -1)}</em>)
    start = index + value.length
  }
  if (start < source.length) parts.push(source.slice(start))
  return parts
}

type ListLine = { indent: number; ordered: boolean; content: string }

function listLine(line: string): ListLine | null {
  const match = /^(\s*)([-*+] |\d+\. )(.*)$/.exec(line)
  if (!match) return null
  return { indent: match[1].length, ordered: /\d/.test(match[2][0]), content: match[3] }
}

function list(lines: string[], from: number, indent: number, ordered: boolean): [ReactNode, number] {
  const children: ReactNode[] = []
  let index = from
  while (index < lines.length) {
    const item = listLine(lines[index])
    if (!item || item.indent < indent || item.indent === indent && item.ordered !== ordered) break
    if (item.indent > indent) break
    index++
    const nested: ReactNode[] = []
    while (index < lines.length) {
      const next = listLine(lines[index])
      if (!next || next.indent <= indent) break
      const [child, end] = list(lines, index, next.indent, next.ordered)
      nested.push(child)
      index = end
    }
    children.push(<li key={index}>{inline(item.content)}{nested}</li>)
  }
  const className = 'ml-5 my-1 list-outside space-y-1'
  return ordered ? [<ol key={from} className={`${className} list-decimal`}>{children}</ol>, index]
    : [<ul key={from} className={`${className} list-disc`}>{children}</ul>, index]
}

export default function Markdown({ source }: { source: string }) {
  const lines = source.split(/\r?\n/)
  const blocks: ReactNode[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) { index++; continue }
    if (/^\s*```/.test(line)) {
      const language = line.trim().slice(3).trim()
      const code: string[] = []
      const start = index++
      while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++])
      if (index < lines.length) index++
      blocks.push(<CodeBlock key={start} language={language} code={code.join('\n')} />)
      continue
    }
    if (line.includes('|') && index + 1 < lines.length && parseTable([line, lines[index + 1]])) {
      const start = index
      let end = index + 2
      while (end < lines.length && lines[end].includes('|') && lines[end].trim()) end++
      const table = parseTable(lines.slice(start, end))!
      const align = (i: number) => table.align[i] === 'center' ? 'text-center' : table.align[i] === 'right' ? 'text-right' : 'text-left'
      blocks.push(<div key={start} className="my-3 overflow-x-auto"><table className="min-w-full border-collapse text-left text-sm"><thead><tr>{table.header.map((cell, i) => <th key={i} className={`border border-slate-300 bg-slate-100 px-2 py-1 font-semibold dark:border-slate-700 dark:bg-slate-800 ${align(i)}`}>{inline(cell)}</th>)}</tr></thead><tbody>{table.rows.map((row, r) => <tr key={r}>{row.map((cell, i) => <td key={i} className={`border border-slate-300 px-2 py-1 dark:border-slate-700 ${align(i)}`}>{inline(cell)}</td>)}</tr>)}</tbody></table></div>)
      index = end
      continue
    }
    const item = listLine(line)
    if (item) {
      const [node, end] = list(lines, index, item.indent, item.ordered)
      blocks.push(node)
      index = end
      continue
    }
    const paragraph: string[] = [line]
    const start = index++
    while (index < lines.length && lines[index].trim() && !/^(#{1,6})\s|^\s*```|^\s*(?:---+|\*\*\*+|___+)\s*$/.test(lines[index]) && !listLine(lines[index])) paragraph.push(lines[index++])
    blocks.push(<p key={start} className="my-2 whitespace-pre-wrap leading-7">{inline(paragraph.join('\n'))}</p>)
  }
  return <div className="min-w-0 break-words">{blocks}</div>
}
