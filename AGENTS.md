# Repository Guidelines

## Git & Remote Safety
- Never run `git push`, `git push --force`, or modify remotes unless explicitly instructed by the maintainer for that specific action. Always seek explicit confirmation before any remote write.
- Local work allowed: `git status`, `git diff`, `git add`, and `git commit` (no pushes). Avoid `git rebase --rebase-merges` or history rewrites without instruction.

## Project Structure & Module Organization
- `src/` — React + TypeScript app: `components/` (UI), `pages/` (routes), `hooks/`, `lib/`, widget integration in `components/VapiAssistantWidget.tsx`.
- `server/` — Local Node API server for bookings + analytics (`server/index.js`).
- `api/` — Vercel serverless endpoints for bookings/health checks.
- `public/` — Static assets; `dist/` — build output; `docs/` — project docs.

## Build, Test, and Development Commands
- `npm run dev`: Start Vite dev server (http://localhost:8080 → auto-increment if busy).
- `npm run api:server`: Start local API helper (bookings + analytics).
- `npm run build`: Production build to `dist/`.
- `npm run preview`: Preview the production build locally.
- `npm run lint`: Run ESLint against the repo.

Example local dev: `npm run api:server` (terminal 1), `npm run dev` (terminal 2).

## Coding Style & Naming Conventions
- TypeScript + React; 2-space indent; prefer functional components and hooks.
- Components: `PascalCase` (`src/components/EnhancedMenu.tsx`). Hooks: `camelCase` file starting with `use-` (`src/hooks/use-mobile.tsx`).
- Modules: directory `kebab-case` for features; assistant widget lives in `src/components/VapiAssistantWidget.tsx`.
- Linting: ESLint (see `eslint.config.js`). Tailwind for styling (`tailwind.config.ts`).

## Testing Guidelines
- No automated tests yet. Validate via lint + manual QA:
  1) Run the API helper and Vite as above.
  2) Open the app, click the “Ask The Rug” widget, confirm chat + voice interactions work.
- If adding tests, prefer Vitest + React Testing Library and collocate as `*.test.ts(x)` near source.

## Commit & Pull Request Guidelines
- Use Conventional Commits seen in history: `feat:`, `fix:`, `docs:`, `chore:`.
- PRs should include: clear description, linked issues, screenshots of UI changes, and steps to reproduce/verify.
- Note any env/config changes in PR (e.g., `VITE_VAPI_PUBLIC_KEY`, widget styling).

## Security & Configuration Tips
- Public Vapi keys are safe client-side, but keep Supabase service keys server-only.
- Local dev uses Vite proxy to `:8787` (see `vite.config.ts`).
- Env template: `.env.example` (copy to `.env`).
