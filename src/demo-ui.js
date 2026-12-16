// Bundled into the demo module after order.mjs, demo-slots.mjs and the synthetic menu.
const el = id => document.getElementById(id)
const quantities = Object.create(null)
let lang = location.hash === '#en' ? 'en' : menu.defaultLang
let slotId = ''
const t = (zh, en) => lang === 'zh' ? zh : en
const make = (tag, label, cls) => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (label) node.textContent = label
  return node
}
const calculate = () => order(menu, { quantities, slotId, lang, now: Date.now() })
const cards = new Map()
menu.slots = demoSlots(Date.now())

function buildCards() {
  el('products').replaceChildren()
  for (const item of menu.items) {
    const card = make('article')
    const title = item.name[lang]
    const picture = make('img')
    picture.alt = ''
    picture.addEventListener('error', () => { picture.hidden = true })
    if (pictures[item.id]) picture.src = pictures[item.id]
    else picture.hidden = true
    const details = make('div', '', 'details')
    const price = make('strong', money(item.priceCents))
    const row = make('div', '', 'price')
    row.append(price)
    const controls = make('div', '', 'controls')
    const plus = make('button', '+')
    const minus = make('button', '−')
    const amount = make('output')
    for (const [button, delta, label] of [[minus, -1, t('减少', 'Remove')], [plus, 1, t('添加', 'Add')]]) {
      button.setAttribute('aria-label', label + ' ' + title)
      button.addEventListener('click', () => {
        quantities[item.id] = Math.max(0, Math.min(99, (quantities[item.id] || 0) + delta))
        refresh()
        if (button.disabled || button.hidden) (delta > 0 ? minus : plus).focus({preventScroll: true})
      })
    }
    controls.append(minus, amount, plus)
    if (item.available) row.append(controls)
    else row.append(make('span', t('售罄', 'Sold out'), 'sold'))
    details.append(make('h3', title), make('span', item.size[lang], 'fine'), row)
    card.append(picture, details)
    cards.set(item.id, { card, minus, plus, amount })
    el('products').append(card)
  }
}

let timesKey = ''
function refresh() {
  const result = calculate()
  const closed = !result.availableSlots.length
  el('status').textContent = closed ? t('已截止','Closed') : t('开放预订','Preorders open')
  for (const [id, { card, minus, plus, amount }] of cards) {
    const q = quantities[id] || 0
    minus.hidden = amount.hidden = q === 0
    minus.disabled = !q
    amount.textContent = q
    plus.disabled = closed || q >= 99
    card.classList.toggle('selected', q > 0)
  }
  const key = JSON.stringify([lang, result.availableSlots.map(s => s.id)])
  if (key !== timesKey) {
    timesKey = key
    el('times').replaceChildren()
    for (const slot of result.availableSlots) {
      const date = new Intl.DateTimeFormat(t('zh-SG','en-SG'), {
        month:'short', day:'numeric', weekday:'short', timeZone:'Asia/Singapore'
      }).format(new Date(slot.start))
      const label = make('label')
      const radio = make('input')
      radio.type = 'radio'
      radio.name = 'slot'
      radio.value = slot.id
      radio.checked = slot.id === slotId
      radio.onchange = () => { slotId = slot.id; refresh() }
      label.append(radio, make('span',date), make('b',slotLabel(slot).slice(11)))
      el('times').append(label)
    }
  }
  el('lines').replaceChildren()
  if (!result.count) el('lines').append(make('p', t('点 ＋ 把喜欢的点心装进盒子。','Tap + to fill your box.'),'note'))
  for (const { item, quantity, subtotalCents } of result.lines) {
    const line = make('div', '', 'line')
    line.append(make('span',item.name[lang] + ' × ' + quantity), make('b',money(subtotalCents)))
    el('lines').append(line)
  }
  el('count').textContent = result.count
  el('subtotal').textContent = money(result.totalCents)
  el('pickup').textContent = menu.pickup[lang]
  el('preview').disabled = Boolean(result.error)
  el('preview').textContent = closed ? t('当前没有可选时段','No times available') :
    !result.count ? t('请先选择点心','Choose your bakes') :
    result.error ? t('请选择自取时段','Choose a pickup time') : t('预览 WhatsApp 询单','Preview WhatsApp message')
  el('jump').textContent = t('查看点心盒','View box') + ' (' + result.count + ')  ·  ' + money(result.totalCents) + '  ↓'
  el('jump').hidden = !result.count
  if (el('draft').open && result.error) el('draft').close()
  return result
}

function render() {
  document.documentElement.lang = t('zh-Hans','en')
  document.querySelectorAll('[data-zh]').forEach(node => { node.textContent = node.dataset[lang] })
  el('lang').textContent = t('English', '中文')
  el('lang').lang = t('en','zh-Hans')
  buildCards()
  refresh()
}

el('lang').onclick = () => { lang = t('en', 'zh'); render() }
el('preview').onclick = () => {
  const result = refresh()
  if (result.error) return
  el('message').value = result.text
  el('feedback').textContent = ''
  el('draft').showModal()
  el('copy').focus()
}
el('copy').onclick = async () => {
  const result = refresh()
  if (result.error || !el('draft').open) return
  try {
    await navigator.clipboard.writeText(result.text)
    el('feedback').textContent = t('已复制，未发送消息。','Copied. No message sent.')
  } catch {
    el('message').focus()
    el('message').select()
    el('feedback').textContent = t('请长按或手动复制上方清单。','Select the text above and copy it.')
  }
}
el('learn').onclick = () => el('service').showModal()
document.querySelectorAll('.close').forEach(button => { button.onclick = () => button.closest('dialog').close() })
el('jump').onclick = () => {
  el('cart').focus({preventScroll:true})
  el('cart').scrollIntoView({block:'start'})
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
setInterval(refresh, 30000)
render()
