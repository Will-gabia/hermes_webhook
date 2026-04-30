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

    const content = await readFile(
      join(basePath, "2026", "04", "30", "pre_llm_call.jsonl"),
      "utf8",
    );

    expect(content.trim()).toContain("\"uniqid\":\"abc\"");
    expect(content.trim()).toContain("\"event\":\"pre_llm_call\"");
  });
});
