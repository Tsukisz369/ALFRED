# ALFRED beta demonstration plan

This is a recording script, not a claim that a video has already been recorded. Capture the actual deployed interface and actual responses; do not synthesize results or hide failures.

## Target length

3–4 minutes, 1920×1080, 30 fps, Portuguese narration with English subtitles optional.

## Recording checklist

- Use a dedicated test account with no personal conversations or private records.
- Hide browser bookmarks, email, notifications, tokens, API keys and account identifiers.
- Do not show the BYOK secret field after pasting a key.
- Use a provider key with a low spending limit and revoke it after the recording.
- Keep the ALFRED build/commit visible in the final slate.
- Record the actual screen, including realistic loading and error states.

## Shot list

1. **Opening (0:00–0:20):** ALFRED home screen, project name and one-sentence description: a model-agnostic assistant with explicit governance and provider choice.
2. **Provider choice (0:20–0:55):** Open settings, show provider selection and the BYOK page. Demonstrate only masked configuration status; never reveal a real credential.
3. **Council audit (0:55–1:35):** Ask a factual question, run a primary answer, then invoke independent verification. Show the verifier identity and any flagged uncertainty. If verification is unavailable, show the fallback honestly.
4. **Governance (1:35–2:10):** Demonstrate a read-only research operation and a write action that pauses for explicit confirmation. Do not approve an external action during the demo.
5. **Offline fallback (2:10–2:40):** Disable network access or use a known deterministic test query and show Alfred Core's actual local response. Explain that this is deterministic retrieval, not an offline generative LLM.
6. **Desktop (2:40–3:20):** Install the MSI on a clean Windows 11 machine, open ALFRED, test tray open/reload/exit and the shortcut. Capture any SmartScreen unsigned-publisher warning rather than concealing it.
7. **Closing (3:20–3:40):** Show repository, license, test workflow and limitations: beta, unsigned installer, remote-first interface, no signed native updater.

## Required artifacts before publication

- Original MP4 recording and a compressed web version.
- Captions/transcript.
- Screenshots from the real app.
- Commit SHA and installer SHA-256.
- A note naming the Windows version and whether the recording used a clean profile.
- Permission from any person whose voice, account or data appears.
