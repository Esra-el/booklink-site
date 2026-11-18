# BookLink — Finish & Deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the existing BookLink frontend mockups + Spring Boot skeleton into one working, deployed Calendly-style booking product with real accounts, a Gemini-powered (text + voice) slot assistant, client self-cancellation, and confirmation emails.

**Architecture:** Spring Boot REST backend (JWT auth, JPA/Postgres, JavaMailSender, Gemini HTTP client) deployed on a Java host (Render/Railway); static vanilla HTML/CSS/JS frontend deployed on Vercel, talking to the backend over HTTPS with CORS. The real provider/client pages are lifted from the interactive demo inside `index.html`.

**Tech Stack:** Java 21, Spring Boot 4.0.6 (web, data-jpa, security, mail), jjwt 0.12.6, BCrypt, Postgres (prod) / H2 (test+local), Google Gemini `generateContent` API, vanilla JS frontend, Vercel + Render.

**Spec:** `docs/superpowers/specs/2026-11-18-booklink-finish-design.md` (read it alongside this plan).

Backend repo: `~/Downloads/booklink`. Frontend repo: `~/tutor-booking`.

## Global Constraints

- Secrets (`GEMINI_API_KEY`, `SPRING_MAIL_*`, `BOOKLINK_JWT_SECRET`, DB creds) come **only** from env vars / a gitignored local file. Never committed, never served to the browser. esra's Gemini key currently lives in `~/keys` (copy into gitignored backend config, do not commit).
- The real provider dashboard and public booking pages must look/behave like the `index.html` demo's "Teacher"/"Student" screens. Sanctioned additions only: role+bio at signup, a Profile/Settings page, a photo-upload affordance, a voice mic, a cancel page.
- Generic provider↔client wording (not locked to "tutor").
- AI provider is **Gemini**, not Anthropic. Replace the demo's placeholder Anthropic call.
- Cancellation window is per-provider, value **24 or 48** hours, default 24.
- Photos stored in Postgres (`bytea`), capped ~2 MB, types jpeg/png/webp; initials fallback otherwise.

## Review Focus

- **Duplicate username / reserved username at registration** → register must reject a taken username AND a reserved name (`login`,`signup`,`dashboard`,`api`,`assets`,`index`,`cancel`,`provider`,`auth`,`bookings`,`slots`,`ai`) with a clear 409/400, not a 500. (Task 4)
- **Double-booking the same slot** → second `POST /bookings` on an already-booked slot must be rejected (409), slot not re-marked, no email sent. (Task 7)
- **Client cancel inside the cutoff window** → `POST /cancel/{token}` when `now >= start − windowHours` must refuse (409) and leave the booking CONFIRMED and the slot booked. (Task 8)
- **Gemini returns non-JSON / malformed action** → `/ai/chat` must not 500; it returns a graceful `none` message and mutates nothing. (Task 10)
- **Oversized / wrong-type photo upload** → `POST /auth/me/photo` must reject >2 MB or non-image with 400, storing nothing. (Task 5)

---

## PHASE 1 — BACKEND (`~/Downloads/booklink`)

### Task 1: Project hygiene, DB profiles, test harness

**Files:**
- Delete: `src/main/java/org/example/Main.java`
- Modify: `pom.xml` (swap `mysql-connector-j` → `org.postgresql:postgresql`; add `org.springframework.boot:spring-boot-starter-validation`)
- Create: `src/main/resources/application-local.properties` (gitignored), `src/main/resources/application-prod.properties`
- Modify: `src/main/resources/application.properties` (H2 default for test/local dev)
- Create/modify: `.gitignore` (add `application-local.properties`, `.env`, `keys`)
- Modify: `src/main/java/com/booklink/DataSeeder.java` (guard: only seed if repo empty AND `booklink.seed=true`; default off)

**Interfaces:**
- Produces: a buildable project on H2 with `./mvnw test` green; prod profile expects `DATABASE_URL`/`SPRING_DATASOURCE_*` + `ddl-auto=update`.

- [ ] **Step 1:** Delete `org/example/Main.java`; swap the driver + add validation starter in `pom.xml`.
- [ ] **Step 2:** Add profiles: `application.properties` keeps H2 + `booklink.jwt.secret` (from env with a dev default); `application-prod.properties` reads Postgres from env. Make `DataSeeder` no-op unless `booklink.seed=true` and the tutor table is empty.
- [ ] **Step 3:** Add gitignore entries. Verify `grep`-clean of secrets in tracked files.
- [ ] **Step 4:** Run `./mvnw -q test` — expect the existing `contextLoads` to PASS on H2.
- [ ] **Step 5:** Commit: `chore: postgres profile, validation, seed guard, remove scaffold`.

### Task 2: Data model — Tutor / Slot / Booking fields

**Files:**
- Modify: `entity/Tutor.java`, `entity/Slot.java`, `entity/Booking.java`
- Modify: `repository/TutorRepository.java`, `SlotRepository.java`, `BookingRepository.java`
- Test: `src/test/java/com/booklink/entity/ModelMappingTest.java`

**Interfaces:**
- Produces:
  - `Tutor`: + `role:String`, `bio:String`, `photo:byte[]`(@Lob/bytea), `photoContentType:String`, `cancellationWindowHours:int`(default 24). Fix `getTeacherLink/setTeacherLink` typo. `getTutor()/setTutor()` naming kept consistent across entities.
  - `Slot`: + `service:String`; rename accessors to `getTutor()/setTutor()`; fields `date:LocalDate`, `time:LocalTime`, `booked:boolean`, `tutor:Tutor`.
  - `Booking`: + `note:String`, `cancelToken:String`(unique), `status:String`(`CONFIRMED`/`CANCELLED`, default `CONFIRMED`).
  - `TutorRepository.findByUsername`; `existsByUsername`; `existsByEmail`. `SlotRepository.findByTutorIdAndBookedFalse(Integer)`, `findByTutorId`. `BookingRepository.findByTutorId`, `findByCancelToken`.

- [ ] **Step 1:** Write `ModelMappingTest` persisting a Tutor (with photo bytes + cancellationWindowHours), a Slot (with service), a Booking (with note+cancelToken+status) via the repos and reading them back.
- [ ] **Step 2:** Run it — FAIL (fields/accessors missing).
- [ ] **Step 3:** Add the fields/accessors + repo methods above.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit: `feat: extend Tutor/Slot/Booking model for profiles, services, cancellation`.

### Task 3: Security config + JWT filter + password hashing

**Files:**
- Modify: `JwtUtil.java` (add `isValid`/expiry parse helper if needed)
- Create: `security/JwtAuthFilter.java`, `security/CurrentUser.java` (resolves `Tutor` from the token subject=username)
- Modify: `SecurityConfig.java` (stateless; `BCryptPasswordEncoder` bean; public vs authed matchers; register the filter)
- Test: `src/test/java/com/booklink/security/SecurityRulesTest.java` (`@SpringBootTest`+MockMvc)

**Interfaces:**
- Produces: `PasswordEncoder` bean; a filter that reads `Authorization: Bearer <jwt>`, sets the security context; `CurrentUser.tutor()` for controllers. Public: `POST /auth/register`,`POST /auth/login`,`GET /provider/**`,`POST /bookings`,`GET,POST /cancel/**`,`POST /ai/demo`,`GET /`. Authed: everything else.

- [ ] **Step 1:** Write tests: unauthed `GET /auth/me` → 401; unauthed `GET /provider/x` → not 401 (public); a request with a valid token resolves the user.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement the encoder bean, filter, matchers.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit: `feat: stateless JWT security with public/authed route rules`.

### Task 4: Auth endpoints (register / login / me / patch)

**Files:**
- Create: `controller/AuthController.java`, `dto/RegisterRequest.java`, `dto/LoginRequest.java`, `dto/AuthResponse.java`, `dto/TutorView.java`, `dto/UpdateProfileRequest.java`, `service/ReservedNames.java`
- Test: `src/test/java/com/booklink/AuthControllerTest.java`

**Interfaces:**
- Consumes: Task 2 model, Task 3 encoder/JwtUtil/CurrentUser.
- Produces:
  - `POST /auth/register` {name,email,password,username,role,bio} → 200 `AuthResponse{token, tutor:TutorView}`; 409 on taken username/email; 400 on reserved username or blank required fields.
  - `POST /auth/login` {email,password} → 200 `AuthResponse`; 401 on bad creds.
  - `GET /auth/me` (authed) → `TutorView`.
  - `PATCH /auth/me` (authed) {role?,bio?,cancellationWindowHours?} → `TutorView`; 400 if window ∉ {24,48}.
  - `TutorView` excludes password + photo bytes; includes `hasPhoto:boolean`.

- [ ] **Step 1:** Tests: register happy path returns a token; duplicate username → 409; reserved `dashboard` → 400; login good/bad; `PATCH /auth/me` sets window=48, rejects 36.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement controller + DTOs + reserved-name set (from Review Focus list) + BCrypt hashing on register, verify on login.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit: `feat: auth register/login/me/profile with reserved usernames`.

### Task 5: Profile photo upload + serve

**Files:**
- Modify: `AuthController.java` (+`POST /auth/me/photo`), `controller/ProviderController.java` (+`GET /provider/{username}/photo`)
- Test: `AuthControllerTest.java` (append), `ProviderControllerTest.java`

**Interfaces:**
- Produces: `POST /auth/me/photo` (authed, `multipart/form-data` field `file`) → 200; validates content-type ∈ {image/jpeg,image/png,image/webp} and size ≤ 2 MB (else 400); stores bytes+type on the Tutor. `GET /provider/{username}/photo` → 200 image bytes with content-type, or 404 if none.

- [ ] **Step 1:** Tests: upload a small png → 200, then GET photo → 200 image/png; upload 3 MB → 400; upload text/plain → 400; GET photo when none → 404.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement upload + serve (set `spring.servlet.multipart.max-file-size=2MB`).
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit: `feat: provider photo upload and serving`.

### Task 6: Slots endpoints

**Files:**
- Modify: `controller/SlotController.java` (scope to CurrentUser; add listing endpoints), `ProviderController.java` (+public open-slots)
- Test: `SlotControllerTest.java`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  - `GET /slots` (authed) → my slots. `POST /slots` {date,time,service} (authed) → creates for me, `booked=false`. `DELETE /slots/{id}` (authed) → only if mine, else 403/404.
  - `GET /provider/{username}/slots` (public) → that provider's `booked=false` slots.

- [ ] **Step 1:** Tests: authed add slot → appears in my slots and in public open-slots; delete someone else's slot → 403; public open-slots excludes booked.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement with ownership checks.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit: `feat: owner-scoped slot management + public open slots`.

### Task 7: Bookings — create + confirmation email + double-book guard

**Files:**
- Modify: `controller/BookingController.java`
- Create: `service/MailService.java`, `service/BookingService.java`
- Test: `BookingControllerTest.java` (mock `MailService`)

**Interfaces:**
- Consumes: Tasks 2,3,6; Task 9 `MailService` interface (build the interface here, impl in Task 9).
- Produces:
  - `POST /bookings` {slotId, studentFirstName, studentLastName, studentEmail, note} (public) → derives tutor from slot, rejects if slot already booked (409), marks booked, sets `cancelToken` (random UUID), `status=CONFIRMED`, `bookAt=now`; calls `MailService.sendBookingConfirmation(booking, cancelUrl)`; returns the booking.
  - `GET /bookings` (authed) → my bookings.
  - `MailService` interface: `sendBookingConfirmation(Booking, String cancelUrl)`, `sendCancellation(Booking, boolean byProvider)`.

- [ ] **Step 1:** Tests: book an open slot → 200, slot now booked, mail service called once with a cancel URL containing the token; booking the same slot again → 409 and mail NOT called again; `GET /bookings` returns it for the owner.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement `BookingService` + controller; inject `MailService` (interface). Cancel URL = `{booklink.frontend-url}/cancel/{token}`.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit: `feat: booking creation with confirmation email + double-book guard`.

### Task 8: Cancellation — provider + client-with-window

**Files:**
- Create: `controller/CancelController.java`
- Modify: `BookingService.java`, `BookingController.java`
- Test: `CancelControllerTest.java`

**Interfaces:**
- Consumes: Tasks 2,3,7.
- Produces:
  - `POST /bookings/{id}/cancel` (authed, must own) → status=CANCELLED, slot reopened, `MailService.sendCancellation(…, byProvider=true)`.
  - `GET /cancel/{token}` (public) → booking summary + `canCancel:boolean` + `deadline`.
  - `POST /cancel/{token}` (public) → cancel only if `now < slotStart − tutor.cancellationWindowHours`; else 409 with message; on success reopen slot + `sendCancellation(byProvider=false)`. (`slotStart` = `LocalDateTime.of(slot.date, slot.time)`.)

- [ ] **Step 1:** Tests: provider cancels → slot reopened, status CANCELLED; client cancels a slot 3 days out with 24h window → 200; client cancels a slot 12h out with 24h window → 409 and still CONFIRMED; unknown token → 404.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement. Inject the clock as `java.time.Clock` bean so tests can fix "now".
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit: `feat: provider + windowed client cancellation`.

### Task 9: Mail implementation (Gmail SMTP)

**Files:**
- Create: `service/SmtpMailService.java` (implements `MailService`)
- Modify: `application-prod.properties` / local (spring.mail.* from env), `application.properties` (mail disabled/no-op in test via a `@Profile`-gated no-op impl `LoggingMailService`)
- Test: `MailTemplateTest.java` (asserts subject/body contains date, service, cancel link — render method pure, no SMTP)

**Interfaces:**
- Consumes: Task 7 interface.
- Produces: HTML confirmation + cancellation emails via `JavaMailSender`; pure `renderConfirmation(Booking,cancelUrl):String` for testing; a test/local no-op impl so suites never send real mail.

- [ ] **Step 1:** Test the pure render contains the booking date, time, service, and cancel URL.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement SMTP impl (prod) + logging impl (test/local default); `spring.mail.host=smtp.gmail.com`, port 587, STARTTLS, user/pass from env.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit: `feat: Gmail SMTP mail service with test no-op`.

### Task 10: Gemini client + `/ai/chat` + `/ai/demo`

**Files:**
- Create: `service/GeminiClient.java`, `service/SlotAssistant.java`, `controller/AiController.java`, `dto/AiAction.java`, `dto/AiRequest.java`, `dto/AiResponse.java`
- Test: `SlotAssistantTest.java` (mock `GeminiClient`), `AiControllerTest.java`

**Interfaces:**
- Consumes: Tasks 2,3,6.
- Produces:
  - `GeminiClient.generate(String systemPrompt, List<Part> parts): String` — POSTs to `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=${GEMINI_API_KEY}` with `responseMimeType=application/json` + a response schema describing `{actions:[{op:"add|remove", date,month,year,time,service}], message}`; returns the model's JSON text. Model id verified against live docs at build time (default a current `gemini-*-flash`).
  - `SlotAssistant.handle(Tutor, String message): AiResponse` — builds the slots-context prompt, calls Gemini, parses the actions array, applies add/remove to that tutor's real slots (bulk-capable), returns `{message, slots}`. Malformed JSON → `{message:"Sorry, I didn't catch that.", slots:unchanged}` (no 500, no mutation).
  - `POST /ai/chat` {message} (authed) → `AiResponse` on the current user's slots.
  - `POST /ai/demo` {message, slots[]} (public, stateless) → actions applied to the posted slots array only (for the landing page); never touches the DB.

- [ ] **Step 1:** Tests (mock GeminiClient returning canned JSON): "add Monday 10:00 Math" → a slot added; "clear all Friday slots" → all Friday slots removed (bulk); malformed JSON → unchanged + graceful message; `/ai/chat` unauthed → 401.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement. Use `RestClient`. Centralize the system-prompt builder (shared by chat + demo).
- [ ] **Step 4:** Run — PASS. Then one live smoke call against the real key (manual, outside the test suite) to confirm model id + shape; record the working model id in `application.properties` as `booklink.gemini.model`.
- [ ] **Step 5:** Commit: `feat: Gemini slot assistant (chat + stateless demo)`.

### Task 11: Voice endpoint `/ai/voice`

**Files:**
- Modify: `AiController.java`, `GeminiClient.java` (accept inline audio part), `SlotAssistant.java`
- Test: `AiControllerTest.java` (append; mock GeminiClient)

**Interfaces:**
- Produces: `POST /ai/voice` (authed, multipart `audio`) → base64-inlines the audio as a Gemini `inline_data` part (mime from upload) alongside the same system prompt → same parse/apply pipeline → `AiResponse`. Cap audio ≤ ~5 MB.

- [ ] **Step 1:** Test: posting an audio blob routes through GeminiClient with an audio part and applies the returned actions (GeminiClient mocked).
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement audio-part support.
- [ ] **Step 4:** Run — PASS. Manual live smoke with a real short clip.
- [ ] **Step 5:** Commit: `feat: voice command endpoint via Gemini audio`.

### Task 12: CORS + error shape

**Files:**
- Modify: `SecurityConfig.java` (CORS from `booklink.cors.origins` env, csv), create `web/GlobalExceptionHandler.java` (`@RestControllerAdvice` → `{error, message}` with right status for 400/401/403/404/409)
- Test: `CorsAndErrorsTest.java`

- [ ] **Step 1:** Tests: preflight from the configured origin allowed; a thrown "username taken" maps to 409 JSON `{error,message}`, not a stacktrace.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement CORS config + advice.
- [ ] **Step 4:** Run `./mvnw -q test` — ALL backend tests PASS.
- [ ] **Step 5:** Commit: `feat: CORS config + JSON error handler`.

---

## PHASE 2 — FRONTEND (`~/tutor-booking`)

> Verification here is in the browser against a locally-running backend (`./mvnw spring-boot:run`, H2). Use the `run` skill / Chrome tools; no unit-test framework is being introduced into this static site.

### Task 13: Shared API layer

**Files:** Create `js/api.js`; add `<script src="js/api.js">` where needed.

**Interfaces:**
- Produces global `API` object: `API.base` (from `window.BOOKLINK_API_BASE` or `http://localhost:8080`), `API.token` get/set/clear in `localStorage`, `API.get/post/patch/postForm(path, body)` adding `Authorization` when a token exists and throwing on non-2xx with the parsed `{message}`.

- [ ] **Step 1:** Implement `js/api.js`.
- [ ] **Step 2:** Verify in browser console: `API.base` resolves; `API.post('/auth/login',…)` surfaces the backend error message.
- [ ] **Step 3:** Commit: `feat: shared frontend API client`.

### Task 14: Signup + login wiring

**Files:** Modify `signup.html` (add role + bio fields; submit → `POST /auth/register`), `login.html` (submit → `POST /auth/login`). On success store token, go to `dashboard.html`. Show inline errors (taken username, bad creds). A page-load guard redirects to `login.html` if no token on protected pages.

- [ ] **Step 1:** Add fields + submit handlers + error display + token storage.
- [ ] **Step 2:** Browser: register a new provider → lands on dashboard; duplicate username → inline error; logout→login works.
- [ ] **Step 3:** Commit: `feat: wire signup/login to backend`.

### Task 15: Real dashboard (link, stats, slots, bookings)

**Files:** Rebuild `dashboard.html` using the demo's "Teacher" visual language from `index.html` (profile card, stats, bookings list with detail + cancel, open-slots list) as a full page; add the Add-Slot form (`POST /slots`) and real `GET /slots`+`GET /bookings`. "Your link" shows `window.location.origin + '/' + username` with working Copy. Booking detail → provider cancel (`POST /bookings/{id}/cancel`).

- [ ] **Step 1:** Build the page from live data; wire add-slot, delete-slot, cancel-booking.
- [ ] **Step 2:** Browser: add a slot (appears), see a booking made from the public page, cancel it (slot reopens), copy link.
- [ ] **Step 3:** Commit: `feat: live provider dashboard`.

### Task 16: Dashboard AI assistant (typed + voice)

**Files:** Modify `dashboard.html` — the AI widget calls `POST /ai/chat` (typed) and `POST /ai/voice` (mic via `MediaRecorder`), then re-renders slots from the response. Mic button records → uploads → applies. Graceful message on error.

- [ ] **Step 1:** Implement chat + `MediaRecorder` voice upload; re-render on response.
- [ ] **Step 2:** Browser: "add slot Friday 9am Physics" adds it; "clear all Friday slots" clears them; mic → speak a command → applied (needs backend + real key).
- [ ] **Step 3:** Commit: `feat: dashboard Gemini assistant with voice`.

### Task 17: Profile / Settings page

**Files:** Create `profile.html` (linked from the dashboard "Profile" nav): edit role/bio (`PATCH /auth/me`), upload/change photo (`POST /auth/me/photo`), choose cancellation window 24h/48h. Dashboard profile-card avatar click → upload.

- [ ] **Step 1:** Build the page + wire the three updates; reflect the photo via `GET /provider/{username}/photo` with initials fallback.
- [ ] **Step 2:** Browser: change role/bio/window persists after reload; upload a photo shows on profile + public page.
- [ ] **Step 3:** Commit: `feat: provider profile/settings page`.

### Task 18: Public provider + booking page

**Files:** Create `provider.html` (the page `/<username>` rewrites to). Reads username from the path (or `?u=`), fetches `GET /provider/{username}` + `/slots`, renders the demo's "Student" flow (profile header, calendar of open/full/empty days → day → slots → form → confirm) and posts `POST /bookings`. Rework `profile_link.html`/`booking.html` drafts into this one real page (keep the demo look). Confirmation screen shows the emailed-confirmation note.

- [ ] **Step 1:** Build from the demo "Student" renderer against live data; wire booking.
- [ ] **Step 2:** Browser: open `/<username>`, book an open slot, see confirmation; booked slot shows Full; it appears in the provider dashboard.
- [ ] **Step 3:** Commit: `feat: public provider booking page`.

### Task 19: Cancel page + landing AI + cleanup

**Files:** Create `cancel.html` (reads token from path, `GET /cancel/{token}` → show booking + Cancel button; `POST` on click; render refusal if inside window). Modify `index.html`: replace the Anthropic `sendAI()` call with `POST /ai/demo` (stateless), remove any key usage. Remove dead `profile_link.html`/old `booking.html` or redirect them.

- [ ] **Step 1:** Build cancel page; repoint landing AI to `/ai/demo`.
- [ ] **Step 2:** Browser: landing AI demo responds; email cancel link cancels a far-out booking and refuses a near one.
- [ ] **Step 3:** Commit: `feat: cancel page + landing demo on backend; remove dead mockups`.

---

## PHASE 3 — DEPLOY & INTEGRATE

### Task 20: Backend deploy config

**Files:** Create `Dockerfile` (or `render.yaml`) in `~/Downloads/booklink`; document required env vars. Target Render (free web service + free Postgres) — Railway is an acceptable swap.

**Env (set in host dashboard):** `SPRING_PROFILES_ACTIVE=prod`, `DATABASE_URL`/datasource creds, `BOOKLINK_JWT_SECRET`, `GEMINI_API_KEY`, `BOOKLINK_GEMINI_MODEL`, `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD`, `BOOKLINK_FRONTEND_URL`, `BOOKLINK_CORS_ORIGINS`.

- [ ] **Step 1:** Add Dockerfile (eclipse-temurin 21, `./mvnw -q package -DskipTests`, run the jar) + `.dockerignore`.
- [ ] **Step 2:** Build the image locally and run against a local Postgres to confirm prod profile boots.
- [ ] **Step 3:** Commit: `chore: backend deploy config`. **(Needs esra's Render/Railway login — interactive; pause here for his auth.)**

### Task 21: Frontend deploy config

**Files:** Create `vercel.json` in `~/tutor-booking` (rewrites: explicit routes for the real pages + static assets; `/(:username)` catch-all → `/provider.html`). Create `js/config.js` setting `window.BOOKLINK_API_BASE` to the deployed backend URL. Reference it before `api.js`.

- [ ] **Step 1:** Add `vercel.json` + `config.js`.
- [ ] **Step 2:** Local check with `vercel dev` (or a static server) that `/<username>` resolves to the provider page and app routes still work.
- [ ] **Step 3:** Commit: `chore: vercel rewrites + API base config`.

### Task 22: Deploy, wire, and verify end-to-end

- [ ] **Step 1:** Deploy backend (Render) with env vars; confirm `GET /` / health responds.
- [ ] **Step 2:** Set `BOOKLINK_CORS_ORIGINS` + `BOOKLINK_FRONTEND_URL` to the Vercel URL; deploy frontend (`vercel --prod`) with `BOOKLINK_API_BASE` = backend URL.
- [ ] **Step 3:** End-to-end on the live link: sign up → dashboard → add slots (typed + voice) → open `/<username>` in another browser → book → confirmation email arrives → cancel via email link → provider sees it.
- [ ] **Step 4:** Hand esra the live Vercel link and open it.

## Self-Review notes

- Spec coverage: auth (T3,4), profile+photo+window (T4,5,17), slots (T6), bookings+email (T7,9), cancellation windowed (T8), Gemini chat/demo/voice (T10,11), frontend pages all (T13–19), split deploy + CORS (T12,20–22), Gemini-not-Anthropic (T10,19), generic wording (copy throughout). No orphan requirements.
- Review Focus items each pinned to a task's tests (T4,7,8,10,5).
- Interfaces named consistently (`getTutor/setTutor`, `MailService`, `AiResponse`, `cancelToken`, `cancellationWindowHours`) across producing/consuming tasks.
- Deploy tasks (20–22) require esra's hosting logins; those steps are interactive and flagged.
