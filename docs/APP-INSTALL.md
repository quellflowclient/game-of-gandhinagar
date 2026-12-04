BRO is an installable website (PWA). Android/desktop use the Install app button; iPhone uses Share → Add to Home Screen. Open the installed icon, sign in, then use Menu → App & notifications → Enable notifications. iOS push requires iOS 16.4 or later. The browser controls permission and delivery; BRO cannot grant permission itself.

Production push setup:

1. Apply `supabase/push.sql` to the same project as `supabase/schema.sql`.
2. Generate a single persistent key pair with `npx web-push generate-vapid-keys`. Save `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a real `mailto:` contact or HTTPS site), `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` as server environment variables in Vercel. Never prefix private keys with `VITE_`. Keep the VAPID pair stable after users subscribe.
3. Redeploy. `/api/push` must return `configured:true`; the subscription save verifies the database migration. Sign in on two devices and enable notifications on the recipient device. Background/close that app, then send a message, wave, city chat or call from the other account. Check receipt and tapping the notification. Calls expire after 45 seconds; chat notifications omit private message content.
4. Turn notifications off in the app to remove this device's subscription. Sign-out removes it before ending the session. OS notification settings can revoke browser permission at any time.

No service-role key or VAPID keys were available in the local project during implementation, so closed-app production push needs the setup above. The UI reports this state instead of claiming that delivery is enabled. Installation and in-game alerts do not need those server keys.

The service worker caches the reconnect screen and a bounded set of content-hashed JS/CSS. It never caches private APIs, admin pages or large 3D models. Game navigation checks the network so old HTML cannot pin an outdated release. The game needs internet for the city and multiplayer. A new worker activates after the running game closes.

Mobile uses the same character geometry with 512px color textures, traffic-detail car meshes, bounded resolution and no whole-city GPU pre-upload. Devices still need WebGL 2; blocked graphics or unsupported browsers receive a retry/update explanation. Real iPhone hardware verification is still required for a device-specific Safari process crash.
