import assert from 'node:assert/strict'
import test from 'node:test'
import {
  activeIndex, addVersion, branchChat, dateGroup, editLastUser, groupChats, queueNext, setFeedback,
  shortcutAction, showVersion, suggestFollowUps, toggleStar, versionsOf,
} from '../src/app/watson/chatLogic.ts'

const now = new Date(2026, 11, 30, 12, 0, 0)
const iso = (y, m, d, h = 9) => new Date(y, m, d, h).toISOString()

test('date groups use calendar days in local time', () => {
  assert.equal(dateGroup(iso(2026, 11, 30, 1), now), 'Today')
  assert.equal(dateGroup(iso(2026, 11, 29, 23), now), 'Yesterday')
  assert.equal(dateGroup(iso(2026, 11, 24), now), 'Previous 7 days')
  assert.equal(dateGroup(iso(2026, 11, 1), now), 'Older')
  assert.equal(dateGroup('not a date', now), 'Older')
})

test('groupChats puts pinned first, skips archived, and drops empty groups', () => {
  const groups = groupChats([
    { id: 'a', updated_at: iso(2026, 11, 30), pinned: false },
    { id: 'b', updated_at: iso(2026, 11, 1), pinned: true },
    { id: 'c', updated_at: iso(2026, 11, 29), archived: true },
    { id: 'd', updated_at: iso(2026, 11, 29) },
  ], now)
  assert.deepEqual(groups.map(group => group.name), ['Pinned', 'Today', 'Yesterday'])
  assert.deepEqual(groups[2].items.map(item => item.id), ['d'])
})

test('a message without versions has one version, and retries add the new reply as active', () => {
  const message = { id: 'm', role: 'assistant', content: 'First', at: 'x' }
  assert.deepEqual(versionsOf(message), [{ content: 'First', note: undefined, at: 'x' }])
  const retried = addVersion(message, { content: 'Second', note: 'n', at: 'y' })
  assert.equal(retried.versions.length, 2)
  assert.equal(retried.version, 1)
  assert.equal(retried.content, 'Second')
  assert.equal(retried.note, 'n')
  const back = showVersion(retried, 0)
  assert.equal(back.content, 'First')
  assert.equal(back.version, 0)
  assert.equal(activeIndex(showVersion(retried, 99)), 1)
})

test('feedback toggles off when the same thumb is pressed again', () => {
  const message = { id: 'm', role: 'assistant', content: 'x', at: 'x' }
  assert.equal(setFeedback(message, 'up').feedback, 'up')
  assert.equal(setFeedback({ ...message, feedback: 'up' }, 'up').feedback, null)
  assert.equal(setFeedback({ ...message, feedback: 'up' }, 'down').feedback, 'down')
  assert.equal(toggleStar(message).starred, true)
  assert.equal(toggleStar({ ...message, starred: true }).starred, false)
})

test('editing the last user message drops the reply after it', () => {
  const messages = [
    { id: '1', role: 'user', content: 'one', at: 'a' },
    { id: '2', role: 'assistant', content: 'r1', at: 'a' },
    { id: '3', role: 'user', content: 'two', at: 'a' },
    { id: '4', role: 'assistant', content: 'r2', at: 'a' },
  ]
  assert.deepEqual(editLastUser(messages, 'two edited').map(item => [item.id, item.content]), [['1', 'one'], ['2', 'r1'], ['3', 'two edited']])
  assert.equal(editLastUser([{ id: 'x', role: 'assistant', content: 'hi', at: 'a' }], 'z'), null)
})

test('a branch copies messages up to the chosen message with new ids and parent links', () => {
  const chat = {
    id: 'parent', title: 'Plan', model: 'm', updated_at: 'old', pinned: true,
    messages: [
      { id: '1', role: 'user', content: 'a', at: 'a' },
      { id: '2', role: 'assistant', content: 'b', at: 'a' },
      { id: '3', role: 'user', content: 'c', at: 'a' },
    ],
  }
  let counter = 0
  const branch = branchChat(chat, '2', { id: 'child', now: 'now', makeId: () => `n${++counter}` })
  assert.equal(branch.id, 'child')
  assert.equal(branch.parent_chat_id, 'parent')
  assert.equal(branch.branched_from_message_id, '2')
  assert.equal(branch.title, 'Plan (branch)')
  assert.equal(branch.pinned, false)
  assert.deepEqual(branch.messages.map(item => item.id), ['n1', 'n2'])
  assert.equal(branchChat(chat, 'missing', { id: 'x', now: 'n', makeId: () => 'q' }), null)
})

test('queued follow-ups go out in order', () => {
  assert.deepEqual(queueNext(['a', 'b']), { next: 'a', rest: ['b'] })
  assert.deepEqual(queueNext([]), { next: undefined, rest: [] })
})

test('keyboard shortcuts need Ctrl or Cmd', () => {
  assert.equal(shortcutAction({ key: 'k', ctrlKey: true }), 'search')
  assert.equal(shortcutAction({ key: 'K', metaKey: true }), 'search')
  assert.equal(shortcutAction({ key: 'O', ctrlKey: true, shiftKey: true }), 'new')
  assert.equal(shortcutAction({ key: ',', metaKey: true }), 'settings')
  assert.equal(shortcutAction({ key: 'k' }), null)
  assert.equal(shortcutAction({ key: 'k', ctrlKey: true, shiftKey: true }), null)
})

test('follow-up chips come from the reply text only', () => {
  assert.deepEqual(suggestFollowUps(''), [])
  assert.deepEqual(suggestFollowUps('Done.'), ['Tell me more'])
  assert.deepEqual(suggestFollowUps('Want me to add it?'), ['Yes, go ahead'])
  assert.ok(suggestFollowUps('Here:\n```js\nx()\n```').includes('Explain this code'))
  assert.ok(suggestFollowUps('| a | b |\n|---|---|\n| 1 | 2 |').includes('Summarize this table'))
  assert.ok(suggestFollowUps('First do this. Next do that.\n1. one\n2. two').includes('Give me the steps in more detail'))
  assert.ok(suggestFollowUps('x'.repeat(700)).includes('Shorten that'))
  assert.ok(suggestFollowUps('```a```\n? ok?').length <= 3)
})
