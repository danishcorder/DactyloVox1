# DactyloVox Android app (Capacitor)

The web app in `public/` is the app. Capacitor wraps it for Android; the
PWA (manifest + service worker) covers installable web use. The server
(`server.js`) stays hosted (Vercel) — the app talks to it for rooms/AI,
and the patient board + taught signs work offline from the bundled shell.

## Build steps

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android          # creates android/ (commit it)
npx cap sync android         # after every change in public/
npx cap open android         # Android Studio: run on a device / build AAB
```

`capacitor.config.json` is set: `appId: com.dactylovox.app`, `appName: DactyloVox`, `webDir: public`. Capacitor 7 packages are pinned in `devDependencies`.

## Install on a phone (no store needed)

- **Android (Chrome):** open the live link, tap **Install app** on the banner (or ⋮ menu → Install app). Works offline after install.
- **iPhone (Safari):** Share → **Add to Home Screen**.
- **APK:** GitHub → Actions → **Android APK** → latest run → download `dactylovox-debug-apk`, unzip, install (allow installs from your browser/files app). Debug APK is for testing; Play Store needs a signed AAB with the owner's keystore in GitHub secrets — never commit keys.

See [APP_READY.md](APP_READY.md) for the research basis and readiness checklist.

## Android permissions (android/app/src/main/AndroidManifest.xml)

```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.VIBRATE" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-feature android:name="android.hardware.camera" android:required="false" />
```

Camera/mic are only requested when the user starts them. The patient
board must remain fully usable if both are denied.

## Known gaps before Play submission

- **Offline MediaPipe:** hand/face models + WASM still load from jsDelivr /
  Google Storage at camera start. Bundle them into `public/vendor/` (check
  model licence) and point `app.js` at local paths so signing works offline.
- **API origin:** in the app, `/api/...` calls need the production origin
  (e.g. `https://dactylovox-six.vercel.app`) instead of relative paths;
  add a single `API_BASE` constant rather than scattering URLs.
- **Push SOS:** add FCM (`@capacitor/push-notifications`) so SOS rings a
  locked staff phone; today it only alerts an open phone.
- **Storage:** taught signs/phrases are in WebView localStorage; move to
  Capacitor Preferences/SQLite with export/import before promising durability.
- **Play Console:** $25 one-time account; new personal accounts need a
  closed test with 12+ testers opted in for 14 continuous days before
  production; target API 36. Data Safety form must match `privacy.html`.
- Test on a cheap 2–3 GB RAM Android: camera start time, FPS, heat over
  10 minutes, Urdu TTS voice availability. This is the go/no-go spike.
