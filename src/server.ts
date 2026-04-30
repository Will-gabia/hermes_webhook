import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { loadConfigFromEnvFile } from "./config/env";
import { MessageGuard } from "./domain/guard";
import { AuditLogger, type AuditSink } from "./domain/logger";
import { FileAuditSink } from "./integrations/audit/file-audit-sink";
import { RemoteAuditSink } from "./integrations/audit/remote-audit-sink";
import { createBypassDlpProvider } from "./integrations/dlp/bypass-dlp-provider";
import { HttpDlpProvider } from "./integrations/dlp/http-dlp-provider";

const config = loadConfigFromEnvFile();
const sinks: AuditSink[] = [new FileAuditSink(config.logBasePath)];

if (config.remoteAudit) {
  sinks.push(new RemoteAuditSink(config.remoteAudit));
}

const dlpProvider = config.dlp
  ? new HttpDlpProvider(config.dlp)
  : createBypassDlpProvider();

const app = createApp({
  auditLogger: new AuditLogger(sinks),
  messageGuard: new MessageGuard(dlpProvider),
});

serve({
  fetch: app.fetch,
  port: config.port,
});
