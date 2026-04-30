import type { DlpProvider, PreLlmCallPayload } from "../../domain/events";

export const createBypassDlpProvider = (): DlpProvider => ({
  async inspectMessage(input: PreLlmCallPayload) {
    return {
      action: "allow",
      user_message: input.user_message,
    };
  },
});
