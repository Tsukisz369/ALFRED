# Atlas AI — Local-First Multi-Provider AI Workspace

**An independent Brazilian software project.** Atlas AI is evolving from ALFRED into a local-first desktop workspace: users connect their own provider accounts, model discovery runs directly from their device, and credentials remain in an encrypted local vault.

> **Project status:** active engineering project; not a stable v1.0 release. Features described below must be distinguished from capabilities that have completed integration tests or production validation. The repository is being prepared for public open-source release; do not treat the current private repository as publicly accessible.

[Português brasileiro](#português-brasileiro) · [Architecture](#architecture) · [Quick start](#quick-start) · [Security](#security-and-threat-model) · [Benchmarks](#reproducible-benchmarks) · [Windows desktop](docs/DESKTOP_WINDOWS.md)

## What Atlas AI is

Atlas AI is a local-first desktop client with a dynamic provider catalog and encrypted BYOK vault. The older ALFRED web application and its Cloudflare backend remain in this repository during a gradual migration; they are not required by the new desktop connection shell. It is not a foundation model and does not claim consciousness, AGI, or literal technological sovereignty. “Sovereignty” is used in the engineering sense: portability across providers, transparent execution policy, user-controlled credentials, and a local deterministic fallback when generative services are unavailable.

### Core capabilities

- **Model-agnostic routing:** integrations for Cloudflare Workers AI, Gemini, Groq, OpenRouter, Cohere, MiniMax and optional compatible gateways, subject to configuration and provider availability.
- **Independent governance:** `functions/_governance.js` defines common policy guidance, claim classification, tool-risk assessment, confirmation requirements and safe fallback expectations.
- **Local deterministic fallback:** `public/alfred-core.js` provides an embedded editorial knowledge base and deterministic retrieval/rule responses. It is not a local generative LLM.
- **Task coordination:** `functions/_agent-orchestrator.js` validates bounded plans, dependency graphs, tool allowlists, approval states and checkpoints persisted through the task API.
- **Cross-model Council:** the existing chat flow can collect independent provider analyses and run a critical review before synthesis. Agreement between models is not proof of factual correctness.
- **BYOK local vault (new):** browser-side AES-GCM encryption in IndexedDB and ephemeral HTTPS header forwarding for Gemini, Groq, OpenRouter, Cohere and MiniMax.
- **Atlas AI local-first desktop:** the Tauri shell bundles its initial interface and connects directly to configured providers. The legacy ALFRED web deployment remains a separate compatibility path.

## Atlas AI local-first architecture\n\nThe Windows desktop shell opens the bundled `public/atlas-connect.html` interface. Provider discovery is implemented in `public/providers/`; credentials are encrypted locally in IndexedDB through `public/key-vault.js`. The direct discovery path does not route through Cloudflare Pages Functions, Workers or D1. See [the Atlas AI migration and security notes](docs/ATLAS_AI_LOCAL_FIRST.md).\n\nThe current PR is a migration foundation: the legacy chat, task orchestration and governance flows have not all been ported to the local desktop runtime yet.\n\n## Legacy ALFRED web architecture

```mermaid
flowchart TD
    U[User] --> UI[ALFRED Web UI / Tauri WebView]
    UI --> KV[Local BYOK Vault<br/>AES-GCM + IndexedDB]
    KV -->|ephemeral HTTPS header| API[Cloudflare Pages Functions]
    API --> GOV[functions/_governance.js]
    GOV --> ROUTER[Provider Router]
    GOV --> TASK[Task Coordinator]
    ROUTER --> CF[Cloudflare Workers AI]
    ROUTER --> EXT[Gemini / Groq / OpenRouter / Cohere / MiniMax]
    ROUTER --> CORE[Alfred Core Offline]
    TASK --> D1[(Cloudflare D1 checkpoints)]
    ROUTER --> COUNCIL[Cross-model Council]
    COUNCIL --> EXT
    UI --> DESKTOP[Tauri v2 Windows shell]
```

### Repository map

| Path | Responsibility |
|---|---|
| `functions/_governance.js` | Provider-independent governance guidance and tool-risk policy |
| `functions/_byok.js` | Stateless provider credential resolution for the current request |
| `functions/api/chat.js` | Authenticated chat endpoint and provider dispatch |
| `functions/_agent-orchestrator.js` | Task plan validation, dependencies and execution states |
| `functions/api/tasks.js` | Persistent task API and D1 checkpoints |
| `public/key-vault.js` | Encrypted client-side API key vault |
| `public/byok.html` | BYOK setup wizard |
| `public/alfred-core.js` | Offline deterministic knowledge and retrieval |
| `benchmarks/` | Project-authored deterministic smoke evaluation |
| `src-tauri/` | Web-first Tauri v2 desktop shell |

## Quick start

### 1. Use the hosted application

Open https://alfred.kimpierre.com.br and sign in. The hosted instance is maintained by the project owner and may use server-configured providers and quotas. For personal credentials, use the local BYOK vault described below.

### 2. Connect your own API keys (BYOK)

1. Open **More resources → Cofre de APIs (BYOK)**, or visit `/byok.html`.
2. On first use, create a long, unique local vault passphrase. On later visits, unlock the vault with that passphrase.
3. Obtain a key only from the provider's official console:
   - [Google AI Studio](https://aistudio.google.com/app/apikey)
   - [Groq Console](https://console.groq.com/keys)
   - [OpenRouter](https://openrouter.ai/settings/keys)
   - [Cohere Dashboard](https://dashboard.cohere.com/api-keys)
   - [MiniMax Platform](https://platform.minimaxi.com/user-center/basic-information/interface-key)
4. Save the key in the corresponding provider card. It is encrypted locally before being stored in IndexedDB.
5. Use the provider in chat. When a configured local key is needed, ALFRED asks for the vault passphrase and sends the key in the `X-Alfred-Provider-Key` header over HTTPS for that request.
6. Use **Testar e ativar** in the vault page to make a real provider call. This can consume provider quota.

The BYOK header takes precedence over the server environment secret for the selected supported provider. The application code does not intentionally store the header in D1/KV or write it to application logs. This is not zero-knowledge against the server: the Worker must see the credential in memory to forward the request. Read [the BYOK threat model](docs/SECURITY_BYOK.md).

### 3. Self-host on Cloudflare Pages + D1 — follow the detailed [self-host guide](docs/SELF_HOST_CLOUDFLARE.md)

The deployment configuration is project-specific and must be reviewed before production use.

1. Fork or clone the repository after it is publicly released.
2. Create a Cloudflare Pages project connected to your GitHub repository.
3. Set the build output directory to `public`; keep `functions/` and `migrations/` at the repository root.
4. Create a D1 database and apply the SQL migrations in order.
5. Bind the database as `DB` and Workers AI as `AI` where available.
6. Configure authentication, Turnstile, session and provider secrets in Cloudflare Pages settings. Consult `wrangler.toml`, `migrations/` and the deployment documentation before exposing an instance.
7. Deploy and test login, chat, provider calls, rate limits and data isolation with a dedicated test account.

Do not reuse the project owner's production database, credentials, domain secrets or provider keys. A fork must use its own Cloudflare resources and credentials.

### 4. Run tests

Requirements: Node.js 22 or later.

```bash
npm install
npm test
npm run benchmark
```

The test suite includes existing application tests and the new BYOK vault/proxy tests. Some integration behavior requires Cloudflare bindings or provider credentials and must be tested in an appropriately configured environment.

## Windows desktop

ALFRED Desktop uses Tauri v2 and loads the hosted web interface in WebView2. Ordinary web UI and backend deployments are served remotely; the app can retrieve them after reloading. Native shell changes require a new installer.

The existing shell includes a tray menu and an Alt+Space global shortcut registration. The new Atlas AI shell starts from bundled assets. Native binary auto-updates still require a provisioned Tauri updater signing key and are not yet enabled. Windows NSIS/MSI installers compile successfully in GitHub Actions. CI now performs an MSI install/uninstall smoke test. This does not replace interactive validation on a clean Windows 11 device. The first beta installers are unsigned, and the native signed updater is not enabled until signing credentials are provisioned. See [Windows desktop setup and update model](docs/DESKTOP_WINDOWS.md) and [0.1.0-beta.1 release notes](docs/RELEASE_NOTES_0.1.0-beta.1.md).

## Reproducible benchmarks

Run:

```bash
npm run benchmark
```

The script writes machine-readable and Markdown reports to `benchmarks/results/`. It measures:
- Alfred Core local response latency (p50/p95);
- deterministic retrieval/rule-case hit rate against the project-authored dataset;
- conformance of governance helper outputs against expected policy cases.

Latest successful run (2026-12-20, merge commit `7b3d0988408e326cb462b97fb6714be969b730d7`, Node.js v22.24.0, Linux x64):

| Metric | Observed result |
|---|---:|
| Alfred Core latency p50 (125 individual calls) | 0.2611 ms |
| Alfred Core latency p95 (125 individual calls) | 1.8023 ms |
| Deterministic Core cases | 5/5 (100.00%) |
| Governance helper conformance cases | 6/6 (100.00%) |

The full per-case results are committed in [`benchmarks/results/latest.md`](benchmarks/results/latest.md) and [`benchmarks/results/latest.json`](benchmarks/results/latest.json). These smoke evaluations do not measure factual hallucination rate, model intelligence, semantic quality, adversarial robustness, or production latency. Do not compare results from different machines as if they were controlled experiments.

## Security and threat model

See [SECURITY.md](SECURITY.md) for the vulnerability disclosure policy, [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community standards, and [SUPPORT.md](SUPPORT.md) for support channels.

- Local vault encryption protects stored credentials at rest. PBKDF2 derives an AES-256-GCM key from a user passphrase; the passphrase is not persisted.
- An unlocked browser session, XSS, malicious extensions, compromised OS/browser, or a compromised deployment can still expose keys.
- BYOK credentials cross the network to the ALFRED Worker over HTTPS and are forwarded to the selected provider. The proxy is stateless with respect to the key, not blind to it.
- Provider keys, authentication cookies, private prompts and user content must not enter logs, analytics, D1 or public fixtures.
- D1 stores application data and task checkpoints. The project is not end-to-end encrypted.
- Governance is policy guidance and deterministic tool-risk checks, not a formal proof that every model response is safe or true.
- Model consensus does not replace primary sources or independent factual verification.

Report security issues privately to the repository owner; do not publish live credentials or exploit details in public issues. Before changing repository visibility, complete the [public release readiness checklist](docs/PUBLIC_RELEASE_CHECKLIST.md).

## Limitations known

- Alfred Core is a deterministic retrieval/rule system, not a fully offline generative language model.
- The task coordinator validates and persists bounded task plans; it is not yet a fully distributed multi-agent runtime with independent specialist agents running in parallel for hours or days.
- Council review is model-assisted and can fail, agree incorrectly, or inherit provider biases.
- Tauri's native updater is pending signing-key provisioning and Windows validation.
- The project has not yet published a peer-reviewed academic paper or an independently audited security assessment.
- Provider APIs, free tiers, model names, limits and pricing change; users must check provider terms and dashboards.

## Academic and research framing

The project can be studied as an applied software architecture for model-agnostic governance, local credential control, deterministic fallback and tool-mediated task execution. Reproducible research should publish:
- a fixed dataset and versioned evaluation protocol;
- hardware, runtime, dependency and provider metadata;
- raw outputs and failure cases, not only aggregate scores;
- operational definitions for governance compliance and task success;
- limitations, threat model and a reproducible deployment procedure.

The repository alone does not establish novelty or academic validity. Any research claim should be situated against relevant literature and independently reviewed.

## License

This project includes an MIT license in [LICENSE](LICENSE). Review third-party dependencies, icons, fonts, datasets and embedded editorial material separately; the project license does not override third-party terms.

## Português brasileiro

O Atlas AI é um projeto independente brasileiro em migração para um espaço de IA local-first e agnóstico de provedores. O aplicativo desktop empacota sua interface, descobre modelos diretamente nos provedores e mantém as chaves em cofre criptografado local.

O objetivo técnico é reduzir a dependência cega de um único fornecedor: a política de uso e as permissões ficam na aplicação, enquanto modelos externos são componentes substituíveis. O Alfred Core oferece recuperação determinística offline, mas não é um LLM local. O Conselho compara saídas de modelos, mas consenso não prova verdade.

Para conectar suas chaves, abra **Mais recursos → Cofre de APIs (BYOK)**, crie sua senha local, desbloqueie o cofre e salve as credenciais nos cards dos provedores. As chaves ficam criptografadas no IndexedDB e são encaminhadas ao backend apenas durante as chamadas HTTPS. Isso protege o armazenamento local, mas não constitui arquitetura zero-knowledge contra o servidor.

O aplicativo Windows usa Tauri v2 e inicia pela interface local empacotada. O atualizador nativo assinado ainda depende da geração e proteção de chaves de assinatura.

O projeto está em desenvolvimento ativo. Resultados de benchmarks, builds Windows, auditorias de segurança e alegações acadêmicas só serão publicados depois de efetivamente executados e documentados.
