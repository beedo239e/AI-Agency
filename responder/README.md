# Zayoni WhatsApp Responder (prototype)

AI auto-responder for clinics, pharmacies and other local businesses on WhatsApp.
Design and the three points of view (customer / business / us): [`docs/06-whatsapp-responder.md`](../docs/06-whatsapp-responder.md).

## Run it locally (no Meta account, no API key needed)
```bash
cd responder
npm install
cp .env.example .env      # optional: add ANTHROPIC_API_KEY for AI replies
npm run dev               # http://localhost:3000  → simulator
```
Without `ANTHROPIC_API_KEY` it runs in **rules-only mode**: greetings, menu buttons, services/hours/location and "talk to staff" work; any other question is handed to staff.
With a key, free-text questions, bookings and orders are handled by Claude.

```bash
npm test          # unit + API tests
npm run typecheck
```

## How a message flows
```
WhatsApp (Meta) ──webhook──▶ /webhook ──verify signature──▶ dedupe ──▶ per-chat queue
   ▲                                                                     │
   │                                     staff command? (#pause/#resume/#status)
   │                                     chat paused (staff took over)? → stay silent
   │                                     rules: greeting/menu/services/"talk to staff"
   │                                     else → Claude (grounded in the business profile)
   │                                         → reply | handoff | booking/order request
   └──────────── Graph API send ◀── replies + staff alert ◀──────────────┘
```

## Add a business
1. Copy `businesses/dr-sara-dental.yaml` → `businesses/<id>.yaml` and fill it in (services, prices, hours, FAQ, policies, handoff topics).
2. Put the client's `whatsapp_phone_number_id` (from Meta) and staff numbers.
3. Restart. The profile is validated on startup; a mistake stops the server with a clear message.

## Project layout
| Path | What |
|------|------|
| `src/engine/engine.ts` | Orchestration: commands, pause/handoff, rules → AI, requests, staff alerts |
| `src/engine/rules.ts` | Deterministic replies (no AI cost) |
| `src/engine/prompt.ts` | System prompt + JSON schema (guardrails live here) |
| `src/engine/ai.ts` | Claude call (structured output, prompt caching, refusal fallback) |
| `src/channels/whatsapp.ts` | Webhook signature, payload parsing, Graph API send |
| `src/server.ts` | HTTP: webhook, simulator API, admin API |
| `src/store.ts` | JSON-file storage (prototype); same interface will move to Postgres |
| `businesses/*.yaml` | One profile per client (sample data is fictional) |
| `public/index.html` | Simulator: chat as a customer + staff panel |

## Endpoints
| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET/POST | `/webhook` | Meta signature | WhatsApp Cloud API webhook |
| GET | `/` | – | Simulator UI |
| POST | `/api/sim/message`, `/api/sim/staff-reply`, `/api/sim/resume` | admin token | Simulator |
| GET | `/admin/conversations`, `/admin/requests`, `/admin/events` | admin token | Read data, AI usage per message |
| GET | `/healthz` | – | Health |

## Connect a real WhatsApp number (when ready)
1. developers.facebook.com → create an app (type *Business*) → add **WhatsApp**. Meta gives a free **test number**.
2. Deploy this server on a public HTTPS URL (it cannot run on GitHub Pages).
3. In the app's WhatsApp → Configuration: webhook URL `https://<host>/webhook`, verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to `messages` (and `smb_message_echoes` for coexistence).
4. Set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, and the business's `whatsapp_phone_number_id`.
