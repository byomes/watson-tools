import assert from 'node:assert/strict'
import test from 'node:test'
import { escapeHtml, highlightCode, parseTable, splitRow, toolLabel, toolsUsedText } from '../src/app/watson/richLogic.ts'

test('a markdown table parses into header, alignment, and padded rows', () => {
  const table = parseTable(['| Name | Count | Note |', '|:---|---:|:---:|', '| Ann | 3 |', '| Ben | 4 | ok | extra |'])
  assert.deepEqual(table.header, ['Name', 'Count', 'Note'])
  assert.deepEqual(table.align, ['left', 'right', 'center'])
  assert.deepEqual(table.rows, [['Ann', '3', ''], ['Ben', '4', 'ok']])
})

test('lines that are not a table are rejected', () => {
  assert.equal(parseTable(['just text', '---']), null)
  assert.equal(parseTable(['| a | b |', 'no separator']), null)
  assert.equal(parseTable(['| a |']), null)
  assert.deepEqual(splitRow('| a | b |'), ['a', 'b'])
})

test('code highlighting escapes HTML and falls back to plain escaped text', () => {
  const known = highlightCode('const x = "<b>";', 'JavaScript')
  assert.equal(known.language, 'javascript')
  assert.match(known.html, /hljs-keyword/)
  assert.doesNotMatch(known.html, /<b>/)
  const unknown = highlightCode('a < b && "c"', 'nonesuch')
  assert.equal(unknown.language, '')
  assert.equal(unknown.html, 'a &lt; b &amp;&amp; &quot;c&quot;')
  assert.equal(highlightCode('<script>', '').html, '&lt;script&gt;')
  assert.equal(escapeHtml(`'`), '&#39;')
})

test('tool events get a readable label and replies list the tools used once', () => {
  assert.equal(toolLabel('web_search'), 'Searching the web...')
  assert.equal(toolLabel('watson_church_lookup'), 'Using church lookup...')
  assert.equal(toolLabel(''), 'Working...')
  assert.equal(toolsUsedText(['web_search', 'web_search', 'read_webpage']), 'Used web search, a web page')
  assert.equal(toolsUsedText([]), '')
  assert.equal(toolsUsedText(['watson_people']), 'Used people')
})
