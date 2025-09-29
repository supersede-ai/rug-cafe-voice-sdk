# Rug Café Assistant — Requirements & Setup

## System Requirements
- Node.js: >= 18 (recommended >= 18.18)
- npm: v9+ (bundled with Node)
- Modern browser with WebRTC + microphone support (Chrome/Edge recommended)
- Network access to `dashboard.vapi.ai` (for widgets) and your hosting domain for `/api/*`

## Repository Setup
1. Clone the repo
2. Install dependencies: `npm install`
3. Create env file: `cp .env.example .env`
4. Update `.env`:
   - `VITE_VAPI_PUBLIC_KEY=<your_public_key>`
   - `VITE_VAPI_ASSISTANT_ID=<your_assistant_id>`
   - Optional: `VITE_VAPI_DEFAULT_MODE=chat` if you prefer the widget to open in chat first
   - Optional analytics: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`

## Running Locally
Open two terminals.

Terminal 1 — local API helper (bookings + analytics)
```
npm run api:server
```
Listens on `http://localhost:8787` (auto-increments if busy) and updates `server/.port` for the Vite proxy.

Terminal 2 — Vite dev server
```
npm run dev
```
Vite starts on `http://localhost:8080` (auto-increments if needed).

Then open the printed local URL, click the “Ask The Rug” widget, allow mic access if prompted, and test chat + voice, booking flow, and basket additions.

### Environment variables
- `.env` is loaded automatically by the API helper (`server/index.js`).
- Public Vapi keys are safe in client bundles. Keep Supabase service keys server-only.
- Leave `PORT=8787` in `.env` so the proxy in `vite.config.ts` continues to forward `/api` to the helper server.

## Important Paths
- `src/components/VapiAssistantWidget.tsx` — Widget integration, action handling, analytics hooks.
- `src/types/vapi-widget.d.ts` — TypeScript declarations for the custom element.
- `server/index.js` — Local API helper (bookings + analytics endpoints).
- `api/booking.ts`, `api/bookings.ts` — Vercel functions for production deployments.
- `.env.example` — Environment variable template.

## Notes for Collaborators
- Do not commit `.env` (it's ignored by `.gitignore`).
- Vapi public keys are safe to share; Supabase service keys are not.
- If you change ports, update `PORT` in `.env` and restart both `npm run api:server` and `npm run dev`.
- Keep the assistant prompt in the Vapi dashboard aligned with `integration_protocol` defined in `VapiAssistantWidget.tsx` so app actions keep working.
