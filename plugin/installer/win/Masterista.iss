; The Windows installer: the VST3 bundle into the system VST3 folder and the Standalone into Program
; Files, each with the WebView2Loader.dll the interface loads. Built by .github/workflows/build.yml:
;   ISCC /DAppVersion=1.0.0 /DSourceDir=<artefacts> /DOutputDir=<dist> Masterista.iss
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\build\Masterista_artefacts\Release"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\..\dist"
#endif

[Setup]
AppId={{6B7F5A43-2C1E-4E7B-9C3A-6D2B8F0E1A57}
AppName=Masterista
AppVersion={#AppVersion}
AppPublisher=Stepista
DefaultDirName={autopf}\Masterista
DefaultGroupName=Masterista
DisableProgramGroupPage=yes
OutputDir={#OutputDir}
OutputBaseFilename=Masterista-{#AppVersion}-Windows
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
WizardStyle=modern
SetupIconFile=compiler:SetupClassicIcon.ico
UninstallDisplayName=Masterista

[Types]
Name: "full"; Description: "VST3 plug-in and Standalone app"
Name: "custom"; Description: "Choose"; Flags: iscustom

[Components]
Name: "vst3"; Description: "VST3 plug-in (Ableton Live, FL Studio, Cubase, Studio One, Reaper, Bitwig...)"; Types: full custom; Flags: fixed
Name: "app"; Description: "Standalone app (plays its own demo loop)"; Types: full

[InstallDelete]
; A bundle left by an older version must not mix with the new one.
Type: filesandordirs; Name: "{commoncf64}\VST3\Masterista.vst3"

[Files]
Source: "{#SourceDir}\VST3\Masterista.vst3\*"; DestDir: "{commoncf64}\VST3\Masterista.vst3"; Components: vst3; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#SourceDir}\Standalone\Masterista.exe"; DestDir: "{app}"; Components: app; Flags: ignoreversion
Source: "{#SourceDir}\Standalone\WebView2Loader.dll"; DestDir: "{app}"; Components: app; Flags: ignoreversion
Source: "{#SourceDir}\Standalone\Licenses\*"; DestDir: "{app}\Licenses"; Components: app; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Masterista"; Filename: "{app}\Masterista.exe"; Components: app

[Messages]
FinishedLabel=Masterista is installed.%n%nOpen your DAW, rescan plug-ins if it asks, put Masterista last on the master track, play the loudest part of your song and press ANALYZE.%n%nThe interface runs on Microsoft Edge WebView2, already part of Windows 11 and of most Windows 10 PCs. If the window stays blank, install the WebView2 Runtime from microsoft.com.
