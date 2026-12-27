# DactyloVox: hands in, voice out

Real-time hand-sign to speech for people with hearing and speech disabilities. Two-way: signs become a natural spoken sentence, and the other person's speech becomes live captions with one-tap smart replies. English and Urdu.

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

## Deploy on Vercel (5 minutes)
1. Push this folder to a GitHub repo (`.env` is git-ignored, never commit your key).
2. On vercel.com choose **Add New, Project**, import the repo. Framework preset: **Other**. No build command.
3. **Storage, Neon** (optional but needed for rooms): in the Vercel dashboard open **Storage / Marketplace, add Neon Postgres** and connect it to the project. Vercel injects `DATABASE_URL` for you; check that it is the **pooled** string (host contains `-pooler`). Otherwise copy the *pooled* connection string from the Neon dashboard.
4. **Settings, Environment Variables**: add `GROQ_API_KEY` (from console.groq.com/keys), `CRON_SECRET` (any long random string; protects the daily cleanup), and optionally `FEEDBACK_URL`, `GROQ_MODEL`, `GROQ_MODEL_SMART`.
5. **Create or update the tables** (run again after every update that adds a file to `migrations/`, and **before** deploying it; `003` adds the voice-loss message kinds, `004` the shared rate-limit counters, `005` join approval) from your machine: `pip install -r requirements.txt`, put the same `DATABASE_URL` in `.env`, then run `python -m tools.setup_db` (applies `migrations/*.sql`, safe to run again).
6. Deploy. Camera and mic need HTTPS, which Vercel provides.

CLI alternative: `npm i -g vercel && vercel --prod`, then `vercel env add GROQ_API_KEY`.

Notes: Vercel serves `public/` from its CDN and runs `app.py` (FastAPI) as the API. `vercel.json` registers a daily cron (`/api/cron/cleanup`) that deletes expired rooms. Taught signs are stored client-side in the browser; only room text goes to Neon. If your key was ever pasted in a chat or screenshot, rotate it.

## Environment variables
| Variable | Needed for | Notes |
|---|---|---|
| `GROQ_DAILY_CAP` | hard cap on HTTP calls to Groq per UTC day, all users together (default 1500). When reached the app behaves as if there were no key | spend ceiling; set to 0 to switch the model off |
| `LLM_IP_DAILY` | AI-backed requests per IP per UTC day (default 300) | |
| `RATE_LIMIT_PER_MIN` | AI-backed requests per IP per minute (default 45) | |
| `TRUSTED_PROXY_HOPS` | only if you self-host behind your own proxy: how many proxies append to `X-Forwarded-For` (on Vercel this is not needed) | without it the header is ignored, so it cannot be spoofed |
| `ENABLE_DOCS=1` | local dev only: serve `/api/docs` (closed otherwise) | |
| `CSP_REPORT_ONLY=1` | send the Content-Security-Policy as report-only (violations are logged in the browser console, nothing is blocked) | use if a new feature is blocked after a deploy |
| `GROQ_API_KEY` | AI sentences, smart replies, coach, Whisper fallback | app still works without it (rule-based fallbacks) |
| `DATABASE_URL` | rooms (two phones) | **Neon pooled** connection string. Missing/unreachable: room UI hidden |
| `CRON_SECRET` | daily cleanup cron | Vercel sends it as `Authorization: Bearer ...`; without it the endpoint is disabled |
| `FEEDBACK_URL` | "Send feedback" link in the menu | `mailto:` or `https:`. The link is hidden until this is set |
| `ROOMS_CREATE_PER_MIN` `ROOMS_POLL_PER_MIN` `ROOMS_MSG_PER_MIN` `ROOMS_LIVE_PER_MIN` | tuning | defaults 10 / 120 / 60 / 240 |
| `DEV_MEMORY_ROOMS=1` | local testing without a database | in-memory, one process, ignored on Vercel |

## Run locally
    python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    cp .env.example .env     # add GROQ_API_KEY
    uvicorn app:app --reload
    # open http://localhost:8000

### Test two devices locally
**Without a database (fastest):** `DEV_MEMORY_ROOMS=1 uvicorn app:app --reload` (Windows PowerShell: `$env:DEV_MEMORY_ROOMS=1; uvicorn app:app --reload`). Open `http://localhost:8000` in window 1 and click **I use signs**; copy the link from the invite sheet into a second window (use a private window so it has its own storage) and it joins as the hearing person. No camera? On the signer window press **Try demo (no camera)** or open the **Signs** list and tap words.

**With Neon:** put the pooled `DATABASE_URL` in `.env`, run `python -m tools.setup_db` once, then `uvicorn app:app --reload` and do the same. Use a Neon *branch* for development.

**Two phones on the deployed site:** see the demo script below. Phones need HTTPS for camera and microphone (Vercel provides it). On a laptop you can also use `localhost`.

## Tests (`pip install -r requirements-dev.txt && pytest -q`)
- Original: API fallbacks, mocked Groq paths, model-fallback retry, rate limiting, validation, seed-model accuracy, JS/Python feature parity.
- **Rooms** (`tests/test_rooms.py`, in-memory fake repo): role assignment both ways, room full, token required (room code alone cannot post or read), role taken from the token not the body, idempotent `client_id`, poll cursor, receipts, live captions, validation, expiry + cleanup + cron secret, separate rate-limit buckets, DB-down behaviour, pooler-safe connection settings, and that text is never rendered as HTML.
- **Real Postgres (optional):** `TEST_DATABASE_URL=postgresql://... pytest tests/test_rooms.py` runs the very same tests against `PgRepo` (use a Neon branch; it cleans up the rooms it creates).
- **jsdom smoke test** (`cd tests/smoke && npm install && npm test`, also run by pytest when installed): boots a dev server and drives a signer window, a hearing window and a solo window: create room, join, signer message appears on the hearing side (and is spoken), hearing caption appears on the signer side, SOS flow, receipts, Urdu/RTL, delete conversation, first-use guide and AI shortcut, and the End demo button (twice-start, Esc, camera start).

## Pre-trained starter model
`public/seed.json` holds 840 synthetic samples (14 signs x 60): Hello, Yes, Good, I, Peace, Please, I love you, Water, Help, No, Thank you, Call me, Doctor, Food. They come from a parametric 21-point hand model (finger curl, splay, thumb pose, roll/tilt, mirroring, noise).

    python -m tools.synth seed    # regenerate
    python -m tools.synth eval    # held-out accuracy and noise sweep

Held-out **synthetic** accuracy is about 99%. This is not a real-camera number: real hands differ, so re-teach any sign that misfires (your samples outweigh the seed). Measure real accuracy before quoting one.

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
