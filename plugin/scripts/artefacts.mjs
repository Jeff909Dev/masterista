// Where CMake leaves each format. build-plugin.mjs writes them, the installers package them.
import { readFileSync } from 'node:fs'
import { platform } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PLUGIN = fileURLToPath(new URL('..', import.meta.url))
export const ROOT = join(PLUGIN, '..')
export const PRODUCT = JSON.parse(readFileSync(join(ROOT, 'shared/product.json'), 'utf8'))
export const NAME = PRODUCT.name

// The universal build has its own tree, so it never changes the architectures cached in the
// native dev build (CMAKE_OSX_ARCHITECTURES is a FORCE'd cache entry).
export const buildDir = (universal) => join(PLUGIN, universal ? 'build-universal' : 'build')

export const bundles = (universal, config = 'Release') => {
  const artefacts = join(buildDir(universal), 'Masterista_artefacts', config)
  if (platform() === 'win32')
    return { vst3: join(artefacts, `VST3/${NAME}.vst3`), app: join(artefacts, `Standalone/${NAME}.exe`) }
  return {
    vst3: join(artefacts, `VST3/${NAME}.vst3`),
    au: join(artefacts, `AU/${NAME}.component`),
    app: join(artefacts, `Standalone/${NAME}.app`),
  }
}
