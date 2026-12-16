// Generate a portable, offline-only demo. No shop configuration is accepted.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { validateMenu, order, money } from '../src/order.mjs'
import { demoSlots } from '../src/demo-slots.mjs'

const path = file => new URL('../' + file, import.meta.url)
const source = file => readFile(path(file), 'utf8')
const menu = JSON.parse(await source('fixtures/demo/menu.json'))
if (menu.mode !== 'demo' || menu.phone !== null) throw new Error('Demo file expected')
const issues = validateMenu({ ...menu, slots: demoSlots(Date.now()) })
if (issues.length) throw new Error('Check menu fields: ' + issues.join(', '))

const pictures = {}
for (const item of menu.items) {
  if (!item.image) continue
  if (!/^images\/[\w-]+\.svg$/.test(item.image)) throw new Error('Only local illustrations allowed')
  pictures[item.id] = 'data:image/svg+xml;base64,' +
    (await readFile(path('fixtures/demo/' + item.image))).toString('base64')
}

const payload = JSON.stringify({ menu, pictures }).replaceAll('<', '\\u003c')
const bundle = [await source('src/order.mjs'), await source('src/demo-slots.mjs'),
  'const {menu, pictures} = ' + payload, await source('src/demo-ui.js')].join('\n')
const css = await source('src/demo.css')
const html = (await source('src/demo.html'))
  .replace('<!--STYLE-->', () => '<style>' + css + '</style>')
  .replace('<!--SCRIPT-->', () => '<script type="module">' + bundle + '</script>')

// Keep the baker-facing receipt in sync with the offline menu.
const now = Date.now()
const slots = demoSlots(now)
const example = order({ ...menu, slots }, { now, quantities: { A: 2, B: 1 }, slotId: slots[0].id })
if (example.error) throw new Error('Invalid service preview: ' + example.error)
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const lines = example.lines.map(({item, quantity, subtotalCents}) => `
      <li><img src="${pictures[item.id]}" alt="" width="64" height="56">
        <span><span data-zh="${escape(item.name.zh)}">${escape(item.name.en)}</span> × ${quantity}</span>
        <b>${money(subtotalCents)}</b></li>`).join('')
const service = (await source('src/service.html'))
  .replace('<!--LINES-->', () => lines)
  .replace('<!--SUBTOTAL-->', () => money(example.totalCents))
await mkdir(path('dist'), { recursive: true })
await writeFile(path('dist/index.html'), html)
await writeFile(path('dist/service.html'), service)
console.log('Offline demo: dist/index.html (' + Buffer.byteLength(html) + ' bytes)')
console.log('Offline service preview: dist/service.html')
