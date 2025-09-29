// Serverless analytics endpoint for assistant events (compatible with /api/voice/actions)

const ALLOWED_ACTIONS = new Set(['session_start', 'add_to_basket', 'booking_created', 'session_end']);

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  let body: any = {};
  try {
    body = await parseJson(req);
  } catch (err: any) {
    res.status(400).json({ error: 'invalid_json', details: String(err) });
    return;
  }

  const action = String(body?.action || '').toLowerCase();
  const sessionId = String(body?.sessionId || body?.session_id || '').trim();
  if (!sessionId) {
    res.status(400).json({ error: 'missing_session_id' });
    return;
  }
  if (!ALLOWED_ACTIONS.has(action)) {
    res.status(400).json({ error: 'invalid_action', action });
    return;
  }

  try {
    const supabase = await getServiceClient();
    const { data: existing, error: selectError, status: selectStatus } = await supabase
      .from('voice_sessions')
      .select('*')
      .eq('session_id', sessionId)
      .limit(1)
      .maybeSingle();
    if (selectError && selectStatus !== 406) {
      res.status(selectStatus || 500).json({ error: 'db_select_failed', details: selectError.message });
      return;
    }
    const base = existing || {};
    const nowIso = new Date().toISOString();

    if (action === 'session_start') {
      const record: Record<string, any> = {
        session_id: sessionId,
        created_at: base.created_at || nowIso,
        started_at: base.started_at || nowIso,
        assistant_version: body.assistant_version || base.assistant_version || null,
        page_path: body.page_path || base.page_path || null,
      };
      const connectionMs = Number(body?.connection_ms);
      if (Number.isFinite(connectionMs)) record.connection_ms = connectionMs;
      if (typeof body?.device_type === 'string') record.device_type = body.device_type;
      if (typeof body?.browser === 'string') record.browser = body.browser;
      if (typeof body?.os === 'string') record.os = body.os;
      if (typeof body?.utm_source === 'string') record.utm_source = body.utm_source;
      if (typeof body?.utm_medium === 'string') record.utm_medium = body.utm_medium;
      if (typeof body?.utm_campaign === 'string') record.utm_campaign = body.utm_campaign;

      const { error, status } = await supabase
        .from('voice_sessions')
        .upsert(record, { onConflict: 'session_id' });
      if (error) {
        res.status(status || 500).json({ error: 'db_upsert_failed', details: error.message });
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }

    if (action === 'add_to_basket') {
      const delta = normaliseCount(body?.delta, 1);
      const itemQty = normaliseCount(body?.item_qty_delta, delta);
      const record = {
        session_id: sessionId,
        basket_add_count: Number(base?.basket_add_count || 0) + Math.max(1, delta),
        basket_item_qty: Number(base?.basket_item_qty || 0) + Math.max(0, itemQty),
      };
      if (typeof body?.success === 'boolean') {
        record.tool_success_count = Number(base?.tool_success_count || 0) + (body.success ? 1 : 0);
        if (!body.success) {
          record.tool_error_count = Number(base?.tool_error_count || 0) + 1;
        }
      }
      const { error, status } = await supabase
        .from('voice_sessions')
        .upsert(record, { onConflict: 'session_id' });
      if (error) {
        res.status(status || 500).json({ error: 'db_upsert_failed', details: error.message });
        return;
      }
      res.status(200).json({ ok: true, basket_add_count: record.basket_add_count });
      return;
    }

    if (action === 'booking_created') {
      const record = {
        session_id: sessionId,
        booking_count: Number(base?.booking_count || 0) + (body?.success === false ? 0 : 1),
      };
      const { error, status } = await supabase
        .from('voice_sessions')
        .upsert(record, { onConflict: 'session_id' });
      if (error) {
        res.status(status || 500).json({ error: 'db_upsert_failed', details: error.message });
        return;
      }
      res.status(200).json({ ok: true, booking_count: record.booking_count });
      return;
    }

    if (action === 'session_end') {
      const endReason = String(body?.end_reason || base?.end_reason || 'user_stop');
      const endedAt = nowIso;
      const totalDuration = calcDurationSeconds(base?.started_at, endedAt);
      const record = {
        session_id: sessionId,
        ended_at: endedAt,
        end_reason: endReason,
        completed: body?.success === false ? false : (base?.completed ?? true),
        total_duration_s: totalDuration !== null ? totalDuration : base?.total_duration_s ?? null,
      };
      const { error, status } = await supabase
        .from('voice_sessions')
        .upsert(record, { onConflict: 'session_id' });
      if (error) {
        res.status(status || 500).json({ error: 'db_upsert_failed', details: error.message });
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }

    res.status(400).json({ error: 'unhandled_action' });
  } catch (err: any) {
    res.status(500).json({ error: 'server_error', details: String(err?.message || err) });
  }
}

function normaliseCount(value: any, fallback: number) {
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) return n;
  return fallback;
}

function calcDurationSeconds(startIso: string | null | undefined, endIso: string | null | undefined) {
  if (!startIso || !endIso) return null;
  const t0 = Date.parse(startIso);
  const t1 = Date.parse(endIso);
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null;
  return Math.max(0, Math.round((t1 - t0) / 1000));
}

async function parseJson(req: any) {
  try {
    if (req.body && typeof req.body === 'object') return req.body;
  } catch {}
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c: any) => (raw += c));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function getServiceClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  if (!url) throw new Error('SUPABASE_URL missing');
  if (!/^https?:\/\//i.test(url)) throw new Error('SUPABASE_URL must start with http(s)://');
  if (!key) throw new Error('Supabase key missing (SUPABASE_SERVICE_ROLE_KEY)');
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(url, key, { auth: { persistSession: false }, global: { headers: { 'x-application-name': 'rug-cafe' } } });
}
