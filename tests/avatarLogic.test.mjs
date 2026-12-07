import assert from 'node:assert/strict'
import test from 'node:test'
import { avatarColorIndex, avatarInitials } from '../src/app/sms/(gated)/avatarLogic.ts'

test('initials take the first letter of the first two words', () => {
  assert.equal(avatarInitials('Ada Lovelace'), 'AL')
  assert.equal(avatarInitials('Mary Ann Smith'), 'MA')
  assert.equal(avatarInitials('Smith & Jones'), 'SJ')
  assert.equal(avatarInitials('  solo  '), 'S')
  assert.equal(avatarInitials(''), '')
})

test('color index is stable and within the six iOS colors', () => {
  const a = avatarColorIndex('Ada Lovelace')
  assert.equal(a, avatarColorIndex('Ada Lovelace'))
  for (const name of ['', 'x', 'Group chat', '+15555550100']) {
    const index = avatarColorIndex(name)
    assert.ok(index >= 0 && index < 6)
  }
})
