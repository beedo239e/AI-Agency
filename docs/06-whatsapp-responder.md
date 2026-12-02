# WhatsApp Auto-Responder: who has what, and how it works

> Status: prototype built in `responder/` (runs locally with a simulator). Decisions: ADR 0004.
> Example business types: clinic, pharmacy. Same engine works for restaurants, shops, real estate.

## 1. Three points of view

### 1.1 The end customer (patient, shopper)
**Has:** nothing new. They message the business's normal WhatsApp number.

**Experiences:**
- Instant reply, 24/7, in Iraqi Arabic (or English if they write in English).
- First message → a short welcome with 3 buttons: **حجز / طلب**, **الأسعار والخدمات**, **كلم موظف**.
- Free questions ("شكد سعر التنظيف؟", "عدكم بنادول؟", "وين مكانكم؟") answered only from the business's real info.
- Booking/order: the assistant collects name, service/item, time (and address for delivery), then says *the team will confirm*. It never confirms on its own.
- Can always reach a person: tap **كلم موظف** or write "أريد موظف". The assistant hands over and stops replying in that chat.
- Sensitive questions (symptoms, dosages, complaints, discounts, prescriptions) are always handed to staff.

### 1.2 The business (clinic / pharmacy owner and staff)
**Has:**
| Item | Notes |
|------|-------|
| Their own WhatsApp Business number | With **coexistence** they keep using the WhatsApp Business app on their phone exactly as today and see every chat the assistant handles |
| Staff alert number(s) | Get a WhatsApp alert for every handoff and every new booking/order request, with the customer's name, number and last message |
| WhatsApp commands from a staff number | `#pause` (all chats), `#pause 9647…` (one chat), `#pause 3` (3 hours), `#resume`, `#status` |
| A business profile we maintain for them | Services, prices, products, hours, address/map, FAQ, policies, topics that must go to staff. Updated on request (later: they edit it in a dashboard) |
| Later | Dashboard (inbox, bookings, "questions the assistant couldn't answer"), weekly WhatsApp report |

**Day to day:** they do nothing new. When they reply to a customer themselves from the app, the assistant notices and stays silent in that chat (12 hours by default, or until `#resume`).

**What they give us once:** price list/menu, hours, address, common questions, rules (e.g. "prescription needed for X"), staff numbers, and the access to connect their WhatsApp number (a guided Meta flow).

### 1.3 Us (Zayoni: developer/operator)
**Have and control:**
| Area | What |
|------|------|
| Meta developer app | One app for all clients; webhook URL; access token; app secret (signature check) |
| The responder service | One server, all clients (multi-tenant). Code in `responder/` |
| Business profiles | One YAML file per client now (`responder/businesses/`), database later |
| Behaviour | System prompt + guardrails (`src/engine/prompt.ts`), fixed texts (`src/engine/copy.ts`), deterministic rules (`src/engine/rules.ts`) |
| Model and cost | `ANTHROPIC_MODEL`, effort level, prompt caching; token usage logged per message (`/admin/events`) so we know cost per client |
| Safety switches | Per-chat and per-business pause; signature verification; idempotency; per-chat queue |
| Visibility | `/admin/conversations`, `/admin/requests`, `/admin/events` (token protected) |
| Demo and QA | Simulator at `/`: chat as a customer, reply as staff, test any business profile before go-live |

## 2. Conversation design (examples)

**Clinic:**
> 👤 هلا  
> 🤖 هلا بيك بـ عيادة د. سارة للأسنان 👋 … [حجز / طلب] [الأسعار والخدمات] [كلم موظف]  
> 👤 أريد أحجز تنظيف باچر العصر  
> 🤖 حاضر 🌷 شنو اسمك الكريم؟  
> 👤 علي  
> 🤖 تمام علي، سجلت طلب تنظيف باچر العصر، والعيادة راح تأكد وياك الوقت قريباً.  → *staff alert: 📅 طلب حجز جديد*  
> 👤 عندي ألم شديد شنو آخذ؟  
> 🤖 سلامتك 🙏 حوّلت سؤالك للطبيبة وراح يتواصلون وياك.  → *handoff, assistant silent*

**Pharmacy:**
> 👤 عدكم فيتامين د؟ وشكد؟  
> 🤖 إي، فيتامين د 50,000 وحدة (4 كبسولات) بـ 6,000 دينار. التوفر يتأكد من الصيدلاني. تريد نجهزه إلك توصيل؟  
> 👤 شكد آخذ منه بالأسبوع؟  
> 🤖 الجرعة يحددها الصيدلاني أو الطبيب، حوّلت سؤالك للصيدلاني وراح يرد عليك.  → *handoff*

## 3. How the system decides (per message)
1. Verify Meta's signature, ignore duplicates, process chats one message at a time.
2. Staff number + `#command` → run the command.
3. Chat paused (staff took over) → stay silent.
4. Rules (free, instant): first greeting → welcome + buttons; services button → price list, hours, map; "talk to staff" → handoff.
5. Otherwise Claude answers with a JSON decision: `reply` + `action` (`none` | `handoff` | `booking_request` | `order_request`) + collected request fields.
6. Handoff → reply, pause chat, alert staff. Request → save, alert staff. AI error → polite message + handoff (the customer is never left without a reply).

## 4. Connecting WhatsApp: options
| Option | Owner keeps their app? | Verdict |
|--------|------------------------|---------|
| **Cloud API + coexistence** (same number in the app and the API) | Yes | **Preferred.** Check availability for Iraqi numbers during the pilot |
| Cloud API with a new dedicated number | No (they use alerts, later our dashboard) | Fallback |
| Unofficial WhatsApp-Web bots (QR scan libraries) | Yes | **Rejected**: numbers get banned, against WhatsApp terms |

## 5. Costs (per client, rough)
- WhatsApp: replying to customers inside the 24-hour window is free. Messages *we* start (staff alerts outside 24h, appointment reminders, campaigns) use paid templates.
- AI: billed per token; the business profile is cached across messages; rules handle greetings/menus for free. Exact cost per client is measured from `/admin/events` during the pilot.
- Hosting: one small server for all clients.

## 6. Roadmap
| Step | Status |
|------|--------|
| Prototype engine + simulator + tests | ✅ done |
| Meta developer app + test number, server on a public HTTPS host | next (needs founder accounts) |
| Pilot: 1 clinic + 1 pharmacy | after the above |
| Templates: staff alert, appointment reminder | pilot |
| Postgres, Embedded Signup onboarding, dashboard (inbox, requests, unanswered questions) | after pilot |
