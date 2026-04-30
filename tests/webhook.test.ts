import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { loadConfig, loadConfigFromEnvFile } from "../src/config/env";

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

  it("returns ok for post_tool_call", async () => {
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
        event: "post_tool_call",
        agent_name: "blue-whale",
        timestamp: "2026-04-30T06:47:46.853780+00:00",
        payload: {
          tool_name: "terminal",
          args: { command: "echo hi" },
          result: "{\"output\":\"hi\"}",
          task_id: "t1",
        },
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("returns ok for post_llm_call", async () => {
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
        event: "post_llm_call",
        agent_name: "blue-whale",
        timestamp: "2026-04-30T06:47:57.254859+00:00",
        payload: {
          session_id: "s1",
          user_message: "hello",
          assistant_response: "world",
          conversation_history_length: 6,
          model: "glm-4.7",
          platform: "cli",
          response_length: 168,
        },
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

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
});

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

  it("loads configuration values from a .env file", async () => {
    const directory = await mkdtemp(join(tmpdir(), "hermes-env-"));
    const envPath = join(directory, ".env");

    await writeFile(
      envPath,
      [
        "PORT=4100",
        "WEBHOOK_LOG_BASE_PATH=./env-logs",
        "DLP_ENDPOINT=https://dlp.example.com/check",
        "DLP_API_KEY=secret",
      ].join("\n"),
      "utf8",
    );

    const config = loadConfigFromEnvFile(envPath);

    expect(config.port).toBe(4100);
    expect(config.logBasePath).toBe("./env-logs");
    expect(config.dlp?.endpoint).toBe("https://dlp.example.com/check");
    expect(config.dlp?.apiKey).toBe("secret");
  });
});
