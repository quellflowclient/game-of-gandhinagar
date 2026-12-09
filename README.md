# BRO — Beyond Reality Online

A 3D Gandhinagar game focused on LDRP / KH-5 street life and Mahatma Mandir.
Walk, cycle, drive on public roads, order food, move a small sitting table, and
meet signed-in players. Other locations remain archived in the source catalogue.

The city is built from real OpenStreetMap data (21k buildings, roads, lakes, the Sabarmati),
and each landmark is a hand-built model based on photos of the real place.

## Search discovery

Public discovery pages are generated from `site/seo.mjs` by `scripts/build-seo.mjs`
before development and production builds. `/about`, `/how-to-play` and
`/advertise` work without JavaScript or WebGL. The home page receives canonical,
social and JSON-LD metadata through the Vite SEO plugin; `public/site.css` styles
the guides. `sitemap.xml` lists only the six canonical public pages, while admin
and API routes have indexing exclusions. `llms.txt` is a factual agent overview,
not a Google ranking mechanism. Run `npm run build` then `npm run test:seo` to
check the production HTML, links, structured data and crawler files.

Google Search Console uses the user-provided
`public/google7b34c43d2e3beb6d.html` verification file. Keep its filename and
contents unchanged after ownership is verified. Verify the canonical URL-prefix
property `https://www.beyond-reality.online/`, submit
`https://www.beyond-reality.online/sitemap.xml` in Sitemaps, and request indexing
for the home page and guides using URL Inspection. Publishing these files does
not itself verify the Google property or guarantee indexing or ranking.

## Run it

```powershell
npm install
npm run dev
```

Open the local URL Vite prints. The included browser-safe project configuration
uses Supabase; `.env.local` overrides its public URL/key. Set `VITE_BACKEND=demo`
explicitly for an offline localStorage/BroadcastChannel demo. Demo codes are
labelled as such; they do not sign in to real multiplayer.

Useful extras:

- `http://localhost:5173/?tour`: skips the landing page. In the browser console, `__gnr.shot("akshardham")` frames a landmark.
- `docs/site-map.html`: detailed 2D map of every location — fence gates (G1…), Mahatma campus gates (MG1…), stalls with menus, both park under-bridges, parking, paths. Regenerate with `node scripts/build-site-map.mjs`. Underpass inspection views: `/?tour&place=swarnim&view=g-underpass-inside` (also `-west`, `-east`, `-aerial`; the GH views keep their `underpass-*` names).
- Keys: `WASD` walk, drag to look, `Shift` run, `C` cycle, `Q` wave, `E` talk or use a stall, `L` map, `M` missions, `Esc` close.
- Mahatma Mandir: `/?tour&place=dandi&view=overview` opens the rebuilt complex. Any key/drag resumes walking. See [reconstruction notes](docs/MAHATMA-MANDIR.md) for references, measured versus estimated details, and collision checks (`npm run test:navigation`).
- New detail views: `&view=boundary`, `&view=road`, and `&view=people`. Both compounds are fenced, the bridge is walkable, detailed male/female models are bundled locally, and road traffic is excluded from both compounds (`npm run test:traffic`).

## Go live

1. **Supabase** (database, sign-in, realtime): on a new project, run `schema.sql`,
   `multiplayer.sql`, `voice.sql`, `seats.sql`, `seats-seed.sql`, then `grants.sql`
   from `supabase/` in that order. These initial schema policies are intended to
   run once. The connected project already has these installed. Put public
   project identifiers in `.env.local` (see `.env.example`). Never use a database
   password or service role key in `VITE_` variables.
   - For public email sign-in, configure [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
     in Supabase Auth. The `SMTP_*` fields in `.env` are a private setup reference: copy the
     host, port, username, password, sender email and sender name into those settings.
     Adding these variables to Vercel alone does not configure hosted Supabase Auth.
     Sign-in accepts email addresses only; SMS and WhatsApp login are not supported.
   - In **Authentication → Sign In / Providers → Email**, set **Email OTP length**
     to **6**. Signup verifies exactly six digits; returning players and admins use email + password.
     Keep email confirmation enabled. Existing OTP-only accounts can use Forgot password.
     Verify the production root in URL Configuration and Recovery email links; see
     [account and audio setup](docs/ACCOUNT-AUDIO.md).
     Hosted Auth has its own setting; the local `supabase/config.toml` value does not
     update it. Deploy the current BRO email templates with the narrow production
     config via `./scripts/supabase-email-config.ps1 -Action diff`, then `-Action push`.
     See the account setup guide for validation and SMTP details.
     Email templates must render the full `{{ .Token }}`. Request a fresh
     code after changing the OTP length.
   - Optional: turn on `pg_cron` and the two retention jobs at the end of the schema.
2. **Gemini Flash**: set server-only `GEMINI_API_KEY` and connect a private Google
   Sheet with `AI_SHEETS_URL` / `AI_SHEETS_SECRET`. See [AI character setup](docs/AI-CHARACTERS.md)
   for the setup script, free-tier budgets and `/admin/characters`. Campaigns and
   campaign chat records use Sheets. Missing credentials show an availability
   message. Admin selects Basic, Reach or Premium placement; no prices are shown.
3. **Hosting**: Vercel works as is. It serves `dist/` and runs `api/ai.js` as `/api/ai`. Set
   the same env vars in the Vercel project. Build command `npm run build`, output `dist`.
   Phone notifications and unread-message reminders use `node scripts/setup-notifications.mjs`,
   then a production deployment. See [app notifications](docs/APP-INSTALL.md) for device
   permission, call/message sounds, the 2-hour push reminder and 5-hour email rules.
   The installable PWA caches the shell and game assets as they are used; finish
   one full online load before expecting the installed city to reopen offline.
4. Review `public/terms.html` and `public/privacy.html` (both drafts) and add your contact email.
5. Optional voice: calls need microphone permission and HTTPS. For voice using
   only Vercel + Render, deploy `render.yaml`, set `VOICE_ALLOWED_ORIGINS` on
   Render and `VITE_VOICE_RELAY_URL=wss://YOUR-SERVICE.onrender.com/voice` on
   Vercel, then redeploy. See [Render voice setup](docs/VOICE-RENDER.md) for exact
   steps, free-host limits and real-phone checks. This mode needs no Cloudflare
   account or TURN keys. Without the relay URL, the existing WebRTC/STUN path
   remains available, with optional `VITE_TURN_ENDPOINT` for restrictive networks.
   The same Render service also provides fast nearby-player movement at `/movement`,
   derived automatically from the voice URL. Deploy its latest commit and check
   `/health` includes `movement:1`; see the movement section in that setup guide.
   Audio is not recorded. Real two-device movement/email/voice checks remain necessary.

## Rebuild the map

The raw OpenStreetMap download is in `data/` (git-ignored). To refresh it, re-run the Overpass
query in `data/query.ql` and then:

```powershell
npm run map
```

## Layout

| Path | What it is |
|---|---|
| `src/main.js` | Wires everything: landing, game loop, travel, waves, gigs, realtime |
| `src/world/` | 3D: `city.js` (OSM city), `landmarks.js` + `textures.js` (real-looking landmarks), `avatar.js`, `player.js`, `people.js` (AI residents, members, name tags), `scene.js` (sky, day and night) |
| `src/ui/` | Interface: `hud.js`, `minimap.js`, `dom.js`, and the panels in `social.js`, `profile.js`, `city.js`, `game.js` |
| `src/systems/` | `progress.js` (missions, passport, badges, wallet), `sound.js`, `clock.js` (time, weather, AQI), `festival.js`, `ai.js` |
| `src/backend/` | `local.js` (demo), `supabase.js` (live), `index.js` picks one |
| `src/data/` | `places.js` (coordinates), `content.js` (residents, stalls, missions, events) |
| `api/ai.js` | Gemini Flash endpoint with approved-fact grounding and shared quotas |
| `api/characters.js` | Sheet-backed campaigns with server-verified admin access |
| `supabase/schema.sql` | Tables, row-level security, limits |
| `docs/FEATURES.md` | Feature list taken from the reference site |

## Feature status

Built and tested in the browser (demo mode):

- Landing page with live weather and AQI, a place strip and a cinematic orbit; visitor mode
- One-time-code sign-in (demo shows the code), 18+ and terms check, sign out
- 3D Gandhinagar from OpenStreetMap, plus 16 recognisable landmarks
- Walking, running and cycling; touch joystick; third-person camera; live mini-map; arrival banners
- AI residents at every place, with name tags, Gemini Flash chat and waves
- Sheet-backed sponsored characters for ads, hiring and cofounder searches; three placement plans, visitor following and admin test chat
- Profile in 8 steps with voice fill (Chrome and Edge), 12 characters, 5 skin tones
- About you, profile views, resident card in 3 sizes with download and caption
- AI twin: voice interview, settings, rules, test chat, chat log, clear
- Find someone with filters, search, "for you" matches and directions; Online now; Go and talk
- Connect requests (3 messages before a reply), chats, waves (1 per person per day), block, report
- World chat with emoji and a contact-detail filter
- Plans: post, join, leave, categories, "find company" on sample events
- Utsav calendar with festival previews (kites, diyas, garba lights, flags), "I am interested"
- BRTS fast travel with headcounts, 2D city map with filters, zoom, pan and fullscreen
- Missions: a 6-step chapter, 2 story missions, 2 timed gigs, 3 real-people missions, 12 badges
- Passport with streak and rest day, stamps, firsts, day one; stalls with bargaining; scores
- Time of day, 24h timelapse, day and night lighting; sound (music, city, Gujarati voice guide)
- Suggest a feature; advertising lead form

Campaign AI has been verified locally with real Gemini replies, admin Sheet
saves and guest enquiries. Production requires the hosting environment variables
in `.env.example` and a deployment of this code.

Not built yet:

- Live voice ("Go and talk" walks you to the person and opens chat; the open-mic stage has no voice yet)
- Email notifications for waves; real event and cinema listings (samples for now); analytics
- Exact spots for **LDRP** (not on the map yet) and **The Landmark** (placed at Kudasan, approximate)
