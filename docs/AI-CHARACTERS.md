# Campaign AI characters

Open `/admin/characters` with an existing authorised admin account. Add a company
advertisement, HR/hiring representative, cofounder search or business campaign.
Enter public information only: name, company, role, short introduction, approved
facts (one per line) and relevant follow-up questions. Select dates
(India time), plan and Active, then save. There are no prices or payment flows.

| Plan | Placement |
| --- | --- |
| Basic | Wanders around one selected location and approaches visitors nearby |
| Reach | Appears at every live destination and follows nearby visitors |
| Premium (stored as `prime`) | Every live destination at the same time, always included, with priority near the main arrival point |

Characters appear for guests and signed-in visitors. They are labelled sponsored
AI representatives. Movement is local to each visitor; it is never transmitted
as a real player or stored as movement history. Navigation collision checks still
apply. A character stops to face the visitor and stays still while its chat is
open. Every active Premium campaign is included at every occupied destination,
even when the number of Premium campaigns exceeds the normal rotation limit.
Each visitor has their own local avatar for that campaign: users at LDRP, Mahatma
Mandir, Swarnim Park, GIFT City and Swagat Mall can meet the same Premium bot at
the same time. One user's conversation never occupies the bot for another user.
Basic/Reach campaigns share six rotating slots (three on low-end devices), in
addition to Premium campaigns. Distant areas are loaded when a visitor enters;
there is no shared server-side bot that travels between locations. All campaigns
can also be found through the campaign directory in the game.

## Connect Gemini and the Sheet

1. Create a **private** Google Sheet. Open **Extensions → Apps Script**. Paste
   [`scripts/ai-sheets.gs`](../scripts/ai-sheets.gs) and save.
2. Run `setupAICharacters` once, granting the requested access to your Sheet.
   Open **Project Settings → Script properties** and copy `AI_SHEETS_SECRET`.
   Setup also records `AI_SPREADSHEET_ID`. Do not share the Sheet publicly.
3. **Deploy → New deployment → Web app**. Execute as **yourself**, access
   **Anyone**. The shared secret authenticates requests; the app URL and secret
   are server-only. Copy the deployment URL ending in `/exec`. On script updates,
   update the existing deployment to a new version.
4. Put these in `.env.local` for development and the hosting project's private
   environment settings for production:

   ```dotenv
   GEMINI_API_KEY=your_ai_studio_key
   GEMINI_MODEL=gemini-3.1-flash-lite
   GEMINI_RPM=5
   GEMINI_RPD=20
   AI_SHEETS_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT/exec
   AI_SHEETS_SECRET=the_secret_from_script_properties
   ```

   Use the free-tier **text Flash model** available in your AI Studio project.
   The default Flash-Lite model supports structured replies and a free tier:
   [Google's model documentation](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite).
   Check your actual [AI Studio limits](https://aistudio.google.com/rate-limit).
   The example budgets are conservative app settings, not a promise of Google's
   allowance. If your project has a smaller quota, reduce them. There is no paid
   model/provider fallback, search grounding or automatic retry loop.
5. Restart `npm run dev`, or redeploy the production build. The admin page shows
   Sheet connection and Gemini key status. Fill a character and use **Test reply**
   before publishing. Preview messages use the shared quota and are saved as
   `preview` in the Sheet; they do not publish the character.

Admin permissions use the existing Supabase `is_admin` RPC with the signed-in
user's bearer token. Campaigns need no new database table, migration or service
role key. Your current Supabase auth configuration remains in use.

## Storage and limits

- `AICharacters`: one row per character, including public campaign details and
  approved facts as JSON. Optimistic revisions and a script lock prevent stale
  admin edits overwriting newer edits. Pause and reuse campaigns; limit 100 rows.
- `AIChats-YYYY-MM`: monthly chat tabs with timestamp, campaign ID, anonymous
  salted IP hash, language, question, answer and response source. No raw IP,
  email, user profile or visitor movement is automatically collected. Messages
  themselves may contain information voluntarily typed by visitors. Chat shows
  the Sheet storage notice before sending.
- The private Script properties hold the shared quota counters. A script lock
  reserves each API request atomically across serverless instances. Daily quota
  resets on Google's Pacific calendar day. Requests are capped per minute, per
  day and per visitor. Failed provider calls also consume a reservation.
- Sheet outages stop AI requests before they consume Gemini quota. A log write
  failure is returned as `recorded: false` and shown in chat. Sheet formula
  injection is escaped. Old monthly tabs may be exported/removed by the owner;
  Google Sheets also has storage and execution quotas and is not infinite.
- Member-owned AI twins retain their existing private Supabase history so the
  owner's chat history remains available. **New campaign data and campaign chat
  records never go into Supabase.**

## Grounding and language

The browser sends a campaign ID, message and bounded recent conversation.
Authoritative facts and status load on the server from the Sheet; browser-supplied
personas and facts are ignored. The model may select and translate approved
facts and approved follow-up questions. Each selected source quote must exactly
match its stored fact. Unknown fact IDs, changed source quotes, invented numeric
values/contact details, malformed output and truncated output are rejected.
Missing information and unrelated questions receive a short redirect. Hindi,
Gujarati, Hinglish, Roman Gujarati and English have matching error/redirect
messages; Gemini is instructed to match the latest language and writing script.

Source and numeric checks reduce hallucinations; they cannot mathematically prove
that every generated translation preserves the original meaning. Review test
replies for each campaign, especially hiring criteria and offer terms. The model
has no tools and cannot book meetings, accept money or complete hiring actions.

## General internship interest

Enable **Collect visitor details for team follow-up** and select **General
internship interest** on a campaign. Its chat shows a
questionnaire that asks, one step at a time, for name, email, mobile, interested
role, degree/course, semester/year, college and optional skills/additional notes.
The visitor agrees to company follow-up and reviews the details before submitting.
Guests can use it. The questionnaire's contact and education answers are sent to
`/api/leads` and are never included in Gemini conversation history.

Leads use the **existing deployed Sheet script**, with no new permissions or
redeployment required. In the connected Sheet, open `AIChats-YYYY-MM` and filter
the **source** column to **internship_lead**. The answer cell contains the named
fields as readable, structured JSON, with company, campaign, consent time and a
submission reference. This keeps chat and lead data in the Sheet, without adding
database records. The reference helps identify repeated submissions; duplicate
retries are suppressed per server instance, not guaranteed globally.

Only an active campaign with intake enabled accepts submissions. The endpoint
validates required details, limits request size and per-instance request rate,
and returns a success receipt only after the Sheet write succeeds. General
interest is not an employment offer, eligibility decision, or confirmed vacancy.

## Manage any company's business representative

All company content and behavior are configured in `/admin/characters` and saved
to the Sheet. There are no company-specific source files or seeding scripts.
Create a new character, enter the company name, public introduction, approved
service details and relevant follow-up questions, then select its placement plan.
Campaign representatives use the same realistic human models and captured
animations as player characters. In **Human character**, admin chooses **Male**
or **Female**, a matching **Outfit**, **Skin tone** and optional **Height in cm**
(150–210). **Show 3D preview** displays the actual selected human model. Leaving
height blank uses the plan default: Basic male/female 184/174 cm, Reach 192/182 cm,
Premium 200/190 cm. A custom height remains unchanged when the plan changes.
World name tags, profile cards and the campaign directory retain a subtle teal,
blue or gold AI label. Subscription names and options appear only in admin;
public screens show AI representative / Company AI, without plan names.
Existing campaigns infer male/female from their saved outfit and immediately
use their existing human appearance, without requiring a Sheet migration.

The main **AI chat** button, **T** shortcut and menu entry open a public directory.
Guests can choose company assistants from any location or chat with nearby AI
residents without an account. Company placement plans affect their world avatars,
not access to public AI chat. City posting and private member chats retain their
own sign-in flow. Gemini and Sheet quotas still apply to AI replies.
On phones, approaching an AI within 8 metres shows **Chat with [name]** beside
the contextual controls. A single tap opens that AI conversation directly, even
near a stall or stage. The button disappears after moving away. Keyboard E also
opens nearby AI chat directly when there is no stall interaction.

Use the optional visitor greetings to write welcome text in English, Hindi,
Gujarati, Hinglish or Roman Gujarati. `{company}` and `{email}` use that character's
saved company name and published email address.

For project enquiries, enable **Collect visitor details for team follow-up**,
select **Business / project enquiry**, and enter the **Published business contact
email**. Visitors can email directly or submit name, email, project requirements,
optional phone/business name and additional notes. Business records use
`source = business_lead` in `AIChats-YYYY-MM`; internship records continue to use
`source = internship_lead`. Contact details are collected outside Gemini and only
saved after consent and review.

Enable **Keep personal owners / registration names private** when those identities
must not be disclosed. The server excludes ownership information from approved
model facts and handles requests for those identities with a company-services
redirect. Run `npm run test:leads` for validation/storage checks and
`npm run test:business` for business form and registration-privacy checks.

## Verification checks

Run `npm run test:ai` and `npm run build`. Automated tests exercise source
validation, anonymous access, admin access, placement, campaign expiry, quota
locking and actual Apps Script logic with an in-memory Sheet implementation.
These tests make no Gemini or Google requests. Live credentials are required to
verify deployment permissions, model access, language quality and real writes.

After adding credentials, `npm run check:ai` verifies live Sheet reads and Gemini
model access without generating replies or printing secrets. To also verify
actual writes, run `node scripts/check-ai-live.mjs --draft --chat`: this saves one
clearly labelled, **paused** setup draft, sends one test message to an existing AI
resident and saves that conversation in the Sheet. The draft is never published;
you can replace its details with your first campaign. The chat check consumes one
request from the shared quota. A `provider_busy` result means Google returned a
temporary high-demand response; the app does not silently switch to another model.
