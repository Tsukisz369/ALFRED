# Public release readiness checklist

Do not change repository visibility or publish a stable release until every item below is complete.

## Repository and credential history

- [ ] Run a full-history secret scan against all branches and tags, not only the current working tree.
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
- [ ] Run dependency and static security scans.

## Desktop distribution

- [ ] Pass the Windows installer build on a clean Windows runner.
- [ ] Test install, upgrade, tray actions, window close/hide, shortcut behavior, WebView2 installation and idle auto-refresh on Windows 11.
- [ ] Generate and escrow Tauri updater signing keys securely before enabling native binary updates.
- [ ] Never commit the updater private key. Verify the public key embedded in the app matches the private key used by CI.
- [ ] Publish a signed installer and test the upgrade path before creating a stable tag.

## Research and adoption

- [ ] Publish the exact benchmark dataset, code, runtime and raw JSON/Markdown outputs.
- [ ] Keep model factuality, semantic quality and general intelligence claims out of the smoke benchmark unless independently measured with a validated protocol.
- [ ] Add citations and prior-work positioning before making academic novelty claims.
- [ ] Publish contribution, governance, support and vulnerability-reporting policies.
- [ ] Confirm the repository contains no private personal data or production customer data.

The repository is currently private. Public visibility is a separate release decision and must wait for this audit.
