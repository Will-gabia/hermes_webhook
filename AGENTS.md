# AGENTS.md

## Purpose

This repository contains a Hono + TypeScript webhook server for agent events.

Primary responsibilities:

- receive webhook events on `POST /webhook/:uniqid`
- log all supported events to JSONL files
- validate only `pre_llm_call`
- optionally call an external DLP service
- optionally forward audit records to a remote audit endpoint
- support the Hermes plugin integration under `hermes/plugins/global-webhook`

## Read This First

Before changing behavior, read these documents in order:

1. [README.md](/home/will/hermes_webhook/README.md)
2. [docs/webhook-spec.md](/home/will/hermes_webhook/docs/webhook-spec.md)
3. [docs/operations.md](/home/will/hermes_webhook/docs/operations.md)

If you need architectural intent, then read:

4. [docs/superpowers/specs/2026-04-30-hermes-webhook-design.md](/home/will/hermes_webhook/docs/superpowers/specs/2026-04-30-hermes-webhook-design.md)

## Important Paths

- [src/server.ts](/home/will/hermes_webhook/src/server.ts): runtime wiring
- [src/app.ts](/home/will/hermes_webhook/src/app.ts): app assembly
- [src/routes/webhook.ts](/home/will/hermes_webhook/src/routes/webhook.ts): webhook route and request validation
- [src/config/env.ts](/home/will/hermes_webhook/src/config/env.ts): environment variable loading
- [src/domain/events.ts](/home/will/hermes_webhook/src/domain/events.ts): shared types
- [src/domain/guard.ts](/home/will/hermes_webhook/src/domain/guard.ts): `pre_llm_call` control
- [src/domain/logger.ts](/home/will/hermes_webhook/src/domain/logger.ts): audit record and sink abstraction
- [src/integrations/dlp/bypass-dlp-provider.ts](/home/will/hermes_webhook/src/integrations/dlp/bypass-dlp-provider.ts): DLP bypass mode
- [src/integrations/dlp/http-dlp-provider.ts](/home/will/hermes_webhook/src/integrations/dlp/http-dlp-provider.ts): external DLP integration
- [src/integrations/audit/file-audit-sink.ts](/home/will/hermes_webhook/src/integrations/audit/file-audit-sink.ts): JSONL file logging
- [src/integrations/audit/remote-audit-sink.ts](/home/will/hermes_webhook/src/integrations/audit/remote-audit-sink.ts): remote audit forwarding
- [hermes/plugins/global-webhook/plugin.yaml](/home/will/hermes_webhook/hermes/plugins/global-webhook/plugin.yaml): Hermes plugin metadata
- [hermes/plugins/global-webhook/__init__.py](/home/will/hermes_webhook/hermes/plugins/global-webhook/__init__.py): Hermes hook forwarding logic

## Working Rules

- Keep `pre_llm_call` as the only controlling webhook event unless requirements explicitly change.
- Preserve the current response contract:
  - allow: `{ "action": "allow", "user_message": "..." }`
  - block: `{ "action": "block", "message": "..." }`
- Keep non-control events best-effort and logging-focused.
- Do not make remote audit failures fail the webhook response unless requirements explicitly change.
- Do not silently change environment variable names or payload schemas without updating the docs.
- Prefer extending abstractions already in place:
  - `DlpProvider` for message validation
  - `AuditSink` for logging destinations

## Verification

Run these before claiming completion:

```bash
npm test -- --run
npm run build
```

## Logging and Runtime Notes

- File logs are stored as JSONL under `WEBHOOK_LOG_BASE_PATH/YYYY/MM/DD/{event}.jsonl`.
- `DLP_ENDPOINT` missing means bypass mode.
- `REMOTE_AUDIT_ENDPOINT` missing means no remote audit forwarding.
- DLP failures currently use fail-closed behavior.
- The Hermes plugin currently emits more hook events than this webhook server consumes. Extending server-side support should be done explicitly, with docs updates.

## Commit Policy

- If you make an automatic commit, the commit message must summarize the work clearly.
- Avoid vague commit messages such as `update`, `fix`, `changes`, or `wip`.
- Good examples:
  - `feat: add webhook server with DLP and audit sinks`
  - `docs: add webhook spec and operations guide`
  - `chore: ignore build output and add agent instructions`

## Scope Discipline

- Keep changes aligned with the webhook server purpose.
- Do not introduce unrelated framework migrations or broad refactors.
- If behavior changes, update user-facing docs in the same change.
