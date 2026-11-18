# BookLink — Deploy guide

BookLink is two pieces:

- **Backend** (Spring Boot) → a Java host. Vercel can't run Java, so it goes on **Render** (free).
- **Frontend** (static HTML/JS, this repo) → **Vercel** (free).

They talk over HTTPS; the Gemini key and email login live **only** on the backend.

---

## 1. Backend → Render

The backend repo is `~/Downloads/booklink`.

1. Push it to GitHub (one-time):
   ```bash
   cd ~/Downloads/booklink
   gh repo create booklink-api --private --source=. --push   # or create manually and git push
   ```
2. In Render: **New → Blueprint**, pick the `booklink-api` repo. `render.yaml` provisions the web service **and** a free Postgres and wires the DB automatically.
3. Fill the secrets it asks for (marked `sync:false`):
   - `GEMINI_API_KEY` — your Gemini key (the one in `~/keys`)
   - `SPRING_MAIL_USERNAME` — your Gmail address
   - `SPRING_MAIL_PASSWORD` — your Gmail **app password** (Google account → Security → 2-Step Verification → App passwords)
   - `BOOKLINK_FRONTEND_URL` — your Vercel URL (set after step 2 below), e.g. `https://booklink.vercel.app`
   - `BOOKLINK_CORS_ORIGINS` — same Vercel URL
4. Deploy. Note the service URL, e.g. `https://booklink-api.onrender.com`.

> Gemini note: the model is `gemini-flash-latest`. Your key works; if Google returns "overloaded" (503) the assistant shows a friendly "unavailable" message and the rest of the app is unaffected.

---

## 2. Frontend → Vercel

1. Set the backend URL in `js/config.js` → replace `PROD_API_BASE` with your Render URL:
   ```js
   var PROD_API_BASE = "https://booklink-api.onrender.com";
   ```
   Commit it.
2. Deploy:
   ```bash
   cd ~/tutor-booking
   npx vercel --prod        # first run: log in + link the project
   ```
   `vercel.json` makes `/<username>` serve the public booking page and `/cancel/<token>` the cancel page.
3. Copy the Vercel URL back into Render's `BOOKLINK_FRONTEND_URL` and `BOOKLINK_CORS_ORIGINS`, and redeploy the backend (so emails link correctly and CORS allows the site).

---

## 3. Smoke test (live)

- Open the Vercel URL → **Sign up** → you land on the dashboard with your link `.../yourname`.
- Add a slot → open your link in another browser → book it → you get a confirmation email → it shows in your dashboard.
- Cancel from the email link (before the cutoff) or from the dashboard.

## Local development

```bash
# backend (H2, resets on restart)
cd ~/Downloads/booklink && GEMINI_API_KEY=$(tr -d '[:space:]' < ~/keys) ./mvnw spring-boot:run
# frontend
cd ~/tutor-booking && python3 -m http.server 5500
# open http://localhost:5500
```
