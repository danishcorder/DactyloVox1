# DactyloVox: Phase 1 research (competitors, papers, what to build)

Date: 2026-12-20. Method: public pages only, opened with a page reader. Nothing was scraped, downloaded or copied.
Quotes are under 15 words; everything else is paraphrased. No competitor code, assets, screenshots or wording are reused.

## How to read the evidence tags

| Tag | Meaning |
|---|---|
| **P** | Stated on a page I opened (an app-store listing or the company's own site). It is the company's own statement; it is *not* proof it is true. |
| **C** | A claim reported by press, a grant page or a founder interview. A claim, not proof. |
| **R** | A single user review on a store page. Anecdote only. |
| **NV** | Not verified. I could not open a page that says it, so I do not fill the gap from memory. |

Pages I could only see as short excerpts through a search result (not the whole page) are marked **(excerpt)**. Where a source gave me numbers, I record the number *and its date or lack of one*.

## 1. Sources and what I could and could not open

| Source | Opened? | Notes |
|---|---|---|
| psl.org.pk | Yes, home page | Links to dictionary, stories, tutorials; I did **not** open the dictionary, and per Phase 2 rules I will not scrape it. |
| PSL by Deaf Reach (App Store id1619629318) | Yes | Developer-declared privacy label, not verified by Apple. |
| DeafTawk: gulfnews article | Yes (excerpt) | No date shown on the page I got. |
| DeafTawk: App Store, GSMA page, FCDO DevTracker | Yes (excerpts) | Used to cross-check the article; they disagree on numbers (see matrix). |
| ConnectHear (App Store id1545384230) | Yes | Only 2 ratings, so the 5.0 score means nothing. |
| Signer AI (goo.gle/3SoheHr) | Yes | The short link resolved to an App Store listing for "Signer - AI Sign Translator". |
| LetsTalkSign (analyticsindiamag) | **Excerpts only** | I read search excerpts of two articles (2020 and a later one), not the full text. Store listings via AppBrain / AppGoblin (third-party trackers). |
| Nagish (jns.org) | **Excerpt only** | Cross-checked with its App Store listing, a hearing-tech directory, Zero Project and a rebrand page (Nagish is now called Rylo). |
| Hand Talk overview (cacm.acm.org/?p=101555) | Yes, full article | Undated on the page. Also an App Store excerpt. |
| arXiv 2508.12713 | **Abstract page only** | Full paper not read. |
| arXiv 2411.13597v1 | Yes, full text | |

## 2. Competitor notes (what they say, what is only a claim)

**PSL by Deaf Reach (FESF).** A learning and dictionary resource, not a recognition app. P: videos shown with spoken and written English and Urdu, 70+ categories, free, iPhone listing 15.5 MB, last update 1.6 on 10/10/2025, developer says no data collected (unverified by Apple). P: the site offers a "Recommend a word" form so users can request signs, plus partner logos and many testimonials (testimonials are the site's own selection). The listing credits a team of educators, developers and Deaf community leaders; it does not say what testing was done. Takeaway: this is the authority for PSL content; the copyright line says all rights reserved, so our Phase 2 rule (no scraping, no redistribution) is the right call.

**DeafTawk.** Human interpreter marketplace, not AI today. P (App Store excerpt): subscriber app, interpreter app and web portal; video call now or scheduled; subscriber can invite a guest (doctor, tutor, relative), which makes a group call; privacy label lists contact info linked to the user, other types not linked. C (gulfnews, undated): 18,700+ users, about 1,100 interpreters, six "language styles" including Urdu, English, Chinese, Malay; ambition to be a "Google Translate for the deaf". C (GSMA page): as of February 2025, just over 2,400 interpreters, 12,900+ B2B and 208,800 B2C customers served. These figures differ because they are from different dates and I cannot reconcile them, so I quote none as current. P (FCDO DevTracker): a 2021-era grant description says the company planned an AI bot to turn voice or text into sign and a VoIP feature; planned, not shown as shipped. Languages on the App Store listing: English plus Sinhala/Tamil (the listing and the article disagree). Pricing for interpretation: **NV**.

**ConnectHear.** Pakistan online interpreter app. P: "ConnectNow" button for a real-time interpreter in one tap; sign-up claimed in under a minute; one month of free interpretation; a recent update adds a weak-connection warning, light and dark modes. Contact info is linked to the user. Price after the free month: **NV**. Offline: **NV**.

**Signer AI (goo.gle/3SoheHr).** P: ASL to speech and text, 10 gestures at launch, "validated" in version 2.0 (no method or number given), data not collected. P: tells users to read the list of supported gestures first and to use the normal (not selfie) camera. R: one reviewer says it gets 80% wrong and another says it misread a sign; two single reviews prove nothing, but they match the risk of tiny-vocabulary apps. Lesson: a visible "supported signs" list and honest limits.

**LetsTalkSign (DeepVisionTech.AI).** C (2020-2021 interviews, excerpts): two-way, works offline and on low-power devices, adapts to the local sign variant, uses GANs for speech to sign. The founder says sign languages have their own grammar so word-for-word translation does not work. C: one satisfied user quoted by the author. P (store listings via trackers, 2026): 10,000+ installs; the *current* Play description only promises speech/text to **Indian Sign Language (and ASL)** and does not mention recognising signs. So the sign-to-speech and offline claims are old claims I cannot confirm in today's listing: **NV**.

**Nagish (now Rylo).** Not a sign app: live captions for phone calls and in-person talk for deaf and hard-of-hearing people, plus typed-text-to-speech for people who cannot speak on a call. C: founder says deaf people used to decline calls because they could not have a private call (JNS excerpt). P: keep your own phone number, call transcripts saved, "demo calls" so people can practise without pressure, dark mode, multiple languages; privacy statements ("no human involvement") are company claims. C: 20,000+ users in 2023 (Zero Project); over 90% accurate (HLAA webinar page, vendor wording). P (directory): calling needs an internet connection and registration limited to eligible users in the US. Relevant for voice-loss users: their *typed text to speech* idea.

**Hand Talk.** Text and speech to sign with a 3D avatar (Libras, ASL). P (CACM article): signs are produced by people writing rules and example sentences that map to animations, **not** by machine learning; the company reported 6 million monthly translations and 1 million downloads (company figures, undated). P (App Store excerpt): free with in-app purchases. The article also quotes the NAD's chief executive saying products fail when Deaf people do not take part in building them, that video interpreting can be choppy on weak networks, and that SignAloud-style gloves were criticised by the Deaf community for missing non-manual signals. Strong support for our "nothing about us without us" principle.

**arXiv 2508.12713.** Abstract only. A CNN trained on the *Sign Language MNIST* dataset, classifying webcam gestures, then text to speech; reports "high accuracy" without a number in the abstract. Not read in full, so no method claim. Takeaway: a static-image dataset score is not real-camera accuracy.

**arXiv 2411.13597v1 (BRAC University).** Full text read. ASL, two parts: text to sign by looking up 150 word videos and falling back to fingerspelling; sign to text with YOLOv5/v8 (22 classes of phrases) and a small network on MediaPipe hand landmarks (10 classes). Reported 94.94% for the landmark model, 95.6% / 92.8% for YOLO, all on the authors' own split of their own images (no separate people or settings). They say two-hand and similar signs are confused ("Be careful" and "I need help" were both read as "Stop it"). Their table also gives F1 values that do not match the text (e.g. 0.686 for YOLOv8 described elsewhere as a confidence value), so I treat the numbers cautiously. Useful ideas: landmark features cut data needs and hand-size effects; phrase classes about being hurt, thirsty, cold, needing help; confusion reporting per pair.

## 3. Feature matrix

Cell = what the source says, with its tag. "Ours" is checked against *our* repo (`phase1-voice-loss` = `p0-fixes`), not our marketing.

| | Onboarding | Offline | Languages | Avatar vs video | Interpreter fallback | Phrase boards | Pricing | Privacy |
|---|---|---|---|---|---|---|---|---|
| **PSL by Deaf Reach** | NV | NV | English + Urdu videos, P | Video of signers, P | None stated, P | Categories (70+), P; not a phrase board for patients, NV | Free, P | "Data not collected", P (developer-declared) |
| **DeafTawk** | NV | NV | Article says 6 styles incl. Urdu, C; listing says English + Sinhala/Tamil, P | Live video with interpreter, P | **Is** the interpreter service, P | NV | App free; service price NV | Contact info linked, others not linked, P |
| **ConnectHear** | Sign-up "under a minute", P | NV | English listing, P | Live video, P | **Is** the interpreter service, P | NV | 1 month free then NV | Contact info linked, P |
| **Signer AI** | List of supported gestures to read first, P | NV (on-device not stated) | English / ASL only, P | None (recognition), P | None, P | None, P | Free, P | Data not collected, P |
| **LetsTalkSign** | NV | "Without internet", C (2020); not in today's listing | ISL + ASL on Play, P; "any language", C | Animated signing, C | NV | NV | Free app, P | NV |
| **Nagish / Rylo** | Demo calls to practise, P | Calls need internet, P | Several, P (list NV) | n/a (captions) | n/a | Typed text to speech for calls, P | Free for eligible users, C/P | "Private, no human involvement", C |
| **Hand Talk** | NV | NV | Libras + ASL, P | **3D avatar**, rule-based, P | None stated | NV | Free + in-app purchases, P | NV |
| **DactyloVox (ours, today)** | Role picker, welcome screen, first-use guide, help tour button (read from code and README) | **No** (no service worker; MediaPipe from CDNs) | English + Urdu in room screens; **solo screen English only** | Hand-landmark pictograms drawn from our own data, not a signing avatar | **None** (human fallback is "call the emergency number") | Quick-answer pictograms in the signer screen (Yes, No, Wait, Repeat, Slower...) | Free, no billing | `public/privacy.html`, test-enforced drift check |

## 4. What a competitor does better than we do today (honest)

1. **A real interpreter fallback** (DeafTawk, ConnectHear). We have none, and we should not pretend software replaces one.
2. **A supported-signs list and plain limits at launch** (Signer AI). Our Learn/Practice tab labels the starter shapes as not PSL, but the landing page does not list "what works today".
3. **A weak-connection warning** (ConnectHear). We show "Reconnecting..." in rooms only.
4. **Practice without pressure** (Nagish demo calls). We have demo mode and Practice but not for the *hearing or voice-loss* side.
5. **A "request a word" loop** (PSL site). We have no feedback channel at all until a real `FEEDBACK_URL` exists.
6. **Authoritative PSL content.** FESF has real signers and a dictionary; we have invented starter hand shapes. We must never claim PSL coverage.

## 5. Best UX ideas, ranked (what the research supports)

Effort: S <= half day, M 1-2 days, L 3-5 days. Source tag in brackets.

| # | Idea | Source | Effort | Repo files |
|---|---|---|---|---|
| 1 | **Typed text to speech with saved phrases for people who cannot speak** (the core of voice-loss mode) | Nagish's typed-text calling (P) | M | new `public/voice.mjs`, `public/voice-ui.js`, `public/strings.mjs`, `public/index.html`, `public/rooms.css` |
| 2 | **One-tap "supported today" list shown before first use** | Signer AI listing tips (P) | S | `public/index.html`, `public/strings.mjs`, `public/app.js` |
| 3 | **Practice mode for the *other* person**, no pressure, no data sent | Nagish demo calls (P) | M | `public/room-ui.js` (hearing screen), `strings.mjs` |
| 4 | **Weak-connection / offline status chip** everywhere | ConnectHear update notes (P) | S | `public/room-ui.js`, `public/roomclient.mjs`, `strings.mjs` |
| 5 | **Medical phrase classes first**: hurt, thirsty, cold, need help, need bandage | arXiv 2411.13597 class list (P) | S | `public/voice.mjs` phrase seed |
| 6 | **Report confusion per sign pair, not one global accuracy** | arXiv 2411.13597 text (P) | M | new `tools/eval_signs.py` (Step F) |
| 7 | **Rules + hand-authored data beat a model you cannot validate** for fixed phrases | Hand Talk method (P) | S | critical-word path already in `backend/llm.py`; keep verbatim |
| 8 | **Landmarks, not pixels**, so hand size and background matter less | arXiv 2411.13597 (P) | already done | `public/core.mjs` |
| 9 | **Request-a-sign form** (collected only with consent, local file until we have a channel) | PSL site (P) | M | Step F consent page |
| 10 | **Honest "who made this and who tested it" note** | CACM NAD quotes (P), PSL partner page (P) | S | `public/privacy.html`, `public/index.html` |

Ideas I considered and **rejected**: video interpreter calls (cost, privacy, human staffing: not our product); a signing avatar (needs Deaf signers to author and approve every sign, not possible in this phase); any quoted user number or accuracy (no source of our own).

## 6. Our differentiators: real today, planned, or only claimed

Checked against the code in this branch, not the README.

| Claim | Status | Evidence |
|---|---|---|
| Hand tracking runs on the device; no video uploaded | **Real** | MediaPipe in the browser; no route accepts video. (Audio can reach `/api/transcribe` only as a speech-recognition fallback; disclosed in `privacy.html`.) Code and model are fetched from jsDelivr / Google, which see the IP address (listed in `privacy.html`). |
| Few-shot teaching of personal signs | **Real** (camera path unmeasured) | `public/core.mjs` k-NN, 30 samples, stored in `localStorage`. |
| Two phones, one conversation, roles per phone | **Real** | `backend/rooms*.py`, tested. Polling every second per phone; cost and latency unmeasured. |
| Confirm before anything is spoken | **Real** | Preview / Edit / Send in rooms; solo auto-speak off by default. |
| Critical words never go to the LLM | **Real** | Verbatim path for pain, help, doctor, nurse, medicine, emergency, sos, toilet, breathe. |
| Urdu and English | **Partly real** | Room screens: yes (`strings.mjs`). Solo screen: English only (audit P1-6). Urdu text needs native review. |
| SOS | **Real but limited** | Rings the other phone only if it is open and awake; wording says so. |
| Works offline / on weak networks | **Planned** (Step E) | No service worker or manifest today; camera needs two CDNs. |
| Works for voice loss | **Planned** (Step A) | Solo screen is built for signers. |
| Recognition accuracy on real cameras | **Unknown** | Starter model is synthetic; every starter sign has a thumb-only twin. Nothing is measured, so no number is quoted anywhere. |
| PSL support | **Not true today** | Starter shapes are invented; page says so. Do not claim PSL until Deaf signers validate signs. |
| Tested with / approved by Deaf users | **Not true** | No such testing exists. Must stay unclaimed. |

## 7. What this means for the build

1. Voice loss is the right first build: nobody in this set offers an *offline-capable, text-free, one-tap, caregiver-alerting* board for temporary voice loss. Nagish proves the typed-text-to-speech need on calls, but in-person bedside use with pain reporting and a staff view is not something I found in these sources. "Not found in these sources" is **not** the same as "nobody does it": I did not survey the whole market.
2. Keep the LLM out of anything clinical. Hand Talk's rule-and-example method is a reminder that fixed phrases are safer than generated ones.
3. Competitor figures stay out of our pitch unless dated and linked. Our pitch can use only what we measure.
4. Everything Urdu in the new screens is flagged for native review.

## 8. Open questions I could not answer from public pages

- Offline behaviour, pricing and privacy of PSL, ConnectHear and Hand Talk beyond store labels (NV).
- Whether any app in the set was designed or tested with Deaf signers (only Hand Talk and PSL material hints at team make-up; none documents a test).
- Whether LetsTalkSign still does sign recognition today.

## 9. Which researched idea was adopted, and where it came from (Step B)

| Idea (section 5 #) | Source | Done | Where |
|---|---|---|---|
| #1 Typed text and saved phrases for people who cannot speak | Nagish listing (P) | Yes (Step A) | `public/voice.mjs`, `voice-ui.js` |
| #5 Medical phrase classes first (pain, help, breathing, medicine, doctor) | arXiv 2411.13597 class list (P) | Yes (Step A) | `TILES` / `PHRASES` in `public/voice.mjs` |
| #7 Fixed phrases are never rewritten by a model | Hand Talk method (CACM, P) | Yes (Step A) | `voice.mjs` has no network code; tested |
| #2 "What works today" list before first use | Signer AI listing tip to read the supported gestures first (P) | Yes (Step B) | landing link, `#shToday`, `strings.mjs` `today_*` |
| #10 Honest note on who tested it | CACM / NAD quotes (P) | Yes (Step B) | line 4 of `#shToday`: not tested with or approved by Deaf people or medical staff |
| #4 Weak-connection notice | ConnectHear update notes (P) | Partly (Step B) | voice screen shows "No internet" notice; staff-offline warning (Step A). Room screens already had Reconnecting. |
| #3 Practice mode for the hearing / staff side | Nagish demo calls (P) | **Not done** | Medium effort; deferred. |
| #6 Per-sign confusion reporting | arXiv 2411.13597 (P) | **Planned** | Step F (`tools/eval_signs.py`) |
| #9 Request-a-sign form | PSL site (P) | **Planned** | Step F, with consent |
