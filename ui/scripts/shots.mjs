// npm run shots: the page on the mock engine in headless Chromium, one PNG per state, into ui/shots/.
// Never opens a window. Time is frozen (?t=) so every run draws the same meters.
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'

const UI = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(UI, 'dist')
const OUT = join(UI, 'shots')
mkdirSync(OUT, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' }

const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0])
  const file = join(DIST, path === '/' ? 'index.html' : path)
  if (!file.startsWith(DIST) || !existsSync(file)) return void res.writeHead(404).end()
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}/`

async function openGoalPanel(page, keyboard = false) {
  const trigger = page.getByRole('button', { name: /House/ }).first()
  if (keyboard) await trigger.press('ArrowDown')
  else await trigger.click()
  const panel = page.getByRole('dialog', { name: 'Choose a mastering goal' })
  await panel.waitFor({ state: 'visible' })
  await panel.locator('input:focus').waitFor()
  return panel
}

const SHOTS = [
  { name: '01-fresh', query: 't=2' },
  { name: '02-analysed-eq', query: 'analysis=ready&t=4' },
  { name: '03-listening', query: 't=2', act: async (p) => {
    const hero = p.locator('section[aria-label="Loudness and analysis"]')
    const before = await hero.evaluate(el => el.getBoundingClientRect().height)
    await p.getByRole('button', { name: /ANALYZE/ }).click()
    await p.waitForTimeout(1200)
    // Pressing ANALYZE must not move the page under the cursor.
    assert.equal(await hero.evaluate(el => el.getBoundingClientRect().height), before, 'The hero changed height while listening')
  } },
  { name: '04-waiting-for-play', query: 'playing=0&t=2', act: async (p) => {
    await p.getByRole('button', { name: /ANALYZE/ }).click()
    const waiting = p.getByRole('button', { name: 'WAITING', exact: true })
    await waiting.waitFor()
    assert.equal(await waiting.evaluate(el => getComputedStyle(el).filter), 'none')
  } },
  { name: '05-goal-menu', query: 'analysis=ready&t=4', act: async (p) => {
    // An inactive plug-in window can pause the entrance on its very first frame.
    const pause = await p.addStyleTag({ content: '#goal-browser { animation-play-state: paused !important }' })
    const panel = await openGoalPanel(p)
    assert.equal(await panel.evaluate(el => getComputedStyle(el).opacity), '1', 'Paused goal panel must be opaque')
    await pause.evaluate(el => el.remove())
  } },
  { name: '06-punch', query: 'analysis=ready&tab=punch&t=4' },
  { name: '07-glue', query: 'analysis=ready&tab=glue&t=4' },
  { name: '08-stereo', query: 'analysis=ready&tab=stereo&t=4' },
  { name: '09-limit', query: 'analysis=ready&tab=limit&t=4' },
  { name: '10-bypass-matched', query: 'analysis=ready&compare=1&t=4' },
  { name: '11-band-dragged', query: 'analysis=ready&t=4', act: async (p) => {
    const node = p.locator('[data-band="4"] circle').nth(1)
    const box = await node.boundingBox()
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await p.mouse.down()
    await p.mouse.move(box.x + 60, box.y - 50, { steps: 8 })
    await p.mouse.up()
    await p.waitForTimeout(300)
  } },
  { name: '12-min-size', query: 'analysis=ready&t=4', size: { width: 680, height: 720 } },
  { name: '14-reference-loaded', query: 'analysis=ready&t=4', act: async (p) => {
    await openGoalPanel(p)
    await p.getByRole('button', { name: /load a reference track/i }).click()
    await p.waitForTimeout(300)
  } },
  { name: '15-undo-ready', query: 'analysis=ready&t=4', act: async (p) => {
    await openGoalPanel(p)
    await p.locator('[data-preset="pop/balanced"]').click()
    await p.waitForTimeout(300)
  } },
  { name: '13-large', query: 'analysis=ready&t=4', size: { width: 1100, height: 1100 } },
  { name: '16-filtered-goals', query: 'analysis=ready&t=4', act: async (p) => {
    const panel = await openGoalPanel(p, true)
    const field = panel.getByRole('searchbox')
    await field.fill('house warm')
    await field.press('ArrowDown')
    await panel.locator('[role="option"]:focus').waitFor()
  } },
  { name: '17-keyboard-eq', query: 'analysis=ready&t=4', size: { width: 680, height: 720 }, act: async (p) => {
    const node = p.locator('[data-band="4"]')
    await node.press('ArrowRight')
    await node.press('ArrowUp')
  } },
  { name: '18-slot-copy', query: 'analysis=ready&t=4', act: async (p) => {
    await p.getByRole('button', { name: 'Copy A into B' }).click()
    await p.getByText('COPIED', { exact: true }).waitFor()
  } },
  { name: '19-tailoring', query: 't=4', act: async (p) => {
    await p.getByRole('button', { name: 'ANALYZE', exact: true }).click()
    const tailoring = p.getByRole('button', { name: 'TAILORING', exact: true })
    await tailoring.waitFor()
    assert.equal(await tailoring.evaluate(el => getComputedStyle(el).filter), 'none')
    assert.equal(await tailoring.locator(':scope > [aria-hidden]').evaluate(el => el.style.transform), 'scaleX(1)')
  } },
  { name: '20-low-cut-min', query: 't=4', size: { width: 680, height: 720 }, act: async (p) => {
    const cut = p.locator('[data-band="1"]')
    for (let i = 0; i < 12; i++) await cut.press('ArrowRight')
    await p.getByRole('tablist').getByText('LOW CUT', { exact: true }).waitFor()
    await p.getByText('SHIFT · FINE', { exact: true }).waitFor()
  } },
  { name: '21-quieter-master', query: 'analysis=ready&mix=hot&t=4' },
  { name: '22-equal-loudness', query: 'analysis=ready&mix=hot&tab=limit&t=4', act: async (p) => {
    await p.getByRole('radio', { name: '-6 LUFS', exact: true }).click()
    await p.getByText('SAME LEVEL AS YOUR MIX').waitFor()
  } },
  { name: '23-house-family', query: 'analysis=ready&t=4', act: async (p) => {
    const panel = await openGoalPanel(p, true)
    const ranked = panel.getByRole('group', { name: /best matches/i }).getByRole('option')
    const house = panel.getByRole('group', { name: 'House', exact: true })
    for (const family of (await panel.getByRole('group').all()).slice(1))
      assert.equal(await family.getByRole('option').count(), 5)
    await ranked.last().press('ArrowDown')
    await house.locator('[role="option"]:focus').waitFor()
    await house.scrollIntoViewIfNeeded()
  } },
  { name: '24-reference-error-min', query: 'analysis=ready&reference=unreadable&t=4', size: { width: 680, height: 720 }, act: async (p) => {
    const editor = p.getByRole('tabpanel')
    const before = await editor.boundingBox()
    const panel = await openGoalPanel(p)
    await panel.getByRole('button', { name: /load a reference track/i }).click()
    await p.getByText('Couldn’t read this reference. Choose another audio file.').waitFor()
    assert.deepEqual(await editor.boundingBox(), before, 'A goal notice must preserve editor geometry')
  } },
  { name: '25-mix-dynamics-help', query: 'analysis=ready&t=4', act: async (p) => {
    await p.getByText('MIX DYN', { exact: true }).hover()
    await p.getByRole('tooltip').filter({ hasText: 'peak-to-loudness ratio, PSR' }).waitFor()
  } },
]

// --webkit: the same shots in WebKit, the engine of the plug-in's WKWebView on macOS, into shots/webkit/.
const WEBKIT = process.argv.includes('--webkit')
const only = process.argv.slice(2).find((a) => !a.startsWith('--'))
const browser = await (WEBKIT ? webkit : chromium).launch()
const DIR = WEBKIT ? join(OUT, 'webkit') : OUT
mkdirSync(DIR, { recursive: true })
const report = []
for (const shot of SHOTS) {
  if (only && !shot.name.includes(only)) continue
  const page = await browser.newPage({ viewport: shot.size ?? { width: 760, height: 800 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(`${base}?${shot.query}`)
  await page.waitForSelector('main[role="tabpanel"]')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
  if (shot.act) await shot.act(page)
  // Nothing may stick out of the window.
  const overflow = await page.evaluate(() => {
    const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight
    return [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && (r.right > w + 1 || r.bottom > h + 1) && !el.closest('[role="listbox"]')
    }).map((el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 24)}" right ${Math.round(el.getBoundingClientRect().right)} bottom ${Math.round(el.getBoundingClientRect().bottom)}`)
  })
  const defects = await page.evaluate(() => {
    const issues = []
    const status = document.querySelector('.analysis-status').getBoundingClientRect()
    const delta = document.querySelector('.analysis-delta').getBoundingClientRect()
    const action = document.querySelector('.analysis-action button').getBoundingClientRect()
    if (delta.top < status.bottom - 1 || Math.abs(delta.left - action.left) > 1)
      issues.push('Loudness comparison must sit below the status and align with ANALYZE')
    if (document.querySelector('[aria-label="Live output checks"] [tabindex]'))
      issues.push('A passive live check is in the tab order')
    for (const canvas of document.querySelectorAll('canvas')) {
      const box = canvas.getBoundingClientRect()
      if (Math.abs(canvas.width - box.width * devicePixelRatio) > 1 || Math.abs(canvas.height - box.height * devicePixelRatio) > 1)
        issues.push('Canvas backing size does not match the display scale')
    }
    const hint = document.getElementById('eq-gesture-hint')
    const amount = document.querySelector('[data-param="eq.mix"]')?.parentElement
    if (hint && amount) {
      const box = hint.getBoundingClientRect()
      for (const line of hint.querySelectorAll('[aria-hidden="true"]')) {
        const range = document.createRange()
        range.selectNodeContents(line)
        const ink = range.getBoundingClientRect()
        if (line.getBoundingClientRect().height > parseFloat(getComputedStyle(line).lineHeight) + 1 ||
            ink.left < box.left - 1 || ink.right > box.right + 1 ||
            ink.right + 12 > amount.getBoundingClientRect().left) issues.push(`Crowded EQ hint: ${line.textContent}`)
      }
    }
    return issues
  })
  errors.push(...defects)
  await page.screenshot({ path: join(DIR, `${shot.name}.png`), animations: 'disabled' })
  report.push({ shot: shot.name, errors, overflow })
  console.log(`${shot.name}: ${errors.length ? `ERRORS ${errors.join(' | ')}` : 'ok'}${overflow.length ? `, outside the window: ${overflow.join('; ')}` : ''}`)
  await page.close()
}
await browser.close()
server.close()
if (report.some((r) => r.errors.length || r.overflow.length)) process.exitCode = 1
