import type { DlpDecision, DlpProvider, PreLlmCallPayload } from "./events";

export class MessageGuard {
  constructor(private readonly provider: DlpProvider) {}

  inspect(payload: PreLlmCallPayload): Promise<DlpDecision> {
    return this.provider.inspectMessage(payload);
  }
}
