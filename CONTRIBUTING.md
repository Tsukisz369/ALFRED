# Contributing to ALFRED

Thank you for considering a contribution. ALFRED is an independent Brazilian open-source software project focused on model-agnostic governance, user choice, and auditable AI workflows.

## Before opening a pull request

1. Open or comment on an issue describing the problem and proposed change.
2. Keep changes focused and preserve existing public APIs unless a migration is included.
3. Never commit API keys, tokens, personal data, production database exports, or secrets in fixtures.
4. Add regression tests for bug fixes and tests for new behavior.
5. Run `npm test` and report the exact command and result. Do not claim tests passed if they were not run.
6. For security-sensitive changes, explain the threat model, data flow, logging behavior, and failure modes.

## Pull request checklist

- [ ] Scope and motivation are clear.
- [ ] Existing governance in `functions/_governance.js` is preserved.
- [ ] No credentials or personal data are included.
- [ ] Tests cover success, failure, and relevant boundary cases.
- [ ] Documentation describes actual behavior and known limitations.
- [ ] Benchmarks include reproducible inputs and environment metadata; no fabricated metrics.

## Development

Install dependencies with `npm install`, run the local Pages development server with `npm run dev`, and execute tests with `npm test`. Some integration tests require Cloudflare bindings or provider credentials and must be identified as such rather than silently skipped.
