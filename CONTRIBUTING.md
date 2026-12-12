# Building and contributing

You need Git, CMake 3.22 or later and Node.js 22 or later with npm, plus:

- **macOS**: Xcode and its command line tools. The installer build makes universal binaries (Apple silicon
  and Intel).
- **Windows**: Visual Studio 2022 with the C++ workload, and the Microsoft.Web.WebView2 NuGet package
  (version 1.0.3485.44, as in `.github/workflows/build.yml`). Pass its folder with `--webview2 <dir>` or
  `MST_WEBVIEW2_DIR`.

The build scripts are the only way in: they fetch JUCE at the pinned commit, zip the interface into the
binary and lay out the bundles. Don't run CMake by hand.

```sh
npm run plugin:setup              # JUCE 8 at the pinned commit, into plugin/JUCE
npm --prefix ui ci
npm --prefix ui run type-check
npm --prefix ui run lint
npm --prefix ui test
npm run plugin:test               # the C++ tests
npm run plugin:build -- --ui      # VST3 + Standalone (+ AU on macOS) with the interface, not installed
npm run plugin:full               # macOS: the same, installed into ~/Library and ~/Applications
npm run installer                 # macOS: dist/Masterista-<version>-macOS.pkg, built and checked
```

On Windows, CI builds the installer with Inno Setup from `plugin/installer/win/Masterista.iss` and checks the
VST3 with pluginval at strictness 5; see `.github/workflows/build.yml`.

## The interface

`npm --prefix ui run dev` opens the page in a browser on a mock engine, so you can work on it without a DAW.
`npm --prefix ui run shots` renders every state in headless Chromium into `ui/shots/` and checks the layout
(run `npm --prefix ui exec -- playwright install chromium` once). `node scripts/shots.mjs --webkit` from
`ui/` does the same in WebKit, the engine of the macOS plug-in window.

## Rules that keep sessions loading

- `shared/contract.ts` defines every parameter, command and event; `plugin/src/domain/Params.cpp` and
  `plugin/src/bridge/Contract.cpp` mirror it. The order of `PARAMS` is the host's: append new parameters at
  the end and never rename an id. `shared/golden/params.json` pins both sides; after an intended change,
  run `UPDATE_GOLDEN=1 npm test` from `ui/`.
- The audio thread reads atomics only: it never locks or allocates.
- The internal ids never change: the codes `Stpa` and `Mstr`, `com.stepista.masterista` and the `mst_` prefix.

## Pull requests

Say what changed and how you tested it: the host and plug-in format, OS, sample rate and buffer size, and
the commands above that you ran. For a change to the sound, include before and after measurements
(`MasteristaTests --measure`, see [docs/sound.md](docs/sound.md)). Use audio you have the rights to, and
don't commit audio files.
