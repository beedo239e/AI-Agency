import { z } from "zod";

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  ADMIN_TOKEN: z.string().min(1).default("change-me"),
  DATA_DIR: z.string().default("./data"),
  BUSINESSES_DIR: z.string().default("./businesses"),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default("claude-opus-5-5"),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().default("change-me"),
  WHATSAPP_GRAPH_VERSION: z.string().default("v23.0"),
  /** How long the assistant stays quiet in a chat after staff take it over. */
  HUMAN_TAKEOVER_HOURS: z.coerce.number().positive().default(12),
  /** How many past messages are sent to the model as context. */
  HISTORY_LIMIT: z.coerce.number().int().positive().default(20),
});

export type Config = z.infer<typeof Env>;

/** Empty strings in .env mean "not set". */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ""));
  return Env.parse(cleaned);
}
