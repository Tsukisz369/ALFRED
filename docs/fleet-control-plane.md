# ALFRED Fleet Control Plane

The fleet API is an authenticated, cloud-side control and telemetry contract. No physical actuator adapter is bundled: commands are validated and audited, then return `status: "simulated"` with `executed: false`. A hardware integration must be separately reviewed and explicitly configured before any live actuation can exist.

## Handshake

An authenticated owner posts a universal manifest to `POST /api/fleet/handshake`. A successful response includes a one-time `sessionToken`, initial `state_etag`, and the offline contract below. Keep the token in device-protected storage; send it as `X-Fleet-Session` for telemetry and command requests. The database stores only its SHA-256 hash.

## Offline safe fallback

```json
{
  "mode": "offline_safe",
  "policy": "maintain_vital_systems",
  "actions": ["maintain_life_support", "preserve_stability", "record_local_events"],
  "disable": ["mobility_actuators", "flight_actuators", "high_energy_outputs", "remote_unlocks"],
  "queueLogs": true,
  "reconnectRequiresFreshHandshake": true
}
```

This is a client contract, not firmware enforcement: each device must implement and test its own local watchdog and safe-state behavior.

## Command signing

HMAC-SHA256 signs the canonical JSON envelope excluding `signature`, using the per-asset session token as key. Commands require a fresh nonce, current ETag, unexpired timestamp, and parameters inside the HAL declaration. `high` and `critical` actions return `needs_confirmation`; confirmation requires an authenticated owner request with `confirmed: true` and `confirmationText` equal to the command ID. Confirmation does not activate hardware: no physical adapter is configured.

## Kill switch

`POST /api/fleet/killswitch` enters global lockdown. Live commands are rejected until an authenticated owner explicitly posts `{"release":true,"confirmation":"RELEASE_GLOBAL_LOCKDOWN"}` to the same endpoint. The audit log is append-only; lockdown does not rewrite historical command records.
