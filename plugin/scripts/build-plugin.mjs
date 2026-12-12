#!/usr/bin/env node
// The build pipeline. Never run cmake by hand: this script is the one way in, on macOS and Windows.
//
//   npm run plugin:build   configure + compile (VST3 + Standalone, plus AU on macOS) with the
//                          current ui/dist (or the placeholder page) zipped into the binary
//   npm run plugin:full    the same after building ui/, then (macOS) installs the VST3 and the AU
//                          into ~/Library/Audio/Plug-Ins and the Standalone into ~/Applications
//
// Flags: --universal (macOS arm64 + x86_64, in plugin/build-universal), --ui (build ui/ first),
// --debug, --target <cmake target> (default Masterista_All), --webview2 <dir> (Windows: where the
// Microsoft.Web.WebView2 NuGet package lives).
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, cpus, platform } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PLUGIN, buildDir, bundles, NAME } from './artefacts.mjs'
import { buildId } from './build-id.mjs'
import { uiInstall } from './ui-deps.mjs'
import { zipFolder } from './zip.mjs'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const option = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const FULL = flag('--full')
const UNIVERSAL = flag('--universal')
const CONFIG = flag('--debug') ? 'Debug' : 'Release'
const TARGET = option('--target') ?? 'Masterista_All'
const WIN = platform() === 'win32'
const MAC = platform() === 'darwin'
const ROOT = join(PLUGIN, '..')
const BUILD = buildDir(UNIVERSAL)
const UI = join(ROOT, 'ui')

const run = (cmd, argv, opts = {}) => {
  console.log(`  > ${cmd} ${argv.join(' ')}`)
  execFileSync(cmd, argv, { stdio: 'inherit', shell: WIN && cmd === 'npm', ...opts })
}
const step = (title) => console.log(`\n=== ${title} ===\n`)

step('JUCE')
if (!existsSync(join(PLUGIN, 'JUCE/CMakeLists.txt'))) run('node', [join(PLUGIN, 'scripts/setup-juce.mjs')])
else console.log('  plugin/JUCE present')

if ((FULL || flag('--ui')) && existsSync(join(UI, 'package.json'))) {
  step('Web UI')
  const install = uiInstall(UI)
  if (install) run(...install)
  else console.log('  ui/node_modules links to another checkout: used as it is')
  run('npm', ['--prefix', UI, 'run', 'build'])
}

step('Web UI into the binary')
const dist = join(UI, 'dist')
const webapp = existsSync(join(dist, 'index.html')) ? dist : join(PLUGIN, 'placeholder/page')
mkdirSync(BUILD, { recursive: true })
const zip = join(BUILD, 'webapp.zip')
const zipped = zipFolder(webapp, zip)
console.log(`  ${webapp === dist ? 'ui/dist' : 'placeholder page (ui/dist not built)'}: ${zipped.files} files, ${(zipped.bytes / 1024).toFixed(0)} KB`)

step(`Compile (${CONFIG})`)
const id = buildId()
console.log(`  build ${id.label}`)
const configure = ['-S', PLUGIN, '-B', BUILD, `-DMST_WEBAPP_ZIP=${zip}`, `-DMST_BUILD_NUMBER=${id.number}`, `-DMST_COMMIT=${id.commit}`]
if (WIN) {
  configure.push('-A', 'x64')
  const webview2 = option('--webview2') ?? process.env.MST_WEBVIEW2_DIR
  if (webview2) configure.push(`-DJUCE_WEBVIEW2_PACKAGE_LOCATION=${webview2}`)
} else {
  configure.push(`-DCMAKE_BUILD_TYPE=${CONFIG}`)
  if (MAC) configure.push(`-DMST_UNIVERSAL=${UNIVERSAL ? 'ON' : 'OFF'}`)
}
run('cmake', configure)
run('cmake', ['--build', BUILD, '--config', CONFIG, '--target', TARGET, '--parallel', String(cpus().length)])

if (TARGET !== 'Masterista_All') process.exit(0)

const BUNDLES = bundles(UNIVERSAL, CONFIG)
for (const [name, bundle] of Object.entries(BUNDLES))
  if (!existsSync(bundle)) {
    console.error(`  missing ${name}: ${bundle}`)
    process.exit(1)
  }

// The redistributable notices go with every format (the AGPL asks binaries to say where their source is).
// Inside a bundle they live in Contents/Resources/Licenses; the Windows Standalone is a bare .exe, so its
// folder gets them beside it, and the installer copies that folder too.
step('Licence notices')
const JUCE = join(PLUGIN, 'JUCE')
const NOTICES = {
  [`${NAME}.txt`]: join(ROOT, 'LICENSE'),
  'Source.txt': join(PLUGIN, 'resources/Source.txt'),
  'JUCE.md': join(JUCE, 'LICENSE.md'),
  'VST3-SDK.txt': join(JUCE, 'modules/juce_audio_processors_headless/format_types/VST3_SDK/LICENSE.txt'),
  'AudioUnitSDK.txt': join(JUCE, 'modules/juce_audio_plugin_client/AU/AudioUnitSDK/LICENSE.txt'),
  'HarfBuzz.txt': join(JUCE, 'modules/juce_graphics/fonts/harfbuzz/COPYING'),
  'SheenBidi.txt': join(JUCE, 'modules/juce_graphics/unicode/sheenbidi/LICENSE'),
  'zlib.txt': join(JUCE, 'modules/juce_core/zip/zlib/LICENSE'),
  'pnglib.txt': join(JUCE, 'modules/juce_graphics/image_formats/pnglib/LICENSE'),
  'JPEG.txt': join(JUCE, 'modules/juce_graphics/image_formats/jpglib/README'),
  'FLAC.txt': join(JUCE, 'modules/juce_audio_formats/codecs/flac/Flac Licence.txt'),
  'Ogg-Vorbis.txt': join(JUCE, 'modules/juce_audio_formats/codecs/oggvorbis/Ogg Vorbis Licence.txt'),
  'Geist.txt': join(UI, 'src/assets/fonts/OFL-Geist.txt'),
}
for (const [kind, bundle] of Object.entries(BUNDLES)) {
  const folder = WIN && kind === 'app' ? join(dirname(bundle), 'Licenses') : join(bundle, 'Contents/Resources/Licenses')
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(join(folder, 'Web'), { recursive: true })
  for (const [name, source] of Object.entries(NOTICES)) cpSync(source, join(folder, name))
  writeFileSync(join(folder, 'Source.txt'), readFileSync(join(folder, 'Source.txt'), 'utf8').replaceAll('{name}', NAME))
  for (const file of readdirSync(join(UI, 'licenses'))) cpSync(join(UI, 'licenses', file), join(folder, 'Web', file))
  console.log(`  ${folder}`)
}

if (MAC) {
  step('Sign (ad-hoc)')
  for (const bundle of Object.values(BUNDLES)) {
    execFileSync('xattr', ['-cr', bundle])
    run('codesign', ['--force', '--deep', '--sign', '-', bundle])
  }
}

if (!FULL || !MAC) {
  console.log(`\nBuilt${MAC ? ' and signed' : ''}:\n${Object.values(BUNDLES).map((b) => `  ${b}`).join('\n')}\n`)
  process.exit(0)
}

step('Install')
const FOLDERS = { vst3: 'Library/Audio/Plug-Ins/VST3', au: 'Library/Audio/Plug-Ins/Components', app: 'Applications' }
const extension = { vst3: 'vst3', au: 'component', app: 'app' }
for (const [kind, folder] of Object.entries(FOLDERS)) {
  const dest = join(homedir(), folder, `${NAME}.${extension[kind]}`)
  mkdirSync(join(dest, '..'), { recursive: true })
  rmSync(dest, { recursive: true, force: true })
  run('ditto', [BUNDLES[kind], dest])
  console.log(`  -> ${dest}`)
}
// macOS resolves Audio Units through the registrar, not the path: refresh it.
try { execFileSync('killall', ['-9', 'AudioComponentRegistrar'], { stdio: 'ignore' }) } catch {}
const product = JSON.parse(readFileSync(join(ROOT, 'shared/product.json'), 'utf8'))
console.log(`\nInstalled. Validate with: auval -v aufx ${product.pluginCode} ${product.manufacturerCode}\n`)
void fileURLToPath
