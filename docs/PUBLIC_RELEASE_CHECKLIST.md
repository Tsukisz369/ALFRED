# Public release readiness checklist

Do not change repository visibility or publish a stable release until every item below is complete.

## Evidence and quality

- [x] GitHub Actions test suite and deterministic smoke benchmark have previously been executed; verify fresh results for the exact release commit.
- [ ] Run the full test suite and inspect every failure.
- [ ] Run dependency audit and review high/critical findings.
- [ ] Run a full-depth Gitleaks scan over every ref intended for publication.
- [ ] Review third-party assets, fonts, icons, datasets and dependency licenses.
- [ ] Complete an independent security review.

## Repository and credential history

- [ ] Review every secret-scanning finding manually; rotate/revoke any credential ever committed, even if later deleted.
- [ ] Verify that `.env`, `.dev.vars`, Cloudflare exports, database dumps, OAuth secrets, provider keys, cookies and test user data are excluded.
- [ ] Verify GitHub Actions logs and artifacts contain no secrets.
- [ ] Do not assume deleting a file in a later commit removes it from Git history.

## Application security

- [ ] Review BYOK key flow end to end, including Cloudflare logs, analytics, tracing and upstream request URLs.
- [ ] Verify that D1, KV and logs never receive provider key values.
- [ ] Perform XSS and content-security-policy review before advertising the local vault as secure.
- [ ] Review account authorization, CSRF, D1 ownership checks, rate limits and task approvals.
- [ ] Review dependencies and run static security checks.

## Research and adoption

- [ ] Publish the exact benchmark dataset, code, runtime and raw JSON/Markdown outputs.
- [ ] Keep model factuality, semantic quality and general intelligence claims out of smoke benchmarks unless independently measured with a validated protocol.
- [ ] Add citations and prior-work positioning before making academic novelty claims.
- [x] Publish contribution, Code of Conduct, support and vulnerability-reporting policies.
- [ ] Confirm the repository contains no private personal data or production customer data.

Public visibility is a separate release decision and must wait for this audit.
