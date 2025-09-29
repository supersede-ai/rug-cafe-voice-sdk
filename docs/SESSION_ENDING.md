# Assistant Session Ending — Notes

The Rug Café assistant now runs on the Vapi web widget. Session lifecycle (start, in-progress, end) is managed primarily by Vapi, with lightweight hooks in `VapiAssistantWidget.tsx` to keep our UI state and analytics aligned.

## How endings are handled

1. **Widget lifecycle**
   - Vapi emits `call-start` and `call-end` events for voice calls. We log a `session_start` when the call begins and `session_end` when it finishes, including the reported end reason when available.
   - Chat-only interactions reuse the same analytics pipeline: the first inbound message triggers a `session_start` if one hasn’t been logged yet.

2. **Goodbye UX**
   - Vapi handles the spoken/textual goodbye. We do not insert extra delays client-side; once Vapi closes the call, we reset local state and allow the widget to collapse.

3. **Analytics alignment**
   - `sendAnalytics('session_end', { end_reason })` posts to `/api/voice/actions`, updating the `voice_sessions` table (or JSON fallback in dev). This keeps the `/admin/voice` dashboard accurate without any OpenAI-specific tooling.

## Configuration knobs

- `VITE_VAPI_DEFAULT_MODE` — start in `voice` (default) or `chat`. Regardless of mode, both chat and voice flows share the same analytics session.
- `VITE_ASSISTANT_VERSION` (optional) — label emitted with analytics events to differentiate deployments.

## Guardrails

- Basket/booking guardrails now live in Vapi’s assistant prompt. Ensure the prompt maintains the “no premature goodbye during bookings/cart updates” guidance.
- The client still surfaces action confirmations (basket updated, booking submitted) so the agent can acknowledge before ending the session.

## When to adjust

- **Custom end messaging**: update the assistant prompt in the Vapi dashboard.
- **Additional telemetry**: extend `sendAnalytics` in `VapiAssistantWidget.tsx` to include extra fields (e.g., language, sentiment).
- **Manual stop**: users can still close the widget or toggle the mode; no extra teardown logic is required.

For deeper integration (e.g., SIP transfers, explicit confirmations), extend the widget event listeners and coordinate with the assistant prompt to emit the necessary action messages.
