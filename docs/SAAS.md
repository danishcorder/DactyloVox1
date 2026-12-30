# DactyloVox SaaS — operating summary (Plan v2, 30 Dec 2026)

Decision: **B2B accessibility SaaS — patient & Deaf communication for institutions,
free for individuals.** Institutions are the customer; Deaf people and patients are
users we never charge. Consumer subscriptions are not the business. The app
(Android-first + web link for the other side) is the delivery vehicle.

One-liner: DactyloVox lets a patient or Deaf person be understood in Urdu and
English on any phone — by tapping, teaching their own signs, or connecting a
second phone — even when no interpreter is available.

## Packaging & pricing (PKR-first; see `public/pricing.html`)

| Segment | Payer | Offer | Price |
|---|---|---|---|
| Individuals & families | nobody | Full core app, no account | Free forever |
| Hospitals / clinics / rehab | institution, per ward | **Care**: ward profile + PIN, custom phrases, pain/SOS/needs log + ack times, dashboard, Urdu staff training, support | PKR 25,000/ward/month; 60-day free pilot; first 3 reference sites PKR 15,000 for first 3 months |
| Banks, govt counters, universities, hotels | institution, per branch | **Access**: counter QR kit, branch profile, usage reports, training | PKR 15,000/branch/month |
| Deaf schools / NGOs | sponsor/grant or free | **Community** | Free / sponsored |
| Multi-site | institution | **Enterprise/custom** — API/embed, SSO/audit only when built | Custom |

Rules: no $29/$59 consumer tiers; never sell "Planned" features; no accuracy or
Pakistan Sign Language claims; "communication aid, not a medical device or
certified interpreter" everywhere; SOS is an on-device/connected-screen alert,
not an emergency service. AI cost must never scale with free users: offline/rules
first, Groq only where it earns its keep, hard daily budget shared in Postgres
(`lib/budget.js`, `GROQ_DAILY_CAP`).

## What is in code now

- Free individual app (patient board, teach-your-signs, two-phone rooms, Urdu RTL, SOS).
- Institution mode MVP (`public/institutions.html` + `public/institution.mjs`):
  local-first ward/branch profile, PIN device-lock for editing (SHA-256 hash only),
  custom phrases, needs/SOS/pain log with acknowledge + ack time, dashboard stats
  (needs today, SOS today, unacked, median ack), JSON export. English-only page for
  now; data stays on the device — there is no server dashboard or staff accounts yet.
- Pricing page (`public/pricing.html`) with the packaging above; no checkout,
  no invented contact details.
- Shared Groq daily budget in Postgres with in-memory fallback.
- PWA shell + Capacitor scaffold (see `docs/APP.md`).

## Metrics & kill criteria

North star: successful needs/conversations completed per week (acknowledged
patient needs + two-way room conversations with ≥4 messages).
Weekly: active wards/branches, needs/day/ward, SOS ack median time, correction
rate, crash-free sessions, offline share, pilot→paid conversion, support hours/site.

Kill/pivot gates:
- 2 pilots with <5 needs/day/ward after training → wedge is wrong; pivot to Access.
- Sign-recognition correction rate >30% after teach-your-own → lead with board/tap mode.
- No pilot converts by day 90 → do not build iOS/enterprise; fix offer/price first.

90-day targets: 3 paying sites, 500+ free individual users, 15+ retained beta
Deaf/patient testers. Land with the ward, not the boardroom: free pilot → ward
champion (head nurse) → data → admin converts. No discount without a case study.

## Owner actions — NOT done in code (gates)

These need the owner; nothing below is implemented or claimed by this repo:

- [ ] Buy a correct domain (check dactylovox.com / .pk / .app), redirect both
      Vercel URLs, set up company email (hello@ / pilots@). The current marketing
      domain is misspelled and does not link to this system — fix that site separately.
- [ ] In Vercel production: set `GROQ_API_KEY` (AI is rules-fallback until then)
      with `GROQ_DAILY_CAP`, and `CRON_SECRET` for the cleanup cron.
- [ ] Google Play Console account ($25); closed test ≥12 testers × 14 days before
      production release; target API 36. iOS only if Android retention + a paying
      institution demand it ($99/yr).
- [ ] Engage (paid) 1 Deaf consultant and 1 Urdu reviewer; recruit 15–20 beta testers.
- [ ] Book 2 pilot sites (clinic/rehab + Deaf school, e.g. Multan/Lahore) with
      written success criteria; outreach list of 10 sites.
- [ ] Company basics before invoicing: registration (SECP, local advice), trademark
      search, terms/DPA templates, written founder/IP assignment (hackathon-origin IP).
- [ ] Partnerships: Deaf Reach/FESF, Pakistan Association of the Deaf;
      interpreter-escalation conversation with ConnectHear/DeafTawk.
- [ ] Legal review before hospital contracts ("communication aid" positioning).
