# Alfred Agent Coordinator

## Architecture

The coordinator is a guarded task-plan runtime, not an autonomous shell. LLMs may propose plans; `functions/_agent-orchestrator.js` validates identifiers, dependency graphs, tool allowlists, argument size and approval classes before execution.

### Safety boundary
- Read-only tools can be scheduled after authentication.
- External-write tools are explicitly classified and must be approved for the exact operation.
- Arbitrary shell, PowerShell, eval, dynamic code and unknown tools are not exposed.
- An ambiguous external side effect is reconciled, never blindly retried.
- Model-generated text is not proof of completion; tool output and verifiable evidence are required.

### Runtime lifecycle
1. Normalize and validate a plan (1–12 steps).
2. Resolve dependency graph and expose only ready steps.
3. Persist step transitions/checkpoints in the task store.
4. Execute one bounded step per request.
5. Verify the tool result and record provenance.
6. Pause for approval or reconciliation when needed.
7. Resume from the last persisted checkpoint.

### Current boundary
This repository currently runs on Cloudflare Pages Functions + D1. This coordinator is the deterministic core and policy contract. Durable multi-hour execution, wake-ups and human approval waits require a Cloudflare Workflows binding or a Durable Object; those resources must be provisioned and bound before claiming crash-proof, long-running execution. The current implementation does not pretend a normal HTTP request is a durable workflow.

## Next infrastructure step
Use Cloudflare Workflows for tasks that exceed a request lifetime; keep Pages chat for interactive turns. A Workflow step should call deterministic tools, checkpoint outputs with `step.do`, wait for approval events, and reconcile external side effects before retries. See Cloudflare's official guidance: https://developers.cloudflare.com/agents/concepts/workflows/ and https://developers.cloudflare.com/workflows/.

## HTTP API (authenticated session)

The existing `/api/tasks` route is extended without replacing recurring reminders:
- `GET /api/tasks?agent=1`: list the current user's agent tasks.
- `GET /api/tasks?agent=1&agent_id=<id>`: inspect one task.
- `POST /api/tasks` with `action: "agent_create"`, `goal` and `steps`: validate and persist a plan.
- `POST` with `action: "agent_run"` and `taskId`: execute one ready step and checkpoint it.
- `POST` with `action: "agent_approve"`, `taskId`, `stepId`, `confirmed: true`: approve the exact pending external-write step.
- `POST` with `action: "agent_cancel"` and `taskId`: cancel a task.

Every operation is scoped to the authenticated user. The API returns progress and step evidence. A caller must request `agent_run` again to advance another step; this is deliberately bounded per HTTP request and is not a background worker.
