# Vide Tasks AI

**Vide Tasks AI** is a focused task workspace designed for capturing, prioritizing, and finishing meaningful work — featuring a localized Uzbek interface, Kanban & List views, Pomodoro & Zen Flow focus mode with ambient audio, an AI Command Palette (`Ctrl+K`) when server-hosted, gamification (XP/ranks & Focus Wisp), and optional PostgreSQL (Neon) persistence.

## Key Features

- **Smart AI Task Parsing** — Enter natural-language tasks and let AI split, categorize, prioritize, and assign due dates automatically.
- **Interactive AI Assistant & Command Palette (`Ctrl+K`)** — Ask questions about your workload, generate daily schedules, break large tasks into subtasks, or trigger actions directly from chat/omnibar.
- **List & Kanban Views** — Seamlessly switch between a sortable list view and a 3-column drag-and-drop Kanban board (`Rejada`, `Jarayonda`, `Bajarildi`).
- **Zen Flow & Pomodoro Focus Mode** — Distraction-free timer with smart priority queuing, skip tracking, Web Notifications, and built-in ambient focus tracks.
- **Productivity Insights** — 30-day local-timezone activity heatmap, category allocation breakdown, and AI weekly review.
- **Offline-First + Optional Neon PostgreSQL Sync** — Works out of the box with `localStorage`, and syncs cleanly to PostgreSQL via `/api/tasks` when deployed on Vercel/Node with `DATABASE_URL`.
- **Static GitHub Pages mode** — Task management runs locally in the browser. AI and PostgreSQL sync require a server-backed deployment.
- **Security Hardened** — Strict Content-Security-Policy (CSP), XSS-safe zero-dependency Markdown renderer, allowlisted OpenRouter models on `/api/chat`, server-side payload clamping, per-IP rate limiting, same-origin checks, and verified TLS database connections.

## Tech Stack

- **Framework:** Next.js 16 (App Router) + React 19
- **Language:** TypeScript 5 & Vanilla JS
- **Styling:** Custom design system (`app/globals.css`) with Instrument Sans & Newsreader
- **AI Proxy (optional server mode):** `app/api/chat/route.ts`
- **Database (optional server mode):** PostgreSQL / Neon (`lib/db.ts`, `db/schema.sql`)

## Publishing to GitHub Pages

This repository includes an automated GitHub Pages workflow in `.github/workflows/pages.yml` and a static export build script in `scripts/build-pages.mjs`.

1. Push your `main` branch to GitHub.
2. In your GitHub repository, go to **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. The **Deploy to GitHub Pages** workflow will automatically run `npm run build:pages`, generate `./out` (with `.nojekyll` and the correct `/<repo-name>` base path), and publish your site.
5. The published site supports local task management. AI and database sync are unavailable on static GitHub Pages.

To test the GitHub Pages static export locally:

```bash
npm run build:pages
```

## Local Development (Full-Stack Next.js / Vercel Mode)

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env.local
   ```

   Set your server-side keys in `.env.local`:

   - `OPENROUTER_API_KEY` — required for server-side `/api/chat` proxy
   - `DATABASE_URL` — optional Neon/PostgreSQL connection string (`/api/tasks`)
   - `TASKS_API_TOKEN` — optional bearer token to protect `/api/tasks`
   - `OPENROUTER_SITE_URL` / `OPENROUTER_SITE_NAME` — optional OpenRouter attribution

3. **Initialize PostgreSQL (optional):**

   Run `db/schema.sql` in your Neon SQL editor or via `psql`.

4. **Run the development server:**

   ```bash
   npm run dev
   ```

5. **Run verification checks:**

   ```bash
   npm run lint
   npm run typecheck
   npm run build:pages
   ```

## Contributing

Contributions, issues, and feature requests are welcome! Feel free to open an issue or submit a pull request.

## License

This project is licensed under the [MIT License](LICENSE).
