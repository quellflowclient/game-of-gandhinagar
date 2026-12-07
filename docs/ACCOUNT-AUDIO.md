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

The public production Auth settings were checked on 2026-12-07: email provider
enabled, signup enabled and auto-confirm disabled. Hosted URL Configuration and
email delivery still need acceptance checking; local config files do not update
hosted settings when Git is pushed.

In the existing project's Authentication > URL Configuration, use:
- Site URL: https://beyondrealityonline.vercel.app
- Allow the exact game root: https://beyondrealityonline.vercel.app/
- Keep any additional deliberately approved origins needed for development.

Recovery requests explicitly use the current game's root. Supabase may fall
back to its Site URL if this destination is not allowed. An older saved QA
screenshot uses game-of-gandhinagar.vercel.app; do not assume that older value
is still suitable. Current dashboard checking was stopped with Escape.

Email confirmations must remain enabled. The Confirmation template can use
supabase/templates/confirm-signup.html (with {{ .Token }}, six digits).
The Recovery template must contain {{ .ConfirmationURL }}; the existing branded
supabase/templates/reset-password.html is provided. Existing SMTP settings must
deliver both kinds of mail.

The reset link opens a small account screen before loading WebGL, city models or
music. Supabase validates the recovery session before accepting a new password.
Expired links offer a fresh reset. Successful recovery requests global sign-out
of refresh sessions, then asks the player to sign in with the new password.
A failed sign-out request is reported separately after the password is saved.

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
  password changes, normalization and demo hashed-password/profile persistence;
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
