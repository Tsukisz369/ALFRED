# Windows desktop client (Tauri v2)

**User-facing beta channel:** `0.1.0-beta.1`. The Tauri/MSI package metadata uses numeric version `0.1.0` because WiX requires numeric-only prerelease identifiers. The first CI-produced installers are unsigned; Windows SmartScreen may show an unknown publisher warning. Do not distribute them as trusted stable releases. CI publishes SHA-256 checksums and reports Authenticode status. A production release requires a verified code-signing certificate and a tested installation/upgrade on Windows 11.

ALFRED Desktop is a Web-first Windows shell. It loads the production application from `https://alfred.kimpierre.com.br`; therefore, changes deployed to Cloudflare Pages are detected through the uncached `/api/version` endpoint and the WebView reloads automatically when the window is in the background and idle. The tray menu also includes a manual reload command. This does not require downloading a new installer for ordinary web UI or backend changes.

## Current scaffold

- Tauri v2 application under `src-tauri/`.
- Windows installer targets: NSIS and MSI.
- WebView2 runtime installation uses the download-bootstrapper mode.
- System tray menu: Abrir Alfred, Recarregar interface, Sair.
- Global shortcut registration: Alt+Space.
- Windows 11 Mica with Acrylic fallback.

## Build

Prerequisites: Windows 10/11, Rust stable with the MSVC toolchain, Microsoft C++ Build Tools, Node.js 22+, and WebView2 runtime.

```powershell
npm install
npm run tauri:icon
npm run tauri build
```

The release workflow `.github/workflows/release-windows.yml` builds installers from tags matching `v*` and creates a draft GitHub Release. Do not create a public stable tag until the Windows build has been executed and manually tested on a clean Windows machine.

## Update model — important distinction

1. Web interface and server logic: served remotely from Cloudflare Pages. Reloading the app fetches the deployed version.
2. Native desktop shell: Rust/Tauri code, plugins, tray integration and shortcut behavior are part of the installed binary and require a new installer to change.
3. Signed background binary updater: not enabled in this initial scaffold.

Tauri's updater requires a generated public key embedded in the app and a protected private signing key in CI. The private key must never be committed. Generate and escrow the keypair securely before enabling `tauri-plugin-updater`, configuring `createUpdaterArtifacts`, adding the public key to `tauri.conf.json`, and adding the private key/password as GitHub Actions secrets. If the private key is lost, existing installations cannot verify future updates signed by a replacement key.

Official reference: https://v2.tauri.app/plugin/updater/

## Security boundary

The desktop app loads a remote production origin. Keep the remote capability restricted to that exact origin, avoid granting shell/filesystem permissions without a concrete feature, and keep Tauri IPC disabled for arbitrary external origins. A remote web deployment can change what the WebView renders; protect the deployment pipeline and domain account accordingly.

The NSIS and MSI installers have compiled successfully on a Windows GitHub Actions runner. CI now performs an MSI install/uninstall smoke test and reports Authenticode status and SHA-256 checksums. This does not replace interactive validation on a clean Windows 11 device. The shortcut may conflict with Windows' built-in Alt+Space system-menu shortcut; verify it on the target OS before describing it as reliable.
