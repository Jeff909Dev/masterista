# Security

Masterista processes the audio buffers the host gives it. It sends nothing over the network: the interface
loads its page, scripts and fonts from an archive inside the plug-in binary (`plugin/src/plugin/PluginEditor.cpp`).

What it reads and writes on your computer:

- **Reference tracks**: LOAD REFERENCE… opens a file you choose (WAV, AIFF, FLAC or MP3) and decodes it in
  memory to measure it (`plugin/src/analysis/Reference.cpp`). It never writes to it.
- **A log**: `~/Library/Logs/Masterista/Masterista.log` on macOS, `%APPDATA%\Masterista\Logs` on Windows,
  capped at 512 KB (`plugin/src/plugin/PluginProcessor.cpp`).
- **Interface data**: on Windows, WebView2 keeps its profile in `%APPDATA%\Masterista\WebView2`.
- **Standalone settings**: the audio device choice, in `~/Library/Application Support/Masterista.settings`
  or `%APPDATA%\Masterista.settings`.
- **A self-check mode**: the macOS Standalone started with `MASTERISTA_SELFCHECK=<folder>` runs a hidden,
  silent check of its own interface and writes snapshots and a report into that folder
  (`plugin/src/plugin/SelfCheck.h`). Nothing else turns it on.

The installers ask for administrator rights to install for all users. On macOS each component's
`preinstall` removes the copy already at its install location and the Audio Unit's `postinstall` restarts
the system's Audio Unit registrar (`plugin/installer/mac/build-installer.mjs`). The Windows installer is
`plugin/installer/win/Masterista.iss`.

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Report it privately through [Report a vulnerability](https://github.com/Jeff909Dev/masterista/security/advisories/new),
not in a public issue. Include the version, your OS and host, and the steps that show the problem. Logs can
contain your name, home folder and device names: edit those out first.
