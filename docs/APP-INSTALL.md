BRO is an installable website (PWA). Android/desktop use the Install app button; iPhone uses Share → Add to Home Screen. Open the installed icon, sign in, then use Menu → App & notifications → Enable notifications. iOS push requires iOS 16.4 or later. The browser controls permission and delivery; BRO cannot grant permission itself.

Production push setup:

1. Apply `supabase/push.sql` to the same project as `supabase/schema.sql`.
2. Generate a single persistent key pair with `npx web-push generate-vapid-keys`. Save `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a real `mailto:` contact or HTTPS site), `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` as server environment variables in Vercel. Never prefix private keys with `VITE_`. Keep the VAPID pair stable after users subscribe.
3. Redeploy. `/api/push` must return `configured:true`; the subscription save verifies the database migration. Sign in on two devices and enable notifications on the recipient device. Background/close that app, then send a message, wave, city chat or call from the other account. Check receipt and tapping the notification. Calls expire after 45 seconds; chat notifications omit private message content.
4. Turn notifications off in the app to remove this device's subscription. Sign-out removes it before ending the session. OS notification settings can revoke browser permission at any time.

Production notification configuration was installed on 2026-12-08. The persistent VAPID pair and server key are stored in Vercel; the dispatch credential is also in Supabase Vault. `node scripts/setup-notifications.mjs` can repeat the setup while preserving existing VAPID keys and credentials. It authenticates readable SMTP credentials without sending a test email, preserves protected values, and prints credential names only. The normal Vercel production deployment activates changes to the server routes.

Private messages and incoming calls are queued by database triggers, so delivery does not depend on the sender keeping a browser open. `supabase/notifications.sql` adds `messages.read_at`, a server-only job queue, authenticated recipient read receipts, retry leases and the minute-resolution `bro-unread-notifications` cron job. Do not backfill old messages into this queue. By default a fresh message creates an immediate push and two phone reminders; the admin controls can change or disable those stages. Cron delivers at the next minute check, subject to provider availability/retry. Each recipient's visible conversation marks only displayed incoming messages read, cancelling its queued reminders. Hidden/background conversations are not marked read. Email is not used for unread-message reminders, and phone banners omit the private message body.
Apply `supabase/notification-admin.sql` after it to enable the `/admin/notifications` controls. Admins can turn message/call push delivery on or off, change the first and second phone-reminder delays, and send a custom notification to subscribed devices.

While BRO is open, incoming calls play a louder repeating ring until accepted, declined, ended or expired (45 seconds), and messages play a short chime. Browser audio requires an earlier tap/key interaction. The game's Sound Off switch mutes these tones. Phone-bar notifications use an audible OS alert, longer call vibration and a persistent call card where supported. Browsers do not provide a portable custom notification-sound API: a closed website cannot force a continuous native phone ringtone or override silent/Focus modes. iPhone still needs the installed Home Screen app and notification permission; Android needs notification permission for the browser/app.

The dispatcher is `/api/notifications`. POST requires the Vault/Vercel dispatch credential, never a browser token. It rechecks unread state, blocks and call expiry immediately before phone delivery. Unread private messages use an immediate phone push plus two admin-configurable phone reminders; reading the chat cancels pending jobs. Email is not used for unread-message reminders. Transient push failures are retried with backoff. `test:notifications` covers tones, ring cancellation/muting/expiry, recipient authorization, completed-job deduplication, two reminder stages and service-worker behavior. Real phone notification delivery still requires a recipient device to allow notifications.

Post-deployment checks returned `configured:true` from `/api/push`; unauthorized dispatcher POST returned 401. Read-only database checks confirmed the cron job is active, queue/dispatch access is private, read receipts require authentication, Vault is connected, no QA accounts remain, and the existing scheduled dispatcher returned HTTP 200. A manual production dispatch probe was rejected by automatic approval review because it could notify real users; no manual test delivery was triggered.

The compatibility `verify_email` action now reports email delivery disabled and claims no jobs. The scheduler remains active every minute, and Vault points to https://www.beyond-reality.online/api/notifications. After moving to this origin, users must enable phone notifications there; browser permissions are specific to each origin.

The service worker caches the app shell and every same-origin game asset that is
successfully used, including the map, models, audio, images and Vite chunks. It
never caches private APIs or admin pages. Navigation checks the network first,
then opens the cached shell when offline; after the first complete online load,
the installed app can reopen the cached city without a connection. Sign-in,
multiplayer, calls, live weather and notifications still need internet. A new
worker activates after the running game closes.

Mobile uses the same character geometry with 512px color textures, traffic-detail car meshes, bounded resolution and no whole-city GPU pre-upload. Devices still need WebGL 2; blocked graphics or unsupported browsers receive a retry/update explanation. Real iPhone hardware verification is still required for a device-specific Safari process crash.
