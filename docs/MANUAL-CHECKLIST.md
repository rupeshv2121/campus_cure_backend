# Manual checklist

Everything that needs a person: settings to add, accounts to create, and checks that automated
tests cannot do. Covers both repos. Tick items off here as they are done.

**Last updated:** 2026-12-29

---

## 0. Staging preflight — complete before deployment checks

This section is a procedure, not evidence that staging is configured. Leave every box unchecked
until verified in the Vercel/database/storage consoles. Record identifiers and outcomes only;
never paste connection strings, secret values, tokens, or screenshots that expose them here.

**Latest migration check (2026-12-29):** read-only `npx prisma migrate status` found 48 checked-in
migrations and reported the configured database schema is up to date. A direct read-only comparison
found 49 successfully applied migration rows in the confirmed non-production database: all 48
checked-in migrations plus teammate migration `20261229162311_add_staff_profile`, which is not
present in this checkout. No checked-in migrations are unapplied and no migration is unfinished.
Prisma's status command did not flag the additional applied migration. The user confirmed the
teammate's migration and directed CC-08 to be considered complete based on current checks and that
confirmation; its SQL was not available here and was not replayed.

All 48 checked-in migrations replayed successfully against a fresh disposable local PostgreSQL 17
database with pgvector 1.0.0; Prisma reported the replay up to date and the ledger count was 48. The
temporary container was stopped and removed. `npx prisma validate`, backend build, and typecheck
pass. No migrations were deployed and no application data was changed in the configured database.
The user confirmed in the Supabase dashboard that the configured project is dedicated
non-production/test; deployment/project IDs are not recorded. Backup/restore rehearsal and
post-migration workflow checks remain operational preflights before any future risky migration.

### Record the target

| Field | Record |
|---|---|
| Staging backend deployment URL and deployment/commit ID | User-reported URL: `https://campus-cure-backend.vercel.app/`; deployment/commit ID not recorded |
| Staging frontend URL and deployment/commit ID | User-reported URL: `https://campus-cure-frontend.vercel.app/`; deployment/commit ID not recorded |
| Test date and tester | 2026-12-29; user-reported, tester name not recorded |
| Browser/device and roles | Not recorded |
| Result / follow-up issue links | User reports the tested workflows passed except Telegram, browser push, and offline mode, which were not tested. No evidence artifact or follow-up issue link supplied. |

### Isolation and required configuration

- [ ] Use a dedicated staging/preview deployment; do not change production settings as part of this
      check.
- [x] Confirm `DATABASE_URL` resolves to an isolated non-production database. User confirmed the
      target in the Supabase dashboard on 2026-12-29; project/deployment ID not recorded. Do not
      print or paste the connection string.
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
- [ ] Verify backup/restore procedure and identify who approves applying migrations before the next
      migration deployment.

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

### CC-03 role-by-role staging acceptance record

Run these checks only against the isolated staging deployment after completing section 0. Use
synthetic accounts and data. For each check, record **Pass**, **Fail**, or **Blocked** and link
redacted evidence or a follow-up issue. Never include passwords, tokens, private complaint details,
or personal information in evidence. A local automated test is not a pass for a staging or device
check.

Record the exact frontend and backend deployment/commit IDs, test date, tester, browser and version,
device/OS, and role(s) used in section 0 before testing. If a check fails, stop that workflow, capture
the expected and actual behavior without sensitive data, and file/link a follow-up issue.

#### Required end-to-end journeys

- [x] **Student → staff → administrator complaint journey (user-reported pass):** Sign in as a synthetic student and
      submit a complaint with a unique staging-only location and description. Sign in as an
      administrator, find that complaint, assign it to a synthetic staff member, and verify the
      assignment/status. Sign in as the assigned staff member, mark it in progress, then submit a
      resolution note and mark it pending student confirmation. Return as the student, verify the
      timeline and resolution, and confirm or reject it with feedback. Re-open as an administrator
      and verify the final status, assignee, and audit/event record if available. Use a separate
      complaint for the alternate confirm/reject outcome.
- [x] **Faculty-reviewed AI draft journey (user-reported pass):** Prepare a synthetic unanswered doubt that has relevant
      answered examples available, and confirm the configured AI/embedding services are enabled for
      staging. As faculty, generate or open the draft, inspect its sources, edit it, and approve it.
      As a student, verify the answer is visible and marked AI-assisted. Repeat with a separate
      draft and reject it; verify its text is not visible to students and no answer was published.

#### Feature and device coverage

Use the step-by-step cases in `FEATURE-VERIFICATION.html` and the preceding sections of this
checklist. Record a separate result for each applicable area; mark unavailable integrations or
unsupported devices **Blocked**, not Pass.

**Reported result note (2026-12-29):** The user reports that the checked workflows below passed.
These results have not been independently observed and no redacted evidence was attached. The
reported frontend/backend URLs are also the live app URLs listed in `FEATURE-VERIFICATION.html`;
verify the actual Vercel deployment IDs and database target in the provider consoles before treating
this run as staging sign-off. The user's confirmation that the database is isolated is recorded as
user-reported, not independently verified.

| Area to verify | Result (Pass / Fail / Blocked) | Evidence reference / follow-up issue |
|---|---|---|
| Registration, approval/rejection, and role-specific access | Pass (user-reported) | User report, 2026-12-29; no artifact attached |
| Student doubt creation and answer lifecycle | Pass (user-reported) | User report, 2026-12-29; no artifact attached |
| Faculty answer moderation and AI draft review | Pass (user-reported) | User report, 2026-12-29; no artifact attached |
| Complaint filing, assignment, resolution, confirmation/rejection | Pass (user-reported) | User report, 2026-12-29; no artifact attached |
| Admin and super-admin actions and permission boundaries | Pass (user-reported) | User report, 2026-12-29; browser/device and evidence not recorded |
| TOTP (authenticator-app two-step verification) setup/login, recovery code, and disable/reset | Pass (user-reported) | User report, 2026-12-29; no artifact attached |
| Browser push, logout behavior, and notification destination | Blocked (not tested) | User report, 2026-12-29; test on the staging deployment's production build and a supported browser/device |
| Telegram link and notification, if enabled in staging | Blocked (not tested) | User report, 2026-12-29; integration/configuration not confirmed |
| Email delivery and sign-in-code behavior for configured domain state | Pass (user-reported) | User report, 2026-12-29; exact mail/domain configuration not recorded |
| Attachments, photo transcription, and complaint-photo GPS privacy | Pass (user-reported) | User report, 2026-12-29; no redacted evidence attached |
| PWA installation | Pass (user-reported) | User report, 2026-12-29; browser/device not recorded |
| Offline cache and logout cache clearing | Blocked (not tested) | User report, 2026-12-29 |
| Supported phone/tablet layouts and real-device behavior | Pass (user-reported) | User report, 2026-12-29; device/OS not recorded |

| Journey / area | Build or deployment ID | Browser/device and OS | Role(s) | Result | Evidence reference / follow-up issue |
|---|---|---|---|---|---|
| Student → staff → administrator complaint | Not recorded | Not recorded | Student, staff, administrator (reported) | Pass (user-reported) | User report, 2026-12-29; no artifact attached |
| Faculty-reviewed AI draft (approve and reject) | Not recorded | Not recorded | Faculty, student (reported) | Pass (user-reported) | User report, 2026-12-29; no artifact attached |
| Remaining feature/device coverage | Not recorded | Not recorded | Multiple roles (reported) | Partial; three checks not tested | User report, 2026-12-29; see area table |

Do not mark CC-03 complete until the staging deployment/database identity is verified and all
in-scope checks have recorded outcomes. For each untested item, either run the check or have the
project owner explicitly record it as out of scope; do not treat "not tested" as Pass.

## 6. Data repair — vote counts (your decision)

Fixed in code on 2026-10-04: votes on an answer were also added to the doubt's own upvote count, so
the "Upvote this doubt" button showed an inflated number. Separately, the demo seed wrote random vote
counts with **no vote rows** behind them; it now creates real votes.

The 2026-10-04 report found drift in 48 of 56 doubts and 19 of 22 answers. On 2026-12-29, two
report-only runs against the database currently configured for the backend both found no drift:
0 of 67 doubt vote counts, 0 of 30 answer vote counts, and 0 of 67 doubt answer counts. The user
confirmed this database contains test data only; the database/deployment identity was not
independently recorded. No rows were changed, and `--apply` was not needed.

- [x] Run the report-only check twice (changes nothing):
      `npx tsx src/scripts/reconcileCounters.ts`
      The report lists each mismatched record's ID, stored value, and expected value for review.
- [ ] If a future report finds unexpected mismatches, confirm the database target, take a backup,
      review the per-record differences, and get owner approval before running
      `npx tsx src/scripts/reconcileCounters.ts --apply`. Do not reseed a database containing data
      you want to keep.

## 7. Not built yet

See the "Remaining" section of [ROADMAP.md](ROADMAP.md).
