import test from 'node:test'
import assert from 'node:assert/strict'
import { money, order, slotLabel, validateMenu } from '../src/order.mjs'

// Synthetic data only. The non-routable +999 prefix is for string comparisons, never requests.
const phone = '99900000000'
const cutoff = '2027-01-01T00:00:00+08:00'
const now = Date.parse('2026-12-31T15:59:59Z')
const options = { quantities: { A: 2, B: 1 }, slotId: 'morning', now }

function menu() {
  return {
    mode: 'demo', phone: null, defaultLang: 'zh', currency: 'SGD', open: true,
    name: { zh: '虚构点心铺', en: 'Fictional bakery' },
    pickup: { zh: '到店自取', en: 'Pickup only' },
    items: [
      { id: 'A', name: { zh: '凤梨酥', en: 'Pineapple tarts' }, size: { zh: '6 粒装', en: '6 pcs' }, priceCents: 1250, available: true },
      { id: 'B', name: { zh: '奶油曲奇', en: 'Butter cookies' }, size: { zh: '1 盒', en: '1 box' }, priceCents: 890, available: true },
      { id: 'C', name: { zh: '蛋挞', en: 'Egg tarts' }, size: { zh: '1 盒', en: '1 box' }, priceCents: 900, available: false },
    ],
    slots: [
      { id: 'morning', start: '2027-01-01T10:00:00+08:00', end: '2027-01-01T12:00:00+08:00', cutoff, open: true },
      { id: 'later', start: '2027-01-02T14:30+08:00', end: '2027-01-02T16:00+08:00', cutoff: '2027-01-02T08:00+08:00', open: true },
      { id: 'expired', start: '2027-01-01T09:00+08:00', end: '2027-01-01T10:00+08:00', cutoff: '2026-12-31T23:00+08:00', open: true },
    ],
  }
}

function blocked(result, error) {
  assert.equal(result.error, error)
  assert.equal(result.text, '')
  assert.equal(result.url, null)
}

test('T01 · empty, missing slot and quantity limits', () => {
  const store = menu()
  for (const quantities of [{}, { A: 0, B: 0 }]) {
    const result = order(store, { ...options, quantities })
    blocked(result, 'empty')
    assert.equal(result.count, 0)
    assert.equal(result.totalCents, 0)
  }
  const pending = order(store, { ...options, slotId: '' })
  blocked(pending, 'select-slot')
  assert.equal(pending.totalCents, 3390)
  for (const A of [-1, 100, 1.5, '1', NaN, null]) {
    blocked(order(store, { ...options, quantities: { A } }), 'invalid-quantity')
  }
  blocked(order(store, { ...options, quantities: { X: 1 } }), 'invalid-item')
  const max = order(store, { ...options, quantities: { A: 99 } })
  assert.equal(max.count, 99)
  assert.equal(max.totalCents, 123750)
})

test('T02 · integer totals, bilingual drafts and edits', () => {
  const store = menu()
  const zh = order(store, options)
  assert.equal(zh.count, 3)
  assert.deepEqual(zh.lines.map(line => line.subtotalCents), [2500, 890])
  assert.ok(zh.text.includes('虚构点心铺'))
  assert.ok(zh.text.includes('凤梨酥 (6 粒装) × 2 = S$25.00'))
  assert.ok(zh.text.includes('奶油曲奇 (1 盒) × 1 = S$8.90'))
  for (const [lang, quantities, amount] of [
    ['zh', options.quantities, 'S$33.90'], ['en', options.quantities, 'S$33.90'],
    ['en', { A: 1, B: 1 }, 'S$21.40'], ['en', { A: 1, B: 0 }, 'S$12.50'],
  ]) {
    const result = order(store, { ...options, quantities, lang })
    assert.equal(money(result.totalCents), amount)
    assert.ok(result.text.includes(amount))
    if (lang === 'en') assert.ok(result.text.includes('Pineapple tarts (6 pcs)'))
  }
  assert.equal(money(0), 'S$0.00')
  assert.equal(money(5), 'S$0.05')
  assert.throws(() => money(1.1), RangeError)
})

test('T03 · Singapore midnight cutoff is exclusive across device time zones', () => {
  const store = menu()
  const before = order(store, options)
  assert.equal(before.error, null)
  assert.deepEqual(before.availableSlots.map(s => s.id), ['morning', 'later'])
  assert.ok(before.text.includes('2027-01-01 10:00–12:00 (SGT)'))
  assert.equal(slotLabel(store.slots[1]), '2027-01-02 14:30–16:00')
  for (const offset of [1000, 1001]) {
    blocked(order(store, { ...options, now: now + offset }), 'unavailable-slot')
  }
  assert.equal(order(store, { ...options, slotId: 'later', now: now + 1000 }).error, null)
  blocked(order(store, { ...options, slotId: 'expired' }), 'unavailable-slot')
  blocked(order(store, { ...options, now: NaN }), 'no-slots')
})

test('T03 · sold out, closed slot, no slots and closed shop', () => {
  const store = menu()
  blocked(order(store, { ...options, quantities: { A: 1, C: 1 } }), 'sold-out')
  store.slots[0].open = false
  blocked(order(store, options), 'unavailable-slot')
  blocked(order({ ...store, slots: [] }, options), 'no-slots')
  blocked(order({ ...store, open: false }, options), 'closed')
})

test('T04 · invalid fields identify their location and block a draft', () => {
  assert.deepEqual(validateMenu(menu()), [])
  blocked(order(null, options), 'invalid-menu')
  for (const [path, change] of [
    ['name', m => delete m.name],
    ['currency', m => m.currency = 'USD'],
    ['items[1].id', m => m.items[1].id = 'A'],
    ['items[0].priceCents', m => m.items[0].priceCents = -1],
    ['items[0].priceCents', m => m.items[0].priceCents = 5.6],
    ['items[0].priceCents', m => m.items[0].priceCents = Number.MAX_SAFE_INTEGER],
    ['items[0].image', m => m.items[0].image = 'https://example.invalid/pic.jpg'],
    ['slots[1].id', m => m.slots[1].id = 'morning'],
    ['slots[0].start', m => m.slots[0].start = '2027-02-29T10:00+08:00'],
    ['slots[0].end', m => m.slots[0].end = m.slots[0].start],
    ['slots[0].cutoff', m => m.slots[0].cutoff = '2027-01-01T10:01+08:00'],
    ['slots[0].cutoff', m => m.slots[0].cutoff = '2026-12-31T23:59:59'],
  ]) {
    const store = menu()
    change(store)
    assert.ok(validateMenu(store).includes(path), path)
    blocked(order(store, options), 'invalid-menu')
  }
})

test('T04 · no link for demo, malformed phone or missing authorization', () => {
  assert.equal(order(menu(), { ...options, authorizedPhone: phone }).url, null)
  blocked(order({ ...menu(), phone }, { ...options, authorizedPhone: phone }), 'invalid-menu')
  const store = { ...menu(), mode: 'live', phone }
  for (const invalid of ['', '000000000', '+99900000000', '999 0000', '999?text=bad', 99900000000]) {
    blocked(order({ ...store, phone: invalid }, { ...options, authorizedPhone: invalid }), 'invalid-menu')
  }
  assert.equal(order(store, options).url, null)
  assert.equal(order(store, { ...options, authorizedPhone: '99900000001' }).url, null)
})

test('T05 · long multilingual text and markup round-trip after exactly one URL decode', () => {
  const store = { ...menu(), mode: 'live', phone }
  const special = '<b>曲奇</b> & + # 50% 🍪\n'
  store.items = Array.from({ length: 12 }, (_, i) => ({
    ...store.items[0], id: String(i), name: { zh: special + '款' + i, en: special + 'cookie ' + i },
  }))
  const quantities = Object.fromEntries(store.items.map(item => [item.id, 1]))
  for (const lang of ['zh', 'en']) {
    const result = order(store, { ...options, quantities, lang, authorizedPhone: phone })
    assert.equal(result.count, 12)
    assert.equal(result.totalCents, 15000)
    for (const item of store.items) assert.ok(result.text.includes(item.name[lang]))
    const url = new URL(result.url)
    assert.equal(url.origin + url.pathname, 'https://wa.me/' + phone)
    assert.equal(url.hash, '')
    assert.deepEqual([...url.searchParams], [['text', result.text]])
  }
})
