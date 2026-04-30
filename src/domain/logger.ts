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
