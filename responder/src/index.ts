import { loadBusinesses } from "./business.js";
import { loadConfig } from "./config.js";
import { ClaudeResponder } from "./engine/ai.js";
import { Engine } from "./engine/engine.js";
import { buildServer } from "./server.js";
import { Store } from "./store.js";
import { WhatsAppClient } from "./channels/whatsapp.js";

const config = loadConfig();
const businesses = loadBusinesses(config.BUSINESSES_DIR);
const store = new Store(config.DATA_DIR);
const ai = config.ANTHROPIC_API_KEY ? new ClaudeResponder(config.ANTHROPIC_API_KEY, config.ANTHROPIC_MODEL, config.HISTORY_LIMIT) : null;
const engine = new Engine(store, ai, { takeoverHours: config.HUMAN_TAKEOVER_HOURS });
const whatsapp = config.WHATSAPP_ACCESS_TOKEN ? new WhatsAppClient(config.WHATSAPP_ACCESS_TOKEN, config.WHATSAPP_GRAPH_VERSION) : null;

const app = buildServer({ config, businesses, store, engine, whatsapp });
app.log.info(`businesses: ${[...businesses.keys()].join(", ")} | AI: ${ai ? config.ANTHROPIC_MODEL : "off (rules only)"} | WhatsApp: ${whatsapp ? "on" : "off (simulator only)"}`);
if (config.ADMIN_TOKEN === "change-me") app.log.warn("ADMIN_TOKEN is the default value: set a real one before exposing this server");

await app.listen({ port: config.PORT, host: "0.0.0.0" });
