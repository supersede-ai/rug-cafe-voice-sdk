import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { COFFEE_PRODUCTS, findProduct } from '@/data/products';
import * as Cart from '@/lib/cart';

const WIDGET_SCRIPT_URL = 'https://unpkg.com/@vapi-ai/client-sdk-react/dist/embed/widget.umd.js';
const PAGE_CONTEXT_LIMIT = 750;

const ACTION_PROTOCOL = [
  '### App integration protocol',
  'When you need to trigger an action inside the Rug Café site (e.g. add items to the basket or confirm a booking), emit a single assistant message containing a fenced code block labelled `action` with a JSON payload.',
  'Example: ```action {"type":"add_to_basket","items":[{"product":"Resolute House Blend","quantity":1}]}```',
  'Supported action types:',
  '- `add_to_basket`: payload must include an `items` array with `product` (name or id) and optional `quantity` (defaults to 1).',
  '- `clear_basket`: no payload needed.',
  '- `book_table`: payload fields `{ "date": "YYYY-MM-DD", "time": "HH:MM", "partySize": number, "name": string, "contact": { "email"?: string, "phone"?: string }, "specialRequests"?: string }`.',
  'Wait for the UI to confirm the action before announcing success to the guest. If an action fails, apologise and offer to retry or adjust details.',
].join('\n');

type WidgetMode = 'voice' | 'chat';

type AssistantAction = {
  type: string;
  payload: Record<string, any>;
  raw?: unknown;
};

const PUBLIC_KEY = (import.meta.env.VITE_VAPI_PUBLIC_KEY as string) || '0c25a9ee-c028-4047-9754-ddd3891258ac';
const ASSISTANT_ID = (import.meta.env.VITE_VAPI_ASSISTANT_ID as string) || 'a8fd0b27-00e8-4981-b34b-a8af25f9bdf4';
const ASSISTANT_VERSION = (import.meta.env.VITE_ASSISTANT_VERSION as string) || 'vapi-widget-v1';

const MODE_LABEL: Record<WidgetMode, string> = {
  voice: 'Voice',
  chat: 'Chat',
};

const STATUS_COPY: Record<string, string> = {
  idle: 'Ready when you are',
  'voice-active': 'On the call',
  chatting: 'Chatting',
  error: 'Check widget connection',
};

function parseUserAgent(ua: string) {
  const lower = ua.toLowerCase();
  let device_type = 'desktop';
  if (/mobile|iphone|android/.test(lower)) device_type = 'mobile';
  else if (/ipad|tablet/.test(lower)) device_type = 'tablet';

  let browser = 'unknown';
  if (/edg\//.test(lower)) browser = 'edge';
  else if (/chrome\//.test(lower)) browser = 'chrome';
  else if (/safari\//.test(lower) && !/chrome\//.test(lower)) browser = 'safari';
  else if (/firefox\//.test(lower)) browser = 'firefox';

  let os = 'unknown';
  if (/windows nt/.test(lower)) os = 'windows';
  else if (/mac os x/.test(lower)) os = 'macos';
  else if (/android/.test(lower)) os = 'android';
  else if (/iphone|ipad|ios/.test(lower)) os = 'ios';
  else if (/linux/.test(lower)) os = 'linux';

  return { device_type, browser, os };
}

function clip(value: string, max = PAGE_CONTEXT_LIMIT) {
  if (!value) return '';
  return value.length <= max ? value : `${value.slice(0, max)}…`;
}

function buildProductCatalogue() {
  return COFFEE_PRODUCTS
    .map((p) => `- ${p.name} (${p.category}) — tasting notes: ${p.notes}; from £${p.priceFrom.toFixed(2)}`)
    .join('\n');
}

function extractAction(detail: any): AssistantAction | null {
  const textChunks: string[] = [];

  const dig = (candidate: any) => {
    if (!candidate) return;
    if (typeof candidate === 'string') {
      textChunks.push(candidate);
      return;
    }
    if (Array.isArray(candidate)) {
      candidate.forEach((entry) => dig(entry));
      return;
    }
    if (typeof candidate === 'object') {
      if (typeof candidate.text === 'string') textChunks.push(candidate.text);
      if (candidate.value && typeof candidate.value === 'string') textChunks.push(candidate.value);
      if (candidate.content) dig(candidate.content);
      if (candidate.parts) dig(candidate.parts);
      if (candidate.message) dig(candidate.message);
    }
  };

  dig(detail);

  if (!textChunks.length) return null;
  const combined = textChunks.join('\n');
  const codeBlockMatch = combined.match(/```action\s*([\s\S]*?)```/i);
  if (!codeBlockMatch) return null;
  try {
    const payload = JSON.parse(codeBlockMatch[1].trim());
    const type = typeof payload.type === 'string' ? payload.type : undefined;
    if (!type) return null;
    return { type, payload, raw: detail };
  } catch (err) {
    console.warn('Unable to parse action payload from assistant message', err);
    return null;
  }
}

async function handleAssistantAction(
  action: AssistantAction,
  widgetEl: HTMLElement | null,
  notify: (message: string) => void,
  analytics?: (action: string, extra?: Record<string, any>) => Promise<void>,
) {
  if (action.type === 'add_to_basket') {
    const items = Array.isArray(action.payload?.items) ? action.payload.items : [];
    const added: Array<{ id: string; name: string; qty: number }> = [];
    const notFound: Array<{ query: string }> = [];
    for (const item of items) {
      const query = String(item?.product || item?.name || '').trim();
      const quantity = Number.isFinite(item?.quantity) ? Number(item.quantity) : 1;
      if (!query) {
        notFound.push({ query: '' });
        continue;
      }
      const product = findProduct(query);
      if (!product) {
        notFound.push({ query });
        continue;
      }
      Cart.add(
        { id: product.id, name: product.name, price: product.priceFrom, image: product.image },
        Math.max(1, quantity || 1),
      );
      added.push({ id: product.id, name: product.name, qty: Math.max(1, quantity || 1) });
    }

    if (widgetEl) {
      try {
        widgetEl.dispatchEvent(
          new CustomEvent('client-action-complete', {
            detail: {
              type: 'add_to_basket',
              success: added.length > 0,
              added,
              notFound,
              count: Cart.count(),
              total: Cart.total(),
            },
            bubbles: false,
          }),
        );
      } catch {}
    }

    const totalQty = added.reduce((sum, item) => sum + Math.max(1, item.qty || 1), 0);
    if (analytics) {
      const success = added.length > 0;
      await analytics('add_to_basket', {
        delta: success ? Math.max(1, added.length) : 0,
        item_qty_delta: success ? Math.max(1, totalQty || added.length || 1) : 0,
        success,
      });
    }

    if (added.length) {
      notify(
        added.length === 1
          ? `${added[0].name} added to your bag`
          : `${added.length} items added to your bag`,
      );
    } else {
      notify('Unable to match that item to our menu.');
    }
    return;
  }

  if (action.type === 'clear_basket') {
    Cart.clear();
    if (widgetEl) {
      try {
        widgetEl.dispatchEvent(
          new CustomEvent('client-action-complete', {
            detail: { type: 'clear_basket', success: true },
            bubbles: false,
          }),
        );
      } catch {}
    }
    notify('Basket cleared.');
    return;
  }

  if (action.type === 'book_table') {
    try {
      const response = await fetch('/api/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action.payload || {}),
      });
      if (!response.ok) {
        let reason = '';
        try { reason = await response.text(); } catch {}
        throw new Error(reason || `Booking failed (${response.status})`);
      }
      const booking = await response.json();
      if (widgetEl) {
        try {
          widgetEl.dispatchEvent(
            new CustomEvent('client-action-complete', {
              detail: { type: 'book_table', success: true, booking },
              bubbles: false,
            }),
          );
        } catch {}
      }
      if (analytics) {
        await analytics('booking_created', { success: true, delta: 1 });
      }
      notify('Reservation locked in — check your inbox for the summary.');
    } catch (err: any) {
      console.error('Booking error', err);
      if (widgetEl) {
        try {
          widgetEl.dispatchEvent(
            new CustomEvent('client-action-complete', {
              detail: { type: 'book_table', success: false, error: String(err?.message || err) },
              bubbles: false,
            }),
          );
        } catch {}
      }
      if (analytics) {
        await analytics('booking_created', { success: false });
      }
      notify('Booking service is unavailable — please try again in a moment.');
    }
  }
}

const useWidgetScript = (src: string) => {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const selector = `script[data-vapi-widget="${src}"]`;
    const existing = document.querySelector<HTMLScriptElement>(selector);
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        setReady(true);
        return;
      }
      const markLoaded = () => setReady(true);
      existing.addEventListener('load', markLoaded, { once: true });
      return () => existing.removeEventListener('load', markLoaded);
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.type = 'text/javascript';
    script.dataset.vapiWidget = 'true';
    script.dataset.loaded = 'false';
    script.setAttribute('data-vapi-widget', src);
    script.onload = () => {
      script.dataset.loaded = 'true';
      setReady(true);
    };
    script.onerror = (err) => {
      console.error('Failed to load Vapi widget script', err);
    };
    document.head.appendChild(script);

    return () => {
      script.onload = null;
      script.onerror = null;
    };
  }, [src]);

  return ready;
};

const VapiAssistantWidget: React.FC = () => {
  const isBrowser = typeof window !== 'undefined';
  const initialMode = ((import.meta.env.VITE_VAPI_DEFAULT_MODE as string) || 'voice').toLowerCase() === 'chat' ? 'chat' : 'voice';
  const [mode, setMode] = useState<WidgetMode>(initialMode);
  const [status, setStatus] = useState<string>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);
  const widgetRef = useRef<HTMLElement | null>(null);
  const lastActionIdRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string>('');
  const sessionStartedRef = useRef<boolean>(false);
  const agentInfoRef = useRef<{ device_type: string; browser: string; os: string } | null>(null);
  const feedbackTimeoutRef = useRef<number | undefined>(undefined);
  const [pageContext, setPageContext] = useState('');
  const location = useLocation();
  const locationKey = `${location.pathname}${location.search}`;
  const scriptReady = useWidgetScript(WIDGET_SCRIPT_URL);

  useEffect(() => {
    if (!isBrowser || typeof fetch !== 'function') return;
    const global = window as typeof window & { __vapiPatchedFetch?: boolean };
    if (global.__vapiPatchedFetch) return;
    const originalFetch = window.fetch.bind(window);

    const patched: typeof window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : '';
      if (url.includes('api.vapi.ai/call/web') && init?.body && typeof init.body === 'string') {
        try {
          const payload = JSON.parse(init.body);
          if (payload && typeof payload === 'object' && payload.assistant) {
            const assistant = payload.assistant as Record<string, any>;
            const assistantId = assistant.assistantId || assistant.id;
            const assistantOverrides = assistant.assistantOverrides || assistant.overrides;
            const patchedPayload: Record<string, any> = { ...payload };
            let changed = false;
            if (assistantId && !patchedPayload.assistantId) {
              patchedPayload.assistantId = assistantId;
              changed = true;
            }
            if (assistantOverrides && !patchedPayload.assistantOverrides) {
              patchedPayload.assistantOverrides = assistantOverrides;
              changed = true;
            }
            if (changed) {
              delete patchedPayload.assistant;
              // eslint-disable-next-line no-param-reassign
              init = { ...init, body: JSON.stringify(patchedPayload) };
            }
          }
        } catch (err) {
          console.warn('Unable to normalise Vapi request payload', err);
        }
      }
      return originalFetch(input, init);
    };

    global.__vapiPatchedFetch = true;
    window.fetch = patched;

    return () => {
      window.fetch = originalFetch;
      delete global.__vapiPatchedFetch;
    };
  }, [isBrowser]);

  useEffect(() => {
    if (!isBrowser) return;
    const text = clip(document?.body?.innerText || '', PAGE_CONTEXT_LIMIT);
    setPageContext(text);
  }, [isBrowser, locationKey]);

  const notify = (message: string) => {
    setFeedback(message);
    if (feedbackTimeoutRef.current) {
      window.clearTimeout(feedbackTimeoutRef.current);
    }
    feedbackTimeoutRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimeoutRef.current = undefined;
    }, 4000);
  };

  const productCatalogue = useMemo(() => buildProductCatalogue(), []);

  const assistantOverrides = useMemo(() => {
    const variableValues: Record<string, string> = {
      integration_protocol: ACTION_PROTOCOL,
      product_catalogue: productCatalogue,
    };
    if (pageContext) variableValues.page_context = pageContext;
    return JSON.stringify({ variableValues });
  }, [pageContext, productCatalogue]);

  const generateSessionId = useCallback(
    () => `assist_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    [],
  );

  const resetSession = useCallback(() => {
    sessionIdRef.current = '';
    sessionStartedRef.current = false;
  }, []);

  const ensureSessionId = useCallback(() => {
    if (!sessionIdRef.current) {
      sessionIdRef.current = generateSessionId();
    }
    return sessionIdRef.current;
  }, [generateSessionId]);

  const getAgentInfo = useCallback(() => {
    if (agentInfoRef.current) return agentInfoRef.current;
    if (typeof navigator === 'undefined') return null;
    agentInfoRef.current = parseUserAgent(navigator.userAgent || '');
    return agentInfoRef.current;
  }, []);

  const sendAnalytics = useCallback(async (action: string, extra: Record<string, any> = {}) => {
    if (typeof fetch !== 'function') return;
    const sessionId = ensureSessionId();
    if (action === 'session_start') {
      sessionStartedRef.current = true;
    } else if (!sessionStartedRef.current) {
      sessionStartedRef.current = true;
      await sendAnalytics('session_start', { mode });
    }
    const payload = {
      action,
      sessionId,
      assistant_version: ASSISTANT_VERSION,
      page_path: location.pathname,
      mode,
      ...extra,
    };
    if (action === 'session_start') {
      const agentInfo = getAgentInfo();
      if (agentInfo) {
        Object.assign(payload, agentInfo);
      }
    }
    try {
      await fetch('/api/voice/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.warn('Assistant analytics failed', err);
    }
  }, [ensureSessionId, location.pathname, mode, getAgentInfo]);

  useEffect(() => {
    if (!scriptReady || !widgetRef.current) return;
    const widget = widgetRef.current as HTMLElement;

    const handleCallStart = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      resetSession();
      if (detail) {
        const incomingId = detail?.sessionId || detail?.session_id || detail?.callId || detail?.call_id;
        if (incomingId) {
          sessionIdRef.current = String(incomingId);
        }
      }
      sessionStartedRef.current = false;
      const connectionMs = detail && typeof detail.connection_ms === 'number' ? Number(detail.connection_ms) : undefined;
      void sendAnalytics('session_start', { mode: 'voice', connection_ms: connectionMs || undefined });
      setStatus('voice-active');
    };

    const handleCallEnd = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      const reason = detail?.reason || detail?.status || 'call_end';
      sendAnalytics('session_end', { end_reason: reason })
        .catch(() => {})
        .finally(() => {
          resetSession();
        });
      setStatus('idle');
    };

    const handleError = () => {
      setStatus('error');
    };
    const handleMessage = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail) {
        return;
      }
      if (!sessionStartedRef.current && mode === 'chat') {
        if (!sessionIdRef.current) ensureSessionId();
        void sendAnalytics('session_start', { mode: 'chat' });
      }
      const action = extractAction(detail);
      if (action) {
        const payloadId = action.payload?.id && typeof action.payload.id === 'string' ? action.payload.id : null;
        if (payloadId && lastActionIdRef.current === payloadId) return;
        if (payloadId) lastActionIdRef.current = payloadId;
        handleAssistantAction(action, widget, notify, sendAnalytics);
        return;
      }
      if (mode === 'chat') {
        setStatus('chatting');
      }
    };

    widget.addEventListener('call-start', handleCallStart as EventListener);
    widget.addEventListener('call-end', handleCallEnd as EventListener);
    widget.addEventListener('error', handleError as EventListener);
    widget.addEventListener('message', handleMessage as EventListener);

    return () => {
      widget.removeEventListener('call-start', handleCallStart as EventListener);
      widget.removeEventListener('call-end', handleCallEnd as EventListener);
      widget.removeEventListener('error', handleError as EventListener);
      widget.removeEventListener('message', handleMessage as EventListener);
    };
  }, [scriptReady, mode, sendAnalytics, resetSession, ensureSessionId]);

  useEffect(() => () => {
    if (feedbackTimeoutRef.current) {
      window.clearTimeout(feedbackTimeoutRef.current);
      feedbackTimeoutRef.current = undefined;
    }
  }, []);

  const setWidgetRef = (node: HTMLElement | null) => {
    widgetRef.current = node;
  };

  if (!isBrowser) return null;
  if (!PUBLIC_KEY || !ASSISTANT_ID) {
    console.warn('Vapi widget missing required configuration');
    return null;
  }

  const statusLabel = STATUS_COPY[status] || STATUS_COPY.idle;

  return (
    <>
      <div className="fixed bottom-32 right-6 md:bottom-36 md:right-10 z-[9998] flex flex-col items-end gap-2 pointer-events-none select-none">
        <div className="flex items-center gap-1 bg-white/80 backdrop-blur rounded-full px-1.5 py-1 shadow ring-1 ring-black/5 pointer-events-auto">
          {(Object.keys(MODE_LABEL) as WidgetMode[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setMode(value);
                setStatus('idle');
              }}
              className={[
                'px-3 py-1 text-xs font-semibold rounded-full transition-all duration-200',
                value === mode ? 'bg-gradient-to-r from-[#E3833B] to-[#FFB347] text-white shadow-md' : 'text-[#514640] hover:text-[#E3833B]',
              ].join(' ')}
            >
              {MODE_LABEL[value]}
            </button>
          ))}
        </div>
        <div className="bg-white/85 backdrop-blur rounded-full px-3 py-1 text-[11px] text-[#514640] shadow ring-1 ring-black/5">
          {statusLabel}
        </div>
        {feedback && (
          <div className="bg-gradient-to-r from-[#E3833B] to-[#FFB347] text-white text-xs font-semibold px-3 py-1.5 rounded-full shadow-lg">
            {feedback}
          </div>
        )}
      </div>
      {/* @ts-expect-error Custom element registered by external script */}
      <vapi-widget
        ref={setWidgetRef}
        public-key={PUBLIC_KEY}
        assistant-id={ASSISTANT_ID}
        mode={mode}
        position="bottom-right"
        theme="light"
        size="compact"
        radius="large"
        base-color="#FDF8F4"
        accent-color="#E3833B"
        button-base-color="#E3833B"
        button-accent-color="#FFFFFF"
        main-label="Ask The Rug"
        start-button-text={mode === 'voice' ? 'Start Voice Chat' : 'Start Chat'}
        end-button-text="End Session"
        empty-chat-message="Ask about menu highlights, dietary options, or your order."
        empty-voice-message="Tap to start chatting with The Rug Café assistant."
        show-transcript="true"
        assistant-overrides={assistantOverrides}
      />
    </>
  );
};

export default VapiAssistantWidget;
