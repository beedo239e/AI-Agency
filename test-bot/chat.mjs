// Talk to the bot in the terminal (no WhatsApp needed). Uses the same prompt.md and AI settings.
//   node --env-file=.env chat.mjs            → chat
//   node --env-file=.env chat.mjs --models   → list the models your key can use
import { createInterface } from "node:readline/promises";
import { askAI, listModels } from "./lib.mjs";

if (process.argv.includes("--models")) {
  console.log((await listModels()).join("\n"));
  process.exit(0);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const history = [];
console.log("اكتب رسالتك كزبون (exit للخروج)\n");
while (true) {
  let text;
  try { text = (await rl.question("👤 ")).trim(); } catch { break; } // input closed (Ctrl+C / Ctrl+D)
  if (!text || text === "exit") break;
  history.push({ role: "user", content: text });
  try {
    const { text: reply, usage } = await askAI(history.slice(-12));
    history.push({ role: "assistant", content: reply });
    console.log(`🤖 ${reply}${usage ? `   (tokens ${usage.prompt_tokens}/${usage.completion_tokens})` : ""}\n`);
  } catch (e) {
    console.log("❌", e.message, "\n");
  }
}
rl.close();
