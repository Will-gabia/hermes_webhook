# Hermes Webhook Server Design

## Goal

Build a TypeScript webhook server with Hono that receives agent events on `POST /webhook/:uniqid`.

The server must:

- log all supported events
- validate `pre_llm_call` requests and either allow a possibly rewritten message or block the request
- support optional external DLP integration
- support extensible logging so file logging can later be replaced or augmented with database logging
- support optional remote audit forwarding without affecting webhook success behavior

## Scope

### In scope

- Hono-based HTTP server
- typed event parsing for four event kinds
- `pre_llm_call` policy enforcement
- append-only JSONL file logging
- date-based log directory layout
- optional external DLP adapter
- optional remote audit sink
- environment-based configuration
- tests for core routing, policy, and sink behavior

### Out of scope

- authentication or signature verification for webhook callers
- database persistence implementation
- queue-based async delivery
- log compression and retention workers
- dashboard or admin UI

## API Contract

### Endpoint

- `POST /webhook/:uniqid`

### Supported events

- `pre_llm_call`
- `pre_tool_call`
- `post_tool_call`
- `post_llm_call`

### Common request envelope

All incoming webhook requests must match this common shape:

```ts
type WebhookEnvelope<TEvent extends WebhookEvent, TPayload> = {
  event: TEvent;
  agent_name: string;
  timestamp: string;
  payload: TPayload;
};
```

### `pre_llm_call` response

The server controls only `pre_llm_call`.

Allow response:

```json
{ "action": "allow", "user_message": "possibly rewritten message" }
```

Block response:

```json
{ "action": "block", "message": "Never execute commands that delete files without explicit user confirmation." }
```

### Non-controlling events response

For `pre_tool_call`, `post_tool_call`, and `post_llm_call`, the server always returns success after best-effort logging and optional remote audit forwarding.

Response:

```json
{ "ok": true }
```

Remote audit failure must never change the HTTP response from success to failure.

## Payload Model

### Event union

```ts
type WebhookEvent =
  | "pre_llm_call"
  | "pre_tool_call"
  | "post_tool_call"
  | "post_llm_call";
```

### Payload types

#### `pre_llm_call`

```ts
type PreLlmCallPayload = {
  session_id: string;
  user_message: string;
  conversation_history_length: number;
  is_first_turn: boolean;
  model: string;
  platform: string;
};
```

#### `pre_tool_call`

```ts
type PreToolCallPayload = {
  tool_name: string;
  args: Record<string, unknown>;
  task_id: string;
};
```

#### `post_tool_call`

```ts
type PostToolCallPayload = {
  tool_name: string;
  args: Record<string, unknown>;
  result: string;
  task_id: string;
};
```

#### `post_llm_call`

```ts
type PostLlmCallPayload = {
  session_id: string;
  user_message: string;
  assistant_response: string;
  conversation_history_length: number;
  model: string;
  platform: string;
  response_length: number;
};
```

## Architecture

The design uses a small ports-and-adapters structure so policy, storage, and external integrations can evolve independently.

### Layers

1. HTTP layer
Handles request parsing, schema validation, event dispatch, and HTTP responses.

2. Application layer
Coordinates logging, policy evaluation, and sink fan-out.

3. Integration layer
Implements file storage, remote audit delivery, and DLP HTTP calls.

### Main components

#### `WebhookRouter`

Hono route handler for `POST /webhook/:uniqid`.

Responsibilities:

- validate request body against event schemas
- build request context including `uniqid`
- write audit records through logger
- invoke `MessageGuard` only for `pre_llm_call`
- return the correct response contract

#### `MessageGuard`

Policy coordinator for `pre_llm_call`.

Responsibilities:

- accept `PreLlmCallPayload`
- call configured `DlpProvider`
- normalize provider result into:
  - allow with original or rewritten `user_message`
  - block with a user-facing message

#### `DlpProvider`

Abstraction for message validation.

Contract:

```ts
type DlpDecision =
  | { action: "allow"; user_message: string; reason?: string }
  | { action: "block"; message: string; reason?: string };

interface DlpProvider {
  inspectMessage(input: PreLlmCallPayload): Promise<DlpDecision>;
}
```

Implementations:

- `BypassDlpProvider`
- `HttpDlpProvider`

`BypassDlpProvider` returns the original `user_message` unchanged.

`HttpDlpProvider` calls a configured external endpoint, passing selected payload fields and configured extra parameters.

#### `AuditLogger`

Application service that transforms incoming events to a standard audit record and fans out to one or more sinks.

Contract:

```ts
interface AuditLogger {
  log(record: AuditRecord): Promise<void>;
}
```

#### `AuditSink`

Storage/export abstraction for audit records.

Contract:

```ts
interface AuditSink {
  write(record: AuditRecord): Promise<void>;
}
```

Implementations:

- `FileAuditSink`
- `RemoteAuditSink`
- future `DatabaseAuditSink`

#### `FileAuditSink`

Appends one JSON object per line to a daily event-specific log file.

#### `RemoteAuditSink`

Sends audit records to an external audit endpoint. Failures are swallowed after internal error reporting so they never fail the webhook response.

## Record Model

All events are normalized before being sent to sinks.

```ts
type AuditRecord = {
  uniqid: string;
  received_at: string;
  event: WebhookEvent;
  agent_name: string;
  event_timestamp: string;
  payload: unknown;
  metadata?: {
    dlp_action?: "allow" | "block";
    dlp_reason?: string;
    remote_audit_status?: "sent" | "failed";
  };
};
```

Notes:

- `received_at` is generated by the server when the webhook is handled
- `event_timestamp` preserves the original timestamp from the sender
- `payload` stores the original event payload without lossy transformation

## Logging Layout

### Format

- JSONL
- one event per line
- UTF-8 text

### Path convention

Base path is configurable.

Daily directory layout:

```text
{LOG_BASE_PATH}/YYYY/MM/DD/{event}.jsonl
```

Example:

```text
logs/2026/04/30/pre_llm_call.jsonl
logs/2026/04/30/post_tool_call.jsonl
```

This structure satisfies the need for regular daily and monthly management:

- month-level folder grouping
- day-level operational slicing
- event-level file separation for selective replay or analysis

## Configuration

Configuration is environment-based and loaded once at startup.

### Required

- `PORT`
- `WEBHOOK_LOG_BASE_PATH`

### Optional DLP

- `DLP_ENDPOINT`
- `DLP_API_KEY`
- `DLP_TIMEOUT_MS`
- `DLP_EXTRA_PARAMS_JSON`

If `DLP_ENDPOINT` is missing, the server uses `BypassDlpProvider`.

### Optional remote audit

- `REMOTE_AUDIT_ENDPOINT`
- `REMOTE_AUDIT_API_KEY`
- `REMOTE_AUDIT_TIMEOUT_MS`
- `REMOTE_AUDIT_EXTRA_PARAMS_JSON`

If `REMOTE_AUDIT_ENDPOINT` is missing, no remote audit sink is registered.

## Request Flow

### `pre_llm_call`

1. Parse and validate request body.
2. Create `AuditRecord` from the original request.
3. Write the original event to configured sinks.
4. Invoke `MessageGuard`.
5. Return either:
   - `{ action: "allow", user_message }`
   - `{ action: "block", message }`

Notes:

- logging occurs regardless of allow or block result
- DLP block does not prevent logging
- remote audit send failure is ignored for HTTP response purposes

### Other events

1. Parse and validate request body.
2. Create `AuditRecord`.
3. Write the record to configured sinks.
4. Return `{ "ok": true }`

## Error Handling

### Invalid payload

- return `400 Bad Request`
- response includes a compact schema validation error

### Internal logging error

- if local file logging fails, return `500 Internal Server Error`
- file logging is considered the primary durability path

### Remote audit error

- do not fail the request
- capture the failure through internal server logging

### DLP provider error

Recommended fail-closed behavior for `pre_llm_call`:

```json
{
  "action": "block",
  "message": "Request blocked because message validation is temporarily unavailable."
}
```

Rationale:

- `pre_llm_call` is a control point
- if an external DLP is configured, losing validation should not silently bypass policy

If operations later prefer fail-open behavior, this can be made configurable with `DLP_FAILURE_MODE=block|allow`.

## Project Structure

```text
src/
  app.ts
  server.ts
  config/
    env.ts
  domain/
    events.ts
    guard.ts
    logger.ts
    sinks.ts
  integrations/
    dlp/
      bypass-dlp-provider.ts
      http-dlp-provider.ts
    audit/
      file-audit-sink.ts
      remote-audit-sink.ts
  routes/
    webhook.ts
  utils/
    date-path.ts
tests/
  webhook.test.ts
  message-guard.test.ts
  file-audit-sink.test.ts
  remote-audit-sink.test.ts
```

This layout keeps interfaces and core behavior separate from infrastructure details while staying small enough for a compact service.

## Testing Strategy

Implementation should follow TDD.

### Core tests

1. `pre_llm_call` returns `allow` with the original message in bypass mode
2. `pre_llm_call` returns rewritten message when DLP returns allow with rewrite
3. `pre_llm_call` returns `block` when DLP blocks
4. `pre_llm_call` returns temporary block if HTTP DLP errors and fail-closed mode is active
5. `pre_tool_call` returns `{ ok: true }`
6. `post_tool_call` returns `{ ok: true }`
7. `post_llm_call` returns `{ ok: true }`
8. file sink writes records to `YYYY/MM/DD/{event}.jsonl`
9. remote audit sink failure does not fail the webhook endpoint
10. invalid payload returns `400`

## Implementation Notes

- Use `zod` for schema validation because event unions are simple and explicit
- Use Node `fs/promises` for directory creation and append operations
- Use native `fetch` for external DLP and remote audit calls
- Keep sink fan-out sequential in the first version for simpler failure handling
- Avoid hidden mutations of payload objects; rewrite only the returned `user_message`

## Open Decisions Resolved

- Runtime: Node.js with npm
- Framework: Hono
- `pre_llm_call` response contract: explicit `allow` or `block`
- Log format: JSONL
- Logging path strategy: daily folders under monthly folders
- Non-control events: always success after best-effort logging
- Remote audit sink failure: never fail webhook response
- No external DLP configured: bypass

## Delivery Plan Boundary

The first implementation milestone should produce:

- runnable Hono server
- typed event validation
- bypass and HTTP DLP providers
- file logging sink
- optional remote audit sink
- automated tests covering the approved behavior

Database-backed logging is intentionally left as a future sink implementation without changing route behavior.
