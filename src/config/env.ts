import { config as loadDotenv } from "dotenv";

type EndpointConfig = {
  endpoint: string;
  apiKey?: string;
  timeoutMs: number;
  extraParams: Record<string, unknown>;
};

export type AppConfig = {
  port: number;
  logBasePath: string;
  dlp: EndpointConfig | null;
  remoteAudit: EndpointConfig | null;
};

export const loadConfig = (
  env: Record<string, string | undefined> = process.env,
): AppConfig => {
  const logBasePath = env.WEBHOOK_LOG_BASE_PATH;

  if (!logBasePath) {
    throw new Error("WEBHOOK_LOG_BASE_PATH is required");
  }

  return {
    port: Number(env.PORT ?? "3000"),
    logBasePath,
    dlp: env.DLP_ENDPOINT
      ? {
          endpoint: env.DLP_ENDPOINT,
          apiKey: env.DLP_API_KEY,
          timeoutMs: Number(env.DLP_TIMEOUT_MS ?? "5000"),
          extraParams: env.DLP_EXTRA_PARAMS_JSON
            ? JSON.parse(env.DLP_EXTRA_PARAMS_JSON)
            : {},
        }
      : null,
    remoteAudit: env.REMOTE_AUDIT_ENDPOINT
      ? {
          endpoint: env.REMOTE_AUDIT_ENDPOINT,
          apiKey: env.REMOTE_AUDIT_API_KEY,
          timeoutMs: Number(env.REMOTE_AUDIT_TIMEOUT_MS ?? "5000"),
          extraParams: env.REMOTE_AUDIT_EXTRA_PARAMS_JSON
            ? JSON.parse(env.REMOTE_AUDIT_EXTRA_PARAMS_JSON)
            : {},
        }
      : null,
  };
};

export const loadConfigFromEnvFile = (path = ".env"): AppConfig => {
  const result = loadDotenv({ path });

  if (result.error) {
    throw result.error;
  }

  return loadConfig(result.parsed);
};
