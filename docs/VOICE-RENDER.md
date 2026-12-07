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
3. Set VOICE_ALLOWED_ORIGINS to the exact game origin, for example:
   https://your-game.vercel.app
   Use a comma-separated list for additional approved origins. Do not include a
   path or trailing slash. Add a preview URL explicitly if testing a Vercel preview.
4. Set NODE_VERSION to 22. VOICE_MAX_CLIENTS defaults to 80 relay connections;
   this is a voice relay resource limit, not a game account/player limit.
5. Deploy and confirm https://YOUR-SERVICE.onrender.com/health returns {"ok":true}.

The relay defaults to the same public Supabase project as the game. If using a
different project, set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY on Render to the
same public project values used by Vercel. A service-role key is not needed.

## Enable the relay on Vercel

In the game project's environment variables, add:

    VITE_VOICE_RELAY_URL=wss://YOUR-SERVICE.onrender.com/voice

Set it for the intended deployment environment and redeploy the game. This is a
public server URL, not a password. No TURN keys are required in this mode.
Both players must reload the new version; the two media transports cannot talk
to each other. To restore the previous WebRTC path, remove this variable and
redeploy.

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
During active voice, real audio/authentication messages keep the service active;
the app does not run an artificial keep-alive while no voice session exists.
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
