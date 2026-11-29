# Legal assistant proxy — draft, not deployed

This directory is an offline prototype. The Android app still uses its existing Firebase AI Logic path; the proxy and native App Check bridge are not yet connected to it. The configuration deliberately has no public route and contains no Gemini key.

Before deployment, independently verify the following:

- The Workers account remains on the Free plan and the Gemini project is actually on a non-billable free tier; a Worker rate limit is not a billing limit and fallback can make two upstream calls for one question.
- Register and verify Play Integrity for the exact Android app and APK signing certificate. Check the Play Integrity settings for the actual distribution channel; do not weaken security settings without a specific review. Obtain and validate a real App Check token on a supported physical device. App Check tokens are bearer tokens and can be replayed until expiry.
- Review and test abuse controls in the real Worker runtime. The draft uses a shared SQLite Durable Object for global and per-IP quotas and fails closed on missing or unavailable dependencies. Per-IP limits do not identify individual users and can be evaded by changing IP; the quotas here are conservative prototypes, not confirmed Gemini allowances. No Firebase Auth verification is implemented.
- Set a specific allowed app origin and the final Worker route, update the app CSP for that route, and integrate the client and native App Check bridge. Do not accept an arbitrary client-provided endpoint. Verify CORS and the end-to-end request on the distribution APK.
- Supply the Gemini Developer API key only as an encrypted Worker secret, never in the client, repository, build files, CI logs, or APK. Do not enable paid billing or add a payment method.
- Review the source and run the worker, integration, security, Android, and live end-to-end tests. The current offline mock tests do not demonstrate live connectivity or production security. Verify the exact release certificate and CI artifact before distributing any build.
