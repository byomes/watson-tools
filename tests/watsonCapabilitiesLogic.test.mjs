import assert from 'node:assert/strict'
import test from 'node:test'
import { GET } from '../src/app/api/watson/[...path]/route.ts'
import { badgesFor, filterSkills, filterTools, formatTtl, groupTools, isCapabilities, matchesQuery, plainName, ttlNote } from '../src/app/watson/tools/capabilitiesLogic.ts'

const tool = (over) => ({ name: 'watson_tasks', group: 'Calendar and Tasks', description: 'Open tasks.', kind: 'read', cache: 'none', ttl_s: null, example: 'What are my open tasks?', ...over })

test('badges follow kind and background readiness', () => {
  assert.deepEqual(badgesFor(tool({ kind: 'read', cache: 'prewarm', ttl_s: 60 })).map(b => b.label), ['Read', 'Ready in background'])
  assert.deepEqual(badgesFor(tool({ kind: 'action' })).map(b => b.label), ['Action'])
  assert.deepEqual(badgesFor(tool({ kind: 'two_step' })).map(b => b.label), ['Needs your yes'])
  assert.deepEqual(badgesFor(tool({ kind: 'read', cache: 'on_demand', ttl_s: 600 })).map(b => b.label), ['Read'])
})

test('plain names and ttl notes', () => {
  assert.equal(plainName('watson_build_queue'), 'Watson build queue')
  assert.equal(formatTtl(60), '1 min')
  assert.equal(formatTtl(3600), '1 hour')
  assert.equal(formatTtl(21600), '6 hours')
  assert.equal(ttlNote(tool({ cache: 'none' })), null)
  assert.match(ttlNote(tool({ cache: 'prewarm', ttl_s: 900 })), /every 15 min/)
  assert.match(ttlNote(tool({ cache: 'on_demand', ttl_s: 300 })), /after the first ask/)
})

test('search matches every term across name, group, description and example', () => {
  assert.equal(matchesQuery(['Watson tasks', 'open'], ''), true)
  assert.equal(matchesQuery(['Watson tasks', 'open'], 'TASKS open'), true)
  assert.equal(matchesQuery(['Watson tasks', 'open'], 'tasks calendar'), false)
  const tools = [tool(), tool({ name: 'get_weather', group: 'Web', description: 'Forecast.', example: 'Weather?' })]
  assert.deepEqual(filterTools(tools, 'forecast').map(t => t.name), ['get_weather'])
  assert.equal(filterSkills([{ slug: 'kb_search', name: 'KB search', description: 'Search notes.' }], 'notes').length, 1)
})

test('groups keep server order and drop empty sections', () => {
  const groups = ['News', 'Web', 'System']
  const sections = groupTools([tool({ name: 'b', group: 'System' }), tool({ name: 'a', group: 'Web' }), tool({ name: 'c', group: 'System' })], groups)
  assert.deepEqual(sections.map(s => s.group), ['Web', 'System'])
  assert.deepEqual(sections[1].tools.map(t => t.name), ['b', 'c'])
})

test('isCapabilities accepts the endpoint shape and rejects errors', () => {
  assert.equal(isCapabilities({ counts: {}, groups: [], tools: [], skills: [] }), true)
  assert.equal(isCapabilities({ error: 'Skills are unavailable' }), false)
  assert.equal(isCapabilities(null), false)
})

test('proxy forwards the capabilities endpoint and still rejects unknown paths', async () => {
  const original = globalThis.fetch
  let seen
  globalThis.fetch = async (url) => { seen = String(url); return Response.json({ counts: {}, tools: [], groups: [], skills: [] }) }
  try {
    const ok = await GET(new Request('http://localhost/api/watson/capabilities'), { params: Promise.resolve({ path: ['capabilities'] }) })
    assert.equal(ok.status, 200)
    assert.equal(seen, 'http://127.0.0.1:10040/api/capabilities')
  } finally { globalThis.fetch = original }
  const denied = await GET(new Request('http://localhost/api/watson/capabilities/extra'), { params: Promise.resolve({ path: ['capabilities', 'extra'] }) })
  assert.equal(denied.status, 404)
})
