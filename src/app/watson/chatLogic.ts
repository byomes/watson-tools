// Pure chat-state helpers for the Watson chat page. No React, no network, so the rules are testable on their own.

export type Version = { content: string; note?: string; at: string }

export type MessageLike = {
  id: string
  role: 'user' | 'assistant'
  content: string
  note?: string
  at: string
  attachments?: { id: string; name: string; type: string; size: number; kind: string }[]
  versions?: Version[]
  version?: number
  feedback?: 'up' | 'down' | null
  starred?: boolean
  tools?: string[]
  thinking?: string
}

export type ChatLike<M extends MessageLike = MessageLike> = {
  id: string
  title: string
  model: string
  updated_at: string
  pinned?: boolean
  archived?: boolean
  project_id?: string | null
  parent_chat_id?: string | null
  branched_from_message_id?: string | null
  messages: M[]
}

export const STARTERS = [
  'Summarize my morning briefing',
  'What is on my calendar this week?',
  'Help me draft a short note to a family member',
]

export const DATE_GROUPS = ['Pinned', 'Today', 'Yesterday', 'Previous 7 days', 'Older'] as const
export type DateGroup = typeof DATE_GROUPS[number]

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

// Calendar-day buckets in the viewer's local time, so "Yesterday" means yesterday on the phone or laptop.
export function dateGroup(updatedAt: string, now: Date): Exclude<DateGroup, 'Pinned'> {
  const when = new Date(updatedAt)
  if (Number.isNaN(when.getTime())) return 'Older'
  const days = Math.round((startOfDay(now) - startOfDay(when)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days <= 7) return 'Previous 7 days'
  return 'Older'
}

export function groupChats<T extends { updated_at: string; pinned?: boolean; archived?: boolean }>(items: T[], now: Date) {
  const groups = new Map<DateGroup, T[]>(DATE_GROUPS.map(name => [name, []]))
  for (const item of [...items].filter(item => !item.archived).sort((a, b) => b.updated_at.localeCompare(a.updated_at))) {
    groups.get(item.pinned === true ? 'Pinned' : dateGroup(item.updated_at, now))!.push(item)
  }
  return DATE_GROUPS.map(name => ({ name, items: groups.get(name)! })).filter(group => group.items.length > 0)
}

// A reply's versions. Older messages have no versions list; their single reply is version 0.
export function versionsOf<M extends MessageLike>(message: M): Version[] {
  if (message.versions?.length) return message.versions
  return [{ content: message.content, note: message.note, at: message.at }]
}

export function activeIndex<M extends MessageLike>(message: M): number {
  const versions = versionsOf(message)
  const index = message.version ?? versions.length - 1
  return Math.min(Math.max(index, 0), versions.length - 1)
}

// Show version `index`; content and note always mirror the active version (server rule).
export function showVersion<M extends MessageLike>(message: M, index: number): M {
  const versions = versionsOf(message)
  const safe = Math.min(Math.max(index, 0), versions.length - 1)
  const active = versions[safe]
  return { ...message, versions, version: safe, content: active.content, note: active.note }
}

// A retry adds a new reply to the same message and makes it the active version. Earlier replies are kept.
export function addVersion<M extends MessageLike>(message: M, reply: Version): M {
  const versions = [...versionsOf(message), reply]
  return showVersion({ ...message, versions }, versions.length - 1)
}

export function setFeedback<M extends MessageLike>(message: M, value: 'up' | 'down'): M {
  return { ...message, feedback: message.feedback === value ? null : value }
}

export function toggleStar<M extends MessageLike>(message: M): M {
  return { ...message, starred: message.starred !== true }
}

// Index of the most recent user message, or -1 when there is none.
export function lastUserIndex(messages: MessageLike[]): number {
  for (let index = messages.length - 1; index >= 0; index--) if (messages[index].role === 'user') return index
  return -1
}

// Edit the last user message: keep everything before it and replace its text. The caller re-runs the turn.
export function editLastUser<M extends MessageLike>(messages: M[], text: string): M[] | null {
  const index = lastUserIndex(messages)
  if (index < 0) return null
  return [...messages.slice(0, index), { ...messages[index], content: text }]
}

// A branch copies messages up to and including messageId into a new chat that remembers where it came from.
export function branchChat<M extends MessageLike>(
  chat: ChatLike<M>,
  messageId: string,
  options: { id: string; now: string; makeId: () => string },
): ChatLike<M> | null {
  const index = chat.messages.findIndex(message => message.id === messageId)
  if (index < 0) return null
  const copied = chat.messages.slice(0, index + 1).map(message => ({ ...message, id: options.makeId() }))
  return {
    ...chat,
    id: options.id,
    title: `${chat.title || 'New chat'} (branch)`.slice(0, 200),
    pinned: false,
    archived: false,
    parent_chat_id: chat.id,
    branched_from_message_id: messageId,
    updated_at: options.now,
    messages: copied,
  }
}

export function queueNext(queue: string[]): { next: string | undefined; rest: string[] } {
  return { next: queue[0], rest: queue.slice(1) }
}

export function shortcutAction(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }): 'new' | 'search' | 'settings' | null {
  const modifier = event.ctrlKey || event.metaKey
  if (!modifier) return null
  const key = event.key.toLowerCase()
  if (key === 'k' && !event.shiftKey) return 'search'
  if (key === 'o' && event.shiftKey) return 'new'
  if (key === ',') return 'settings'
  return null
}

// Quick follow-up chips, chosen from the reply text alone. No model call.
export function suggestFollowUps(reply: string): string[] {
  const text = reply.trim()
  if (!text) return []
  const chips: string[] = []
  if (/```/.test(text)) chips.push('Explain this code')
  if (/^\s*\|.+\|\s*$/m.test(text)) chips.push('Summarize this table')
  if (/^\s*(\d+\.|[-*])\s/m.test(text) && /\b(step|steps|first|next)\b/i.test(text)) chips.push('Give me the steps in more detail')
  const lastSentence = text.split(/(?<=[.!?])\s+|\n+/).filter(Boolean).pop() ?? ''
  if (lastSentence.trim().endsWith('?')) chips.push('Yes, go ahead')
  if (text.length > 600) chips.push('Shorten that')
  if (!chips.length) chips.push('Tell me more')
  return chips.slice(0, 3)
}
