# Vapi Integration Notes

This document captures every code/config change required to ship the Rug Café website with the Vapi voice + chat assistant embedded and working end to end.

## 1. Environment Variables

- `VITE_VAPI_PUBLIC_KEY` — Vapi public web key used by the widget (`.env.example` enumerates the variable).
- `VITE_VAPI_ASSISTANT_ID` — Assistant UUID that the widget loads on start.
- Optional tuning: `VITE_VAPI_DEFAULT_MODE`, `VITE_ASSISTANT_VERSION` for UI defaults + analytics tagging.

## 2. Widget Component (`src/components/VapiAssistantWidget.tsx`)

- Loads the Vapi web widget script (`https://unpkg.com/@vapi-ai/client-sdk-react/dist/embed/widget.umd.js`) once and renders a floating launcher.
- Computes dynamic assistant overrides (integration protocol, product catalogue, current page context) before passing them to the widget.
- Wires widget events (`call-start`, `call-end`, `message`, `error`) to local handlers for:
  - Cart actions (`add_to_basket`, `clear_basket`).
  - Booking flow (`book_table` → `/api/booking`).
  - Analytics dispatch via `/api/voice/actions`.
- Provides UI state (mode toggle between voice/chat, status chip, feedback toast) and keeps it in sync with widget lifecycle.

## 3. Request Payload Normalisation (`src/components/VapiAssistantWidget.tsx:309`)

- Added a guarded `window.fetch` shim that intercepts `https://api.vapi.ai/call/web` requests the widget issues.
- Promotes `assistant.assistantId`/`assistant.id` and `assistant.assistantOverrides` to the top level (`assistantId`, `assistantOverrides`) because the latest Vapi backend rejects the nested structure the current embed still emits.
- Removes the legacy `assistant` object before forwarding the request, resolving the `assistant.property … should not exist` 400 responses and letting sessions start successfully.

## 4. Types (`src/types/vapi-widget.d.ts`)

- Declares the custom `<vapi-widget>` element attributes (`public-key`, `assistant-id`, `assistant-overrides`, etc.) so JSX/TypeScript accepts the markup used inside `VapiAssistantWidget`.

## 5. Layout Mount (`src/components/Layout.tsx`)

- Renders `<VapiAssistantWidget />` once at the root so the assistant is available on every page.

## 6. Build/Dev Tooling

- `vite.config.ts` proxies `/api/*` to the local helper server so booking + analytics calls succeed in dev.
- Docs (`README.md`, `docs/VOICE_ASSISTANT.md`, `docs/REQUIREMENTS.md`) record setup steps: install deps, set env vars, run `npm run api:server` + `npm run dev`, verify chat/voice flows.

## 7. Runtime Verification Checklist

1. Start `npm run api:server` and `npm run dev`.
2. Confirm the widget loads, clicking “Ask The Rug” starts a voice/chat session without 400 errors.
3. Add an item via voice/chat → ensure the toast appears and the cart updates.
4. Book a table → confirm `/api/booking` returns 200 and the widget acknowledges success.
5. Check `/api/voice/actions` posts in the Network tab to verify analytics ingestion.

Keep the Vapi dashboard configuration (assistant prompt, channel settings, allowed origins) aligned with these client expectations so the integration stays healthy.

