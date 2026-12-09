# Voice with Vercel + Render

This option uses the existing Vercel game, the existing Supabase account and a
small Render web service. It does not require Cloudflare or another voice vendor.
It replaces WebRTC media with encrypted audio over secure WebSockets when
VITE_VOICE_RELAY_URL is set. Existing call and table permissions stay in Supabase;
no SQL migration is needed.

## Deploy the relay on Render

The code must first be available on the Git branch connected to Render.

1. In Render, create a **Web Service** from this repository, or create a Blueprint
   using the repository's render.yaml. Keep the repository root as the root directory.
2. Select **Node**, the **Free** instance plan, and these commands:
   - Build: npm ci --prefix relay --omit=dev
   - Start: node relay/server.mjs
   - Health check: /health
3. Set VOICE_ALLOWED_ORIGINS to the exact game origins:
   https://www.beyond-reality.online,https://beyond-reality.online
   Use a comma-separated list for additional approved origins. Do not include a
   path or trailing slash. Add a preview URL explicitly if testing a Vercel preview.
4. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to the same public Supabase
   project used by Vercel. The publishable key is safe for this server; never put
   a service-role key in the relay.
5. Set NODE_VERSION to 22. VOICE_MAX_CLIENTS defaults to 80 relay connections;
   this is a voice relay resource limit, not a game account/player limit.
6. Deploy and confirm https://YOUR-SERVICE.onrender.com/health returns {"ok":true,"movement":1}.

The relay defaults to the same public Supabase project as the game. If using a
different project, set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY on Render to the
same public project values used by Vercel. A service-role key is not needed.

## Enable the relay on Vercel

In the game project's environment variables, add:

    VITE_VOICE_RELAY_URL=wss://YOUR-SERVICE.onrender.com/voice

Set it for the intended deployment environment and redeploy the game. This is a
public server URL, not a password. No TURN keys are required in this mode.
Both players must reload the new version; the two media transports cannot talk
to each other. The client wakes a sleeping Render service through `/health`
before opening the WebSocket. To restore the previous WebRTC path, remove this
variable and redeploy.

## Check on real devices

1. Use two verified, signed-in accounts. On each phone allow the microphone only
   after starting, accepting or joining voice.
2. Put one phone on Wi-Fi and the other on mobile data. Accept a direct call and
   check that both players hear each other.
3. Check mute/unmute, End call, declining a call, signing out during a call, and
   disconnecting/reconnecting one phone's network.
4. Sit in the same table circle and join table voice. Check a late joiner and
   leaving/standing up. A user who is not seated there must be rejected.
5. Check Android Chrome and iPhone Safari, including the Enable audio button
   after browser autoplay blocking. Background/locked-phone audio is not assured.

## Free hosting and tradeoffs

Render Free services sleep after 15 minutes without inbound HTTP requests or
WebSocket messages. The first connection after sleep can take about a minute.
During active voice, real audio/authentication messages keep the service active.
The repository includes an optional GitHub Actions health job at
`.github/workflows/render-relay-health.yml`: add the repository secret
`RENDER_HEALTH_URL=https://YOUR-SERVICE.onrender.com/health` for a 10-minute
warm-up ping. This spends inbound traffic and free instance hours; it is not a
production uptime guarantee. A paid Render plan is the reliable way to avoid
sleep and cold-start delays.
Render may restart free services and enforces free instance hours and outbound
bandwidth limits. Render documents that bandwidth overage can be billed when a
payment method is present; without one, free services can be suspended instead.
Check your workspace's included usage and billing settings. There is no promise
of unlimited or always-on free voice.

This transport uses 16 kHz mono IMA ADPCM, 40 ms blocks and a bounded playback
buffer. TCP congestion can delay audio more than WebRTC. Two continuously
transmitting players produce about 67 MB/hour of relay outbound payload before
WebSocket/TLS overhead. Group usage grows with each sender/recipient pair.
Monitor Render usage; use a small pilot before enabling a large audience.

Microphones start only on user action and stop when the session ends. The relay
validates the Supabase session and accepted-call participants or the live sitting
lease, then revalidates access during the connection. Audio is encrypted in the
browser with ephemeral ECDH/AES-GCM keys exchanged through existing signalling;
the relay forwards encrypted frames without recording or logging audio or tokens.
Replay/tamper checks, frame/rate limits, explicit allowed origins and bounded
network/playback queues are included.

## Local checks

    npm run test:render-voice
    npm run test:voice
    npm run test:voice-room
    npm run build

The Render suite uses synthetic audio and fake accounts, including real local
WebSocket routing. It does not certify real-phone sound quality, production
latency, free-tier capacity or the hosted Supabase configuration.

References:
- https://render.com/docs/websocket
- https://render.com/docs/free
- https://render.com/docs/blueprint-spec

## Nearby multiplayer movement on the same service

The relay also serves `/movement`. The game derives that endpoint from
`VITE_VOICE_RELAY_URL`, so the existing Vercel setting automatically enables
fast movement when the updated Render service is deployed. An optional
`VITE_MULTIPLAYER_URL=wss://YOUR-SERVICE.onrender.com/movement` overrides it.
The service must use the repository root: it imports the shared pose protocol
and public Supabase project configuration from `src/`.

After pulling this change, deploy the latest commit on the existing Render
service, then reload both game clients. The supplied blueprint now uses
`autoDeployTrigger: commit`; if the existing service still shows Auto-Deploy
Off in Render, turn it on or run a manual deploy once. `/health` must return
`{"ok":true,"movement":1}`.
No SQL migration, extra account or service-role credential is needed.

Signed-in players send compact movement poses at up to 10 Hz, including
walking speed, facing, jump height, activity, wave counter and vehicle type.
The server validates the JWT, verified email, visible profile and recipient's
existing Supabase roster. Both sides must be permitted to see one another.
It relays players within 220 virtual metres, capped at the nearest 16 per
phone or 40 per PC. Rendering caps are separate from account limits.

`MOVEMENT_MAX_CLIENTS` defaults to 200 concurrent fast-movement connections
(maximum configurable value 1000); this is a resource guard, not a measured
free-tier capacity guarantee. The existing database presence path remains
available if the relay is sleeping or unavailable. It has a slower cadence.
The client reconnects automatically and keeps recent database snapshots from
overwriting fresh socket poses. Supabase permissions are revalidated during
the session; changes made on another device can take up to the revalidation
interval to appear.

Render relays virtual game coordinates and public profile fields in memory.
It does not write movement histories or log tokens. Movement JSON is protected
by HTTPS/WSS in transit; unlike voice frames, it is readable by the relay.
Active movement also consumes outbound bandwidth. Dense groups multiply
traffic by sender/recipient pairs, so monitor usage alongside voice.
The sleep, restart and free-usage limits above also apply.

Run `npm run test:movement` for interpolation, lost packets, stale poses,
teleports, mobile animation/pacing, authenticated local WebSocket sessions,
reauthentication, automatic reconnect, recipient permissions and cleanup.
Then use two real accounts on different devices: walk/run, stop, turn, jump,
wave, change rides, change area, reconnect and sign out. Local synthetic
latency and desktop responsive QA do not certify physical-phone performance.
