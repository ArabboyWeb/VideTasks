# Vide Tasks AI

**Vide Tasks AI** is a focused, AI-powered task workspace designed for capturing, prioritizing, and finishing meaningful work — featuring a localized Uzbek interface, Kanban & List views, Pomodoro & Zen Flow focus mode with ambient audio, an AI Command Palette (`Ctrl+K`), gamification (XP/ranks & Focus Wisp), and optional PostgreSQL (Neon) persistence.

## Key Features

- **Smart AI Task Parsing** — Enter natural-language tasks and let AI split, categorize, prioritize, and assign due dates automatically.
- **Interactive AI Assistant & Command Palette (`Ctrl+K`)** — Ask questions about your workload, generate daily schedules, break large tasks into subtasks, or trigger actions directly from chat/omnibar.
- **List & Kanban Views** — Seamlessly switch between a sortable list view and a 3-column drag-and-drop Kanban board (`Rejada`, `Jarayonda`, `Bajarildi`).
- **Zen Flow & Pomodoro Focus Mode** — Distraction-free timer with smart priority queuing, skip tracking, Web Notifications, and built-in ambient focus tracks.
- **Productivity Insights** — 30-day local-timezone activity heatmap, category allocation breakdown, and AI weekly review.
- **Offline-First + Optional Neon PostgreSQL Sync** — Works out of the box with `localStorage`, and syncs cleanly to PostgreSQL via `/api/tasks` when `DATABASE_URL` is configured.
- **Security Hardened** — Strict Content-Security-Policy (CSP), XSS-safe zero-dependency Markdown renderer, allowlisted OpenRouter models, server-side payload clamping, per-IP rate limiting, same-origin checks, and verified TLS database connections.

## Tech Stack

- **Framework:** Next.js 16 (App Router) + React 19
- **Language:** TypeScript 5 & Vanilla JS
- **Styling:** Custom design system (`app/globals.css`) with Instrument Sans & Newsreader
- **AI Proxy:** Server-side OpenRouter proxy (`app/api/chat/route.ts`) with model allowlist and rate limiting
- **Database (optional):** PostgreSQL / Neon (`lib/db.ts`, `db/schema.sql`)

## Getting Started

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env.local
   ```

   Set your server-side keys in `.env.local`:

   - `OPENROUTER_API_KEY` — required for AI features (`/api/chat`)
   - `DATABASE_URL` — optional Neon/PostgreSQL connection string (`/api/tasks`)
   - `TASKS_API_TOKEN` — optional bearer token to protect `/api/tasks`
   - `OPENROUTER_SITE_URL` / `OPENROUTER_SITE_NAME` — optional OpenRouter attribution

3. **Initialize PostgreSQL (optional):**

   Run `db/schema.sql` in your Neon SQL editor or via `psql`.

4. **Run the development server:**

   ```bash
   npm run dev
   ```

5. **Run all verification checks:**

   ```bash
   npm run check
   ```

## Security & Architecture Notes

- All AI API keys stay strictly on the server (`/api/chat`) — never exposed to the browser.
- `/api/chat` enforces a model allowlist, message/size limits, clamped `max_tokens`/`temperature`, same-origin checks, and per-IP rate limiting.
- `/api/tasks` validates every payload strictly (refuses non-array wipes with `400`), preserves PostgreSQL `DATE` values as plain `YYYY-MM-DD` strings, enforces TLS verification (`rejectUnauthorized: true`), and uses transactional upserts.
- Markdown output is rendered via a zero-dependency, XSS-safe renderer that allows only `http://` and `https://` links.
- Task data keys (`taskflow_todos`, `taskflow_xp`, `taskflow_chat`) remain fully backward-compatible.

## Contributing

Contributions, issues, and feature requests are welcome! Feel free to open an issue or submit a pull request.

## License

This project is licensed under the [MIT License](LICENSE).
