# Prototype Plan

## Phase 0 — Discovery (current)
- [x] Repo & workspace set up
- [x] Analyze current site zayoniai.com (`resources/notes/zayoniai-site.md`)
- [ ] Collect remaining founder resources into `resources/inbox/`
- [ ] Fill `00-vision.md` and `01-product.md`
- [ ] Decide service packaging, pricing, and subscriptions (ours vs. client's)
- [ ] Agree on MVP scope
- [ ] Choose tech stack (ADR)

## Phase 1 — Marketing website v2 (current)
- [x] Astro site, AR/EN, home + pricing + 8 service pages (ADR 0002)
- [x] Draft pricing & packaging (ADR 0003, docs/03)
- [x] Tools & subscriptions plan (docs/04)
- [ ] Founders confirm prices & website claims (docs/03 list)
- [ ] Real client names + approved testimonials
- [ ] Lead endpoint (Google Sheet) + analytics
- [ ] Iraqi WhatsApp number (replace +1)
- [ ] Deploy to Cloudflare Pages + point zayoniai.com

## Phase 2 — WhatsApp responder prototype (current)
- [x] Engine, guardrails, WhatsApp Cloud API adapter, simulator, tests (`responder/`, ADR 0004)
- [ ] Meta developer app + test number; public HTTPS host for the webhook
- [ ] Anthropic API key in the server env; measure cost per conversation
- [ ] Pilot with 1 clinic + 1 pharmacy; staff-alert and reminder templates

## Phase 2b — Client platform
- AI assistant on WhatsApp Cloud API (multi-tenant), knowledge base per client, handoff, dashboard
- Scope to be defined with founders

## Phase 3 — MVP / first paying customers
_TBD_
