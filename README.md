# Money & Minutes

A money planner and a digital-detox timer in one app.
All data stays on the phone (localStorage); there is no backend.

One codebase, three ways to use it:

| What | How it's built | Where it goes |
| --- | --- | --- |
| Website + sales page | Vite (`npm run build` → `dist/`) | Cloudflare Pages, via `.github/workflows/deploy-site.yml` |
| iPhone / web app | Same build, `/app/` is an installable PWA | moneyandminutes.online/app/ |
| Android APK | Same code wrapped with Capacitor | GitHub Releases, via `.github/workflows/android.yml` |

## Run locally

```
npm install
npm run dev
```

## Secrets (GitHub → Settings → Secrets and variables → Actions)

- `CLOUDFLARE_API_TOKEN`: a token with the "Cloudflare Pages: Edit" permission
- `CLOUDFLARE_ACCOUNT_ID`: from the Cloudflare dashboard

## Payments

Razorpay Standard Checkout (India, UPI and cards). The page calls `/api/razorpay/order` and `/api/razorpay/verify` in `worker/index.js`.
