## Install

**macOS** (11 or later, Apple silicon and Intel): download the `.pkg`.

1. Open the installer. It isn't notarized, so macOS blocks it the first time. Go to **System Settings → Privacy & Security**, scroll down, click **Open Anyway** next to the message about {name}, and confirm with your password. On macOS 14 and earlier you can right-click the file and choose **Open** instead.
2. Choose what to install (everything by default): the VST3, the Audio Unit and the Standalone app. It asks for your password.
3. Open your DAW and put {name} last on the master track. If it isn't listed, rescan plug-ins (in Ableton Live: **Settings → Plug-ins**). It appears under **Stepista**.

**Windows** (10 or 11, 64-bit): download the `.exe`.

1. Run the installer. It isn't signed, so SmartScreen may warn you the first time: click **More info**, then **Run anyway**.
2. It installs the VST3 into `C:\Program Files\Common Files\VST3` and the Standalone app into Program Files. Rescan plug-ins in your DAW.
3. The interface runs on the Microsoft Edge WebView2 Runtime, which Windows 11 and most Windows 10 PCs already have.

The `-Windows-VST3.zip` holds the same VST3 for a manual install. The Standalone app works without a DAW: it plays its own demo loop, so you can try ANALYZE straight away.

Each release ships with SHA-256 checksums and a GitHub build attestation (`gh attestation verify <file> -R Jeff909Dev/masterista`), and the source of every version is in the same repository under the GNU AGPL v3.
