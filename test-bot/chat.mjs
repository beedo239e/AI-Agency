// Talk to the bot in the terminal (no WhatsApp needed). Uses the same prompt.md and Grok settings.
//   node --env-file=.env chat.mjs            → chat
//   node --env-file=.env chat.mjs --models   → list the Grok models your key can use
import { createInterface } from "node:readline/promises";
import { askGrok, listModels } from "./lib.mjs";

if (process.argv.includes("--models")) {
  console.log((await listModels()).join("\n"));
  process.exit(0);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const history = [];
console.log("اكتب رسالتك كزبون (exit للخروج)\n");
while (true) {
  const text = (await rl.question("👤 ")).trim();
  if (!text || text === "exit") break;
  history.push({ role: "user", content: text });
  try {
    const { text: reply, usage } = await askGrok(history.slice(-12));
    history.push({ role: "assistant", content: reply });
    console.log(`🤖 ${reply}${usage ? `   (tokens ${usage.prompt_tokens}/${usage.completion_tokens})` : ""}\n`);
  } catch (e) {
    console.log("❌", e.message, "\n");
  }
}
rl.close();
