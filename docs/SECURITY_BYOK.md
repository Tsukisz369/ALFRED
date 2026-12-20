# BYOK local vault — security notes

The browser vault in `public/key-vault.js` stores provider credentials as AES-GCM ciphertext in IndexedDB. A user-created passphrase is processed with PBKDF2-SHA-256 (310,000 iterations) to derive a 256-bit AES key. The passphrase and derived key are not persisted; the derived key remains in memory until `lock()` or page termination.

## Threat model and limits

- This is encryption at rest, not end-to-end secrecy from the application currently running in the browser.
- An XSS vulnerability, malicious extension, compromised browser/OS, or a user entering the passphrase into a compromised deployment can expose keys while the vault is unlocked.
- Do not send provider keys in URL parameters, analytics, telemetry, crash reports, or application logs.
- A proxy receiving a BYOK header can still observe the key in process memory. “Stateless” means it does not persist the credential; it does not mean the proxy cannot see it.
- HTTPS is mandatory. Redact authorization and BYOK headers at every proxy/logging layer.
- If IndexedDB or Web Crypto is unavailable, the vault fails closed. It does not fall back to plaintext localStorage.

## API

```js
import { createKeyVault } from "/key-vault.js";
const vault = createKeyVault();
await vault.initialize("a long unique passphrase"); // first use only
// On later visits: await vault.unlock(passphrase)
await vault.saveKey("gemini", "...");
const key = await vault.getKey("gemini");
await vault.removeKey("gemini");
vault.lock();
```

Supported provider identifiers: `gemini`, `groq`, `openrouter`, `cohere`, `minimax`.

## Integration status

The vault module is an isolated client-side component. It does not by itself integrate BYOK into chat requests or provider adapters. That integration must be completed provider-by-provider, with explicit header redaction and tests proving that request credentials never enter D1, KV, analytics, or logs. Do not describe the overall application as zero-knowledge until that work and an independent security review are complete.
