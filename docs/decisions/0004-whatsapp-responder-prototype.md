# 0004 — WhatsApp responder prototype: official Cloud API, TypeScript service, Claude with guardrails

- **Date:** 2026-12-02
- **Status:** accepted for the prototype

## Context
First product to build after the website: an AI auto-responder on WhatsApp for clinics, pharmacies and similar businesses in Iraq. Must be cheap to run, safe (no invented prices, no medical advice), and testable before any Meta account exists.

## Decision
- **Channel: official WhatsApp Cloud API** (Meta, direct, no BSP). Prefer **coexistence** so the owner keeps the WhatsApp Business app on their phone; fall back to a dedicated number. Unofficial WhatsApp-Web libraries are rejected (ban risk, against WhatsApp terms).
- **Service:** Node 22 + TypeScript + Fastify in `responder/`, multi-tenant (one profile per business), JSON-file store behind a `Store` class (→ Postgres later).
- **Two-layer replies:** deterministic rules first (greeting/menu buttons, services, handoff keywords, staff commands), then **Claude** with a per-business cached system prompt and a strict JSON output (`reply`, `action`, `request`).
- **Model:** `claude-opus-5-5` at effort `low` by default with server-side refusal fallback; configurable via `ANTHROPIC_MODEL` (e.g. `claude-haiku-5-5` to cut cost) after measuring quality on real chats.
- **Safety by design:** answers only from the profile; handoff topics per business; never medical/dosage advice; bookings/orders are *requests* confirmed by staff; chat goes silent when staff take over; webhook signature verification; per-chat serialization; idempotent message handling.
- **Local simulator** so the whole flow can be demoed and tested without Meta or an API key.

## Consequences
- Needs a public HTTPS host for the webhook (not GitHub Pages): decide hosting before the pilot.
- Staff alerts outside WhatsApp's 24-hour window need an approved template (next step).
- The JSON store is single-instance only; move to Postgres before more than a handful of clients.
