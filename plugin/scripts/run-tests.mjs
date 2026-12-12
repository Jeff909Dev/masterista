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
execFileSync(exe, filter ? [filter] : [], { stdio: 'inherit' })
