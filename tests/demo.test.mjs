import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { order, validateMenu } from '../src/order.mjs'
import { demoSlots } from '../src/demo-slots.mjs'

const menu = JSON.parse(await readFile(new URL('../fixtures/demo/menu.json', import.meta.url), 'utf8'))
test('Demo slots roll into the next weekend in Singapore, with one closed window', () => {
  for (const [iso, saturday] of [
    ['2026-12-15T12:00:00+08:00', '2026-12-19'],
    ['2026-12-18T16:00:00Z', '2026-12-26'],
    ['2026-12-27T18:00:00Z', '2027-01-02']
  ]) {
    const now = Date.parse(iso)
    const slots = demoSlots(now)
    const shop = { ...menu, slots }
    assert.deepEqual(validateMenu(shop), [])
    const result = order(shop, { now, quantities: { A: 2, B: 1 }, slotId: saturday })
    assert.equal(result.availableSlots.length, 2)
    assert.equal(result.error, null)
    assert.equal(result.totalCents, 3390)
    assert.equal(result.url, null)
    assert.equal(menu.phone, null)
    assert.equal(menu.mode, 'demo')
    assert.ok(result.text.includes(saturday + ' 14:00–16:00'))
  }
})
