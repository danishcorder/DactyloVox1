# DactyloVox: Phase 0 audit and backlog

Date: 2026-12-20. Scope: the repository as cloned (`danishcorder/dactylovox1`, one visible commit, `7564404 Fall back to CPU on hand inference errors`). Nothing was changed except adding this file.

**How to read this.** Every statement is tagged by how I know it:
- **[ran]** I executed it and saw the result.
- **[read]** I read the code; I did not run it.
- **[not checked]** I could not verify it here, and I say what is needed.

Effort scale (engineering time only, not elapsed time with users, lawyers or clinics): **S** ≤ half a day, **M** 1-2 days, **L** 3-5 days, **XL** 1-2 weeks.

---

## 0. Two things to settle before anything else

1. **The repo does not match the brief.** The brief lists `welcome.html`, `app.html`, `how-it-works.html`, `status.html`, `privacy.html`. None exist **[ran]** (all return 404 from the dev server). The frontend is a single `public/index.html` plus `app.js`, `room-ui.js`, `roomclient.mjs`, `strings.mjs`, `core.mjs`, CSS. There is **no privacy page, no status page, no PWA manifest, no service worker, no `robots.txt`, no LICENSE, no CI**. Is this the right repo and branch, or is there a newer version somewhere?
2. **Several privacy and safety statements on the site are not literally true** (section 3). These are the first things I would fix.

---

## 1. What is real, what is fragile, what is only claimed

### Real (works as described)
| Item | Evidence |
|---|---|
| FastAPI API with Groq paths that fall back to rules when no key / model error | 45 Python tests pass, 1 skipped **[ran]** |
| Two-phone rooms: roles from the token not the body, tokens stored as SHA-256 hashes, idempotent `client_id`, receipts, live captions, expiry, cron secret compared with `hmac.compare_digest` | code + in-memory tests **[read][ran]** |
| On-device hand tracking (MediaPipe), k-NN few-shot teaching (30 samples), hold-to-confirm, practice mode, labelled "SIMULATED DEMO" mode | code **[read]**; the camera path itself was not run **[not checked]** |
| Preview / Edit / Send before anything is sent, in the two-phone signer screen | code + smoke test **[read][ran]** |
| Received text is rendered with `textContent` or `esc()`; no HTML injection path found | code **[read]**, smoke test asserts it **[ran]** |
| Graceful degradation: rooms UI hides itself if the database is missing or down | code + smoke test **[read][ran]** |
| No analytics or ad code in the app | grep of all JS/HTML **[ran]** |

### Fragile
| Item | Why |
|---|---|
| **Sign recognition on real cameras** | The starter model is 840 *synthetic* samples (14 signs x 60) from a parametric hand model. The README says its 99% is synthetic only; that is honest. But **every one of the 14 signs has a twin that differs only by thumb pose** (7 pairs: Yes/Good, I/Thank you, Help/Call me, No/I love you, Peace/Doctor, Hello/Water, Please/Food) **[read, `tools/synth.py`]**. The thumb is the least reliable MediaPipe landmark, so real-world confusion is likely. Unmeasured. |
| **Two-phone latency and cost** | Neon is polled once per second per phone; each poll opens a new TLS connection and runs about 5 queries **[read]**. Latency, Neon cold starts and free-tier limits are **[not checked]**. |
| **Rate limiting** | In memory, per serverless instance. And it trusts `X-Forwarded-For` blindly: rotating that header defeated the limit completely (8 of 8 requests succeeded; the same client without spoofing was blocked after 3) **[ran]**. I believe Vercel overwrites that header with the real client IP, so production impact is probably lower, but I have not confirmed that in Vercel's documentation or on the live site **[not checked]** and the per-instance weakness remains. |
| **Neural voice (`edge-tts`)** | An unofficial client for a Microsoft Edge online service **[read]**. Can break without notice; terms of use are doubtful for a commercial pitch (see section 3). |
| **Offline / weak network** | MediaPipe JS+WASM come from `cdn.jsdelivr.net` and the hand model from `storage.googleapis.com` **[read]**. No service worker, so none of it works offline and the camera cannot start without both hosts. |
| **Taught signs live only in `localStorage`** | Clearing browser data loses them. Export exists. |
| **Tests** | One jsdom smoke test **fails** (below). The real-Postgres test path only runs with `TEST_DATABASE_URL`; I had no database, so the production repo class `PgRepo` is **[not checked]**. No CI, so nothing catches regressions. |

**The failing test [ran, 3 of 3 runs]:** `tests/smoke/smoke.mjs` passes 28 checks, then aborts at "first demo word" and never runs the checks after it. The test switches to the Guide tab and then starts the demo; the demo only adds words while the Call tab is active (`app.js`, `startDemo`/`onPred`). My read is that the test is stale after the Guide tab was added, not that the product is broken, but I have not fully root-caused it.

### Only claimed (not backed by the repo)
| Claim | Reality |
|---|---|
| "Only text is shared and it is deleted after 12 hours" (landing, share sheet, menu, `strings.mjs`) | Incomplete and partly untrue; see section 3. |
| "Video, audio and hand landmarks never leave the phone" (README) | Contradicted by the next sentence of the same README (audio goes to a browser vendor or to Groq Whisper). |
| Feedback link labelled "Feedback from Deaf users" | Falls back to `mailto:feedback@dactylovox.example`, a placeholder that goes nowhere **[read]**. There is no consent or feedback process behind it. |
| Learn / Practice "signs" (Hello, Water, Doctor, Food ...) | These are **invented hand shapes**, not PSL or ASL and not from Deaf signers. Presented in a "Learn signs" tab they could teach wrong signs. |
| "~70 million deaf people worldwide (WFD)" in the demo script | Plausible, but no link or citation in the repo. Must be sourced in Phase 5. |

---

## 2. Audit by area

### 2.1 Privacy claims (verified against code)
Data flows found **[read]**:

| Recipient | What it gets | Disclosed today? |
|---|---|---|
| Vercel | all requests, IP addresses, serverless logs, cron | Not named anywhere in the UI |
| Neon | room code, hashed member tokens, role, language, message text (<=400 chars), live caption row, timestamps | Mentioned as "database"; not named in the UI |
| Groq (LLM) | signed words, **the other person's last message as context**, heard text for reply suggestions, coach chat | Named in footer/README only as "Language by Groq"; the context flow is not stated |
| Groq (Whisper) | **audio** when the browser has no speech recognition | README only; contradicts its own first sentence |
| Microsoft (edge-tts, via our `/api/speak`) | **text of every spoken sentence**, in solo and in rooms (the "neural voice" box defaults to on) | **Not disclosed anywhere** |
| Browser vendor speech service | **audio** whenever the Web Speech API is used (in Chrome this is streamed to Google; Safari uses Apple). Please verify against current vendor documentation before it goes on the privacy page | README says "the browser's service" |
| jsDelivr and Google Cloud Storage | the user's IP address at camera start (MediaPipe code and model download) | Not disclosed |

Retention is also overstated. "Deleted after 12 hours" is really: *unreadable after 12 hours*, with rows physically deleted on the **next room creation or the daily 03:00 cron**, whichever comes first. If `CRON_SECRET` is unset the cron endpoint is disabled **[read]**, and with no new rooms nothing purges. Worst case is about 36 hours. Text sent to Groq and Microsoft is outside our 12-hour control entirely, and I have not read their retention terms **[not checked]**.

### 2.2 Safety and honesty of wording
- **SOS can give false reassurance.** In rooms the signer's SOS posts a message and shows "Alert sent / Waiting for help" regardless of whether the other phone is open **[read]**. The other phone only sounds the siren if it is awake and polling; polling pauses when the tab is hidden **[read]**. There is no push notification. A locked phone never rings.
- **No emergency wording in the room screens.** "Not a medical device. Always keep a human fallback" appears only in the solo footer. The two-phone screens, where a patient would actually be, say nothing, and there is no "call your local emergency number" anywhere.
- **Solo mode auto-speaks by default.** "Auto-speak after pause" is checked by default and speaks 3.5 s after the last word **[read]**. A misrecognised sign is spoken aloud with no confirmation. (The two-phone signer screen does have a preview.)
- **The LLM rewrites the user's words.** "Pain" or "Help" go through Groq to become a sentence. The prompt forbids adding facts, but for the voice-loss market a rewritten medical word is a risk. Critical words need a verbatim path.
- `/api/health` and the UI chip say "AI: live", fine; "SIMULATED DEMO" tag is honest and should stay.

### 2.3 Accessibility (WCAG 2.2 AA), partly measured
Good **[read][ran]**: muted text contrast 7.06:1, error text 10.1:1, `:focus-visible` outline, `prefers-reduced-motion` honoured, 48px minimum targets in the two-phone UI, at most 2 flashes per second, banners never sound-only, Urdu/RTL switches `lang` and `dir`.

Failures and gaps found:
- **SOS button: white on `#ff5d73` is 2.97:1** (needs 4.5:1, or 3:1 for non-text); fails 1.4.3/1.4.11 **[ran, computed]**.
- **Dialogs have `aria-modal` but no focus trap and the page behind is not `inert`**; Tab leaves the dialog **[read]**.
- **`#sosView` (solo SOS) is a `div` with a click handler**: not keyboard-operable (2.1.1) **[read]**.
- **Inputs labelled only by placeholder**: `#label`, `#msg` (1.3.1, 3.3.2) **[read]**.
- Tabs use `role="tab"` but no arrow-key navigation or roving tabindex **[read]**.
- **The solo UI is English-only hard-coded text** and sets `lang="en"` even when speaking Urdu. Only the two-phone UI has string tables **[read]**.
- Target size (2.5.8) for small controls like the "x" on custom signs: **[not checked]**, needs measurement.
- No automated accessibility tests exist. jsdom cannot check layout or contrast; this needs Playwright plus axe-core.

### 2.4 Security
- Rate-limit bypass by header spoofing **[ran]**; unauthenticated Groq endpoints mean a determined caller can burn the quota. A spending cap or shared limiter is needed (your decision).
- No security headers at all (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) **[ran]**. Adding CSP needs care: an inline boot script in `index.html`, a dynamic import from jsDelivr and WASM compilation.
- `/api/docs` and `/api/openapi.json` are public **[ran]**. Low risk, easy to close.
- **Anyone with the room code can join as the second person.** There is no creator approval and no "someone joined" confirmation beyond an online indicator. If a link is pasted into a group chat, a stranger can take the seat **[read]**. Codes are 6 characters over a 31-letter alphabet (about 887 million combinations) and joins are rate-limited, so blind guessing is unlikely, but link leakage is the real risk, and in a hospital setting that matters.
- `transcribe` buffers the whole request body before checking its size **[read]**; low risk on Vercel's body limit.
- Imported sign files are validated for length 63 but not for numeric content **[read]**; worst case is a broken local model.
- Good: no CORS (same-origin only), secrets not in git, `.env` ignored, cron secret handled correctly.
- Dependencies are unpinned (`fastapi>=0.110`, etc.); no lock file for Python.

### 2.5 Performance on a cheap Android phone
**Not measured: I have no device and did not run a throttled browser.** What I can say from the code and files:
- Own assets are small: `app.js` 20 KB, `room-ui.js` 36 KB, `strings.mjs` 16 KB, both CSS files 32 KB, `index.html` 23 KB, `seed.json` 310 KB (70 KB gzipped) **[ran]**.
- The heavy parts are third-party and unmeasured: MediaPipe JS + WASM + model. They are re-fetched from two CDNs with no app-level caching.
- Hand inference runs on every animation frame with no throttling **[read]**: likely hot and battery-hungry on weak phones. GPU delegate with CPU fallback exists (recent commit).
- Four always-on timers (60 ms, 500 ms, 700 ms, 1 s) run even when idle.
- Needs: Lighthouse on a throttled profile plus a real low-end device test, with numbers recorded before any claim.

### 2.6 Reliability
Fallbacks for no-Groq and no-DB are real **[ran]**. Missing: error monitoring (without personal data), a status page, any alert when Groq/Neon/edge-tts fail, offline support, and a live-site check that the Vercel deployment matches the repo **[not checked: I do not have the URL]**.

### 2.7 Legal and IP flags (for your decision, not legal advice)
- **No LICENSE file.** Without one, default copyright applies and nobody may legally reuse the code.
- `edge-tts`: unofficial use of a Microsoft service; check terms or replace.
- Bundled `qrcode-generator` is MIT with a Denso Wave notice; keep the notice and list it in a third-party notices file.
- MediaPipe, its hand model and Groq's models/API each have licences and terms to record in a notices file **[not checked]**.
- "DactyloVox" trademark availability **[not checked]**.

---

## 3. Prioritised backlog

### P0: fix before any demo, pitch or pilot
| # | Item | Effort | Needs your decision? |
|---|---|---|---|
| P0-1 | **Make privacy copy true.** Create `public/privacy.html` naming every processor in section 2.1; correct "only text is shared" and "deleted after 12 hours"; fix the README contradiction; link it from landing, share sheet and menu | M | Yes: final wording, contact address, jurisdiction |
| P0-2 | **Disclose or replace `edge-tts`.** Minimum: name Microsoft on the privacy page and make neural voice opt-in | S (disclose) / M (replace) | **Yes: legal and spend** |
| P0-3 | **Safety wording and SOS limit in the two-phone screens**: "Not a medical device. Not an interpreter. In an emergency call your local emergency number"; SOS card says it only alerts the other phone if that phone is open | S | Wording review |
| P0-4 | **Relabel starter signs** as "starter hand shapes, not PSL, not validated with Deaf signers"; add a visible note in Learn/Practice | S | No |
| P0-5 | **Confirm before speaking in solo mode**: turn off auto-speak by default; add a verbatim option that skips the LLM for critical words (Pain, Help, Doctor, Nurse) | M | Yes: changes default behaviour |
| P0-6 | **Repair the failing smoke test and add CI** (GitHub Actions: pytest, jsdom smoke, lint) | M | No |
| P0-7 | **Replace the placeholder feedback address**; rename the link until a consent process exists | S | Yes: which address, who reads it |
| P0-8 | **Add LICENSE and `THIRD_PARTY_NOTICES.md`** | S | **Yes: which licence** |
| P0-9 | Reconcile repo with the brief (the missing pages) | S | Question 1 above |

### P1: next
| # | Item | Effort | Needs your decision? |
|---|---|---|---|
| P1-1 | Rate limiting: trust only the platform's client IP, shared store or WAF rule, hard daily Groq budget | M | **Yes: spend** |
| P1-2 | Security headers and CSP; close `/api/docs`; pin Python dependencies | M | No |
| P1-3 | Room hardening: creator sees "someone joined" and can accept or reject; join window closes after the second person joins | M | Scope |
| P1-4 | Retention made real: purge expired rows on join/poll as well as create and cron; shorten stale `live` rows | S | No |
| P1-5 | Accessibility fixes from 2.3 (SOS contrast, focus trap/inert, labels, keyboard SOS, tabs) plus Playwright + axe-core in CI | L | No |
| P1-6 | i18n for the solo UI: move strings into the string table, fix `lang` | M | Urdu needs native review |
| P1-7 | Performance baseline on a real low-end phone; frame-rate throttling; record numbers | M | Needs a test phone |
| P1-8 | Offline-first PWA: manifest, service worker, self-hosted MediaPipe assets and model (licence check first) | L | Yes: licence check |
| P1-9 | Real-camera accuracy protocol: consent form, capture tool, held-out set, per-sign and per-condition report; redesign vocabulary where signs differ only by thumb | L (tool) + weeks with partners | **Yes: needs Deaf partners and consent text** |
| P1-10 | Error monitoring without personal data; status page | M | Maybe spend |
| P1-11 | Realtime transport instead of 1 Hz polling per phone (options: long-poll, SSE, managed realtime) | L | **Yes: architecture and spend** |

### P2: later
Hide Groq coach until validated; strict import validation; stream-limit transcribe body; target-size audit; tabs ARIA pattern; consolidate idle timers; README tidy; native Urdu review pass; PostgreSQL integration tests in CI against a Neon branch.

---

## 4. Decisions I need from you (legal, privacy, spend, scope)
1. **Repo and branch:** is this the right one? The brief mentions pages that do not exist here.
2. **Privacy:** may patient or pain-related text be sent to Groq at all in the voice-loss mode? Safer default: phrase board and rules only, with the LLM off, for that mode.
3. **Text-to-speech:** disclose `edge-tts`, switch to a licensed provider (costs money), or use browser voices only?
4. **Licence** for the repo (open or all-rights-reserved).
5. **Feedback contact** address and who owns replying.
6. **Spend:** shared rate limiter, error monitoring, realtime service, Vercel plan (cron frequency).
7. **Scope:** OK to change solo-mode defaults (P0-5) and to relabel the starter signs (P0-4)?
8. **Self-hosting MediaPipe assets** for offline use, after I confirm the licences.

## 5. What I did not do
Did not run the camera path, a real Postgres, the live site, Lighthouse or any device test. Did not read `tests/test_rooms.py` or the full smoke script line by line; I ran them. Did not research competitors or PSL terms yet (Phases 1 and 2). Nothing is pushed.

---

## 6. Status after P0 work (branch `p0-fixes`)

Decisions received 2026-12-20: repo confirmed; Groq may process patient text; **browser voices only**; everything else delegated to the product owner (Claude). Delegated choices made: all-rights-reserved licence for now (easy to change), feedback link hidden until a real `FEEDBACK_URL` exists, critical words bypass the LLM, solo auto-speak off by default.

| Item | Status | Notes |
|---|---|---|
| P0-1 Privacy truth | **Done** | `public/privacy.html`, README, in-app line; a test fails if the page and the code drift. Urdu text needs native review. No privacy contact yet (page says so). |
| P0-2 edge-tts | **Done (removed)** | No `/api/speak`, no Microsoft. Browser voice only; notice if the device lacks a voice for the language. Some browser voices are online (disclosed). |
| P0-3 Safety wording + SOS limits | **Done** | Landing, welcome, menu, solo footer; SOS card states it only rings if the other phone is open; persistent banner if the peer is offline. |
| P0-4 Starter signs | **Done** | Labelled "not PSL, not validated with Deaf signers"; Learn tab renamed Practice. |
| P0-5 Confirm before speaking | **Done** | Auto-speak off by default; pain/help/doctor/nurse/medicine/emergency/sos/toilet/breathe never reach the model. |
| P0-6 Smoke test + CI | **Done, CI unverified on GitHub** | The failing test caught a real bug (demo from the Guide tab did nothing); fixed in the app. Local run: 48 passed, 0 skipped. The workflow file is syntax-checked but has not run on GitHub yet. Also fixed: `requirements-dev.txt` lacked numpy. |
| P0-7 Feedback address | **Done** | Link hidden until `FEEDBACK_URL` is set. **There is still no feedback or consent channel**; that is now P1. |
| P0-8 LICENSE + notices | **Done** | Review the MediaPipe model licence line before any self-hosting. |
| P0-9 Missing pages | Resolved by decision | Repo confirmed. `privacy.html` now exists; status page, manifest and service worker remain P1. |

**Still open and not solvable in code:** enable Zero Data Retention in the Groq console (it is an account setting); Urdu strings need a native speaker; real-camera accuracy, Deaf-signer validation and the consent process (P1-9).

---

## 7. Status after Phase 1 Step C (branch `phase1-voice-loss`)

| Item | Status | Notes |
|---|---|---|
| P1-1 Rate limiting | **Done, one gap** | Trusted client IP (`backend/netutil.py`); shared counters in Postgres (migration 004) for AI endpoints and room create/join; hard daily Groq cap (`GROQ_DAILY_CAP`, default 1500 calls) counted before every HTTP call. Gap: polls and messages are still limited per instance (no extra DB round trip per second). Default caps are my assumption, not measured usage. |
| P1-2 Headers, CSP, docs, pins | **Done, one gap** | `backend/security.py` = `vercel.json`; docs closed; deps pinned. Gap: the camera path (MediaPipe from jsDelivr/Google) could not be exercised under the CSP here; use `CSP_REPORT_ONLY=1` first if the camera stops working after a deploy. |
| P1-3 Room hardening | **Done** | Join approval (migration 005). Pending joiners see nothing. |
| P1-4 Retention | **Done** | Purge on create, join, and (throttled) poll; `rate_hits` purged after 2 days. "Shorten stale live rows" not done. |
| P1-5 Accessibility + axe in CI | **Done** | axe-core (WCAG 2.0/2.1/2.2 A+AA rules) runs in real Chromium on every main screen in English and Urdu (landing, sheets, voice tabs, signer, welcome, join prompt, tour, hearing, SOS alert, all five solo tabs): 0 violations. Found and fixed: solo SOS button 2.97:1 contrast (now 5.26:1), Label-in-Name on 4 controls, no focus trap or inert background in dialogs, no arrow keys on solo tabs, SOS alert unable to take focus when a dialog was open. CI installs Chromium and fails if a browser test is skipped. Not covered by axe/automation: screen-reader listening tests (NVDA/VoiceOver/TalkBack), real-device zoom/text-size, and the decorative floating dots that can overlap text. |
| P1-6 Solo UI i18n | **Done, needs native review** | ~140 strings in `SOLO_STR` (English + Urdu) cover the whole solo screen, its messages and the SOS screen; a test fails if any key is missing in either language or English remains on the Urdu screens. Sign labels (Hello, Water...) stay English: they are sign identifiers. All Urdu is unreviewed by a native speaker. |
| P1-7 Performance baseline | Step E | needs a real low-end phone |
| P1-8 Offline PWA | Step E | licence check first |
| P1-9 Accuracy protocol | Step F | needs Deaf partners and consent text |
| P1-10, P1-11 | Not started | spend / architecture decisions |

Deploy order for Phase 1: run `python -m tools.setup_db` (applies 003, 004, 005) BEFORE deploying the new code.
