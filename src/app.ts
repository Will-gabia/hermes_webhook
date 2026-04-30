import { Hono } from "hono";
import type { MessageGuard } from "./domain/guard";
import type { AuditLogger } from "./domain/logger";
import { createWebhookRouter } from "./routes/webhook";

type AppDeps = {
  auditLogger: Pick<AuditLogger, "log">;
  messageGuard: Pick<MessageGuard, "inspect">;
};

export const createApp = (deps: AppDeps) => {
  const app = new Hono();

  app.route("/", createWebhookRouter(deps));

  return app;
};
