# Hermes Webhook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Hono-based TypeScript webhook server that validates `pre_llm_call`, logs all supported events to JSONL files, and supports optional external DLP and remote audit integrations.

**Architecture:** Use a small ports-and-adapters structure. The Hono route parses and validates incoming webhook events, delegates `pre_llm_call` policy checks to a `MessageGuard` backed by a `DlpProvider`, and sends normalized `AuditRecord` objects to one or more `AuditSink` implementations.

**Tech Stack:** Node.js, npm, TypeScript, Hono, Vitest, Zod

---

## File Structure

- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `src/app.ts`
- Create: `src/server.ts`
- Create: `src/config/env.ts`
- Create: `src/domain/events.ts`
- Create: `src/domain/guard.ts`
- Create: `src/domain/logger.ts`
- Create: `src/integrations/dlp/bypass-dlp-provider.ts`
- Create: `src/integrations/dlp/http-dlp-provider.ts`
- Create: `src/integrations/audit/file-audit-sink.ts`
- Create: `src/integrations/audit/remote-audit-sink.ts`
- Create: `src/routes/webhook.ts`
- Create: `src/utils/date-path.ts`
- Create: `tests/webhook.test.ts`
- Create: `tests/message-guard.test.ts`
- Create: `tests/file-audit-sink.test.ts`

### Task 1: Bootstrap Project Tooling

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`

- [ ] **Step 1: Write the failing test for test runner bootstrapping**

```ts
// tests/message-guard.test.ts
import { describe, expect, it } from "vitest";

describe("bootstrap", () => {
  it("runs vitest", () => {
    expect(true).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --run tests/message-guard.test.ts`
Expected: FAIL because `package.json` and dependencies do not exist yet.

- [ ] **Step 3: Write minimal tooling setup**

```json
{
  "name": "hermes-webhook",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "test": "vitest"
  },
  "dependencies": {
    "hono": "^4.8.3",
    "zod": "^3.25.28"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "tsx": "^4.20.3",
    "typescript": "^5.8.3",
    "vitest": "^3.2.4"
  }
}
```

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "rootDir": ".",
    "strict": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "types": ["node", "vitest/globals"]
  },
  "include": ["src/**/*.ts", "tests/**/*.ts", "vitest.config.ts"]
}
```

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
  },
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm install && npm test -- --run tests/message-guard.test.ts`
Expected: PASS with one test passing.

### Task 2: Define Domain Types and Message Guard

**Files:**
- Create: `src/domain/events.ts`
- Create: `src/domain/guard.ts`
- Create: `src/integrations/dlp/bypass-dlp-provider.ts`
- Test: `tests/message-guard.test.ts`

- [ ] **Step 1: Write the failing tests for allow, rewrite, and block behavior**

```ts
import { describe, expect, it } from "vitest";
import { MessageGuard } from "../src/domain/guard";
import { createBypassDlpProvider } from "../src/integrations/dlp/bypass-dlp-provider";

describe("MessageGuard", () => {
  const payload = {
    session_id: "s1",
    user_message: "hello",
    conversation_history_length: 1,
    is_first_turn: false,
    model: "glm-4.7",
    platform: "cli",
  };

  it("allows the original message in bypass mode", async () => {
    const guard = new MessageGuard(createBypassDlpProvider());
    await expect(guard.inspect(payload)).resolves.toEqual({
      action: "allow",
      user_message: "hello",
    });
  });

  it("returns a rewritten message from the provider", async () => {
    const guard = new MessageGuard({
      inspectMessage: async () => ({ action: "allow", user_message: "rewritten" }),
    });
    await expect(guard.inspect(payload)).resolves.toEqual({
      action: "allow",
      user_message: "rewritten",
    });
  });

  it("returns a block response from the provider", async () => {
    const guard = new MessageGuard({
      inspectMessage: async () => ({ action: "block", message: "blocked" }),
    });
    await expect(guard.inspect(payload)).resolves.toEqual({
      action: "block",
      message: "blocked",
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --run tests/message-guard.test.ts`
Expected: FAIL because guard and provider modules do not exist.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/domain/events.ts
export type WebhookEvent =
  | "pre_llm_call"
  | "pre_tool_call"
  | "post_tool_call"
  | "post_llm_call";

export type PreLlmCallPayload = {
  session_id: string;
  user_message: string;
  conversation_history_length: number;
  is_first_turn: boolean;
  model: string;
  platform: string;
};

export type DlpDecision =
  | { action: "allow"; user_message: string; reason?: string }
  | { action: "block"; message: string; reason?: string };

export interface DlpProvider {
  inspectMessage(input: PreLlmCallPayload): Promise<DlpDecision>;
}
```

```ts
// src/domain/guard.ts
import type { DlpProvider, DlpDecision, PreLlmCallPayload } from "./events";

export class MessageGuard {
  constructor(private readonly provider: DlpProvider) {}

  inspect(payload: PreLlmCallPayload): Promise<DlpDecision> {
    return this.provider.inspectMessage(payload);
  }
}
```

```ts
// src/integrations/dlp/bypass-dlp-provider.ts
import type { DlpProvider, PreLlmCallPayload } from "../../domain/events";

export const createBypassDlpProvider = (): DlpProvider => ({
  async inspectMessage(input: PreLlmCallPayload) {
    return {
      action: "allow",
      user_message: input.user_message,
    };
  },
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- --run tests/message-guard.test.ts`
Expected: PASS with three tests passing.

### Task 3: Add File Audit Sink and Date Path Helper

**Files:**
- Create: `src/utils/date-path.ts`
- Create: `src/integrations/audit/file-audit-sink.ts`
- Create: `src/domain/logger.ts`
- Test: `tests/file-audit-sink.test.ts`

- [ ] **Step 1: Write the failing test for daily event log append**

```ts
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileAuditSink } from "../src/integrations/audit/file-audit-sink";

describe("FileAuditSink", () => {
  it("writes one JSONL record into a daily event file", async () => {
    const basePath = await mkdtemp(join(tmpdir(), "hermes-logs-"));
    const sink = new FileAuditSink(basePath);

    await sink.write({
      uniqid: "abc",
      received_at: "2026-04-30T06:48:00.000Z",
      event: "pre_llm_call",
      agent_name: "blue-whale",
      event_timestamp: "2026-04-30T06:47:35.033565+00:00",
      payload: { session_id: "s1" },
    });

    const content = await readFile(join(basePath, "2026", "04", "30", "pre_llm_call.jsonl"), "utf8");
    expect(content.trim()).toContain("\"uniqid\":\"abc\"");
    expect(content.trim()).toContain("\"event\":\"pre_llm_call\"");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --run tests/file-audit-sink.test.ts`
Expected: FAIL because file sink modules do not exist.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/domain/logger.ts
import type { WebhookEvent } from "./events";

export type AuditRecord = {
  uniqid: string;
  received_at: string;
  event: WebhookEvent;
  agent_name: string;
  event_timestamp: string;
  payload: unknown;
  metadata?: Record<string, string>;
};

export interface AuditSink {
  write(record: AuditRecord): Promise<void>;
}

export class AuditLogger {
  constructor(private readonly sinks: AuditSink[]) {}

  async log(record: AuditRecord): Promise<void> {
    for (const sink of this.sinks) {
      await sink.write(record);
    }
  }
}
```

```ts
// src/utils/date-path.ts
export const buildDatePath = (timestamp: string): string[] => {
  const date = new Date(timestamp);
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return [year, month, day];
};
```

```ts
// src/integrations/audit/file-audit-sink.ts
import { mkdir, appendFile } from "node:fs/promises";
import { join } from "node:path";
import type { AuditRecord, AuditSink } from "../../domain/logger";
import { buildDatePath } from "../../utils/date-path";

export class FileAuditSink implements AuditSink {
  constructor(private readonly basePath: string) {}

  async write(record: AuditRecord): Promise<void> {
    const [year, month, day] = buildDatePath(record.received_at);
    const directory = join(this.basePath, year, month, day);
    const filePath = join(directory, `${record.event}.jsonl`);
    await mkdir(directory, { recursive: true });
    await appendFile(filePath, `${JSON.stringify(record)}\n`, "utf8");
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- --run tests/file-audit-sink.test.ts`
Expected: PASS with one test passing.

### Task 4: Add HTTP DLP Provider and Remote Audit Sink

**Files:**
- Create: `src/integrations/dlp/http-dlp-provider.ts`
- Create: `src/integrations/audit/remote-audit-sink.ts`
- Modify: `tests/message-guard.test.ts`

- [ ] **Step 1: Write the failing tests for DLP failure and remote sink tolerance**

```ts
import { describe, expect, it, vi } from "vitest";
import { HttpDlpProvider } from "../src/integrations/dlp/http-dlp-provider";
import { RemoteAuditSink } from "../src/integrations/audit/remote-audit-sink";

describe("integration adapters", () => {
  it("returns a temporary block when the DLP endpoint fails", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("boom"));
    const provider = new HttpDlpProvider({
      endpoint: "https://dlp.example.com/check",
      apiKey: "secret",
      timeoutMs: 1000,
      extraParams: {},
      fetchImpl: fetchMock,
      failureMode: "block",
    });

    await expect(
      provider.inspectMessage({
        session_id: "s1",
        user_message: "hello",
        conversation_history_length: 1,
        is_first_turn: false,
        model: "glm-4.7",
        platform: "cli",
      }),
    ).resolves.toEqual({
      action: "block",
      message: "Request blocked because message validation is temporarily unavailable.",
    });
  });

  it("swallows remote audit errors", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("boom"));
    const sink = new RemoteAuditSink({
      endpoint: "https://audit.example.com/events",
      apiKey: "secret",
      timeoutMs: 1000,
      extraParams: {},
      fetchImpl: fetchMock,
    });

    await expect(
      sink.write({
        uniqid: "abc",
        received_at: "2026-04-30T06:48:00.000Z",
        event: "pre_tool_call",
        agent_name: "blue-whale",
        event_timestamp: "2026-04-30T06:47:35.033565+00:00",
        payload: { task_id: "t1" },
      }),
    ).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --run tests/message-guard.test.ts`
Expected: FAIL because HTTP DLP provider and remote sink do not exist.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/integrations/dlp/http-dlp-provider.ts
import type { DlpDecision, DlpProvider, PreLlmCallPayload } from "../../domain/events";

type HttpDlpProviderOptions = {
  endpoint: string;
  apiKey?: string;
  timeoutMs: number;
  extraParams: Record<string, unknown>;
  fetchImpl?: typeof fetch;
  failureMode?: "block" | "allow";
};

export class HttpDlpProvider implements DlpProvider {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: HttpDlpProviderOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async inspectMessage(input: PreLlmCallPayload): Promise<DlpDecision> {
    try {
      const response = await this.fetchImpl(this.options.endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.options.apiKey ? { authorization: `Bearer ${this.options.apiKey}` } : {}),
        },
        body: JSON.stringify({
          ...this.options.extraParams,
          payload: input,
        }),
      });

      return (await response.json()) as DlpDecision;
    } catch {
      if (this.options.failureMode === "allow") {
        return { action: "allow", user_message: input.user_message };
      }

      return {
        action: "block",
        message: "Request blocked because message validation is temporarily unavailable.",
      };
    }
  }
}
```

```ts
// src/integrations/audit/remote-audit-sink.ts
import type { AuditRecord, AuditSink } from "../../domain/logger";

type RemoteAuditSinkOptions = {
  endpoint: string;
  apiKey?: string;
  timeoutMs: number;
  extraParams: Record<string, unknown>;
  fetchImpl?: typeof fetch;
};

export class RemoteAuditSink implements AuditSink {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: RemoteAuditSinkOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async write(record: AuditRecord): Promise<void> {
    try {
      await this.fetchImpl(this.options.endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.options.apiKey ? { authorization: `Bearer ${this.options.apiKey}` } : {}),
        },
        body: JSON.stringify({
          ...this.options.extraParams,
          record,
        }),
      });
    } catch {
      return;
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- --run tests/message-guard.test.ts`
Expected: PASS with integration adapter tests passing.

### Task 5: Implement Config Loader and Webhook Route

**Files:**
- Create: `src/config/env.ts`
- Create: `src/routes/webhook.ts`
- Create: `src/app.ts`
- Test: `tests/webhook.test.ts`

- [ ] **Step 1: Write the failing endpoint tests**

```ts
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";

describe("webhook route", () => {
  it("returns allow for pre_llm_call in bypass mode", async () => {
    const app = createApp({
      auditLogger: { log: vi.fn().mockResolvedValue(undefined) },
      messageGuard: {
        inspect: vi.fn().mockResolvedValue({
          action: "allow",
          user_message: "hello",
        }),
      },
    });

    const response = await app.request("/webhook/tenant-1", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "pre_llm_call",
        agent_name: "blue-whale",
        timestamp: "2026-04-30T06:47:35.033565+00:00",
        payload: {
          session_id: "s1",
          user_message: "hello",
          conversation_history_length: 3,
          is_first_turn: false,
          model: "glm-4.7",
          platform: "cli",
        },
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      action: "allow",
      user_message: "hello",
    });
  });

  it("returns ok for pre_tool_call", async () => {
    const app = createApp({
      auditLogger: { log: vi.fn().mockResolvedValue(undefined) },
      messageGuard: {
        inspect: vi.fn(),
      },
    });

    const response = await app.request("/webhook/tenant-1", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "pre_tool_call",
        agent_name: "blue-whale",
        timestamp: "2026-04-30T06:47:45.647538+00:00",
        payload: {
          tool_name: "terminal",
          args: { command: "echo hi" },
          task_id: "t1",
        },
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --run tests/webhook.test.ts`
Expected: FAIL because app and route modules do not exist.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/routes/webhook.ts
import { Hono } from "hono";
import { z } from "zod";
import type { AuditLogger } from "../domain/logger";
import type { MessageGuard } from "../domain/guard";

const preLlmSchema = z.object({
  event: z.literal("pre_llm_call"),
  agent_name: z.string(),
  timestamp: z.string(),
  payload: z.object({
    session_id: z.string(),
    user_message: z.string(),
    conversation_history_length: z.number(),
    is_first_turn: z.boolean(),
    model: z.string(),
    platform: z.string(),
  }),
});

const preToolSchema = z.object({
  event: z.literal("pre_tool_call"),
  agent_name: z.string(),
  timestamp: z.string(),
  payload: z.object({
    tool_name: z.string(),
    args: z.record(z.string(), z.unknown()),
    task_id: z.string(),
  }),
});

const postToolSchema = z.object({
  event: z.literal("post_tool_call"),
  agent_name: z.string(),
  timestamp: z.string(),
  payload: z.object({
    tool_name: z.string(),
    args: z.record(z.string(), z.unknown()),
    result: z.string(),
    task_id: z.string(),
  }),
});

const postLlmSchema = z.object({
  event: z.literal("post_llm_call"),
  agent_name: z.string(),
  timestamp: z.string(),
  payload: z.object({
    session_id: z.string(),
    user_message: z.string(),
    assistant_response: z.string(),
    conversation_history_length: z.number(),
    model: z.string(),
    platform: z.string(),
    response_length: z.number(),
  }),
});

const envelopeSchema = z.discriminatedUnion("event", [
  preLlmSchema,
  preToolSchema,
  postToolSchema,
  postLlmSchema,
]);

export const createWebhookRouter = (deps: {
  auditLogger: AuditLogger;
  messageGuard: Pick<MessageGuard, "inspect">;
}) => {
  const app = new Hono();

  app.post("/webhook/:uniqid", async (c) => {
    const body = await c.req.json();
    const parsed = envelopeSchema.safeParse(body);

    if (!parsed.success) {
      return c.json({ error: "Invalid payload" }, 400);
    }

    const uniqid = c.req.param("uniqid");
    const envelope = parsed.data;

    await deps.auditLogger.log({
      uniqid,
      received_at: new Date().toISOString(),
      event: envelope.event,
      agent_name: envelope.agent_name,
      event_timestamp: envelope.timestamp,
      payload: envelope.payload,
    });

    if (envelope.event === "pre_llm_call") {
      return c.json(await deps.messageGuard.inspect(envelope.payload));
    }

    return c.json({ ok: true });
  });

  return app;
};
```

```ts
// src/app.ts
import { Hono } from "hono";
import { createWebhookRouter } from "./routes/webhook";
import type { AuditLogger } from "./domain/logger";
import type { MessageGuard } from "./domain/guard";

export const createApp = (deps: {
  auditLogger: AuditLogger;
  messageGuard: Pick<MessageGuard, "inspect">;
}) => {
  const app = new Hono();
  app.route("/", createWebhookRouter(deps));
  return app;
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- --run tests/webhook.test.ts`
Expected: PASS with endpoint tests passing.

### Task 6: Wire Runtime Config and Server Startup

**Files:**
- Create: `src/config/env.ts`
- Create: `src/server.ts`
- Modify: `src/app.ts`

- [ ] **Step 1: Write the failing test for config parsing**

```ts
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config/env";

describe("loadConfig", () => {
  it("loads bypass configuration when optional endpoints are missing", () => {
    const config = loadConfig({
      PORT: "3000",
      WEBHOOK_LOG_BASE_PATH: "./logs",
    });

    expect(config.port).toBe(3000);
    expect(config.logBasePath).toBe("./logs");
    expect(config.dlp).toBeNull();
    expect(config.remoteAudit).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --run tests/webhook.test.ts`
Expected: FAIL because config loader does not exist.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/config/env.ts
type Config = {
  port: number;
  logBasePath: string;
  dlp: null | {
    endpoint: string;
    apiKey?: string;
    timeoutMs: number;
    extraParams: Record<string, unknown>;
  };
  remoteAudit: null | {
    endpoint: string;
    apiKey?: string;
    timeoutMs: number;
    extraParams: Record<string, unknown>;
  };
};

export const loadConfig = (env: Record<string, string | undefined> = process.env): Config => {
  const port = Number(env.PORT ?? "3000");
  const logBasePath = env.WEBHOOK_LOG_BASE_PATH;

  if (!logBasePath) {
    throw new Error("WEBHOOK_LOG_BASE_PATH is required");
  }

  return {
    port,
    logBasePath,
    dlp: env.DLP_ENDPOINT
      ? {
          endpoint: env.DLP_ENDPOINT,
          apiKey: env.DLP_API_KEY,
          timeoutMs: Number(env.DLP_TIMEOUT_MS ?? "5000"),
          extraParams: env.DLP_EXTRA_PARAMS_JSON ? JSON.parse(env.DLP_EXTRA_PARAMS_JSON) : {},
        }
      : null,
    remoteAudit: env.REMOTE_AUDIT_ENDPOINT
      ? {
          endpoint: env.REMOTE_AUDIT_ENDPOINT,
          apiKey: env.REMOTE_AUDIT_API_KEY,
          timeoutMs: Number(env.REMOTE_AUDIT_TIMEOUT_MS ?? "5000"),
          extraParams: env.REMOTE_AUDIT_EXTRA_PARAMS_JSON ? JSON.parse(env.REMOTE_AUDIT_EXTRA_PARAMS_JSON) : {},
        }
      : null,
  };
};
```

```ts
// src/server.ts
import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { loadConfig } from "./config/env";
import { AuditLogger } from "./domain/logger";
import { MessageGuard } from "./domain/guard";
import { FileAuditSink } from "./integrations/audit/file-audit-sink";
import { RemoteAuditSink } from "./integrations/audit/remote-audit-sink";
import { createBypassDlpProvider } from "./integrations/dlp/bypass-dlp-provider";
import { HttpDlpProvider } from "./integrations/dlp/http-dlp-provider";

const config = loadConfig();
const sinks = [new FileAuditSink(config.logBasePath)];

if (config.remoteAudit) {
  sinks.push(new RemoteAuditSink(config.remoteAudit));
}

const provider = config.dlp ? new HttpDlpProvider(config.dlp) : createBypassDlpProvider();
const auditLogger = new AuditLogger(sinks);
const messageGuard = new MessageGuard(provider);

serve({
  fetch: createApp({ auditLogger, messageGuard }).fetch,
  port: config.port,
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- --run tests/webhook.test.ts`
Expected: PASS with config test and route tests passing.

### Task 7: Verify the Whole Service

**Files:**
- Modify: `tests/webhook.test.ts`
- Modify: `tests/message-guard.test.ts`
- Modify: `tests/file-audit-sink.test.ts`

- [ ] **Step 1: Add missing edge-case tests**

```ts
it("returns 400 for invalid payloads", async () => {
  const app = createApp({
    auditLogger: { log: vi.fn().mockResolvedValue(undefined) },
    messageGuard: { inspect: vi.fn() },
  });

  const response = await app.request("/webhook/tenant-1", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      event: "pre_llm_call",
      agent_name: "blue-whale",
      timestamp: "2026-04-30T06:47:35.033565+00:00",
      payload: {},
    }),
  });

  expect(response.status).toBe(400);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --run`
Expected: FAIL due to missing validation branch coverage or type issues.

- [ ] **Step 3: Write minimal fixes**

```ts
// update route and support code until all test cases pass without broad refactors
```

- [ ] **Step 4: Run the full test suite**

Run: `npm test -- --run`
Expected: PASS with all tests green.

## Self-Review

- Spec coverage:
  - webhook endpoint and event parsing are covered in Task 5
  - DLP bypass and HTTP integration are covered in Tasks 2 and 4
  - JSONL daily logging is covered in Task 3
  - optional remote audit best-effort behavior is covered in Task 4
  - environment-based configuration and runtime startup are covered in Task 6
- Placeholder scan:
  - Task 7 Step 3 remains intentionally small but still implies concrete implementation updates; this should be resolved inline during execution rather than expanded into speculative code before the failures are known
- Type consistency:
  - `MessageGuard.inspect`, `AuditLogger.log`, `FileAuditSink.write`, and config property names are consistent across tasks

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-04-30-hermes-webhook.md`. Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

Default if not otherwise specified in this session: Inline Execution.
