# Rug Café Assistant (Vapi Widget)

Floating chat + voice assistant powered by the Vapi web widget. Visitors can ask about menu items, dietary options, opening hours, book tables, or add products to their basket while keeping the experience on-brand.

## Quick Start

Prereqs
- Node.js >= 18 (recommended >= 18.18)
- Vapi public key + assistant ID (create in the Vapi dashboard)
- Optional: Supabase project for bookings/analytics

Steps
1. Install deps: `npm install`
2. Copy env file: `cp .env.example .env`
3. Populate:
   - `VITE_VAPI_PUBLIC_KEY=<your_public_key>`
   - `VITE_VAPI_ASSISTANT_ID=<your_assistant_id>`
   - Optional analytics: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
4. Start the local helper (terminal 1): `npm run api:server`
5. Start Vite dev server (terminal 2): `npm run dev`
6. Open the printed localhost URL, click the “Ask The Rug” widget, try both chat and voice, book a table, and add a product to the cart.

## How It Works

- `src/components/VapiAssistantWidget.tsx` loads the widget script once, renders the floating launcher, and keeps UI state in sync (mode, status, feedback chip).
- We feed dynamic context through `assistant-overrides`:
  - `page_context`: clipped snapshot of the current page text.
  - `product_catalogue`: concise list of coffee products.
  - `integration_protocol`: instructions that teach the assistant how to emit structured `action` code blocks so the client can perform in-app actions.
- Widget events (`message`, `call-start`, `call-end`, `error`) are wired to local handlers:
  - `add_to_basket` → updates the cart via `src/lib/cart.ts` and shows confirmation.
  - `clear_basket` → wipes the cart.
  - `book_table` → posts to `/api/booking`, persisting to Supabase (or JSON fallback) and notifies the widget.
- A small mode toggle (chat / voice) sits beside the launcher to expose both interaction styles without losing branding.

## Configuration

Environment variables (see `.env.example`)
- `VITE_VAPI_PUBLIC_KEY` — public key from dashboard.vapi.ai (safe in client code).
- `VITE_VAPI_ASSISTANT_ID` — assistant ID to load.
- `VITE_VAPI_DEFAULT_MODE` (optional) — `voice` or `chat`; controls the initial toggle state.
- `VITE_ASSISTANT_VERSION` (optional) — label included with analytics events (`vapi-widget-v1` default).
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — optional for analytics + bookings in production.

Widget props (set in `VapiAssistantWidget.tsx`)
- `mode` and the selector determine whether the widget starts in chat or voice mode; users can toggle freely.
- Button + theme colours are aligned with the existing gradient (`from-[#E3833B] to-[#FFB347]`).
- Labels (`main-label`, `start-button-text`, `empty-*`) mirror the previous UI copy.

## Files of Interest
- `src/components/VapiAssistantWidget.tsx` — main integration + action handling.
- `src/types/vapi-widget.d.ts` — JSX typings for the custom element.
- `server/index.js` — local API helper (bookings, analytics endpoints).
- `api/booking.ts`, `api/bookings.ts` — Vercel functions for production.
- `src/lib/cart.ts` — cart store used by the assistant when handling basket actions.
- `docs/REQUIREMENTS.md` — checklist and troubleshooting.

## Action Protocol

The assistant is expected to emit fenced code blocks labelled `action` containing JSON. Supported actions:

```action
{ "type": "add_to_basket", "items": [{ "product": "Resolute House Blend", "quantity": 1 }] }
```

- `add_to_basket`: list of `{ product, quantity }`; product can be name or ID.
- `clear_basket`: no payload required.
- `book_table`: `{ date, time, partySize, name, contact: { email|phone }, specialRequests? }`.

When the widget fires a `message` event with one of these actions, the client executes it locally and dispatches a `client-action-complete` event back to the widget so the agent can acknowledge success/failure.

## Analytics & Admin Dashboard

- `server/index.js` exposes `/api/voice/actions`, `/api/voice/metrics`, `/api/voice/sessions` for compatibility with the admin dashboard (`/admin/voice`).
- `VapiAssistantWidget` continues to post basket + booking events so session metrics remain accurate.
- Configure Supabase (`voice_sessions` table) using the schema in `README.md` to persist analytics beyond local JSON.

## Customising the Experience

- Update branding: tweak the gradient or chip styles in `VapiAssistantWidget.tsx`.
- Expose additional modes or filters: extend the toggle UI or add new widget props.
- Extend context: enrich `page_context` or append more structured data to `assistant-overrides`.
- Additional actions: expand the `supportedActions` list in `VapiAssistantWidget.tsx` and teach the assistant about the new action in `ACTION_PROTOCOL`.

## Troubleshooting

- Widget not loading: ensure the script URL is reachable (allows async loading) and the Vapi key/assistant ID are valid.
- Mic blocked: Vapi widget requests permissions automatically; check browser settings if the call never starts.
- Basket not updating: confirm the assistant outputs the `action` code block and that the product name/ID matches catalogue entries.
- Booking failures: inspect the network tab for `/api/booking` responses; the helper server returns validation errors with helpful messages.
- Analytics empty: confirm Supabase credentials in `.env` and that `/api/voice/actions` receives events (see browser network tab).

## Production Notes

- The Vapi public key is safe to ship; no private keys are exposed to the browser.
- Host the API helper (or equivalent serverless functions) behind HTTPS so bookings and analytics remain secure.
- Audit the assistant prompt in the Vapi dashboard to keep instructions aligned with `integration_protocol`.
- Consider route-based overrides (e.g., different context for `/menu`) by expanding the data passed to `assistant-overrides`.
