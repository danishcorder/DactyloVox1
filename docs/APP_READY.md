# DactyloVox — app readiness (research + checklist)

Date: 1 Jan 2027. Goal: installable on a phone from the browser link, Android APK
built on GitHub Actions, then Play Store.

## What similar products do (researched Dec 2026)

| Category | Leaders | What wins | Adopted here |
|---|---|---|---|
| AAC | Proloquo2Go ($249), TD Snap, CoughDrop, Cboard (free) | Offline, core words in consistent places, custom phrases, favourites, natural speech | Offline shell, vocabulary cards, custom phrases, teach-your-own, free core |
| Sign translation | Hand Talk (text→sign avatar), SignAll (recognition/practice) | Quick phrases, practice feedback; none replaces interpreters | Practice + teach workflow, honest limits |
| Patient boards | Ward, Pointalk, SCCM Patient Communicator | Urgent first, huge Yes/No, pain 0–10 + where, partner card, About-me card, press-and-hold, text sizes, night dim | Partner card EN/UR, emergency card on SOS, accessibility settings |
| PWA install | MDN / web.dev criteria | PNG icons 192+512, maskable, manifest id/shortcuts, beforeinstallprompt, iOS instructions | All implemented; SVG-only icons were why no install prompt appeared |

## Readiness checklist

- [x] Installable PWA: PNG + maskable icons, manifest id/shortcuts, Install banner (Android), Add-to-Home-Screen guidance (iPhone), offline page
- [x] Accessibility: text sizes, high contrast, night dim, speech speed, press-and-hold option, skip link, focus visible, aria-live spoken text, reduced motion
- [x] Emergency/About-me card (local only) shown on SOS; partner card EN/UR
- [x] Android debug APK built by GitHub Actions on every push to main (artifact: dactylovox-debug-apk)
- [ ] Signed release AAB + Play Console ($25, closed test 12 testers × 14 days) — needs owner's keystore in GitHub secrets, never committed
- [ ] Native API base URL: bundled app calls /api on its own origin; set a production API base before Play release so rooms/AI work inside the native shell
- [ ] Push notifications (FCM) for SOS/rooms; offline MediaPipe bundle in WebView (spike on a cheap Android)
- [ ] Deferred from research: switch scanning / eye-gaze, cloud sync + supporter accounts, licensed symbol library, text→sign avatar

## Honest limits

Communication aid only — not a medical device, not a certified interpreter,
not Pakistan Sign Language. SOS speaks to people in the room / the connected
phone; it is not an emergency service. AI sentence help needs GROQ_API_KEY in
production; otherwise rules fallback runs and the UI says so.
