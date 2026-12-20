# ALFRED reproducible smoke benchmark

Generated: 2026-12-20T18:39:55.551Z

| Metric | Result |
|---|---:|
| Alfred Core latency p50 (25 calls/case) | 0.1409 ms |
| Alfred Core latency p95 (25 calls/case) | 0.6099 ms |
| Alfred Core deterministic cases | 5/5 (100.00%) |
| Governance helper conformance | 6/6 (100.00%) |

Environment: v22.24.0 · linux · x64
Commit: 9379e88f390030ccc93622e320ac19cfde6b6dc9

## Core case outcomes

| Case | Pass | Expected match | Actual match | Expected category | Actual category |
|---|---:|---:|---:|---|---|
| core-greeting | yes | true | true | — | — |
| core-history-method | yes | true | true | História e historiografia | História e historiografia |
| core-language-models | yes | true | true | Inteligência artificial | Inteligência artificial |
| core-critical-thinking | yes | true | true | Raciocínio | Raciocínio |
| core-no-match | yes | false | false | — | — |

## Governance case outcomes

| Case | Pass |
|---|---:|
| read-only-tool | yes |
| unknown-tool-denied | yes |
| write-requires-approval | yes |
| write-confirmed | yes |
| current-claim | yes |
| stable-claim | yes |

## Interpretation limits

- Local deterministic smoke evaluation only.
- Does not measure external model latency, factual hallucination rate, semantic quality, adversarial robustness, or production traffic.
- Latency is measured in the current Node.js environment and is not comparable across machines without matching hardware and runtime.

This report intentionally does not label deterministic rule checks as model accuracy or factuality.
