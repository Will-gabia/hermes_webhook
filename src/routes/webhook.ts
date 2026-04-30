import { Hono } from "hono";
import { z } from "zod";
import type { MessageGuard } from "../domain/guard";
import type { AuditLogger } from "../domain/logger";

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

type WebhookDeps = {
  auditLogger: Pick<AuditLogger, "log">;
  messageGuard: Pick<MessageGuard, "inspect">;
};

export const createWebhookRouter = (deps: WebhookDeps) => {
  const app = new Hono();

  app.post("/webhook/:uniqid", async (c) => {
    const body = await c.req.json();
    const parsed = envelopeSchema.safeParse(body);

    if (!parsed.success) {
      return c.json({ error: "Invalid payload" }, 400);
    }

    const envelope = parsed.data;

    await deps.auditLogger.log({
      uniqid: c.req.param("uniqid"),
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
