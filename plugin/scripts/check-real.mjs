#!/usr/bin/env node
// npm run check:real (macOS): the real plug-in in its real WKWebView, checked invisibly and silently.
// Runs the built Standalone with MASTERISTA_SELFCHECK (plugin/src/plugin/SelfCheck.h) and a throwaway
// home, so the user's settings are never touched: the app takes no focus, shows nothing, plays nothing,
// presses ANALYZE in its own page, waits for the analysis and writes snapshots and report.json, which
// land in ui/shots-real/. Build first: npm run plugin:build (with ui/dist built).
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NAME, ROOT, bundles } from './artefacts.mjs'

const app = bundles(false).app
const bin = join(app, 'Contents/MacOS', NAME)
if (!existsSync(bin)) {
  console.error(`No Standalone at ${app}: npm run plugin:build first`)
  process.exit(1)
}
const home = mkdtempSync(join(tmpdir(), 'masterista-check-'))
const out = join(home, 'out')
mkdirSync(out)
const inherited = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('MASTERISTA_')))
const child = spawn(bin, [], { env: { ...inherited, CFFIXED_USER_HOME: home, MASTERISTA_SELFCHECK: out }, stdio: 'ignore' })
const timer = setTimeout(() => child.kill('SIGKILL'), 150000)
const exit = await new Promise((resolve) => child.on('exit', (code, signal) => resolve(code ?? signal)))
clearTimeout(timer)

const reportFile = join(out, 'report.json')
if (!existsSync(reportFile)) {
  const log = join(home, 'Library/Logs', NAME, `${NAME}.log`)
  console.error(`No report (exit ${exit}).${existsSync(log) ? `\n${readFileSync(log, 'utf8').split('\n').slice(-20).join('\n')}` : ''}`)
  process.exit(1)
}
const report = JSON.parse(readFileSync(reportFile, 'utf8'))
const dest = join(ROOT, 'ui/shots-real')
rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
for (const f of readdirSync(out)) cpSync(join(out, f), join(dest, f))
rmSync(home, { recursive: true, force: true })
console.log(JSON.stringify(report, null, 2))
console.log(`\n${report.ok ? 'OK' : 'PROBLEMS'}: snapshots and report in ${dest}`)
process.exit(report.ok ? 0 : 1)
