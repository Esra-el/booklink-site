# BookLink — Finish & Deploy (Design)

**Date:** 2026-11-18
**Owner:** esra
**Status:** awaiting approval

## Intent / Why

BookLink is a "one link, infinite bookings" product (a Calendly-style booking
tool). A **provider** signs up, gets a personal public link (`.../<username>`),
publishes their open time slots, and shares the link. A **client** opens that
link, picks an open slot, and books it — no account needed. The provider sees
the booking in their dashboard, and the client gets a confirmation email.

Two halves already exist but neither is finished:

- **Frontend** (`~/tutor-booking`, git repo): visually polished static HTML/CSS/JS.
  The provider and client experiences are *mockups* — nothing talks to a backend.
  The design esra wants is the interactive demo inside `index.html` (the "Teacher"
  and "Student" iPad screens), **not** the rougher `dashboard.html` / `booking.html`
  drafts.
- **Backend** (`~/Downloads/booklink`, Spring Boot 4.0.6 / Java 21): a REST skeleton
  (Tutor / Slot / Booking entities + repos + a few controllers). Missing auth
  endpoints, the AI endpoint, email, a persistent DB, and has a few bugs.

The goal of this work: make the two halves into one working, deployed product that
behaves exactly like the landing-page demo, with a real **Gemini**-powered
assistant and real confirmation emails. (Note: the current demo code calls the
Anthropic/Claude API as a placeholder — the real feature uses Google Gemini, per
esra, with the key held server-side.)

## Goals

1. **Provider (authenticated) experience**, matching the `index.html` demo "Teacher"
   screens:
   - Sign up (name, email, password, username, role, bio) → account persisted →
     username becomes the public link → logged straight into the dashboard.
   - Log in (email + password) → dashboard.
   - Dashboard: shows the personal link with a copy button, real stats
     (bookings / open / total), an Add-Slot form that persists, the provider's
     slot list, and the bookings list with per-booking detail + cancel.
   - **Profile / Settings page** (the demo's existing "Profile" nav link, made
     real): edit role, bio, upload/change photo, and choose the **cancellation
     window** (24h or 48h) — "she can manage that."
   - **AI assistant that manages the provider's real slots** ("Add slot Monday
     10am Math", "Remove Tuesday 14:00", "Clear all Friday slots", "What slots do
     I have?") via natural language, backed by **Gemini**, operating on the
     logged-in provider's actual data — by **typing or by voice** (speak a command,
     it opens/removes the slots).
2. **Client (public, no account) experience**, matching the demo "Student" screens:
   - Open `/<username>` → provider profile (name, role, bio, photo) + a calendar
     showing open / full / empty days.
   - Tap a day → open slots → tap a slot → form (first name, last name, email,
     note) → confirm → "You're booked!" screen.
   - Client receives a **confirmation email** — which includes a **cancel link**.
   - **Client self-cancellation:** via that link, a client can cancel their own
     booking, but only **earlier than the provider's cutoff** (start time minus the
     provider's chosen 24h or 48h window). Inside the cutoff, online cancel is
     refused ("too close to the start — contact the provider"). Cancelling reopens
     the slot and emails both sides.
3. **Deploy:** frontend on Vercel, backend on a Java host (Render or Railway free
   tier), wired together over HTTPS with CORS.
4. **Generic framing:** provider ↔ client (coach/trainees, tutor/students,
   stylist/clients, …). Wording and examples stay generic, not locked to "tutor."

## Non-goals (this round)

- Account **email verification** on signup (the "check your inbox" flow). Signup
  logs the provider straight in. Can be added later.
- Payments / paid bookings.
- Provider availability rules, recurring slots, timezones beyond a single default.
- **Rescheduling** (changing a booking to a different slot) — client/provider can
  book and cancel, but not reschedule in one step this round.
- Multi-provider orgs / teams. One account = one provider = one link.
- Native mobile apps.

## Anti-goals (would make this a failure even if it "works")

- The Gemini API key or email credentials ever reaching the browser / frontend
  bundle. Both live only in backend config/env (gitignored file locally, host env
  vars in deploy).
- The real pages looking/behaving *differently* from the `index.html` demo. The
  demo is the spec; the real pages should feel identical. (Sanctioned exceptions:
  role + bio fields at signup, and a photo-upload affordance on the dashboard
  profile card — both minimal and in the demo's style.)
- Data that vanishes on restart (must use a persistent DB in deployment).

## Constraints

- **Vercel cannot host the Java/Spring Boot backend** — it serves the frontend and
  Node/serverless only. Hence the split deploy.
- Backend is Spring Boot 4.0.6, Java 21, with `spring-boot-starter-mail` (SMTP)
  and JWT (jjwt 0.12.6) already on the classpath.
- External credentials esra will supply (plugged in at deploy, build does not wait):
  - **Google Gemini API key** for the AI endpoint. esra puts it in a local file
    that is **gitignored**; the app reads it from an **env var** (`GEMINI_API_KEY`).
    Never committed, never shipped to the frontend.
  - **SMTP sending login** for confirmation email — simplest/free is a Gmail
    address + app password; swappable for a transactional service later.

## Approaches considered

- **A — Keep Spring Boot, split the deploy (CHOSEN).** Frontend static on Vercel;
  Spring Boot backend on Render/Railway with a managed Postgres; frontend points at
  the backend URL; CORS enabled. Keeps all existing backend work; Claude key + SMTP
  live safely server-side. Trade-off: two hosting setups and a cross-origin config.
- **B — Rebuild backend as Vercel serverless + hosted Postgres.** Everything on
  Vercel, one deploy. Trade-off: throws away the Spring Boot code and re-implements
  auth/AI/email in Node. Rejected: wastes existing work; esra wants to keep "the
  backend."

esra picked **A**.

## The How (decided)

### Provider profile (role / bio / photo / cancellation window) — DECIDED
The demo's public page shows each provider's **role/title**, a **bio**, and a
**photo**, but the `Tutor` entity and the specced signup (name/email/password/
username) have none of these, and the demo has no profile-edit screen.
**Decided (esra: providers can upload a profile picture):**
- Collect **role + short bio at signup** (two extra fields). Adds `role` and
  `bio` columns to `Tutor`.
- **Photo upload is supported.** Because Render/Railway free tiers have ephemeral
  disks, the image is **stored in Postgres** (a `photo` `bytea` column + a
  `photoContentType` column on `Tutor`) and served via `GET /provider/{username}/photo`.
  Upload endpoint `POST /auth/me/photo` (multipart, auth-only). Validate type
  (jpeg/png/webp) and cap size (~2 MB; downscale server-side). **Initials avatar**
  (demo already has the fallback) shows until a photo is set. No third-party storage
  account needed; upgradeable to Cloudinary/S3/R2 later if volume grows.
- **Cancellation window** (`cancellationWindowHours`, 24 or 48; default 24) is a
  provider setting edited on the Profile page, controlling the client self-cancel
  cutoff.
- **Sanctioned additions to the demo UI:** a real **Profile / Settings page**
  (the demo's "Profile" nav link already exists) holding role/bio/photo/cancellation
  window, and a photo-upload affordance on the profile card (click the avatar).
  Everything else stays identical to the demo.

### Backend (`~/Downloads/booklink`)
- **Auth:** `POST /auth/register`, `POST /auth/login` (BCrypt password hashing, JWT
  via existing `JwtUtil`), `GET /auth/me`. `SecurityConfig` switches from permit-all
  to: public = register/login, `GET /provider/**`, public slot listing, `POST
  /bookings`, `POST /ai/chat` is auth-only; provider slot mutations auth-only via a
  JWT filter.
- **Slots:** list a provider's open slots publicly; create/delete scoped to the
  logged-in provider. Add a `service` field to `Slot` (the demo attaches the
  service to the slot; backend currently only has it on `Booking`), and a `note`
  field to `Booking` (the booking form's "Notes"). Map the backend's
  `LocalDate`/`LocalTime` to the demo's `{date,month,year,time}` shape.
- **Bookings:** fix `POST /bookings` to derive the provider from the slot, reject
  double-booking, send the confirmation email to the client (and optionally notify
  the provider). `GET /bookings` scoped to the logged-in provider. Each booking
  gets a random **`cancelToken`** and a **`status`** (confirmed / cancelled).
- **Cancellation:**
  - Provider cancels from the dashboard anytime (auth-only): `POST
    /bookings/{id}/cancel`.
  - Client self-cancels via a public tokenized link: `POST /cancel/{cancelToken}`,
    allowed only if `now < slot start − provider.cancellationWindowHours`; otherwise
    refused with a clear message. The cancel link is included in the confirmation
    email.
  - Either path sets `status=cancelled`, reopens the slot (`booked=false`), and
    emails both parties.
- **Provider settings:** `cancellationWindowHours` on `Tutor` (allowed values 24
  or 48; default 24), editable via `PATCH /auth/me` along with role/bio.
- **AI:** `POST /ai/chat` proxies to the **Google Gemini** API
  (`generativelanguage.googleapis.com`) with the server-side `GEMINI_API_KEY`,
  passes the logged-in provider's current slots as context, parses the JSON
  action, applies it to that provider's real slots, returns a result message.
  Use Gemini's JSON/structured-output mode so the model returns parseable actions.
  **Decision (my call):** support **bulk / multi-slot** actions, not just single
  add/remove — the landing page advertises commands like "Clear all Friday slots"
  and "so it works" is the whole point. The action schema becomes an **array** of
  add/remove operations (plus a `none` message for queries like "what slots do I
  have?"), applied in a loop. Model: a current Gemini model (see "left to builder").
- **Voice input (my call):** a mic button in the assistant records a short clip;
  the browser records audio and uploads it to `POST /ai/voice` (multipart);
  the backend sends the audio to **Gemini (multimodal, audio-capable)** which both
  transcribes and returns the same action schema → applied through the same loop.
  This is the robust "send a voice" path (works cross-browser, one provider).
  Lighter fallback if esra prefers: browser `SpeechRecognition` → text → `/ai/chat`
  (no upload, but spotty on Safari/iOS). Default = the Gemini-audio path.
- **Email:** `JavaMailSender` + `spring.mail.*` from env; a `MailService` sends a
  booking-confirmation template to the client.
- **DB:** Postgres in deployment (persistent); H2 kept for local dev. `ddl-auto`
  set appropriately per profile. Swap the `mysql-connector-j` dependency in
  `pom.xml` for the Postgres driver.
- **Bug fixes:** `Tutor.getTecaherLink/setTecaherLink` typo; `Slot` tutor
  accessor naming; booking→tutor linkage; double-book guard. Delete stray
  `org/example/Main.java`. Make `DataSeeder` idempotent/dev-only — it currently
  re-inserts the unique username "sara" and would crash on the 2nd deploy against
  a persistent DB.
- Config via env vars: `BOOKLINK_JWT_SECRET`, `GEMINI_API_KEY`, `SPRING_MAIL_*`,
  DB URL/creds. Local dev reads them from a **gitignored** file (e.g. `.env` /
  `application-local.properties`); deploy reads them from host env vars. No secrets
  committed.

### Frontend (`~/tutor-booking`)
- Promote the `index.html` demo "Teacher" and "Student" screens into the real
  `dashboard` (authenticated) and public `/<username>` booking pages, reusing their
  exact markup/CSS/behavior, swapping the in-memory `slots` array for backend calls.
- Wire `signup.html` → `POST /auth/register` (incl. role + bio); `login.html` →
  `POST /auth/login` (store JWT); dashboard guarded by the JWT.
- Add-slot form, cancel, and the AI widget call the backend; the AI widget hits
  `POST /ai/chat` (typed) and `POST /ai/voice` (mic) — **no AI-provider call from
  the browser**; the Gemini key stays on the backend.
- **Profile / Settings page** (real version of the demo's "Profile" nav): edit
  role, bio, upload/change photo (avatar click), pick cancellation window (24h/48h)
  → `PATCH /auth/me` + `POST /auth/me/photo`.
- Public page fetches `GET /provider/<username>` + that provider's open slots;
  booking form posts to `POST /bookings`.
- **Public cancel page** at `/cancel/<token>` (target of the email link): looks up
  the booking, shows it, and offers cancel if before the window — else explains why
  not.
- A single `API_BASE` constant points at the deployed backend; clean `/<username>`
  routing via Vercel rewrites.
- **Routing/reserved names (my call):** app pages (`/`, `/login`, `/signup`,
  `/dashboard`), static assets, and the `/api` origin are routed explicitly;
  `/<username>` is the catch-all fallback to the public provider page. A
  reserved-name blocklist (`login`, `signup`, `dashboard`, `api`, `assets`,
  `index`, …) is enforced at registration so a username can never shadow an app
  route.

### Deploy
- Backend → Render or Railway (Java), managed Postgres, env vars set there.
- Frontend → Vercel, `API_BASE` = backend URL, rewrites for `/<username>`.
- CORS on the backend allows the Vercel origin.

## Left to the builder

- Exact current Gemini model id + `generateContent` request shape (endpoint,
  auth header / `?key=`, structured-output config) — pick a current Gemini model
  and verify against live API docs at build time. The demo's Anthropic call +
  `claude-sonnet-4-20250514` is a placeholder to be replaced with Gemini.
- Choice between Render vs Railway for the backend host (either free tier is fine).
- Precise JWT storage on the frontend (localStorage vs cookie) and the filter
  wiring — builder's call, provided the key never leaks and auth-only routes are
  enforced.
- Email template copy and whether the provider also gets a "new booking" notice
  (nice-to-have; client confirmation is required).
- Folder/repo arrangement for the two deploys and whether the two git repos stay
  separate or get unified — builder's call.
