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
  await status.getByRole('button', { name: 'Undo replacement' }).waitFor()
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

async function copyPrompt(p) {
  await p.getByRole('button', { name: 'Copy A into B' }).click()
  await p.getByRole('dialog').getByRole('button', { name: 'CANCEL' }).waitFor()
  assert.equal(await p.locator(':focus').textContent(), 'CANCEL')
}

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
    await copyPrompt(p)
    await p.getByRole('button', { name: 'REPLACE B' }).click()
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
    await p.getByText('Unreadable reference. Try WAV, AIFF, FLAC or MP3, at least 6 s.').waitFor()
    await p.getByRole('button', { name: 'Retry loading a reference' }).waitFor()
    assert.deepEqual(await editor.boundingBox(), before, 'A goal notice must preserve editor geometry')
  } },
  { name: '25-mix-dynamics-help', query: 'analysis=ready&t=4', act: async (p) => {
    await p.getByText('MIX DYN', { exact: true }).hover()
    await p.getByRole('tooltip').filter({ hasText: 'peak-to-loudness ratio, PSR' }).waitFor()
  } },
  { name: '26-copy-confirm', query: 'analysis=ready&t=4', size: min, act: copyPrompt },
  { name: '27-slot-b', query: 'analysis=ready&t=4', size: min, act: async p => {
    await copyPrompt(p)
    await p.keyboard.press('Escape')
    assert.equal(await p.locator(':focus').getAttribute('aria-label'), 'Copy A into B')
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
    await replacement(p, 'Goal reapplied')
  } },
  { name: '29-change-goal-undo', query: 'analysis=ready&t=4', size: min, act: async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'Next goal' }).click()
    await replacement(p, 'Goal applied')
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
    assert.equal(await p.getByRole('button', { name: 'Undo replacement' }).count(), 0)
    await replacement(p, 'Analysis applied')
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
    await p.locator('.analysis-status').filter({ hasText: 'Wide bass' }).waitFor()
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
  { name: '57-hero-breakpoint', query: 'analysis=ready&t=4', size: { width: 1040, height: 720 } },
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
    await p.getByRole('button', { name: /Favourite Club Master/ }).click()
    await panel.getByRole('button', { name: /load a reference track/i }).click()
    await replacement(p, 'Reference applied')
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
    await replacement(p, 'Goal applied')
    await p.getByRole('button', { name: 'Undo replacement' }).click()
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
    assert.equal(await p.getByRole('button', { name: 'Undo replacement' }).count(), 0)
  } },
  { name: '64-limit-matched', query: 'analysis=ready&tab=limit&compare=1&t=4', size: min, act: checkRail },
  { name: '65-stereo-matched', query: 'analysis=ready&tab=stereo&compare=1&t=4', size: { width: 680, height: 1000 }, act: async p => {
    await p.getByText('TONAL BALANCE', { exact: true }).waitFor()
    await checkMonitor(p, true)
  } },
  { name: '66-replace-a', query: 'analysis=ready&t=4', size: min, act: async p => {
    await p.getByRole('radio', { name: 'B', exact: true }).click()
    await p.getByRole('button', { name: 'Copy B into A' }).click()
    await p.getByRole('button', { name: 'REPLACE A' }).waitFor()
    assert.equal(await p.locator(':focus').textContent(), 'CANCEL')
  } },
  { name: '67-browse-goals', query: 'analysis=ready&t=4', size: min, act: async p => {
    await editEQ(p)
    await p.getByRole('button', { name: 'Next goal' }).click()
    await replacement(p, 'Goal applied')
    await p.getByRole('button', { name: 'Previous goal' }).click()
    await p.getByRole('button', { name: /Warm and Deep/ }).waitFor()
    assert.equal(await p.getByRole('button', { name: 'Undo replacement' }).count(), 0)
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
