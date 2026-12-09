# Accounts, live counts and call audio

Signup uses email + an 8–128 character password, followed by a six-digit email
verification code. Returning players and admins sign in with email + password.
An existing account that previously used email codes can choose Forgot password
to set its first password; the profile and saved character use the same user ID.

Forms use stable field names, autocomplete=username/current-password/new-password,
native password inputs and submit buttons. This supports Chrome/Google Password
Manager and other browser managers. Whether to offer saving or syncing a password
is controlled by the user's browser; the game does not force a save or copy live
passwords into local storage.

## Hosted Supabase checks

The hosted Auth configuration was updated through Supabase CLI on 2026-12-08.
The previous Site URL pointed to the internship site. It now points to BRO,
and both versions of the BRO root (with and without a trailing slash) are allowed
redirects. Existing allowed destinations were preserved. Email confirmation stays
enabled. Custom SMTP uses Resend at smtp.resend.com:465 with username resend
and sender no-reply@beyond-reality.online. The SMTP password is saved privately
in Supabase; routine CLI configuration preserves it.
The sender display name is now BRO — Beyond Reality Online.

In the existing project's Authentication > URL Configuration, use:
- Site URL: https://www.beyond-reality.online
- Allow the exact game root: https://www.beyond-reality.online/
- Allow https://beyond-reality.online with and without a trailing slash.
- Keep any additional deliberately approved origins needed for development.

Recovery requests explicitly use the current game's root. Supabase may fall
back to its Site URL if this destination is not allowed. An older saved QA
screenshot uses game-of-gandhinagar.vercel.app; that is no longer the Site URL.

Email confirmations must remain enabled. The Confirmation template can use
supabase/templates/confirm-signup.html (with {{ .Token }}, six digits).
The Recovery template contains {{ .ConfirmationURL }} so Supabase verifies the
token before redirecting back to the game. All six hosted authentication templates
now use the current BRO logo, navy/cream/gold styling and subjects. Logo and
website links use https://www.beyond-reality.online. The otp.html file is a
compatibility copy of magic-link.html; the CLI maps magic_link to magic-link.html.

Use the narrow production configuration rather than pushing local-stack defaults:

```powershell
./scripts/supabase-email-config.ps1 -Action validate
./scripts/supabase-email-config.ps1 -Action diff
./scripts/supabase-email-config.ps1 -Action push
```

The helper stages supabase/email-production.toml and the templates in a clean
temporary directory, avoiding application .env files. It uses the saved CLI
login for project wcnbaqxqmtbnmbmjyzfx and preserves the hosted SMTP password.
Keep BRO_AUTH_SMTP_PASSWORD unset for normal template and URL updates. To change
the password through this helper, supply it securely in that environment variable
and explicitly add -UpdateSmtpPassword. Git pushes alone do not update hosted
Auth settings. Vercel's protected environment exports contain [SENSITIVE]
placeholders, which must never be copied into password fields or Supabase Vault.

`node scripts/migrate-email-domain.mjs --apply` updates the existing Vercel sender
settings, Supabase Auth configuration/templates and Vault dispatcher URL while
preserving protected credentials. It verifies a locally readable Resend key
without sending email; protected keys can be checked by the deployed server's
authenticated verify_email action. Neither check sends user mail.

Public contacts are support@beyond-reality.online for help and
marketing@beyond-reality.online for advertising and partnerships. Notification
emails use support as Reply-To. Resend receiving must be enabled with the exact
root MX shown for the domain before either contact can receive mail. Replace
only a root Null MX (priority 0, target .); retain DKIM, SPF, send-subdomain MX,
DMARC and website records. Receiving and dashboard viewing do not require a new
Full access key. Programmatic inbox read/list access requires Full access;
outgoing OTP and notifications need only Sending access.

Validation covered Supabase CLI configuration, the email/account/password tests,
desktop and 360px phone previews, and HTTP 200 responses from the production site
and logo. A temporary no-email account also verified live Supabase recovery:
the link redirected to BRO, replay was rejected, the old password stopped working,
and the current session stayed authenticated after the new password was saved.
The temporary account and its empty profile were removed; the existing profile
deletion protection remains enabled. The Vercel production deployment serves the
updated form and adapter. A real delivered email still needs an inbox acceptance
check.

The reset link opens a small account screen before loading WebGL, city models or
music. Supabase validates the recovery session before accepting a new password.
Expired or reused links offer a fresh reset. The email has a single-use recovery
link and no OTP entry step. Saving the new password consumes the app's recovery
marker and opens BRO with the current authenticated session. Other sessions are
signed out without removing this browser's session. A failure to sign out other
devices is reported separately after the password is saved.

## Audio

One existing music element supplies welcome, city, campus, park, GIFT entry and
event music. Calls and table voice acquire independent pause holds before using
the microphone. A hold pauses and hard-mutes that element, including delayed
play events or track changes. Hangup/leave/failure releases its hold and restores
the previous position only if music and master sound are still enabled.
Dialogue ducking cannot override a voice hold.

Master sound Off also mutes received call audio in Render and WebRTC modes.
Mute mic affects outgoing voice only; music and master sound are separate controls.
The phone's ringer/silent switch and media volume are controlled by its OS.

## Live online count

The HUD and Online now panel use the authenticated server presence roster/counts,
include the current visible named player and deduplicate IDs. AI residents and
uncounted anonymous visitors are not added. The nearby avatar limit is separate
from server totals. An unavailable/stale response shows an unavailable state
instead of pretending it is zero. The panel refreshes while open and removes its
listener/timer when closed.

## Verification

- test:auth: real account UI with isolated mock delivery, signup-only code,
  password sign-in, validation, reset, password-manager markup and cleanup.
- test:password-auth: Supabase adapter calls, confirmation guard, recovery-only
  password changes, single-use recovery, automatic sign-in, normalization and
  demo hashed-password/profile persistence;
  count self inclusion, deduplication and stale-data handling.
- test:music, test:voice, test:voice-room, test:render-voice: media lifecycle,
  consent, music holds, master/mic mute separation and controller cleanup.
- Chromium private native audio test: encrypted 440/660 Hz tones decoded in both
  directions (RMS about 0.105); microphone mute and speaker mute measured 0.
  Uses private audio graphs: no real microphone, speakers, email or real account.
  Reproduce with node scripts/qa-voice-audio-browser.mjs and /voice-audio-qa.
- Responsive account forms checked at 390x844 and 844x390 with no page overflow;
  password fields stay 49px high and account entry creates no WebGL canvas.

Before declaring real-device acceptance complete, create a real signup, verify
its email, sign out/in using the password, request a reset email, follow its link,
set a new password and check the old one fails. Check two physical phones for
conversation audio, music pause/restore, mic mute, master sound and online counts.
Browser synthetic checks do not certify mobile-network quality or mail delivery.

Sources: https://supabase.com/docs/guides/auth/passwords and
https://developer.chrome.com/docs/modern-web-guidance/guides/forms/autofill-sign-in-form
