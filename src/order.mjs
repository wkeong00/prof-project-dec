// Menu text and the draft are plain text. Render with textContent, never as HTML.
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.trim() !== '' && !/[\uD800-\uDFFF]/u.test(value)
const bilingual = value => record(value) && text(value.zh) && text(value.en)
const singaporeOffset = 8 * 60 * 60 * 1000

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?\+08:00$/.test(value)) return NaN
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return NaN
  // Date.parse can silently turn February 30 into a March date. Round-trip in Singapore.
  const local = value.slice(0, -6)
  const canonical = new Date(ms + singaporeOffset).toISOString().slice(0, local.length)
  return canonical === local ? ms : NaN
}

export function validateMenu(menu) {
  if (!record(menu)) return ['menu']
  const errors = []
  if (!['demo', 'live'].includes(menu.mode)) errors.push('mode')
  if (menu.mode === 'demo' ? menu.phone !== null :
      typeof menu.phone !== 'string' || !/^[1-9]\d{6,14}$/.test(menu.phone)) errors.push('phone')
  if (!['zh', 'en'].includes(menu.defaultLang)) errors.push('defaultLang')
  if (menu.currency !== 'SGD') errors.push('currency')
  if (!bilingual(menu.name)) errors.push('name')
  if (!bilingual(menu.pickup)) errors.push('pickup')
  if (typeof menu.open !== 'boolean') errors.push('open')

  for (const key of ['items', 'slots']) {
    const entries = menu[key]
    if (!Array.isArray(entries) || (key === 'items' && !entries.length)) {
      errors.push(key)
      continue
    }
    const ids = new Set()
    // Bound the worst-case cart so that even 99 of each item stays exact.
    let remaining = Math.floor(Number.MAX_SAFE_INTEGER / 99)
    for (const [index, entry] of entries.entries()) {
      const path = `${key}[${index}]`
      if (!record(entry)) {
        errors.push(path)
        continue
      }
      if (!text(entry.id) || ids.has(entry.id)) errors.push(path + '.id')
      ids.add(entry.id)
      if (key === 'items') {
        if (!bilingual(entry.name)) errors.push(path + '.name')
        if (!bilingual(entry.size)) errors.push(path + '.size')
        if (typeof entry.available !== 'boolean') errors.push(path + '.available')
        if (!Number.isSafeInteger(entry.priceCents) || entry.priceCents < 0 || entry.priceCents > remaining) {
          errors.push(path + '.priceCents')
        } else {
          remaining -= entry.priceCents
        }
        if (entry.image !== undefined && !(text(entry.image) &&
            /^images\/[\w-]+\.(png|jpe?g|webp|svg|avif)$/i.test(entry.image))) errors.push(path + '.image')
      } else {
        if (typeof entry.open !== 'boolean') errors.push(path + '.open')
        const start = timestamp(entry.start)
        const end = timestamp(entry.end)
        const cutoff = timestamp(entry.cutoff)
        if (!Number.isFinite(start)) errors.push(path + '.start')
        if (!Number.isFinite(end) || end <= start ||
            (Number.isFinite(start) && entry.start.slice(0, 10) !== entry.end.slice(0, 10))) errors.push(path + '.end')
        if (!Number.isFinite(cutoff) || cutoff > start) errors.push(path + '.cutoff')
      }
    }
  }
  return errors
}

export function money(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new RangeError('Invalid cents')
  const digits = String(cents).padStart(3, '0')
  return `S$${digits.slice(0, -2)}.${digits.slice(-2)}`
}

export function slotLabel(slot) {
  const time = value => value.slice(11, -6).replace(/^(\d\d:\d\d):00$/, '$1')
  return `${slot.start.slice(0, 10)} ${time(slot.start)}–${time(slot.end)}`
}

function draft(menu, result, slot, lang) {
  const zh = lang === 'zh'
  return [
    `${menu.name[lang]} · ${zh ? '预订询单' : 'Preorder enquiry'}`,
    ...result.lines.map(({ item, quantity, subtotalCents }) =>
      `${item.name[lang]} (${item.size[lang]}) × ${quantity} = ${money(subtotalCents)}`),
    `${zh ? '合计' : 'Total'}: ${money(result.totalCents)}`,
    `${zh ? '自取' : 'Pickup'}: ${slotLabel(slot)} (SGT)`,
    zh ? '请确认库存、价格和自取时段，谢谢！' : 'Please confirm availability, prices and pickup. Thank you!',
  ].join('\n')
}

// Pass a fresh epoch time in milliseconds on render and again before copying or opening.
export function order(menu, {
  quantities = {}, slotId, lang = menu?.defaultLang, now, authorizedPhone = null,
} = {}) {
  const result = { count: 0, totalCents: 0, lines: [], availableSlots: [], error: null, text: '', url: null }
  const fail = error => ({ ...result, error })
  if (validateMenu(menu).length || !['zh', 'en'].includes(lang)) return fail('invalid-menu')
  if (menu.open && Number.isFinite(now)) {
    result.availableSlots = menu.slots.filter(slot => slot.open && now < Date.parse(slot.cutoff))
  }
  if (!record(quantities)) return fail('invalid-quantity')
  const items = new Map(menu.items.map(item => [item.id, item]))
  for (const [id, quantity] of Object.entries(quantities)) {
    if (!items.has(id)) return fail('invalid-item')
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 99) return fail('invalid-quantity')
    if (quantity && !items.get(id).available) return fail('sold-out')
  }
  for (const item of menu.items) {
    if (!Object.hasOwn(quantities, item.id) || !quantities[item.id]) continue
    const quantity = quantities[item.id]
    const subtotalCents = item.priceCents * quantity
    result.lines.push({ item, quantity, subtotalCents })
    result.count += quantity
    result.totalCents += subtotalCents
  }
  if (!menu.open) return fail('closed')
  if (!result.availableSlots.length) return fail('no-slots')
  if (!result.count) return fail('empty')
  if (!slotId) return fail('select-slot')
  const slot = result.availableSlots.find(candidate => candidate.id === slotId)
  if (!slot) return fail('unavailable-slot')
  result.text = draft(menu, result, slot, lang)
  if (menu.mode === 'live' && authorizedPhone === menu.phone) {
    result.url = `https://wa.me/${menu.phone}?text=${encodeURIComponent(result.text)}`
  }
  return result
}
