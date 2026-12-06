# Single WhatsApp test bot

A **standalone experiment**: one WhatsApp number, one business, answers with any OpenAI-compatible AI provider (Groq, xAI Grok, ...).
It is **not** the startup product (that is `../responder/`): no database, no multi-client, history kept in memory only.

- No `npm install`: plain Node 22+, zero dependencies.
- `prompt.md`: the business info and rules. Edit it any time; it is re-read on every message.

## 1. Try the AI in the terminal first (no WhatsApp)
```bash
cd test-bot
cp .env.example .env        # Windows PowerShell: copy .env.example .env
# put AI_BASE_URL + AI_API_KEY in .env, then see which models your key can use:
node --env-file=.env chat.mjs --models
# put one of them in AI_MODEL, then chat:
node --env-file=.env chat.mjs
```

## 2. Connect WhatsApp (Meta test number)
1. developers.facebook.com → Create app (Business) → add **WhatsApp** → **API Setup**: copy the temporary access token and the Phone number ID into `.env`; add your own phone under **To**.
2. App settings → Basic → copy **App secret** into `.env`.
3. Start the bot:
   ```bash
   node --env-file=.env bot.mjs
   ```
4. In a second terminal, expose it to the internet:
   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```
5. Meta → WhatsApp → Configuration → Webhook: URL `https://<tunnel>/webhook`, verify token = `WHATSAPP_VERIFY_TOKEN` → **Verify and save** → subscribe to **messages**.
6. Message the test number from your phone.

The terminal running the bot shows every message in and out, plus token usage.

## Notes
- The temporary Meta token expires after 24 h; the tunnel URL changes on every run.
- Restarting the bot forgets conversation history.
- Never commit `.env` (it is git-ignored).
