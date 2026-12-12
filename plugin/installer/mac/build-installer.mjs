#!/usr/bin/env node
// npm run installer (macOS): dist/Masterista-<version>-macOS.pkg with the VST3, the AU and the
// Standalone as installer choices, universal (arm64 + x86_64, macOS 11+). Unsigned unless
// MST_SIGN_APP, MST_SIGN_INSTALLER and MST_NOTARY_PROFILE are all set (Developer ID + notarytool).
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NAME, PRODUCT, ROOT, buildDir, bundles } from '../../scripts/artefacts.mjs'
import { buildId } from '../../scripts/build-id.mjs'

const run = (cmd, argv) => {
  console.log(`  > ${cmd} ${argv.join(' ')}`)
  execFileSync(cmd, argv, { stdio: 'inherit' })
}
const fail = (m) => {
  console.error(`\ninstaller: ${m}\n`)
  process.exit(1)
}

const SIGNING = ['MST_SIGN_APP', 'MST_SIGN_INSTALLER', 'MST_NOTARY_PROFILE']
const unset = SIGNING.filter((v) => !process.env[v])
if (unset.length && unset.length < SIGNING.length) fail(`set all of ${SIGNING.join(', ')} or none`)
const signing = unset.length ? null : { app: process.env.MST_SIGN_APP, installer: process.env.MST_SIGN_INSTALLER, notary: process.env.MST_NOTARY_PROFILE }

const version = PRODUCT.version
const id = buildId()
const PKG = join(ROOT, 'dist', `${NAME}-${version}-macOS.pkg`)
const STAGE = join(buildDir(true), 'installer')
console.log(`${NAME} ${id.label} -> ${PKG}`)

run('node', [join(ROOT, 'plugin/scripts/build-plugin.mjs'), '--universal', '--ui'])
const built = bundles(true)
const COMPONENTS = [
  { id: 'vst3', title: 'VST3 plug-in', description: 'For Ableton Live, Bitwig, Cubase, FL Studio, Reaper, Studio One and other VST3 hosts.', source: built.vst3, payload: `${NAME}.vst3`, location: '/Library/Audio/Plug-Ins/VST3' },
  { id: 'au', title: 'Audio Unit', description: 'For Logic Pro, GarageBand and other Audio Unit hosts.', source: built.au, payload: `${NAME}.component`, location: '/Library/Audio/Plug-Ins/Components' },
  { id: 'app', title: 'Standalone app', description: `${NAME} without a DAW, playing its own demo loop.`, source: built.app, payload: `${NAME}.app`, location: '/Applications' },
]

rmSync(STAGE, { recursive: true, force: true })
mkdirSync(join(STAGE, 'pkgs'), { recursive: true })
const pkgVersion = `${version}.${id.number}`
for (const c of COMPONENTS) {
  const root = join(STAGE, 'root', c.id)
  const scripts = join(STAGE, 'scripts', c.id)
  mkdirSync(root, { recursive: true })
  mkdirSync(scripts, { recursive: true })
  run('ditto', [c.source, join(root, c.payload)])
  if (signing) run('codesign', ['--force', '--deep', '--options', 'runtime', '--timestamp', '--sign', signing.app, join(root, c.payload)])
  // preinstall removes the bundle that is there, so no stale file breaks the new one's seal;
  // postinstall makes macOS see a new Audio Unit without a restart.
  writeFileSync(join(scripts, 'preinstall'), `#!/bin/sh\nrm -rf "${c.location}/${c.payload}"\nexit 0\n`)
  if (c.id === 'au') writeFileSync(join(scripts, 'postinstall'), '#!/bin/sh\nkillall -9 AudioComponentRegistrar >/dev/null 2>&1\nexit 0\n')
  for (const f of ['preinstall', 'postinstall']) try { chmodSync(join(scripts, f), 0o755) } catch {}
  // Never relocatable: the three bundles share one id, and Installer would move one onto another.
  const plist = join(STAGE, `${c.id}.plist`)
  run('pkgbuild', ['--analyze', '--root', root, plist])
  const entries = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', plist], { encoding: 'utf8' }))
  entries.forEach((_, i) => {
    run('plutil', ['-replace', `${i}.BundleIsRelocatable`, '-bool', 'NO', plist])
    run('plutil', ['-replace', `${i}.BundleIsVersionChecked`, '-bool', 'NO', plist])
  })
  run('pkgbuild', ['--root', root, '--install-location', c.location, '--scripts', scripts, '--identifier', `${PRODUCT.bundleId}.pkg.${c.id}`, '--version', pkgVersion, '--component-plist', plist, join(STAGE, 'pkgs', `${c.id}.pkg`)])
}

const resources = join(STAGE, 'resources')
mkdirSync(resources, { recursive: true })
writeFileSync(join(resources, 'welcome.txt'), `${NAME} ${version}\n\nAnalysis-driven mastering: play the loudest part of your song, press ANALYZE, and ${NAME} tailors EQ, punch, glue, width and loudness to it for the goal you choose.\n\nThis installs the VST3 plug-in, the Audio Unit and the Standalone app. Close your DAW first.\n`)
writeFileSync(join(resources, 'conclusion.txt'), `${NAME} is installed.\n\nOpen your DAW, put ${NAME} last on the master track (in Ableton Live it is under Plug-Ins › Stepista), play the loudest part of your song and press ANALYZE.\n`)
const distribution = `<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
    <title>${NAME} ${version}</title>
    <welcome file="welcome.txt" mime-type="text/plain"/>
    <conclusion file="conclusion.txt" mime-type="text/plain"/>
    <options customize="always" require-scripts="false" hostArchitectures="arm64,x86_64"/>
    <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
    <allowed-os-versions><os-version min="11.0"/></allowed-os-versions>
    <choices-outline>
${COMPONENTS.map((c) => `        <line choice="${c.id}"/>`).join('\n')}
    </choices-outline>
${COMPONENTS.map((c) => `    <choice id="${c.id}" title="${c.title}" description="${c.description}" start_selected="true"><pkg-ref id="${PRODUCT.bundleId}.pkg.${c.id}"/></choice>`).join('\n')}
${COMPONENTS.map((c) => `    <pkg-ref id="${PRODUCT.bundleId}.pkg.${c.id}" version="${pkgVersion}" onConclusion="none">${c.id}.pkg</pkg-ref>`).join('\n')}
</installer-gui-script>
`
writeFileSync(join(STAGE, 'distribution.xml'), distribution)
mkdirSync(join(ROOT, 'dist'), { recursive: true })
rmSync(PKG, { force: true })
run('productbuild', ['--distribution', join(STAGE, 'distribution.xml'), '--resources', resources, '--package-path', join(STAGE, 'pkgs'), ...(signing ? ['--sign', signing.installer, '--timestamp'] : []), PKG])

// Checks: every component inside, both architectures in every binary.
const expanded = join(STAGE, 'expanded')
rmSync(expanded, { recursive: true, force: true })
run('pkgutil', ['--expand-full', PKG, expanded])
for (const c of COMPONENTS) {
  const exe = join(expanded, `${c.id}.pkg`, 'Payload', c.payload, 'Contents/MacOS', NAME)
  const archs = execFileSync('lipo', ['-archs', exe], { encoding: 'utf8' }).trim()
  if (!archs.includes('arm64') || !archs.includes('x86_64')) fail(`${c.payload} is ${archs}, not universal`)
  // The AGPL notice: every bundle says where its source is, under its own name.
  const source = join(expanded, `${c.id}.pkg`, 'Payload', c.payload, 'Contents/Resources/Licenses/Source.txt')
  const notice = existsSync(source) ? readFileSync(source, 'utf8') : ''
  if (!notice.startsWith(`${NAME}\n`) || !notice.includes('https://github.com/')) fail(`${c.payload} has no source notice in Contents/Resources/Licenses`)
  console.log(`  ${c.payload}: ${archs}, notices`)
}
if (signing) {
  // Apple's verdict, read as JSON: only "Accepted" goes on; anything else stops with the log's id.
  const submit = ['notarytool', 'submit', PKG, '--keychain-profile', signing.notary, '--wait', '--output-format', 'json']
  console.log(`  > xcrun ${submit.join(' ')}`)
  let result
  try {
    result = JSON.parse(execFileSync('xcrun', submit, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }))
  } catch (e) {
    try { result = JSON.parse(e.stdout) } catch { result = { status: `failed, notarytool exited ${e.status}` } }
  }
  if (result.status !== 'Accepted')
    fail(`notarization ${result.status}${result.id ? `: xcrun notarytool log ${result.id} --keychain-profile ${signing.notary}` : ''}`)
  run('xcrun', ['stapler', 'staple', PKG])
  run('xcrun', ['stapler', 'validate', PKG])
  // Gatekeeper's own word: the package and each bundle inside, notarized Developer ID.
  run('spctl', ['--assess', '--type', 'install', '-vv', PKG])
  for (const c of COMPONENTS) {
    const bundle = join(expanded, `${c.id}.pkg`, 'Payload', c.payload)
    run('codesign', ['--verify', '--deep', '--strict', bundle])
  }
}
console.log(`\n${PKG}  ${(statSync(PKG).size / 1024 / 1024).toFixed(1)} MB, ${signing ? 'signed and notarized' : 'unsigned'}\n`)
