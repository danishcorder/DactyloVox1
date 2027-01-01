# DactyloVox: hands in, voice out

Real-time hand-sign to speech for people with hearing and speech disabilities. Two-way: signs become a natural spoken sentence, and the other person's speech becomes live captions with one-tap smart replies. English and Urdu.

**Business model:** B2B accessibility SaaS — free forever for individuals, paid per ward/branch by institutions. See [pricing](public/pricing.html) (served at `/pricing.html`), [institution mode](public/institutions.html) (`/institutions.html`: local-first ward/branch profile, custom phrases, needs/SOS/pain log with ack times), and the operating plan in [docs/SAAS.md](docs/SAAS.md).

**AI status, honestly:** AI sentence building/replies/coach run on Groq **only when `GROQ_API_KEY` is set on the server**; until it is set in production, the app uses rule-based fallbacks and labels itself accordingly ("AI: offline mode (rules)"). Critical words (pain, help, doctor…) always bypass the model. Groq use is capped by a hard daily budget shared across instances in Postgres (`GROQ_DAILY_CAP`, `lib/budget.js`).

## New: two people, two phones
A Deaf (signing) person and a hearing person talk through **their own phones**, each with an interface built for them.
- **Signer screen (visual first):** huge live captions, a hand-framing guide with distance and light hints, a big hold-to-confirm ring, a **sentence preview with Edit / Send / Cancel** before anything is sent, "Wrong? Tap to fix" on every recognised word, quick pictogram buttons (Yes, No, Wait, Repeat, Slower, Write it, I am Deaf), animated hand pictograms for every sign, visual + vibration alerts (never sound only, max 2 flashes per second, steady banner under reduced motion), simple-words mode and Urdu (RTL).
- **Hearing screen (no camera):** huge microphone button, a text box, "I heard: ..." with Edit before sending, "They are signing..." with the live words, incoming sentences shown big and spoken (English/Urdu), a one-time coaching card, text-size slider.
- **Shared safety:** SOS goes full-screen on the other phone with vibration and a loud tone until they tap "I am helping", then the signer sees "Help is coming". Sent / Delivered / Seen receipts.
- **Join in two taps:** the creator shows a QR code / link (`/?room=ABC123`); the joiner automatically gets the opposite role.
- If `DATABASE_URL` is missing or the database is down, the room UI is hidden and the single-device app remains available.

## What makes it different
- **Few-shot learning:** teach any sign in ~10 seconds (3-2-1 countdown, 30 samples). Personal signs, regional variants and limited motor control all work. Signs live in the user's own browser; export/import to share.
- **Groq-fast AI sentence builder:** `Water, Please` becomes "Could I have some water, please?", and it replies in context to what the other person just said.
- **Two-way conversation:** live captions (browser speech recognition, with Groq Whisper fallback), plus 3 AI-suggested one-tap replies.
- **First-use guide:** new single-device users land on a step-by-step guide, with Call, Teach, Learn and AI Coach tabs plus a persistent AI shortcut.
- **Urdu + English** speech and text, spoken with the browser's own voices (availability of an Urdu voice depends on the device).
- **SOS button:** one tap speaks an emergency message and flashes the screen.
- **Practice mode:** gamified sign trainer (score, streak). **AI Coach:** what to teach first, practice plans.
- **Private by design:** hand tracking (MediaPipe) runs on-device. No video is ever uploaded. Short text goes to our API and, for sentence building, to Groq. See [privacy](public/privacy.html) for every processor.
- **Never dies on stage:** no key, no internet to the LLM, or a renamed model, and it falls back to rules. A **demo mode** (no camera) and tap-to-say vocabulary cards work even if the camera or Wi-Fi misbehaves.

## Architecture
```mermaid
flowchart LR
  Cam[Webcam] --> MP[MediaPipe hand landmarks, on-device]
  MP --> F[63-d features: wrist-centred, palm-scaled, roll-normalised]
  F --> K[k-NN few-shot classifier + rule fallback]
  K --> H[hold-to-confirm 0.4 s]
  H --> W[words]
  W --> API[/api/polish - Groq/]
  API --> TTS[browser voice]
  Mic[Their voice] --> SR[Web Speech or /api/transcribe - Groq Whisper] --> Cap[live captions]
  Cap --> Sug[/api/suggest - Groq/] --> TTS
```

## Stack
Node 22 + Express 5 (`server.js`, `lib/`), vanilla JS frontend in `public/` (no build step), Postgres (Neon) for two-phone rooms with an in-memory fallback, Groq for AI sentences/replies/coach and Whisper captions fallback, MediaPipe Tasks Vision in the browser for on-device hand/face tracking. The room tables are created automatically on first use (`lib/rooms.js`); there are no migrations to run.

## Deploy on Vercel
1. Import the repo on vercel.com. Framework preset: **Other**. No build command. `vercel.json` routes all traffic to `server.js` and registers a daily cron (`0 3 * * *`) hitting `/api/cron/cleanup` to delete expired rooms.
2. **Neon Postgres** (needed for two-phone rooms): add it from Vercel Storage/Marketplace and connect it, or set `DATABASE_URL` to the **pooled** connection string (host contains `-pooler`). Without it, rooms use an ephemeral in-memory store and may not survive across serverless instances.
3. **Environment variables**: set `GROQ_API_KEY` (AI features; without it the app runs on rule-based fallbacks and says so), `CRON_SECRET` (long random string; Vercel sends it as `Authorization: Bearer <secret>` to the cleanup cron — without it that endpoint is disabled), and optionally `FEEDBACK_URL`, `GROQ_MODEL`, `GROQ_MODEL_SMART`.
4. Deploy. Camera and microphone need HTTPS, which Vercel provides.

## Environment variables
| Variable | Needed for | Notes |
|---|---|---|
| `GROQ_API_KEY` | AI sentences, smart replies, coach, Whisper fallback | optional; rule fallbacks otherwise |
| `DATABASE_URL` (or `POSTGRES_URL` / `NEON_DATABASE_URL`) | two-phone rooms | Neon pooled string; missing = in-memory rooms |
| `CRON_SECRET` | daily expired-room cleanup | endpoint disabled without it |
| `PORT` | local server port | default 3000 |
| `GROQ_DAILY_CAP` | hard cap on Groq calls per UTC day (default 1500) | shared across instances via Postgres `budget_counters` when `DATABASE_URL` is set, in-memory fallback otherwise; set 0 to switch the model off |
| `LLM_IP_DAILY` / `RATE_LIMIT_PER_MIN` | per-IP AI limits (defaults 300/day, 45/min) | in-memory, per instance |
| `ROOMS_CREATE_PER_MIN` `ROOMS_POLL_PER_MIN` `ROOMS_MSG_PER_MIN` `ROOMS_LIVE_PER_MIN` | room rate-limit tuning | defaults 60 / 180 / 120 / 240 |
| `FEEDBACK_URL` | "Send feedback" menu link | hidden until set |
| `GROQ_MODEL` / `GROQ_MODEL_SMART` | model overrides | defaults in `lib/llm.js` |
| `CSP_REPORT_ONLY=1` | report-only Content-Security-Policy | debugging aid |
| `TRUSTED_PROXY_HOPS` | self-hosting behind your own proxy only | not needed on Vercel |

## Run locally
    npm install
    cp .env.example .env     # optional: add GROQ_API_KEY / DATABASE_URL
    npm start                # node server.js
    # open http://localhost:3000

Without `DATABASE_URL`, rooms run in-memory (one process) — enough to test two windows locally: open the site, choose **I use signs**, copy the invite link into a private window, and it joins as the hearing person. No camera? Use **Try demo (no camera)** or tap vocabulary cards. Phones need HTTPS for camera/mic, so test those on the deployed site.

## App (PWA + Android)
The site is an installable PWA (PNG icons, manifest shortcuts, Install banner on Android, Add-to-Home-Screen guidance on iPhone): open the live link on a phone and tap **Install app**. `public/sw.js` precaches the app shell (never `/api/`), so the patient board and taught signs open offline. Accessibility pack: text sizes, high contrast, night dim, speech speed, press-and-hold option, emergency card on SOS, partner card EN/UR. Android APK builds automatically on GitHub Actions (`.github/workflows/android.yml`, Capacitor); see [docs/APP.md](docs/APP.md) and [docs/APP_READY.md](docs/APP_READY.md).

## Tests
    npm test                 # unit tests, no extra deps

Unit tests cover the k-NN/feature core (`tests/core.test.mjs`), the voice-loss board and pain templates (`tests/voice.test.mjs`), LLM fallbacks and the critical-word verbatim bypass with no API key (`tests/llm.test.mjs`), QR invite rendering (`tests/qr.test.mjs`), institution-mode logic (`tests/institution.test.mjs`), and the shared Groq budget (`tests/budget.test.mjs`). CI also syntax-checks every JS file and verifies English/Urdu string parity. Camera, microphone, and real-Postgres flows still need manual/device testing.

## Pre-trained starter model
`public/seed.json` holds 840 synthetic samples (14 signs x 60): Hello, Yes, Good, I, Peace, Please, I love you, Water, Help, No, Thank you, Call me, Doctor, Food, from a parametric 21-point hand model. These are **starter hand shapes for testing — not Pakistan Sign Language** and not validated with Deaf signers. Synthetic accuracy is not a real-camera number: re-teach any sign that misfires (your samples outweigh the seed), and measure real accuracy before quoting one.

## Two-phone demo script (3 minutes)
1. Phone A (signer): open the site, tap the **hand** card (**I use signs**). Tap **Start camera**. An invite sheet shows a QR code.
2. Phone B (hearing): scan the QR code. It shows a one-screen welcome ("You hear and speak"), tap **Start**. Both phones show Connected and the other person online.
3. Phone A: sign *Hello*, *I*, *Water*. Phone B shows "They are signing..." with the live words. Tap **Done**, check the sentence, **Send**. Phone B shows it big and speaks it.
4. Phone B: tap the big microphone and say "Do you need water?". Phone A shows the words live, then the caption with a flash, a banner and a vibration, plus 3 smart replies. Tap one.
5. Phone A: tap **SOS**. Phone B goes full-screen red with a tone and vibration; tap **I am helping**. Phone A shows "Help is coming".
6. Menu on either phone: **Delete this conversation now**. Both phones return to the start screen.

## 3-minute demo script (single device)
1. (20 s) Problem: ~70 million deaf people worldwide (WFD); most tools lock you into a fixed vocabulary and English.
2. (40 s) Start camera. Sign Hello, I, Water, Please. Watch the ring fill, the words chip in, then the AI turns them into a sentence and speaks it.
3. (40 s) **Teach** a brand-new sign live (3-2-1, rotate) and use it immediately: the few-shot moment.
4. (30 s) Tap **Listen**, have a teammate ask a question: live captions plus 3 smart replies; tap one.
5. (20 s) Switch to **Urdu**; speak a sentence. Hit **SOS**.
6. (20 s) Privacy (video never leaves the device), the Groq latency, roadmap.

## Privacy
The full, user-facing statement is `public/privacy.html` (served at `/privacy.html`). Summary, checked against the code:
- **Camera video and hand landmarks never leave the phone.** Hand tracking runs on-device. The MediaPipe library and model are downloaded from jsDelivr and Google Cloud Storage, which see the user's IP address.
- **Text is processed by:** Vercel (hosting, logs), Neon (room text, hashed member tokens), and **Groq** (sentence building, reply suggestions, AI Coach; the other person's last message is sent as context). Words such as pain, help, doctor and nurse are never sent to the model.
- **Audio** goes to the browser's own speech-recognition service when one exists (for example Google in Chrome), otherwise to Groq Whisper. DactyloVox does not store audio.
- **Speech output** uses the browser's voices only; no voice service is called by us. Some browsers offer online voices run by the browser vendor.
- Rooms expire **12 hours** after creation and are unreadable afterwards. Rows are physically deleted on the next room creation or by the daily cron (worst case about 36 hours), or at once with **Delete this conversation now**. Member tokens are stored only as SHA-256 hashes. The 6-character room code alone cannot post or read, but anyone with the code can take a free seat.
- No accounts, no analytics. Interim captions are kept in one row per person that is overwritten, never in the message history.
- Groq's own retention terms apply to what Groq receives (default no retention for inference, up to 30 days in abuse/reliability logs, Zero Data Retention available in the Groq console). **Recommended: enable Zero Data Retention in the Groq console for this project's key.**

## Honest limits and roadmap
- **About 1 second latency** because Neon is polled, not pushed (1 s while a tab is visible, 3 s after 30 s of silence, paused when hidden). Live captions are throttled to about 2 updates per second.
- Text is stored for up to 12 hours (and visible to the project's database owner). Do not use for confidential conversations. The rate limits are per warm serverless instance (best effort).
- A phone that is locked or in the background stops polling, so the other person sees it as away and messages arrive when it returns.
- "Seen" means the message was shown while the screen was visible, not that it was read.
- Signs are static hand shapes of one hand, not a full sign language. The new interface has been tested with automated tests only; it needs usability testing with Deaf users (use the feedback link) before real-world reliance, and the Urdu strings need a native review.
- Hearing-side tones and speech depend on the browser: iOS needs a tap first, which the Start / mic buttons provide.
Static hand shapes only (no motion signs yet), one hand, and not a full sign language. Next: sequence model (LSTM/transformer over landmark frames) for dynamic signs, a Pakistan Sign Language dataset with the deaf community, two hands, a mobile PWA, and a user study with interpreters.
