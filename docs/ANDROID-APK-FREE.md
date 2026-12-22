# طلباتي (Talabati) — Free Hosting & Android APK Guide

This guide takes **طلباتي (Talabati)** from AI Studio to a live HTTPS URL and a sideloadable Android APK / TWA using **100% free tools** (zero Play Store fee required for phone testing).

---

## 1. Free Web Hosting (Pick Any One)

### Option A: GitHub Pages (Automatic CI/CD)
1. Click the **GitHub** button in AI Studio (or push locally — commands below) to export this project to a GitHub repository.
2. In your GitHub repo, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Push to `main`. `.github/workflows/deploy.yml` runs `npm ci && npm run build` and deploys `dist/` automatically to:
   ```
   https://<your-username>.github.io/<repo-name>/
   ```
   Relative asset paths (`base: './'`) ensure icons, food images, Leaflet tiles, and i18n JSONs work cleanly under the subpath.

### Option B: Cloudflare Pages / Netlify Drop (Instant Drag & Drop)
1. Run `npm run build` locally to generate the `dist/` folder.
2. Drag and drop the `dist/` folder into **Netlify Drop** (`https://app.netlify.com/drop`) or connect your repo to **Cloudflare Pages** (build command: `npm run build`, output directory: `dist`).
3. `public/_redirects` handles SPA fallback automatically.

### Option C: Vercel (Free Hobby Plan)
- Import the GitHub repo into Vercel. `vercel.json` is already configured for SPA fallback rewrites.

---

## 2. Test as an Installed PWA on a Real Phone (Fastest)
- **Android (Chrome):** Open your live HTTPS link → tap the in-app **تثبيت التطبيق / Install app** button (or Chrome menu `⋮` → **Add to Home screen / Install app**).
- **iOS (Safari):** Open the link → tap **Share** → **Add to Home Screen**.

The app launches full-screen (`display: "standalone"`) with the glossy 3D Algerian food-delivery pin icon (no text inside the icon).

---

## 3. Wrap Live URL into a Free Android APK (TWA)

### Method A: PWABuilder (No Coding Required)
1. Open **https://www.pwabuilder.com/** and paste your live HTTPS URL (GitHub Pages / Cloudflare Pages / Vercel).
2. Click **Start** → verify the **Manifest**, **Service Worker**, and **Icons (`192`, `512`, `maskable`)** pass green.
3. Click **Package for stores → Android → Generate Package → Download**.
4. Inside the ZIP, copy the signed `.apk` file to your Android phone, allow **Install unknown apps**, and install to test directly.

### Method B: Bubblewrap CLI (Full Local Control)
```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest https://<your-domain>/manifest.webmanifest
bubblewrap build
# Outputs: app-release-signed.apk
```
Connect your phone via USB with Developer Debugging enabled and install:
```bash
adb install app-release-signed.apk
```

---

## 4. Digital Asset Links Template (`assetlinks.json`)
Once you connect a custom domain (e.g., `https://talabati.dz`) and want to hide the browser URL bar completely inside your TWA/APK, publish this file at:
```
https://<your-domain>/.well-known/assetlinks.json
```
Replace `com.talabati.app` and the SHA-256 fingerprint from your Bubblewrap/PWABuilder signing keystore (`keytool -list -v -keystore android.keystore`):

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.talabati.app",
      "sha256_cert_fingerprints": [
        "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99"
      ]
    }
  }
]
```

Verify your live `assetlinks.json` using:
```
https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://<your-domain>&relation=delegate_permission/common.handle_all_urls
```

---

## 5. Notes on Firebase Keys & Sandbox Safety
- The app ships with a crash-safe `ErrorBoundary` and local sandbox fallback, so opening the APK or deployed URL on a phone **never shows a blank screen** even before pasting live Firebase credentials.
- Before switching off the **Sandbox OTP** toggle, add your deployed domain (e.g., `<your-username>.github.io` or `talabati.dz`) inside **Firebase Console → Authentication → Settings → Authorized domains**.
