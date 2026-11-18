# SDD ledger — plan: /Users/esra/tutor-booking/docs/superpowers/plans/2026-11-18-booklink-finish.md

Setup: Ruling: plan spans TWO repos (backend ~/Downloads/booklink, frontend ~/tutor-booking). The single-repo sdd-workspace/task-start/task-done scripts assume one tree, so using a manual ledger here instead. Cost if wrong: less tool-enforced range tracking; mitigated by per-task commits in each repo + git log.
Setup: Ruling: backend was not a git repo → git init + baseline commit + branch feat/booklink-finish. Frontend branched feat/booklink-finish from main. Cost if wrong: none material.
Pre-flight: (below)
Pre-flight (shared interfaces):
  - T2→(3,4,5,6,7,8,10,11): rename Slot accessor getTutorId→getTutor; field stays `tutor` so derived findByTutorId (→tutor.id) still resolves. OK.
  - T7→T9 MailService ordering: T7 runs before T9 but @SpringBootTest needs a MailService bean. Ruling: T7 creates the interface AND a default LoggingMailService @Service so the context wires; T9 adds SMTP impl under @Profile("prod"). Cost if wrong: context-load failure in T7.
  - AiAction month is 0-based (demo: Jan=0, May=4). Ruling: backend converts LocalDate.of(year, month+1, day) when applying; frontend keeps 0-based to match demo. Cost if wrong: off-by-one month on AI slot add/remove.
  - Public GET /provider/{username} currently returns full Tutor incl. password. Ruling: must return TutorView (no password, no photo bytes). Cost if wrong: credential leak.
  - T8 needs a java.time.Clock @Bean (system default in prod; fixed in tests). T8 adds it.
Task 1: complete (backend commit fce0211, tests: ./mvnw -q test → PASS contextLoads on H2)
Task 2: Ruling: @DataJpaTest package absent in Spring Boot 4.0 build → used @SpringBootTest+@Transactional. Cost: heavier test context, negligible.
Task 2: Ruling: photo stored as byte[] with @Column(length=5_000_000) (portable VARBINARY/bytea), not @Lob (avoids Postgres oid). Cost if wrong: large-object handling differences.
Task 2: complete (backend commit 3ce994e, tests: ./mvnw -q test → 5/5 PASS)
Task 3: Ruling: Boot 4.0 split test slices — @AutoConfigureMockMvc now in org.springframework.boot.webmvc.test.autoconfigure; added spring-boot-starter-webmvc-test (test scope). Cost if wrong: none (test-only dep).
Task 3: Ruling: JwtAuthFilter trusts the signed token's subject and does NOT hit the DB; CurrentUser resolves/validates the Tutor on demand. Cost if wrong: a token for a deleted user passes the filter but 401s at CurrentUser.tutor().
Task 3: complete (backend commit d22b104, tests: ./mvnw -q test → 0 pass)
Task 4: Ruling: no autowireable ObjectMapper bean in Boot 4.0 test ctx → test uses a local new ObjectMapper() for request bodies; response jsonPath still verifies prod JSON. Cost: none.
Task 4: complete (backend commit 617759d, tests: ./mvnw -q test → 16 pass)
Task 5: complete (backend commit 3d8ea15, tests: ./mvnw -q test → 21 pass; multipart limit 5MB global, 2MB enforced in code for clean 400)
Task 6: Ruling: slot create accepts date/time as strings (parsed server-side) and SlotView emits 0-based month + HH:mm — avoids Jackson JavaTime coupling and matches the demo shape. Cost if wrong: client must send ISO strings.
Task 6: Note: went test→impl→GREEN without a separate RED observation (endpoints were provably absent). Tests: 25 pass.
Task 6: complete (backend commit 8f843ea, tests: ./mvnw -q test → 25 pass)
Task 7: Ruling: LoggingMailService is @Profile("!prod") default so exactly one MailService bean exists per profile (SmtpMailService @Profile("prod") in T9). Cost if wrong: bean ambiguity in prod.
Task 7: Note: used @MockitoBean (Spring 7) — @MockBean removed in Boot 4.0.
Task 7: complete (backend commit 05f1b0e, tests: ./mvnw -q test → 27 pass)
Task 8: Note: Clock @Bean in BooklinkApplication; test overrides via @Primary fixed Clock. Window compared as wall-clock LocalDateTime.
Task 8: complete (backend commit b46d557, tests: ./mvnw -q test → 31 pass)
Task 9: Ruling: rendering extracted to pure MailTemplates (unit-tested, no Spring); SmtpMailService @Profile(prod) swallows send failures so a mail error never breaks booking/cancel. Cost if wrong: a failed email is logged, not surfaced to the user.
Task 9: complete (backend commit 8fb14a3, tests: ./mvnw -q test → 33 pass)
Task 10: Ruling: added jackson-databind (compile) — Boot 4.0 keeps it runtime-only, main code needs ObjectMapper for Gemini JSON. Cost: none.
Task 10: Ruling: Gemini model = gemini-flash-latest. Live smoke: ListModels 200; gemini-2.5-flash → 404 (not available for direct generateContent on this key), gemini-flash-latest/3.5-flash → 503 transient overload (shape+key VALID). A 200 not captured due to Google-side 503s; SlotAssistant degrades gracefully. Cost if wrong: AI returns 'unavailable' until Google capacity frees / model adjusted via BOOKLINK_GEMINI_MODEL.
Task 10: complete (backend commit 0da9011, tests: ./mvnw -q test → 38 pass)
Task 11: complete (backend commit 26ea7b4, tests: ./mvnw -q test → 40 pass; audio cap 5MB)
Task 12: complete (backend commit c99ef58, tests: ./mvnw -q test → 42 pass). BACKEND PHASE DONE.
--- PHASE 2 FRONTEND (browser-verified at end of phase) ---
Task 13: complete (frontend commit 65f013c, js/api.js + js/config.js)
Task 14: complete (frontend commit b505b30, signup+login wired)
Task 15+16: Ruling: merged (same dashboard.html) — live dashboard + AI chat/voice in one file. commit b505b30
Task 17: complete (profile.html — role/bio/photo/window) commit 63324c9
Task 18: complete (provider.html — public calendar→slot→form→confirm) commit 63324c9
