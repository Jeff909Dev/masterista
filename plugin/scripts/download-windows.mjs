#!/usr/bin/env node
// npm run windows: downloads the Windows installer and VST3 zip from the latest successful Build run on
// main of this checkout's GitHub repository (its origin) into dist/windows/. Needs the GitHub CLI logged in
// (gh auth status).
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './artefacts.mjs'

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', cwd: ROOT }).trim()
const REPO = gh('repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner')
const run = gh('run', 'list', '-R', REPO, '--workflow', 'build.yml', '--branch', 'main', '--status', 'success', '--limit', '1', '--json', 'databaseId,headSha,createdAt', '-q', String.raw`.[0] | "\(.databaseId) \(.headSha[0:7]) \(.createdAt)"`)
if (!run || run.startsWith('null')) {
  console.error('No successful Build run on main yet: push to main and wait for the workflow.')
  process.exit(1)
}
const [id, sha, when] = run.split(' ')
const out = join(ROOT, 'dist', 'windows')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
execFileSync('gh', ['run', 'download', id, '-R', REPO, '-n', 'Masterista-Windows', '-D', out], { stdio: 'inherit' })
console.log(`\nWindows build of ${sha} (${when}):`)
for (const f of readdirSync(out)) console.log(`  ${join(out, f)}`)
