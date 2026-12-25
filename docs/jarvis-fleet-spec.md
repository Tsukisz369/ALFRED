# ALFRED J.A.R.V.I.S. Fleet & Cognitive Contracts

This extension builds on the Fleet Control Plane already merged in PR #160. All generated device bridges are simulation-only and return `otaReady: false`; no hardware transport, OTA signing authority, Home Assistant, ROS 2, MQTT broker, telephony, satellite, or OAuth provider is provisioned by this repository.

## Fleet discovery

- `POST /api/fleet/discover` accepts `openapi`, `mqtt_discovery`, `ros2_manifest`, and `manifest_url`.
- Document-based discovery synthesizes a HAL candidate and registers it as `pending_approval`, always with `mode: simulate`.
- `manifest_url` validates HTTPS and rejects obvious local/private host forms, but outbound retrieval deliberately returns `not_configured`: hostname validation alone cannot prevent DNS rebinding. Configure a DNS-pinned egress proxy before enabling remote fetch.
- `POST /api/fleet/assets/approve` requires `confirmation === assetId`; approval promotes the candidate to an active simulation and issues a fresh one-time session token; it never enables physical/live actuation.

## Bridge synthesis

`POST /api/fleet/bridge/synthesize` supports ESP32 Arduino, MicroPython, Linux Python, ROS 2 Python and Home Assistant YAML; HTTPS, WebSocket, MQTT and webhook transport contracts. The result contains SHA-256 checksum, a one-time session-token placeholder, HMAC-SHA256/nonce safeguards where the target can enforce them, local limit checks, watchdog and offline safe-state contract. Home Assistant YAML delegates signing to a separately reviewed gateway. OTA is intentionally disabled.

## Cognitive API

- `GET /api/jarvis/capabilities`: module registry and real capability statuses.
- `GET /api/jarvis/briefing?locale=pt-BR|en|es`: localized briefing with explicit unavailable weather/marine/calendar fields.
- `POST /api/jarvis/diagnostics`: evidence-based technical log triage.
- `POST /api/jarvis/self-check`: configured provider/API health snapshot supplied by the caller.
- `GET|POST /api/jarvis/memory`: existing episodic-memory primitives with per-user D1 isolation.

The 15-module registry distinguishes implemented deterministic helpers from contracts requiring connected providers, multimodal input, explicit user choice, or external search. It does not claim to perform background OSINT, live media control, wearable access, arbitrary 3D reconstruction, or automatic agent orchestration without those integrations.

## D1

Apply migration `0013_jarvis_fleet_extensions.sql` before enabling discovery, briefing persistence, or diagnostics persistence. No production migration is applied by this pull request. Cron handler is provided under `workers/proactive/jarvis-cron.js`; a Cron Trigger and its D1 binding must be configured separately.

## Security and privacy

No credentials are accepted from `authHint` or persisted by discovery. Existing user authentication and same-origin checks protect APIs. Secrets remain in BYOK/local encrypted vault or Cloudflare secrets; generated firmware contains only an explicit placeholder. Diagnostics and episodic memory are scoped to the authenticated user. External effects require separate providers and confirmation.
