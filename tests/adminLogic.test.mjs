import assert from 'node:assert/strict'
import test from 'node:test'
import { errorText, fontClass, formatTokens, formatUsd, notesFromText, parseFont, parseTheme, textFromNotes, themeIsDark, validProjectName } from '../src/app/watson/adminLogic.ts'

test('theme and font settings fall back to the defaults', () => {
  assert.equal(parseTheme('dark'), 'dark')
  assert.equal(parseTheme('purple'), 'system')
  assert.equal(parseTheme(null), 'system')
  assert.equal(themeIsDark('dark', false), true)
  assert.equal(themeIsDark('light', true), false)
  assert.equal(themeIsDark('system', true), true)
  assert.equal(themeIsDark('system', false), false)
  assert.equal(parseFont('large'), 'large')
  assert.equal(parseFont('huge'), 'medium')
  assert.equal(fontClass('small'), 'text-sm')
  assert.equal(fontClass('medium'), 'text-base')
  assert.equal(fontClass('large'), 'text-lg')
})

test('notes come from lines: blanks dropped, trimmed, capped', () => {
  assert.deepEqual(notesFromText('  one \n\n two\r\n'), [{ text: 'one' }, { text: 'two' }])
  assert.equal(notesFromText('x'.repeat(2500))[0].text.length, 2000)
  assert.equal(notesFromText(Array.from({ length: 250 }, (_, i) => `n${i}`).join('\n')).length, 200)
  assert.equal(textFromNotes([{ text: 'a' }, { text: 'b', id: 'x' }]), 'a\nb')
})

test('project names are 1 to 120 characters after trimming', () => {
  assert.equal(validProjectName('  '), false)
  assert.equal(validProjectName('Trip'), true)
  assert.equal(validProjectName('x'.repeat(121)), false)
})

test('money and token numbers read cleanly', () => {
  assert.equal(formatUsd(1.5), '$1.50')
  assert.equal(formatUsd(0), '$0.00')
  assert.equal(formatUsd(0.0042), '$0.0042')
  assert.equal(formatUsd(Number.NaN), '$0.00')
  assert.equal(formatTokens(1234567), '1,234,567')
  assert.equal(formatTokens(undefined), '0')
})

test('error text is plain English for the common statuses', () => {
  assert.match(errorText(404), /gone/)
  assert.match(errorText(400), /did not accept/)
  assert.equal(errorText(502), 'Watson returned 502.')
})
