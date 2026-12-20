# ALFRED Desktop 0.1.0-beta.1

This is the first beta packaging target for the Windows desktop shell. It is not a stable release.

## Included

- Tauri v2 Windows shell with system tray controls.
- Alt+Space shortcut registration (may conflict with the Windows system menu).
- Mica/Acrylic window effects where supported.
- Remote-first WebView loading the ALFRED production web application.
- Automatic web-interface refresh after a new Pages deployment when the window is idle and in the background.
- NSIS and MSI installer targets.

## Important limitations

- Installers are unsigned. Windows may display an unknown-publisher or SmartScreen warning.
- The desktop shell loads the hosted website; it is not an offline-native application.
- Changes to the Rust/Tauri shell require a new installer.
- Signed background updates are not configured.
- Interactive validation on a clean Windows 11 device remains required for tray behavior, shortcut conflicts, WebView2 installation, close-to-tray behavior and upgrade paths.
- The beta is not recommended for sensitive production workflows.

## Verification

The release candidate should be accompanied by:
- CI run URL and source commit SHA.
- MSI and NSIS artifacts.
- SHA-256 checksums.
- Authenticode status (expected to be unsigned until a trusted publisher certificate is provisioned).
- MSI install/uninstall smoke-test result.
