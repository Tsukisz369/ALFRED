# Security Policy

## Supported release channel

ALFRED is currently an engineering project and the first Windows package is a beta. There is no stable release channel yet. Security fixes are applied to the default branch; users of forks are responsible for reviewing and applying updates.

## Reporting a vulnerability

Please do not publish exploitable details, credentials, personal data, or proof-of-concept payloads in public issues.

If GitHub private vulnerability reporting is enabled for this repository, use the repository's **Security → Advisories → Report a vulnerability** flow. If that option is unavailable, contact the maintainer through the private contact method listed on the maintainer's GitHub profile and request a confidential security channel before sending technical details.

Include:
- affected commit or release;
- impact and realistic attack prerequisites;
- minimal reproduction steps;
- suggested mitigation, if known.

Do not include real API keys, access tokens, session cookies, user conversation data, production database exports, or other personal information.

## Scope and priorities

The most security-sensitive areas are:
- authentication, session cookies, account isolation and D1 ownership checks;
- BYOK credential handling and request logging;
- cross-origin protections, rate limits and external tool execution;
- human approval for actions with external effects;
- Tauri remote-origin capabilities and the update/signing pipeline.

A successful automated scan or test suite is not a security certification. Reporters should expect a coordinated response, not an immediate public disclosure. No response-time SLA is promised while the project is maintained independently.
