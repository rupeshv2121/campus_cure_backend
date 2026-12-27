# Manual checklist

Everything that needs a person: settings to add, accounts to create, and checks that automated
tests cannot do. Covers both repos. Tick items off here as they are done.

**Last updated:** 2026-12-27

---

## 0. Staging preflight — complete before deployment checks

This section is a procedure, not evidence that staging is configured. Leave every box unchecked
until verified in the Vercel/database/storage consoles. Record identifiers and outcomes only;
never paste connection strings, secret values, tokens, or screenshots that expose them here.

**Latest migration check (2026-12-27):** local Prisma reported 48 migrations and no pending
migrations; `migrate deploy` applied nothing. The database environment is not confirmed. These
commands use the local `DATABASE_URL` loaded by `prisma.config.ts`; they do not verify Vercel
environment settings. Do not treat this result as staging sign-off.

### Record the target

| Field | Record |
|---|---|
| Staging backend deployment URL and deployment/commit ID | |
| Staging frontend URL and deployment/commit ID | |
| Test date and tester | |
| Result / follow-up issue links | |

### Isolation and required configuration

- [ ] Use a dedicated staging/preview deployment; do not change production settings as part of this
      check.
- [ ] Confirm `DATABASE_URL` resolves to an isolated non-production database. Verify the target
      using the provider dashboard; do not print or paste the connection string.
- [ ] Confirm staging has its own storage bucket if attachments are enabled. Do not connect staging
      to production user data or buckets.
- [ ] Use synthetic accounts and non-sensitive test data only.
- [ ] Configure backend `DATABASE_URL` and a unique staging `JWT_SECRET` (at least 32 characters;
      never reuse the production signing secret).
- [ ] Set backend `FRONTEND_URL` to the stable staging frontend origin and `PUBLIC_API_URL` to the
      staging backend origin. `PUBLIC_API_URL` otherwise defaults to the production API.
- [ ] Set frontend `VITE_BACKEND_URL` to the staging backend origin. This is public build-time
      configuration; never put secrets in `VITE_*` variables.
- [ ] If scheduled/internal jobs are to be tested, configure a staging-only `CRON_SECRET` or
      `INTERNAL_API_SECRET` before invoking those endpoints.
- [ ] Enable only integrations intentionally included in staging. Keep email sign-in codes disabled
      (`EMAIL_LOGIN_ENABLED=false`) while mail is redirected to a single inbox or the sending domain
      is unverified.
- [ ] Verify backup/restore procedure and identify who approves applying migrations.

### Database migration gate

From `campus_cure_backend`, after confirming the active environment points to staging:

```powershell
npx prisma migrate status
```

- [ ] Save the migration status and confirm the target is staging before any write.
- [ ] After a reviewed backup and explicit approval, apply pending migrations to staging only:
      `npx prisma migrate deploy`
- [ ] Re-run `npx prisma migrate status` and record the result.
- [ ] Never run `prisma migrate dev` against a shared staging or production database.

After changing Vercel environment settings, redeploy the affected project; build-time frontend
variables require a frontend rebuild/redeploy too.

---

## 1. Vercel feature integration variables — configure only for enabled features

### Backend project (Settings → Environment Variables)

Set values through the approved secrets manager/Vercel settings flow. Do not copy secret values from
a local `.env` into this checklist, chat, logs, or source control. For production keys marked
**never change**, preserve the deployed value while enrolled users or subscriptions depend on it;
rotate only through a planned, verified procedure. Staging should use isolated keys where supported.

| Variable | Feature | Notes |
|---|---|---|
| `GROQ_API_KEY2` | CC-50 image doubts, AI fallback | Without it, image doubts do not work in production |
| `MFA_ENCRYPTION_KEY` | CC-62 two-step login | Can be a fresh `openssl rand -base64 32` for production, but **never change it once anyone has enrolled**, or their 2FA stops working |
| `VAPID_PUBLIC_KEY` | CC-41 push | **Never change.** Every browser subscription is tied to it |
| `VAPID_PRIVATE_KEY` | CC-41 push | Same pair as above |
| `VAPID_SUBJECT` | CC-41 push | `https://campus-cure-frontend.vercel.app` |
| `RESEND_API_KEY` | CC-03 email | Already available; see section 2 for what works without a domain |
| `EMAIL_REDIRECT_TO` | CC-03 safety catch | **Keep it set** to the Resend account owner's address until a domain exists (section 2) |

Configure only the keys needed for the staging features under test. Env changes apply only to new
deployments; redeploy the backend after backend changes and rebuild/redeploy the frontend after
frontend build-variable changes.

### Frontend project

Set the public build-time `VITE_BACKEND_URL` as described in section 0. `VITE_SENTRY_DSN` stays
empty until section 3 unless Sentry is intentionally enabled for this environment.

- [ ] Backend variables added
- [ ] Backend redeployed
- [ ] Frontend redeployed (for the service worker, Hindi and the new login page)

---

## 2. Email without a domain — current limits

Resend only lets an account **without a verified domain** send from `onboarding@resend.dev`, and
**only to the account owner's own email address**. A `*.vercel.app` address cannot be verified,
because Vercel owns its DNS.

What that means today:

| Feature | Status without a domain |
|---|---|
| CC-40 email notifications | Delivered only to the owner's inbox (via `EMAIL_REDIRECT_TO`). Fine for a demo |
| CC-63 sign-in by email code | **Stays off, by design.** With a redirect, one inbox would receive everyone's codes and could sign in as anyone. The login page hides the option |
| CC-41 browser push | **Works**, needs no domain |
| CC-42 Telegram | **Works** once a bot token is set (section 4), needs no domain |

When a domain is bought (any registrar; a `.in` or `.xyz` is usually cheap):

- [ ] Resend → Domains → Add Domain → add the shown DNS records (SPF, DKIM) at the registrar
- [ ] Wait for "Verified"
- [ ] Set `EMAIL_FROM` = `CampusCure <no-reply@your-domain>` in Vercel
- [ ] Read the notification emails once (CC-40), then **remove** `EMAIL_REDIRECT_TO`
- [ ] Redeploy, then check the login page offers "Email me a sign-in code"

---

## 3. Sentry — deferred

Error tracking (CC-05) is built and stays off until a DSN is set. Nothing breaks without it;
errors still go to the Vercel function logs.

- [ ] sentry.io → Create Project → **Node.js** → copy DSN into backend `SENTRY_DSN`
- [ ] Create a second project → **React** → copy DSN into frontend `VITE_SENTRY_DSN`
- [ ] Redeploy both

---

## 4. Telegram

Done locally on 2026-10-04: bot `@campuscure_bot` verified, a webhook secret generated, and the
webhook **registered with Telegram** at `https://campus-cure-backend.vercel.app/api/telegram/webhook`.
Until production has the variables below, Telegram's calls to that URL fail and linking cannot
complete.

- [ ] Add to the backend in Vercel through the approved secrets manager: `TELEGRAM_BOT_TOKEN`,
      `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` (**must match exactly**: Telegram sends it
      with every call, and a mismatch answers 401)
- [ ] Redeploy the backend and the frontend
- [ ] Profile → **Telegram → Connect Telegram → Open Telegram → Start** → the card switches to
      "Connected" by itself
- [ ] Trigger a notification (assign a complaint to that user) → it arrives in Telegram with a link
      back to the app
- [ ] If the secret ever changes, re-register the webhook (`setWebhook` with the new
      `secret_token`); see `.env.example`

---

## 5. Checks in a real browser

Automated tests cover the logic; these need a human, a camera or a phone.

### Two-step verification (CC-62)
- [ ] Profile → **Set up two-step verification** → scan the QR with Google/Microsoft Authenticator
- [ ] Enter the code → save the 10 recovery codes
- [ ] Log out → log in → asked for the code → works
- [ ] Log in once with a recovery code → warning shows how many are left
- [ ] Turn it off again (needs password + code)
- [ ] As **super admin**: Users → a user with 2FA → **Reset two-step verification** works, and an
      ordinary admin does not see the button

### Browser notifications (CC-41) — production build only
- [ ] Profile → **Browser notifications → Turn on** → allow in the browser prompt
- [ ] Trigger a notification (assign a complaint to that user) → alert appears with CampusCure closed
- [ ] Click it → opens the right page
- [ ] Log out → no further alerts on that device
- [ ] On iPhone: only works after **Share → Add to Home Screen**, then opening from the icon

### Installable app and offline (CC-70)
- [ ] Chrome/Edge → address bar → **Install** → opens in its own window with the CampusCure icon
- [ ] Open a few doubts and My Complaints → DevTools → Network → **Offline** → reload → they still
      show, with the yellow "You are offline" banner
- [ ] Log out → offline, the previous user's complaints are no longer readable

### Hindi (CC-71)
- [ ] Switch to **हिंदी** on the login page → sign in → sidebar, Raise Complaint, My Complaints and
      the staff complaint queue are in Hindi
- [ ] **Have a Hindi-speaking member of staff read those screens** and note awkward wording

### Inline images and attachments (CC-23 / CC-24)
- [ ] Ask a doubt → image button in the editor → photo appears in the text → post → visible to others
- [ ] Answer with an inline image; attach a PDF in the tray; both show once, not twice
- [ ] Edit that doubt → the image is still there

### Image doubts (CC-50)
- [ ] After adding `GROQ_API_KEY2` in Vercel: Ask a doubt from a photo of a handwritten question →
      form fills in → edit → post
- [ ] Note: the free Groq tier allows about 3 photos a minute in total

### Complaint photos (CC-30)
- [ ] On a phone with location on: raise a complaint with a photo → download it back →
      `exiftool -gps:all photo.jpg` prints nothing

### Answer moderation (fixed 2026-10-04)
Faculty could not approve or reject student answers in production: the route ran the wrong handler
(see CC-72). After deploying:
- [ ] As faculty: a pending student answer → **Approve** → it becomes visible to students
- [ ] **Reject** an approved answer → the author's reputation drops by the approval points

### Faculty performance (CC-26)
- [ ] As admin: **Faculty Performance** → click a row → detail opens
- [ ] As super admin: **Audit log** shows a `faculty.stats_view` entry for that click

### Privacy rights and account security (CC-64)
- [ ] Profile shows the current consent policy version, purposes, and consent history
- [ ] Record consent, then withdraw it; confirm the history has two entries and withdrawal does not
      erase or log out the account
- [ ] Download the data export and confirm it is a readable JSON file; keep it private
- [ ] On a disposable staging account only, confirm face enrollment/removal and two-step controls
      remain available in Profile
- [ ] On a disposable staging account only, type the exact confirmation phrase and erase the account;
      confirm this device is signed out and its offline cache is cleared
- [ ] Confirm the erased account cannot sign in, identifying fields and authentication credentials
      are cleared, personal push/Telegram links are removed, and surviving content is attributed to a
      deleted account
- [ ] Confirm audit records remain, and never run this destructive check against a real user

---

## 6. Data repair — vote counts (your decision)

Fixed in code on 2026-10-04: votes on an answer were also added to the doubt's own upvote count, so
the "Upvote this doubt" button showed an inflated number. Separately, the demo seed wrote random vote
counts with **no vote rows** behind them; it now creates real votes.

Stored counts are still out of step: on 2026-10-04, 48 of 56 doubts and 19 of 22 answers. Most of
that is seed data, so fixing it sets most demo counts to their real value, usually 0.

- [ ] See the current state (changes nothing):
      `npx tsx src/scripts/reconcileCounters.ts`
- [ ] Either reseed the demo data first (`npx tsx src/scripts/seedDemoData.ts`), or accept lower
      numbers, then fix: `npx tsx src/scripts/reconcileCounters.ts --apply`

## 7. Not built yet

See the "Remaining" section of [ROADMAP.md](ROADMAP.md).
