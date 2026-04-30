import { describe, expect, it, vi } from "vitest";
import { MessageGuard } from "../src/domain/guard";
import { RemoteAuditSink } from "../src/integrations/audit/remote-audit-sink";
import { createBypassDlpProvider } from "../src/integrations/dlp/bypass-dlp-provider";
import { HttpDlpProvider } from "../src/integrations/dlp/http-dlp-provider";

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

    await expect(provider.inspectMessage(payload)).resolves.toEqual({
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
