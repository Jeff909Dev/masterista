#!/usr/bin/env node
// npm run plugin:test: builds MasteristaTests and runs every case (or those whose name contains argv[2]).
import { execFileSync } from 'node:child_process'
import { platform } from 'node:os'
import { join } from 'node:path'
import { buildDir } from './artefacts.mjs'

const filter = process.argv[2]
execFileSync('node', [join(import.meta.dirname, 'build-plugin.mjs'), '--target', 'MasteristaTests'], { stdio: 'inherit' })
const exe = platform() === 'win32'
  ? join(buildDir(false), 'tests', 'Release', 'MasteristaTests.exe')
  : join(buildDir(false), 'tests', 'MasteristaTests')
const args = filter ? [filter] : []
// Windows gives the main thread 1 MB of stack and macOS 8 MB: run with 1 MB here too, so a test that only
// fits in 8 MB fails on this Mac instead of in the Windows build.
if (platform() === 'win32') execFileSync(exe, args, { stdio: 'inherit' })
else execFileSync('/bin/sh', ['-c', 'ulimit -s 1024 && exec "$0" "$@"', exe, ...args], { stdio: 'inherit' })
