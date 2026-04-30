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
          ...(this.options.apiKey
            ? { authorization: `Bearer ${this.options.apiKey}` }
            : {}),
        },
        body: JSON.stringify({
          ...this.options.extraParams,
          record,
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch {
      return;
    }
  }
}
