# QA Report — People of Gandhinagar (2026-11-27)

**Scope:** production build, all 26 `test:*` suites, static review of the uncommitted change set (new title screen replacing arrival), `api/*`, secrets scan.
**Not done (token-limited):** live browser E2E on a phone/desktop viewport, real Supabase/Anthropic/TURN calls, `test:ldrp` and `test:road5` (no npm script).

## Verdict: GO for the title screen with minor fixes; API abuse risks should be fixed before public traffic.

## Results
| Check | Result |
|---|---|
| `vite build` | PASS (6.8 s). `main` chunk 1.15 MB (371 KB gzip) |
| 26 `npm run test:*` suites | PASS 26/26 |
| Dangling refs to deleted `arrival*` files | None |
| Secrets in tracked files | None found (`.env` ignored) |
| Title screen `dispose()` on entry | OK (`main.js:493`) |

## Findings
### Medium
1. **`api/ai.js` is an unauthenticated Claude proxy for `resident` chats.** The persona is entirely browser-supplied, so anyone can send arbitrary system-prompt text. The rate limit is per serverless instance, and `x-forwarded-for` is spoofable. Risk is cost abuse and prompt injection. Fix: allowlist resident IDs and load personas server-side, require a session, and use a shared rate limit.
2. **Twin mode without `SUPABASE_*` env trusts the client persona with no auth** (demo path). Make sure production always has the DB env set, or refuse twins when `db` is null.
3. **No test covers the new title screen** (`title-screen.js`, `title-world.js`). `test:location`, `test:music` and `test:explore` pass but never exercise the area picker, pause/reduced-motion, `beginAt` teleport, sign-in from title, or the resize/view-offset path. Add a `test:title` DOM test and one phone-width browser check.

### Low
4. `api/ai.js`: `history.map(m => m.role…)` throws on `null` entries, giving a 500 instead of a 400. Persona fields have no length caps.
5. `api/ai.js`: `max_tokens: 4000` for 2–3 sentence replies. Lower it to about 300 to cut cost and latency. The beta flag `server-side-fallback-2026-07-01` and the `fallbacks` param were not verified against the live API. Smoke-test once.
6. `api/ai.js`: the `twin_chats` insert result is ignored (silent logging loss).
7. Title screen hardcodes "5 AREAS TO EXPLORE" and the `names` map. It will drift if `hubs()` changes. Derive the count from `places.length`.
8. `main.js:583`: landing now calls `recordFrame()` where it used to call `resetFrameBudget()`. The 3D preview's cost now feeds adaptive render scaling, which is probably intended, but verify low-end phones don't get downscaled before play.
9. `title-world.js` adds 2–3 avatars to the main scene and the preview calls `world.update`. Confirm on a low-end phone that frame time on the title is acceptable (`lowEnd` only trims the actor count).
10. Contact email `support@gamail.com` looks like a typo of `gmail.com`. The handoff says it is as supplied, but confirm the mailbox exists. Privacy, Terms and the title footer all link to it.
11. The old `<link rel=preload>` for the Mahatma Mandir image was dropped. This is fine if the title no longer uses it, but check that the image is still referenced elsewhere.

### Repo hygiene
12. The working tree has uncommitted changes (3 deleted arrival files, modified `index.html` and `main.js`, new `title-*` files). Commit them together, or the build breaks if a partial set is committed.
13. Untracked large or scratch files: `Recording 2026-11-26 180903.mp4` (8.6 MB), `tmp/` (11 MB), `output/` (2.8 MB). Do not commit them, and add them to `.gitignore`.
14. `docs/HANDOFF.md` still describes the welcome as the light cream layout, not the new title screen. Update it.

## Suggested next steps
1. Lock down `api/ai.js` (findings 1, 2, 4, 5).
2. Add `test:title` and run a phone-width browser pass: 320×568, 390×844 and 1280×800, with reduced motion and a start from each of the 5 areas.
3. Commit the title-screen change set and update the handoff.
