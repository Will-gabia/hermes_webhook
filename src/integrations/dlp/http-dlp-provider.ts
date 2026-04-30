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
          ...(this.options.apiKey
            ? { authorization: `Bearer ${this.options.apiKey}` }
            : {}),
        },
        body: JSON.stringify({
          ...this.options.extraParams,
          payload: input,
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });

      return (await response.json()) as DlpDecision;
    } catch {
      if (this.options.failureMode === "allow") {
        return {
          action: "allow",
          user_message: input.user_message,
        };
      }

      return {
        action: "block",
        message: "Request blocked because message validation is temporarily unavailable.",
      };
    }
  }
}
