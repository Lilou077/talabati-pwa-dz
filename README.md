# طلباتي — Talabati (Free-Tier Hosting Guide)

A lightweight, mobile-first Algerian food-delivery PWA built with React, TypeScript, Vite, Tailwind CSS, Leaflet + OpenStreetMap (free), OSRM routing fallback, Firebase Spark (Auth + Firestore), and client-side QR/TPE/Cash payments.

## Quick Local Run
```bash
npm install
npm run dev
```

## Zero-Cost Hosting Options

### 1. Cloudflare Pages (Free)
- Build command: `npm run build`
- Output directory: `dist`
- SPA fallback is supported automatically on Cloudflare Pages.

### 2. Firebase Hosting — Spark Plan (Free)
```bash
npm install -g firebase-tools
firebase login
firebase init hosting
# Choose dist as public directory and configure as SPA
npm run build
firebase deploy --only hosting,firestore:rules,firestore:indexes
```

### 3. GitHub Pages (Free)
- Build with `npm run build` and publish `dist/` via GitHub Actions.
- For sub-path deployments (`https://<user>.github.io/<repo>/`), set `base: '/<repo>/'` in `vite.config.ts`.

## Firebase Spark Auth Setup
1. **Owner / Super Admin**: Enable **Google** and **Email/Password** in Firebase Auth Console. Add your owner UID document to `/admins/{uid}` or verify your email in `firestore.rules`.
2. **Phone OTP (`+213`)**: In preview/testing, keep the clearly labeled **Sandbox OTP** toggle enabled (code: `123456`). For live SMS OTP, enable **Phone** provider in Firebase Auth Console (Spark free tier includes daily SMS quota) and add your hosting domain under Authorized Domains.
3. No Blaze-only Cloud Functions or paid Google Maps SDKs are required.

## Security Reminder
Review and test `firestore.rules` in the Firebase Rules Playground before opening the app to public production traffic.
