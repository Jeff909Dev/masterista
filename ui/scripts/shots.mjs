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
const min = { width: 680, height: 720 }
const max = { width: 1400, height: 1400 }

async function editEQ(p) {
  await p.locator('[data-band="4"]').press('ArrowUp')
  await p.getByText('EDITED', { exact: true }).waitFor()
}

async function replacement(p, action) {
  const status = p.locator('.analysis-status')
  await status.getByText(`${action} · edits replaced`, { exact: true }).waitFor()
  await status.getByRole('button', { name: `Undo ${action}`, exact: true }).waitFor()
  await p.locator('header').getByRole('button', { name: `Undo ${action}`, exact: true }).waitFor()
  assert.equal(await p.getByRole('dialog').count(), 0)
  assert.equal(await p.getByText('EDITED', { exact: true }).count(), 0)
}

async function waiting(p) {
  await p.getByRole('button', { name: 'WAITING' }).waitFor()
  const neutral = await p.locator('.analysis-status').evaluate(el =>
    getComputedStyle(el).color === getComputedStyle(document.body).color)
  assert.equal(neutral, true, 'Waiting for transport or sound is a normal state')
}

async function checkMonitor(p, mix) {
  const arc = p.getByRole('group', { name: 'Live output' }).locator('svg path').last()
  assert.equal(await arc.evaluate(el => getComputedStyle(el).stroke),
    mix ? 'rgb(142, 151, 171)' : 'rgb(47, 198, 180)')
  const swatch = p.getByRole('tabpanel').getByText(mix ? 'MATCHED MIX' : 'MASTER', { exact: true }).locator('span')
  assert.equal(await swatch.evaluate(el => getComputedStyle(el).backgroundColor),
    mix ? 'rgb(196, 205, 224)' : 'rgb(95, 224, 207)')
}

async function checkRail(p) {
  const goal = p.locator('[data-param="limit.target"]')
  const panel = goal.locator('..')
  const mix = await p.locator('[data-monitor="mix"]').count()
  await panel.getByText(mix ? 'MIX NOW' : 'MASTER NOW', { exact: true }).waitFor()
  await panel.getByText('OUT MAX SINCE RESET', { exact: true }).waitFor()
  const tick = await goal.locator('[data-marker="output-max"]').boundingBox()
  const stop = await goal.locator('[aria-checked="true"] span').first().boundingBox()
  assert.ok(tick.y + tick.height < stop.y, 'Output markers must clear the goal stops')
}

async function copySlot(p, from = 'A', identical = false) {
  const to = from === 'A' ? 'B' : 'A'
  await p.getByRole('button', { name: `Copy ${from} into ${to}` }).click()
  await p.getByText('COPIED', { exact: true }).waitFor()
  assert.equal(await p.getByRole('dialog').count(), 0)
  const undo = p.locator('.analysis-status').getByRole('button', { name: 'Undo A/B copy' })
  if (identical) await undo.waitFor({ state: 'hidden' })
  else {
    await p.getByText(`A/B copy · ${from} → ${to}`, { exact: true }).waitFor()
    await undo.waitFor()
  }
}

async function openGoalPanel(page, keyboard = false) {
  const trigger = page.locator('#goal-button')
  if (keyboard) await trigger.press('ArrowDown')
  else await trigger.click()
  const panel = page.getByRole('dialog', { name: 'Choose a mastering goal' })
  await panel.waitFor({ state: 'visible' })
  await panel.locator('input:focus').waitFor()
  return panel
}

const SHOTS = [
  { name: '01-fresh', query: 't=2', act: async p => {
    await p.getByText('Play the loudest part, then press ANALYZE.', { exact: true }).first().waitFor()
    await p.getByRole('tablist').getByText('LOW CUT', { exact: true }).waitFor()
  } },
  { name: '02-analysed-eq', query: 'analysis=ready&t=4', act: async p => {
    await p.getByRole('button', { name: 'HEAR MATCHED MIX' }).waitFor()
    await p.getByRole('button', { name: /Bypass, matched mix/ }).waitFor()
    await checkMonitor(p, false)
  } },
  { name: '03-listening', query: 't=2', act: async (p) => {
    const hero = p.locator('section[aria-label="Loudness and analysis"]')
    const before = await hero.evaluate(el => el.getBoundingClientRect().height)
    const position = await hero.locator('.analysis-action button').first().boundingBox()
    await p.getByRole('button', { name: /ANALYZE/ }).click()
    await p.waitForTimeout(1200)
    // Pressing ANALYZE must not move the page under the cursor.
    assert.equal(await hero.evaluate(el => el.getBoundingClientRect().height), before, 'The hero changed height while listening')
    assert.deepEqual(await hero.locator('.analysis-action button').first().boundingBox(), position)
  } },
  { name: '04-waiting-for-play', query: 'playing=0&t=2', act: async (p) => {
    await p.getByRole('button', { name: /ANALYZE/ }).click()
    await waiting(p)
    assert.equal(await p.getByRole('button', { name: 'WAITING' }).evaluate(el => getComputedStyle(el).filter), 'none')
  } },
  { name: '05-goal-menu', query: 'analysis=ready&t=4', act: async (p) => {
    // An inactive plug-in window can pause the entrance on its very first frame.
    const pause = await p.addStyleTag({ content: '#goal-browser { animation-play-state: paused !important }' })
    const panel = await openGoalPanel(p)
    assert.equal(await panel.evaluate(el => getComputedStyle(el).opacity), '1', 'Paused goal panel must be opaque')
    await pause.evaluate(el => el.remove())
  } },
  { name: '06-punch', query: 'analysis=ready&tab=punch&t=4', history: true },
  { name: '07-glue', query: 'analysis=ready&tab=glue&t=4', history: true },
  { name: '08-stereo', query: 'analysis=ready&tab=stereo&t=4' },
  { name: '09-limit', query: 'analysis=ready&tab=limit&t=4', history: true, act: checkRail },
  { name: '10-bypass-matched', query: 'analysis=ready&t=4', act: async p => {
    await p.getByRole('button', { name: 'HEAR MATCHED MIX' }).click()
    await p.getByRole('button', { name: 'HEAR MASTER' }).waitFor()
    await p.getByRole('group', { name: 'Live output' }).getByText('MATCHED MIX').waitFor()
    assert.equal(await p.getByRole('button', { name: /Bypass, matched/ }).getAttribute('aria-pressed'), 'true')
    await p.locator('.analysis-status').getByText(/Press HEAR MASTER/).waitFor()
    await checkMonitor(p, true)
  } },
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
    await copySlot(p)
  } },
  { name: '19-tailoring', query: 't=4', act: async (p) => {
    await p.getByRole('button', { name: 'ANALYZE', exact: true }).click()
    const tailoring = p.getByRole('button', { name: 'TAILORING', exact: true })
    await tailoring.waitFor()
    assert.equal(await tailoring.evaluate(el => getComputedStyle(el).filter), 'none')
    assert.ok(Number(await p.getByRole('progressbar').getAttribute('aria-valuenow')) < 100)
  } },
  { name: '20-low-cut-min', query: 't=4', size: { width: 680, height: 720 }, act: async (p) => {
    const cut = p.locator('[data-band="1"]')
    for (let i = 0; i < 12; i++) await cut.press('ArrowRight')
    await p.getByRole('tablist').getByText('LOW CUT', { exact: true }).waitFor()
    // The three hint lines from 700 px of strip; at the minimum width WARMTH's readout takes their room and
    // the hint is a mouse icon whose tooltip says the same.
    await p.setViewportSize({ width: 760, height: 720 })
    await p.getByText('SHIFT · FINE', { exact: true }).waitFor()
    await p.setViewportSize({ width: 680, height: 720 })
    const hint = p.locator('#eq-gesture-hint')
    await hint.locator('svg').waitFor()
    assert.match(await hint.getAttribute('title'), /^Drag the node horizontally .* Hold Shift for fine moves\.$/)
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
    await p.getByText('Unreadable reference. Try WAV, AIFF, FLAC or MP3, at least 6 s.').waitFor()
    await p.getByRole('button', { name: 'Retry loading a reference' }).waitFor()
    assert.deepEqual(await editor.boundingBox(), before, 'A goal notice must preserve editor geometry')
  } },
  { name: '25-mix-dynamics-help', query: 'analysis=ready&t=4', act: async (p) => {
    await p.getByText('DYN · dB', { exact: true }).hover()
    await p.getByRole('tooltip').filter({ hasText: 'peak-to-loudness ratio, PSR' }).waitFor()
  } },
  { name: '26-copy-undo', query: 'analysis=ready&t=4', size: min, act: p => copySlot(p) },
  { name: '27-slot-b', query: 'analysis=ready&t=4', size: min, act: async p => {
    await copySlot(p)
    await p.getByRole('radio', { name: 'A', exact: true }).press('ArrowRight')
    await p.getByRole('button', { name: 'Copy B into A' }).waitFor()
  } },
  { name: '28-reapply-undo', query: 'analysis=ready&t=4', act: async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'Lock PUNCH', exact: true }).click()
    const panel = await openGoalPanel(p, true)
    await panel.getByRole('searchbox').press('Enter')
    await p.getByText('EDITED', { exact: true }).waitFor()
    await p.getByRole('button', { name: 'REAPPLY', exact: true }).click()
    await replacement(p, 'Reapply: House – Warm and Deep')
  } },
  { name: '29-change-goal-undo', query: 'analysis=ready&t=4', size: min, act: async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'Next goal' }).click()
    await replacement(p, 'Goal: Tech House – Subby and Heavy')
  } },
  { name: '30-tech-house', query: 'analysis=ready&t=4', size: min, act: async p => {
    const panel = await openGoalPanel(p)
    await panel.getByRole('searchbox').fill('tech-house')
    assert.equal(await panel.getByRole('option').count(), 5)
    await panel.getByText('SMART 2', { exact: true }).waitFor()
  } },
  { name: '31-empty-search', query: 't=2', size: min, act: async p => {
    const panel = await openGoalPanel(p)
    await panel.getByRole('searchbox').fill('zzzz')
    await panel.getByRole('status').waitFor()
  } },
  { name: '32-waiting-for-signal', query: 'signal=silent&t=2', size: min, act: async p => {
    await p.getByRole('button', { name: 'ANALYZE', exact: true }).click()
    await waiting(p)
  } },
  { name: '33-silent-stereo', query: 'analysis=ready&playing=0&tab=stereo&t=4', size: min },
  { name: '34-stereo-width', query: 'analysis=ready&tab=stereo&t=4', size: min, act: async p => {
    const slider = p.getByRole('slider', { name: 'Width low mid' })
    await slider.press('Home')
    assert.equal(await slider.getAttribute('aria-valuetext'), 'MONO')
    await slider.press('End')
    await slider.press('ArrowDown')
    assert.equal(await slider.getAttribute('aria-valuetext'), '+7.5 dB')
  } },
  { name: '35-punch-soften', query: 'analysis=ready&tab=punch&t=4', size: min, act: async p => {
    const knob = p.locator('[data-param="punch.amount"]')
    for (let i = 0; i < 6; i++) await knob.press('PageDown')
    await p.waitForTimeout(1000)
  } },
  { name: '36-glue-min', query: 'analysis=ready&t=4', size: min, act: async p => {
    const eq = p.getByRole('tab', { name: 'EQ', exact: true })
    await eq.press('ArrowRight')
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('Enter')
    assert.equal(await p.locator(':focus').getAttribute('role'), 'radio')
    await p.keyboard.press('ArrowRight')
    await p.waitForTimeout(600)
  } },
  { name: '37-limit-min', query: 'analysis=ready&tab=limit&t=4', size: min, act: checkRail },
  { name: '38-goal-missed', query: 'analysis=ready&tab=limit&match=missed&t=4', size: min, act: checkRail },
  { name: '39-matching', query: 'analysis=ready&tab=limit&match=pending&t=4', size: min },
  { name: '40-limit-off', query: 'analysis=ready&tab=limit&t=4', size: min, act: async p => {
    await p.getByRole('button', { name: 'Enable LIMIT', exact: true }).click()
  } },
  { name: '41-eq-edge', query: 'analysis=ready&t=4', size: min, act: async p => {
    const node = p.locator('[data-band="7"]')
    await node.press('End')
    for (let i = 0; i < 24; i++) await node.press('ArrowUp')
    assert.equal(await node.getAttribute('aria-valuenow'), '20000')
  } },
  { name: '42-low-cut-step', query: 't=2', size: min, act: async p => {
    await p.locator('[data-band="1"]').press('Home')
    const frequency = p.locator('[data-param="eq.1.freq"]')
    await frequency.press('ArrowUp')
    assert.equal(await frequency.getAttribute('aria-valuetext'), '21 Hz')
    assert.equal(await p.locator('[data-param="eq.1.gain"]').getAttribute('aria-disabled'), 'true')
  } },
  { name: '43-band-off', query: 'analysis=ready&t=4', act: async p => {
    await p.locator('[data-param="eq.3.on"]').click()
    await p.locator('[data-param="eq.3.on"]').filter({ hasText: 'OFF' }).waitFor()
  } },
  { name: '44-max-size', query: 'analysis=ready&t=4', size: max },
  { name: '45-standalone-min', query: 'playing=0&standalone=1&t=4', size: min },
  { name: '46-recapture-undo', query: 'analysis=ready&t=4', act: async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'ANALYZE AGAIN' }).click()
    await p.getByRole('button', { name: 'LISTENING' }).waitFor()
    assert.equal(await p.locator('.analysis-status').getByRole('button', { name: /^Undo / }).count(), 0)
    await replacement(p, 'Analysis')
  } },
  { name: '47-previous-capture', query: 'analysis=ready&t=4', size: min, act: async p => {
    await p.getByRole('button', { name: 'ANALYZE AGAIN' }).click()
    await p.getByText('Previous 12 s capture').waitFor()
  } },
  { name: '48-redo', query: 'analysis=ready&t=4', act: async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'Undo' }).click()
    assert.equal(await p.getByRole('button', { name: 'Redo' }).isEnabled(), true)
  } },
  { name: '49-reference-retry', query: 'analysis=ready&reference=unreadable&t=4', size: min, act: async p => {
    const panel = await openGoalPanel(p)
    await panel.getByRole('button', { name: /load a reference track/i }).click()
    await p.getByRole('button', { name: /retry loading/i }).click()
    await p.getByText('Favourite Club Master', { exact: true }).waitFor()
  } },
  { name: '50-meter-reset', query: 'analysis=ready&playing=0&t=4', size: min, act: async p => {
    await p.getByRole('button', { name: 'RESET METERS' }).click()
    await p.getByText('12 s capture', { exact: true }).waitFor()
  } },
  { name: '51-original-mix', query: 'compare=1&t=4', size: min, act: async p => {
    const bypass = p.getByRole('button', { name: /Bypass, mix with live gain matching/ })
    assert.equal(await bypass.getAttribute('aria-pressed'), 'true')
    await p.getByText('Mix with live gain matching.', { exact: false }).waitFor()
  } },
  { name: '52-live-low-end', query: 'analysis=ready&tab=stereo&t=4', act: async p => {
    await p.locator('[data-param="stereo.1"]').press('End')
    await p.locator('.analysis-checks').filter({ hasText: 'LOW SIDE' }).waitFor()
    assert.equal(await p.locator('.analysis-status').filter({ hasText: 'Wide bass' }).count(), 0)
  } },
  ...['punch', 'glue', 'stereo', 'limit'].map((tab, i) => ({
    name: `${53 + i}-max-${tab}`, query: `analysis=ready&tab=${tab}&t=4`, size: max,
    history: tab !== 'stereo',
    act: async p => {
      await p.getByText('TONAL BALANCE', { exact: true }).waitFor()
      const top = await p.locator('#stage-editor > div > div').first().boundingBox()
      assert.ok(top.height <= 384, 'The stage must leave room for the spectrum')
      if (tab === 'stereo') return
      const controls = await p.locator('[data-param="' + ({punch:'punch.amount', glue:'glue.mode', limit:'limit.ceiling'})[tab] + '"]').boundingBox()
      assert.ok(controls.y - top.y < (tab === 'limit' ? 100 : 30), 'Anchor controls to the top of the editor')
    },
  })),
  { name: '57-hero-breakpoint', query: 'analysis=ready&t=4', size: { width: 1140, height: 720 } },
  { name: '58-punch-drag', query: 'analysis=ready&tab=punch&t=4', size: min, act: async p => {
    const dial = p.locator('[data-param="punch.amount"]')
    const box = await dial.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x, y - 25, { steps: 4 })
    const value = Number(await dial.getAttribute('aria-valuenow'))
    await p.keyboard.down('Shift')
    await p.mouse.move(x, y - 32)
    await p.mouse.up()
    await p.keyboard.up('Shift')
    const diff = Number(await dial.getAttribute('aria-valuenow')) - value
    assert.ok(diff > 0 && diff < 0.05, 'Changing to fine drag should keep the existing value')
  } },
  { name: '59-interrupted-capture', query: 'standalone=1&t=4', size: min, act: async p => {
    await p.getByRole('button', { name: 'ANALYZE', exact: true }).click()
    await p.waitForTimeout(600)
    await p.getByRole('button', { name: 'Stop the demo loop' }).click()
    const timer = p.getByRole('progressbar')
    await waiting(p)
    const captured = Number(await timer.getAttribute('aria-valuenow'))
    await p.waitForTimeout(250)
    assert.ok(captured > 0)
    assert.equal(Number(await timer.getAttribute('aria-valuenow')), captured)
  } },
  { name: '60-reference-replace', query: 'analysis=ready&t=4', size: min, act: async p => {
    const panel = await openGoalPanel(p)
    await panel.getByRole('button', { name: /load a reference track/i }).click()
    await editEQ(p)
    await p.locator('#goal-button').filter({ hasText: 'Favourite Club Master' }).click()
    await panel.getByRole('button', { name: /load a reference track/i }).click()
    await replacement(p, 'Reference loaded')
  } },
  { name: '61-comparison-error', query: 'analysis=ready&compare=reject&t=4', size: min, act: async p => {
    const bypass = p.getByRole('button', { name: /Bypass, matched/ })
    await bypass.click()
    await p.locator('.analysis-status').getByText('Couldn’t switch BYPASS. Try again.', { exact: true }).waitFor()
    assert.equal(await p.locator('#goal-notice').textContent(), '')
    assert.equal(await bypass.getAttribute('aria-pressed'), 'false')
  } },
  { name: '62-undo-restores-edit', query: 'analysis=ready&t=4', size: min, act: async p => {
    await editEQ(p)
    const gain = p.locator('[data-param="eq.4.gain"]')
    const value = await gain.getAttribute('aria-valuenow')
    await p.getByRole('button', { name: 'Next goal' }).click()
    await replacement(p, 'Goal: Tech House – Subby and Heavy')
    await p.locator('.analysis-status').getByRole('button', { name: /^Undo / }).click()
    await p.getByText('EDITED', { exact: true }).waitFor()
    assert.equal(await gain.getAttribute('aria-valuenow'), value)
    assert.equal(await p.getByRole('button', { name: 'Redo' }).isEnabled(), true)
  } },
  { name: '63-recapture-cancel', query: 'analysis=ready&t=4', size: min, act: async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'ANALYZE AGAIN' }).click()
    await p.getByRole('button', { name: 'CANCEL' }).click()
    await p.getByRole('button', { name: 'ANALYZE AGAIN' }).waitFor()
    await p.getByText('EDITED', { exact: true }).waitFor()
    assert.equal(await p.locator('.analysis-status').getByRole('button', { name: /^Undo / }).count(), 0)
  } },
  { name: '64-limit-matched', query: 'analysis=ready&tab=limit&compare=1&t=4', size: min, act: checkRail },
  { name: '65-stereo-matched', query: 'analysis=ready&tab=stereo&compare=1&t=4', size: { width: 680, height: 1000 }, act: async p => {
    await p.getByText('TONAL BALANCE', { exact: true }).waitFor()
    await checkMonitor(p, true)
  } },
  { name: '66-replace-a', query: 'analysis=ready&t=4', size: min, act: async p => {
    await p.getByRole('radio', { name: 'B', exact: true }).click()
    await editEQ(p)
    await copySlot(p, 'B')
  } },
  { name: '67-browse-goals', query: 'analysis=ready&t=4', size: min, act: async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'Next goal' }).click()
    await replacement(p, 'Goal: Tech House – Subby and Heavy')
    await p.getByRole('button', { name: 'Previous goal' }).click()
    await p.locator('#goal-button').filter({ hasText: 'Warm and Deep' }).waitFor()
    assert.equal(await p.locator('.analysis-status').getByRole('button', { name: /^Undo / }).count(), 0)
  } },
  { name: '68-hear-error', query: 'analysis=ready&compare=reject&t=4', act: async p => {
    await p.getByRole('button', { name: 'HEAR MATCHED MIX' }).click()
    await p.locator('.analysis-status').getByText('Couldn’t switch BYPASS. Try again.').waitFor()
    assert.equal(await p.locator('#goal-notice').textContent(), '')
  } },
  { name: '69-hear-master', query: 'analysis=ready&compare=1&t=4', act: async p => {
    await p.getByRole('button', { name: 'HEAR MASTER' }).click()
    await p.getByRole('button', { name: 'HEAR MATCHED MIX' }).waitFor()
    await p.getByText('LIVE', { exact: true }).waitFor()
    await checkMonitor(p, false)
  } },
]

// Every new reading and interaction at the three shipping window sizes.
const ready = 'analysis=ready&t=4'
const fitButton = p => p.getByRole('button', { name: /^Show changes from the last fit/ })
const inlineUndo = p => p.locator('.analysis-status').getByRole('button', { name: 'Undo A/B copy' })
const slotB = p => p.getByRole('radio', { name: 'B', exact: true })
const presence = p => p.getByRole('tabpanel').getByText(/DYNAMIC 4.2 kHz/)
const warmthReadout = p => p.locator('[data-readout="warmth"]')
const warmthCurve = p => p.locator('[data-curve="warmth"]')
const eqLegend = p => p.getByRole('tabpanel').locator('.h-6').first()
async function warmthTo60(p) {
  const knob = p.locator('[data-param="eq.warmth"]')
  for (let i = 0; i < 6; i++) await knob.press('PageUp')
  await warmthReadout(p).filter({ hasText: '−1.6 dB 4.6k+1.3 dB 430' }).waitFor()
  assert.equal(await knob.getAttribute('aria-valuetext'), '60% · −1.6 dB 4.6k · +1.3 dB 430')
}
// The table itself is the scrollport, including when a long fit is open during a resize.
async function checkFitTable(p, scroll = false) {
  const table = p.getByRole('table', { name: 'Settings before and after' })
  await table.waitFor()
  const bounds = await table.evaluate(async (el, scroll) => {
    const panel = el.closest('[role="dialog"]')
    const anchor = document.querySelector('[aria-controls="fit-details"]')
    const header = el.querySelector('thead')
    const start = header.getBoundingClientRect().top
    if (scroll) el.scrollTop = el.scrollHeight
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return {
      below: panel.getBoundingClientRect().top - anchor.getBoundingClientRect().bottom,
      room: innerHeight - panel.getBoundingClientRect().bottom,
      spill: el.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom,
      xOverflow: el.scrollWidth - el.clientWidth,
      headerShift: header.getBoundingClientRect().top - start,
      lastRow: el.querySelector('tbody:last-child tr:last-child').getBoundingClientRect().bottom - el.getBoundingClientRect().bottom,
      scrolled: el.scrollTop,
    }
  }, scroll)
  assert.ok(bounds.below >= 3 && bounds.below <= 5 && bounds.room >= 7, JSON.stringify(bounds))
  assert.ok(bounds.spill <= 0 && bounds.xOverflow <= 1, JSON.stringify(bounds))
  if (scroll) {
    if (p.viewportSize().height <= 800) assert.ok(bounds.scrolled > 0, 'A dense fit scrolls inside the table')
    assert.ok(Math.abs(bounds.headerShift) < 1 && bounds.lastRow <= 1, JSON.stringify(bounds))
  }
}

async function checkHit(p, direction) {
  const hit = p.getByRole('img', { name: /Last hit before and after PUNCH/ })
  await hit.waitFor()
  await p.waitForFunction(direction => {
    const curves = document.querySelectorAll('#stage-editor svg[role="img"] polyline')
    if (curves.length !== 2) return false
    const peak = el => Math.min(...Array.from(el.points, pt => pt.y))
    return Math.sign(peak(curves[0]) - peak(curves[1])) === direction
  }, direction)
  assert.equal(await hit.locator('polygon').evaluate(el => el.points.length), 300)
  for (const curve of await hit.locator('polyline').all()) {
    const y = await curve.evaluate(el => Array.from(el.points, pt => pt.y))
    assert.equal(y.length, 150)
    assert.ok(y.slice(0, 10).some(v => v < y[0] - 10), 'The attack rises')
    assert.ok(y.slice(35).every((v, i) => v >= y[i + 34] - 0.5), 'A kick decays without half-cycle ripples')
  }
  assert.ok((await p.locator('#readout-punch svg').boundingBox()).width >= 52)
  assert.equal(await p.getByText('EXAMPLE', { exact: true }).count(), 0)
}

const quietLimit = `${ready}&mix=quiet&tab=limit`
async function setManualGain(p) {
  const gain = p.locator('[data-param="limit.gain"]')
  assert.equal(await gain.getAttribute('aria-valuetext'), '+22.6 dB')
  for (let n = 0; n < 5; ++n) await gain.press('PageDown')
  for (let n = 0; n < 3; ++n) await gain.press('ArrowUp')
  await p.getByRole('radio', { name: 'MANUAL', checked: true }).waitFor()
  await p.locator('.analysis-status').filter({ hasText: '4.7 dB under the −9 LUFS goal' }).waitFor()
  assert.equal(await gain.getAttribute('aria-valuetext'), '+17.9 dB')
  await fitButton(p).filter({ hasText: 'LIMIT GAIN +22.6 dB' }).waitFor()
}
async function bypassManualGain(p) {
  await setManualGain(p)
  await p.locator('[data-param="limit.on"]').click()
  await p.locator('.analysis-status').filter({ hasText: 'No gain or ceiling' }).filter({ hasText: '+17.9 dB' }).waitFor()
  await p.locator('.analysis-checks').filter({ hasText: 'LIMIT —' }).filter({ hasText: 'OUT −28' }).waitFor()
}
async function restoreManualGain(p) {
  await bypassManualGain(p)
  await p.getByRole('button', { name: 'TURN LIMIT ON' }).click()
  await p.locator('.analysis-checks').filter({ hasText: 'OUT −14' }).waitFor()
  await p.getByRole('radio', { name: 'MANUAL', checked: true }).waitFor()
  await p.locator('.analysis-status').filter({ hasText: '4.7 dB under the −9 LUFS goal' }).waitFor()
  assert.equal(await p.locator('[data-param="limit.gain"]').getAttribute('aria-valuetext'), '+17.9 dB')
}
const scenarios = [
  ['fit-summary', ready, async p => {
    const row = fitButton(p)
    await row.filter({ hasText: 'EQ 80 Hz 0→+2.1 dB · PUNCH 0→+20 · LIMIT GAIN +8.3 dB' }).waitFor()
    assert.ok(await row.locator('span').last().evaluate(el => el.scrollWidth <= el.clientWidth))
  }],
  ['fit-detail', ready, async p => {
    await fitButton(p).press('Enter')
    const panel = p.getByRole('dialog', { name: 'Last fit changes' })
    await checkFitTable(p)
    assert.deepEqual(await panel.locator('[scope="rowgroup"]').allTextContents(), ['EQ', 'PUNCH', 'GLUE', 'STEREO', 'LIMIT'])
    const shelf = panel.locator('tr').filter({ hasText: 'Band 2 · low shelf' })
    assert.deepEqual(await shelf.locator('td').allTextContents(), ['100 Hz 0.0 dB', '80 Hz +2.1 dB'])
    const glue = panel.locator('tr').filter({ hasText: 'Compression' })
    assert.deepEqual(await glue.locator('td').allTextContents(), ['LIGHT 0%', 'DYNAMIC 36%'])
    await panel.getByText('BEFORE', { exact: true }).waitFor()
    await panel.getByText('AFTER', { exact: true }).waitFor()
    await p.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    assert.equal(await fitButton(p).evaluate(el => el === document.activeElement), true)
    await fitButton(p).press('Enter')
    await panel.waitFor()
  }],
  ['fit-goal', ready, async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'Next goal' }).click()
    await replacement(p, 'Goal: Tech House – Subby and Heavy')
    await fitButton(p).click()
    await p.getByRole('dialog').filter({ hasText: /^Goal applied/ }).waitFor()
  }],
  ['fit-reference', ready, async p => {
    await openGoalPanel(p)
    await p.getByRole('button', { name: /load a reference track/i }).click()
    await fitButton(p).click()
    await p.getByRole('dialog').filter({ hasText: /^Reference loaded/ }).waitFor()
  }],
  ['fit-reapply', ready, async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'REAPPLY', exact: true }).click()
    await replacement(p, 'Reapply: House – Warm and Deep')
    await fitButton(p).click()
    await p.getByRole('dialog').filter({ hasText: /^Goal reapplied/ }).waitFor()
  }],
  ['copy-empty', ready, p => copySlot(p)],
  ['copy-identical', ready, async p => {
    await slotB(p).click()
    await copySlot(p, 'B', true)
  }],
  ['copy-overwrite', ready, async p => {
    await slotB(p).click()
    await editEQ(p)
    await copySlot(p, 'B')
  }],
  ['copy-restored', ready, async p => {
    await slotB(p).click()
    await editEQ(p)
    await p.getByRole('radio', { name: 'A', exact: true }).click()
    await copySlot(p)
    await inlineUndo(p).click()
    await slotB(p).click()
    await p.getByText('EDITED', { exact: true }).waitFor()
    await p.getByRole('button', { name: 'Redo A/B copy' }).waitFor()
  }],
  ...['Undo', 'Redo'].map(verb => [`history-${verb.toLowerCase()}`, ready, async p => {
    await editEQ(p)
    if (verb === 'Redo') await p.getByRole('button', { name: 'Undo EQ band 4 gain' }).click()
    const label = `${verb} EQ band 4 gain`
    await p.locator('header').getByRole('button', { name: label, exact: true }).hover()
    await p.getByRole('tooltip').filter({ hasText: label }).waitFor()
  }]),
  ...['unreadable', 'tooShort', 'unsupported'].map(error => [`reference-${error}`, `${ready}&reference=${error}`, async p => {
    await openGoalPanel(p)
    await p.getByRole('button', { name: /load a reference track/i }).click()
    await p.getByRole('button', { name: 'Retry loading a reference' }).waitFor()
    await p.locator('#goal-notice').filter({ hasText: { unreadable: /Unreadable/, tooShort: /too short/, unsupported: /Unsupported/ }[error] }).waitFor()
  }]),
  ['punch-example', `${ready}&tab=punch&hit=none`, p => p.getByText('EXAMPLE', { exact: true }).waitFor()],
  ['punch-hit', `${ready}&tab=punch`, p => checkHit(p, 1)],
  ['punch-held', `${ready}&tab=punch&standalone=1`, async p => {
    await p.getByRole('button', { name: 'Stop the demo loop' }).click()
    await p.getByText('LAST HIT · 150 ms', { exact: true }).waitFor()
    await checkHit(p, 1)
  }],
  ['presence-live', `${ready}&presence=armed`, async p => {
    await presence(p).filter({ hasText: /−0.8 dB/ }).waitFor()
  }],
  ['presence-paused', `${ready}&presence=armed`, async p => {
    await p.getByRole('button', { name: 'Enable LIMIT' }).click()
    await presence(p).filter({ hasText: /PAUSED/ }).waitFor()
  }],
  ['presence-idle', `${ready}&presence=armed&playing=0`, p => presence(p).filter({ hasText: /0.0 dB/ }).waitFor()],
  ['peak-room', `${ready}&tab=limit`, async p => {
    await p.getByText('PEAK ROOM', { exact: true }).locator('..').getByText('8.5 dB', { exact: true }).waitFor()
  }],
  ['peak-room-louder', `${ready}&tab=limit`, async p => {
    await p.getByRole('radio', { name: '-6 LUFS', exact: true }).click()
    await p.locator('[data-param="limit.ceiling"]').press('Home')
    await p.getByText('PEAK ROOM', { exact: true }).locator('..').getByText('3.0 dB', { exact: true }).waitFor()
  }],
  ['fit-no-changes', ready, async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'Lock EQ', exact: true }).click()
    await p.getByRole('button', { name: 'REAPPLY', exact: true }).click()
    await fitButton(p).filter({ hasText: 'No settings changed · LIMIT GAIN +8.3 dB' }).click()
    await p.getByRole('dialog').getByText('No settings changed.', { exact: true }).waitFor()
  }],
  ['fit-before-analysis', 't=4', async p => {
    await p.getByRole('button', { name: 'Next goal' }).click()
    await fitButton(p).filter({ hasText: 'PUNCH +15 → +45 · GLUE 36% → 30% · DRIVE 35% → 25%' }).waitFor()
    await fitButton(p).click()
    await p.getByRole('dialog').filter({ hasText: /^Goal applied/ }).waitFor()
    assert.equal(await p.getByRole('dialog').getByText(/LIMIT GAIN/).count(), 0)
  }],
  ['presence-no-amount', `${ready}&presence=armed`, async p => {
    await p.locator('[data-param="eq.mix"]').press('Home')
    await presence(p).filter({ hasText: /PAUSED/ }).waitFor()
    await p.getByRole('button', { name: 'TRY 100%' }).waitFor()
  }],
  ['presence-eq-off', `${ready}&presence=armed`, async p => {
    await p.getByRole('button', { name: 'Enable EQ' }).click()
    await presence(p).filter({ hasText: /PAUSED/ }).waitFor()
    await p.getByRole('button', { name: 'TURN EQ ON' }).waitFor()
  }],
  ['slot-different', ready, async p => {
    await slotB(p).click()
    await editEQ(p)
    await p.getByRole('radio', { name: 'A', exact: true }).hover()
    await p.getByRole('tooltip').filter({ hasText: /Different settings/ }).waitFor()
  }],
  ['fit-scroll', ready, async p => {
    // Change all seven Qs and each stage via the actual controls to force a long fit.
    const param = id => p.locator(`[data-param="${id}"]`)
    const stage = name => p.getByRole('tab', { name, exact: true }).click()
    for (let i = 1; i <= 7; i++) {
      await p.getByRole('radio', { name: String(i), exact: true }).click()
      await param(`eq.${i}.q`).press('PageUp')
    }
    await param('eq.mix').press('Home')
    await stage('PUNCH')
    await param('punch.amount').press('Home')
    await stage('GLUE')
    await param('glue.amount').press('Home')
    await stage('STEREO')
    for (let i = 1; i <= 4; i++) await param(`stereo.${i}`).press('End')
    await stage('LIMIT')
    await param('limit.drive').press('End')
    await param('limit.ceiling').press('Home')
    await param('limit.tp').click()
    await p.getByRole('radio', { name: '-14 LUFS', exact: true }).click()
    await p.getByRole('button', { name: 'REAPPLY', exact: true }).click()
    await fitButton(p).click()
    await p.locator('#fit-details').getByText('Loudness goal').waitFor()
    if (p.viewportSize().width === max.width) {
      // Cross the two-column breakpoint with the popover open.
      for (const size of [min, { width: 1040, height: 720 }, max]) {
        await p.setViewportSize(size)
        await checkFitTable(p)
      }
    }
    await checkFitTable(p, true)
  }],
  ['punch-cut', `${ready}&tab=punch`, async p => {
    for (let i = 0; i < 6; i++) await p.locator('[data-param="punch.amount"]').press('PageDown')
    await checkHit(p, -1)
  }],
  ['punch-unity', `${ready}&tab=punch`, async p => {
    await p.locator('[data-param="punch.amount"]').dblclick()
    await checkHit(p, 0)
  }],
  ['path-first-run', 't=4&playing=0&preset=house/balanced', async p => {
    await p.locator('[aria-current="step"]').filter({ hasText: 'GOAL' }).waitFor()
    await p.getByText('Play the loudest part, then press ANALYZE.', { exact: true }).waitFor()
  }],
  ['path-listening', 't=4', async p => {
    await p.getByRole('button', { name: 'ANALYZE', exact: true }).click()
    await p.waitForTimeout(1400)
    await p.getByRole('progressbar', { name: 'Audio captured' }).waitFor()
  }],
  ...Object.entries({ eq: 'Fitting the EQ', dynamics: 'Setting dynamics', loudness: 'Matching loudness' }).map(([id, label]) =>
    [`path-fit-${id}`, `t=4&stage=${id}`, async p => {
      await p.locator('.analysis-status').getByText(label, { exact: true }).waitFor()
      const progress = Number(await p.getByRole('progressbar').getAttribute('aria-valuenow'))
      assert.ok(progress > 0 && progress < 100)
    }]),
  ['path-ready', `${ready}&preset=house/balanced`, p => p.locator('.analysis-status').filter({ hasText: 'MASTER READY · Matches House – Balanced' }).waitFor()],
  ['path-listen', `${ready}&compare=1`, p => p.getByRole('button', { name: 'HEAR MASTER' }).waitFor()],
  ['path-refine', `${ready}&compare=1`, async p => {
    await p.getByRole('button', { name: 'HEAR MASTER' }).click()
    await p.locator('.analysis-status').filter({ hasText: 'You’re done' }).waitFor()
  }],
  ['path-one-thing', `${ready}&case=cap`, async p => {
    await p.locator('.analysis-status').filter({ hasText: '+3 dB limit near 40 Hz' }).waitFor()
    await p.getByRole('button', { name: 'SHOW IN EQ' }).waitFor()
  }],
  ['path-show-eq', `${ready}&case=cap&tab=limit`, async p => {
    await p.getByRole('button', { name: 'SHOW IN EQ' }).click()
    await p.locator('[data-zone="40"]').waitFor()
    await p.locator('[data-band="2"]:focus').waitFor()
    assert.equal(await p.getByRole('radio', { name: '2', exact: true }).getAttribute('aria-checked'), 'true')
  }],
  ...['sparse', 'locked', 'peak', 'saved', 'soft'].map(id => [`path-${id}`, `${ready}&case=${id}`]),
  ['path-locked-reapply', `${ready}&case=locked`, async p => {
    await p.getByRole('button', { name: 'Lock EQ', exact: true }).click()
    assert.equal(await p.getByRole('button', { name: 'REAPPLY', exact: true }).isEnabled(), true)
  }],
  ['path-missed', `${ready}&match=missed&tab=limit`, p => p.getByRole('button', { name: 'TRY −7 LUFS' }).waitFor()],
  ['path-lower-goal', `${ready}&match=missed&tab=limit`, async p => {
    await p.getByRole('button', { name: 'TRY −7 LUFS' }).click()
    await p.getByRole('radio', { name: '-7 LUFS', checked: true }).waitFor()
    await p.locator('.analysis-status').filter({ hasText: 'MASTER READY' }).waitFor()
  }],
  ...['helps', 'hurts'].map((name, i) => [`path-edit-${name}`, ready, async p => {
    for (let k = 0; k < (i ? 3 : 1); k++) await p.locator('[data-band="3"]').press(i ? 'ArrowUp' : 'ArrowDown')
    await p.locator('.analysis-status').filter({ hasText: i ? 'Tone further from goal' : 'Tone closer to goal' }).waitFor()
    await p.locator('.analysis-readings').filter({ hasText: i ? '88% → 76%' : '88% → 92%' }).waitFor()
  }]),
  ['path-matching', `${ready}&match=pending`],
  ['path-gain', `${ready}&tab=limit`, async p => {
    await p.locator('[data-param="limit.gain"]').press('PageDown')
    await p.getByRole('button', { name: 'USE AUTO' }).waitFor()
    await p.getByRole('radio', { name: 'MANUAL', checked: true }).waitFor()
    await p.locator('.analysis-status').filter({ hasText: '1.0 dB under the −9 LUFS goal' }).waitFor()
  }],
  ['path-review-tone', ready, async p => {
    for (let k = 0; k < 8; k++) await p.locator('[data-band="3"]').press('ArrowUp')
    await p.locator('.analysis-status').filter({ hasText: 'REVIEW TONE' }).waitFor()
  }],
  ['path-breakdown', `${ready}&signal=breakdown`, async p => {
    const status = p.locator('.analysis-status')
    await status.filter({ hasText: 'MASTER READY' }).waitFor()
    const before = await status.textContent()
    await p.getByRole('button', { name: 'RESET METERS' }).click()
    await p.locator('.analysis-checks').filter({ hasText: /OUT −2[0-9]/ }).waitFor()
    assert.equal(await status.textContent(), before)
  }],
  ['path-limit-off', ready, async p => {
    await p.locator('[data-param="limit.on"]').click()
    await p.getByRole('button', { name: 'TURN LIMIT ON' }).waitFor()
  }],
  ['gain-quiet-input', quietLimit, async p => {
    await p.locator('.analysis-status').filter({ hasText: '−27.8 LUFS' }).filter({ hasText: '+22.6 dB' }).waitFor()
    await p.getByRole('radio', { name: 'AUTO', checked: true }).waitFor()
  }],
  ['gain-manual', quietLimit, setManualGain],
  ['gain-limit-off', quietLimit, bypassManualGain],
  ['gain-kept', quietLimit, restoreManualGain],
  ['gain-auto', quietLimit, async p => {
    await restoreManualGain(p)
    await p.getByRole('button', { name: 'USE AUTO' }).click()
    await p.getByRole('radio', { name: 'AUTO', checked: true }).waitFor()
    await p.locator('[data-param="limit.gain"][aria-valuetext="+22.6 dB"]').waitFor()
    await p.locator('.analysis-status').filter({ hasText: 'MASTER READY' }).waitFor()
  }],
  ['peak-held', `${ready}&case=stale&tab=limit`, async p => {
    await p.getByText('PEAK OVER', { exact: true }).locator('..').filter({ hasText: '0.8' }).waitFor()
  }],
  ['peak-cleared', `${ready}&case=stale&tab=limit`, async p => {
    await p.getByText('PEAK OVER', { exact: true }).waitFor()
    await p.getByRole('button', { name: 'ENABLE TRUE PEAK' }).click()
    await p.getByText('OUT PEAK', { exact: true }).locator('..').filter({ hasText: '−0.7' }).waitFor()
    assert.equal(await p.getByText('PEAK OVER', { exact: true }).count(), 0)
    await p.locator('.analysis-status').filter({ hasText: 'MASTER READY' }).waitFor()
  }],
  ['gain-manual-at-goal', `${ready}&tab=limit`, async p => {
    await p.getByRole('radio', { name: 'MANUAL', exact: true }).click()
    await p.locator('.analysis-status').filter({ hasText: 'Manual gain matches −9 LUFS' }).waitFor()
    await p.getByText('VS GOAL', { exact: true }).waitFor()
  }],
  ['gain-undo-auto', quietLimit, async p => {
    await setManualGain(p)
    await p.getByRole('radio', { name: 'AUTO', exact: true }).click()
    await p.getByRole('button', { name: 'Undo Auto gain', exact: true }).click()
    await p.getByRole('radio', { name: 'MANUAL', checked: true }).waitFor()
    await p.locator('.analysis-status').filter({ hasText: '4.7 dB under' }).waitFor()
  }],
  ['gain-checking', `${ready}&tab=limit&match=pending`, async p => {
    await p.locator('[data-param="limit.gain"]').press('PageDown')
    await p.locator('.analysis-status').filter({ hasText: 'Measuring this gain' }).waitFor()
  }],
  ['gain-before-capture', 't=4&tab=limit', async p => {
    await p.locator('[data-param="limit.gain"]').press('PageUp')
    await p.locator('.analysis-status').filter({ hasText: 'MANUAL GAIN' }).waitFor()
  }],
  ['relisten-louder', `${ready}&relisten=louder`, async p => {
    const status = p.locator('.analysis-status')
    await status.getByText('Louder part heard · listening again', { exact: true }).waitFor()
    await status.getByText('GAIN lowered for now. Keep playing to fit it exactly.', { exact: true }).waitFor()
    await p.getByRole('button', { name: 'LISTENING' }).waitFor()
    await p.getByRole('button', { name: 'CANCEL' }).waitFor()
    await p.locator('header').getByRole('button', { name: 'Undo Louder part', exact: true }).waitFor()
  }],
  ['relisten-restore', `${ready}&relisten=restore`, async p => {
    await p.locator('.analysis-status').getByText('Reopened session · listening for the song', { exact: true }).waitFor()
    await waiting(p)
    await p.locator('.analysis-status').getByText('Play the loudest part in your DAW.', { exact: true }).waitFor()
  }],
  ['warmth-up', `${ready}&presence=armed`, async p => {
    await warmthTo60(p)
    await warmthCurve(p).waitFor()
    await eqLegend(p).getByText('WARMTH', { exact: true }).waitFor()
    await p.locator('#readout-eq').getByText('WARMTH', { exact: true }).waitFor()
    await p.locator('#readout-eq').getByText('60%', { exact: true }).waitFor()
    assert.equal(await warmthReadout(p).evaluate(el => getComputedStyle(el).color), 'rgb(230, 230, 234)')
  }],
  ['warmth-fitted', `${ready}&presence=armed`, async p => {
    await warmthReadout(p).filter({ hasText: '0.0 dB 4.6k0.0 dB 430' }).waitFor()
    assert.equal(await warmthCurve(p).count(), 0)
    assert.equal(await eqLegend(p).getByText('WARMTH', { exact: true }).count(), 0)
  }],
  ['warmth-not-needed', ready, p => warmthReadout(p).filter({ hasText: 'NOT NEEDEDFOR THIS MIX' }).waitFor()],
  ['warmth-before-analyze', 't=4', p => warmthReadout(p).filter({ hasText: 'FLAT UNTILANALYZE' }).waitFor()],
  ['warmth-kept', `${ready}&presence=armed`, async p => {
    await warmthTo60(p)
    await p.getByRole('button', { name: 'REAPPLY', exact: true }).click()
    await warmthReadout(p).filter({ hasText: '−1.6 dB 4.6k+1.3 dB 430' }).waitFor()
    assert.equal(await p.locator('[data-param="eq.warmth"]').getAttribute('aria-valuetext'), '60% · −1.6 dB 4.6k · +1.3 dB 430')
    assert.equal(await fitButton(p).filter({ hasText: 'WARMTH' }).count(), 0)
    assert.equal(await warmthCurve(p).count(), 1)
  }],
  ['warmth-eq-off', `${ready}&presence=armed`, async p => {
    await warmthTo60(p)
    await p.getByRole('button', { name: 'Enable EQ' }).click()
    await eqLegend(p).getByText('EQ OFF', { exact: true }).waitFor()
    assert.equal(await warmthCurve(p).count(), 0)
    assert.equal(await warmthReadout(p).evaluate(el => getComputedStyle(el).color), 'rgb(147, 147, 157)')
  }],
]
for (const [i, [name, query, act]] of scenarios.entries())
  for (const [suffix, size] of [['min', min], ['default', undefined], ['max', max]])
    SHOTS.push({ name: `${70 + i}-${name}-${suffix}`, query, size, act })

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
  await page.waitForTimeout(shot.history ? 6400 : 500)
  if (shot.act) await shot.act(page)
  const summary = fitButton(page)
  if (await summary.count())
    assert.ok(await summary.locator('span').last().evaluate(el => el.scrollWidth <= el.clientWidth), 'LAST FIT must fit on one line')
  if (await page.locator('#fit-details table').count()) await checkFitTable(page)
  // Nothing may stick out of the window.
  const overflow = await page.evaluate(() => {
    const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight
    return [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect()
      const below = r.bottom > h + 1 && !el.closest('#fit-details tbody')
      return r.width > 0 && (r.right > w + 1 || below) && !el.closest('[role="listbox"]')
    }).map((el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 24)}" right ${Math.round(el.getBoundingClientRect().right)} bottom ${Math.round(el.getBoundingClientRect().bottom)}`)
  })
  const defects = await page.evaluate(() => {
    const issues = []
    const status = document.querySelector('.analysis-status').getBoundingClientRect()
    const delta = document.querySelector('.analysis-delta').getBoundingClientRect()
    const action = document.querySelector('.analysis-action button').getBoundingClientRect()
    if (delta.left < action.right || delta.bottom > status.top + 1)
      issues.push('Capture readout overlaps ANALYZE or guidance')
    for (const selector of ['.analysis-path', '.analysis-status', '.analysis-readings', '.analysis-checks', '.analysis-action']) {
      const row = document.querySelector(selector)
      if (row.scrollWidth > row.clientWidth + 1 || row.getBoundingClientRect().height > 49 && selector === '.analysis-status')
        issues.push('Crowded ' + selector)
    }
    const editor = document.querySelector('#stage-editor')
    const boundary = editor.getBoundingClientRect()
    for (const control of editor.querySelectorAll('button, [role="slider"], canvas, p, dl')) {
      const rect = control.getBoundingClientRect()
      if (rect.left < boundary.left || rect.top < boundary.top || rect.right > boundary.right || rect.bottom > boundary.bottom)
        issues.push(`Outside editor: ${control.getAttribute('aria-label') || control.tagName}`)
    }
    const checks = document.querySelector('.analysis-checks').getBoundingClientRect()
    if (checks.bottom > document.querySelector('[role="tablist"]').getBoundingClientRect().top)
      issues.push('Checks overlap stage tabs')
    if (document.querySelector('[aria-label="While playing"] [tabindex]'))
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
      // Below 700 px the lines give way to an icon: only the lines on screen must fit.
      for (const line of [...hint.querySelectorAll('span[aria-hidden="true"]')].filter(el => el.getClientRects().length)) {
        const range = document.createRange()
        range.selectNodeContents(line)
        const ink = range.getBoundingClientRect()
        if (line.getBoundingClientRect().height > parseFloat(getComputedStyle(line).lineHeight) + 1 ||
            ink.left < box.left - 1 || ink.right > box.right + 1 ||
            ink.right + 12 > amount.getBoundingClientRect().left) issues.push(`Crowded EQ hint: ${line.textContent}`)
      }
    }
    const warmth = document.querySelector('[data-readout="warmth"]')
    if (warmth && warmth.scrollWidth > warmth.clientWidth + 1) issues.push('Crowded WARMTH readout')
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
