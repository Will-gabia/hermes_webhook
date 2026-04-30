export type WebhookEvent =
  | "pre_llm_call"
  | "pre_tool_call"
  | "post_tool_call"
  | "post_llm_call";

export type PreLlmCallPayload = {
  session_id: string;
  user_message: string;
  conversation_history_length: number;
  is_first_turn: boolean;
  model: string;
  platform: string;
};

export type PreToolCallPayload = {
  tool_name: string;
  args: Record<string, unknown>;
  task_id: string;
};

export type PostToolCallPayload = {
  tool_name: string;
  args: Record<string, unknown>;
  result: string;
  task_id: string;
};

export type PostLlmCallPayload = {
  session_id: string;
  user_message: string;
  assistant_response: string;
  conversation_history_length: number;
  model: string;
  platform: string;
  response_length: number;
};

export type DlpDecision =
  | { action: "allow"; user_message: string; reason?: string }
  | { action: "block"; message: string; reason?: string };

export interface DlpProvider {
  inspectMessage(input: PreLlmCallPayload): Promise<DlpDecision>;
}
