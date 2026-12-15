export type ToolKind = 'read' | 'action' | 'two_step'
export type CacheClass = 'prewarm' | 'on_demand' | 'none'

export type Tool = {
  name: string
  group: string
  description: string
  kind: ToolKind
  cache: CacheClass
  ttl_s: number | null
  example: string
}

export type Skill = { slug: string; name: string; description: string }

export type Capabilities = {
  counts: { tools: number; skills: number; read: number; action: number; two_step: number; ready_in_background: number }
  groups: string[]
  tools: Tool[]
  skills: Skill[]
  skills_available: boolean
}

export type Badge = { label: string; tone: 'read' | 'action' | 'yes' | 'ready' }

export function badgesFor(tool: Tool): Badge[] {
  const badges: Badge[] = []
  if (tool.kind === 'read') badges.push({ label: 'Read', tone: 'read' })
  if (tool.kind === 'action') badges.push({ label: 'Action', tone: 'action' })
  if (tool.kind === 'two_step') badges.push({ label: 'Needs your yes', tone: 'yes' })
  if (tool.cache === 'prewarm') badges.push({ label: 'Ready in background', tone: 'ready' })
  return badges
}

export function plainName(name: string): string {
  const spaced = name.replace(/_/g, ' ').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

// Every whitespace-separated term must appear somewhere in the searchable text.
export function matchesQuery(haystack: string[], query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return true
  const text = haystack.join(' ').toLowerCase()
  return terms.every(term => text.includes(term))
}

export function filterTools(tools: Tool[], query: string): Tool[] {
  return tools.filter(tool => matchesQuery([plainName(tool.name), tool.name, tool.group, tool.description, tool.example], query))
}

export function filterSkills(skills: Skill[], query: string): Skill[] {
  return skills.filter(skill => matchesQuery([skill.name, skill.slug, skill.description], query))
}

// Groups keep the server's order and drop empty groups, so a search only shows sections with matches.
export function groupTools(tools: Tool[], groups: string[]): { group: string; tools: Tool[] }[] {
  const order = new Map(groups.map((group, index) => [group, index]))
  const sections = new Map<string, Tool[]>()
  for (const tool of tools) {
    const list = sections.get(tool.group) ?? []
    list.push(tool)
    sections.set(tool.group, list)
  }
  return [...sections.entries()]
    .sort(([a], [b]) => (order.get(a) ?? groups.length) - (order.get(b) ?? groups.length))
    .map(([group, list]) => ({ group, tools: list }))
}

export function ttlNote(tool: Tool): string | null {
  if (tool.cache === 'on_demand') return 'Keeps its answer for a while after the first ask.'
  if (tool.cache === 'prewarm' && tool.ttl_s) return `Kept ready in the background, refreshed about every ${formatTtl(tool.ttl_s)}.`
  return null
}

export function formatTtl(seconds: number): string {
  if (seconds >= 3600) return `${Math.round(seconds / 3600)} hour${seconds >= 7200 ? 's' : ''}`
  if (seconds >= 60) return `${Math.round(seconds / 60)} min`
  return `${seconds} sec`
}

export function isCapabilities(value: unknown): value is Capabilities {
  if (!value || typeof value !== 'object') return false
  const v = value as Partial<Capabilities>
  return Array.isArray(v.tools) && Array.isArray(v.groups) && Array.isArray(v.skills) && typeof v.counts === 'object' && v.counts !== null
}
