# Public release readiness checklist

Do not change repository visibility or publish a stable release until every item below is complete.

## Evidence already recorded (2026-12-20)

- [x] GitHub Actions test suite: 385/385 passed on the current feature branch.
- [x] npm dependency audit: passed.
- [x] Gitleaks full-depth history scan: passed on the checked-out repository refs.
- [x] Deterministic smoke benchmark and machine-readable report published.
- [x] NSIS and MSI installers compiled successfully in an earlier Windows runner build.
- [ ] Current `0.1.0-beta.1` build, MSI install/uninstall smoke test and SHA-256 artifact publication are still being validated.
- [ ] No interactive Windows 11 session has yet verified tray behavior, shortcut conflicts, WebView2 startup or update/reload behavior.
- [ ] No Windows Authenticode certificate or Tauri updater signing key has been provisioned.
- [ ] The project has not been reviewed by an independent security auditor.

## Repository and credential history

- [x] Run a full-depth Gitleaks scan with all fetched refs; manually verify that the checkout includes the branches and tags intended for publication.
- [ ] Review every finding manually; rotate/revoke any credential that was ever committed, even if it was later deleted.
- [ ] If a secret was committed, plan history cleanup with a fresh clone and coordinate collaborators; deleting a file in a later commit does not erase the earlier secret.
- [ ] Verify that `.env`, `.dev.vars`, Cloudflare exports, database dumps, OAuth secrets, provider keys, cookies and test user data are excluded.
- [ ] Verify GitHub Actions logs and artifacts contain no secrets.
- [ ] Review third-party assets, fonts, icons, datasets and dependency licenses.

## Application security

- [ ] Review BYOK key flow end to end, including Cloudflare logs, analytics, tracing and upstream request URLs.
- [ ] Verify that D1, KV and logs never receive provider key values.
- [ ] Perform XSS and content-security-policy review before advertising the local vault as secure.
- [ ] Review account authorization, CSRF, D1 ownership checks, rate limits and task approvals.
- [x] Run npm audit; [ ] add a broader independent static security review and Rust dependency audit.

## Desktop distribution

- [x] Compile NSIS/MSI on a Windows runner; [ ] complete the current beta build and MSI installation smoke test.
- [ ] Test install, upgrade, tray actions, window close/hide, shortcut behavior, WebView2 installation and idle auto-refresh on Windows 11.
- [ ] Generate and escrow Tauri updater signing keys securely before enabling native binary updates.
- [ ] Never commit the updater private key. Verify the public key embedded in the app matches the private key used by CI.
- [ ] Publish a signed installer and test the upgrade path before creating a stable tag.

## Research and adoption

- [ ] Publish the exact benchmark dataset, code, runtime and raw JSON/Markdown outputs.
- [ ] Keep model factuality, semantic quality and general intelligence claims out of the smoke benchmark unless independently measured with a validated protocol.
- [ ] Add citations and prior-work positioning before making academic novelty claims.
- [x] Publish contribution, Code of Conduct, support and vulnerability-reporting policies.
- [ ] Confirm the repository contains no private personal data or production customer data.

The repository is currently private. Public visibility is a separate release decision and must wait for this audit.
