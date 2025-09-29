// Session export compatible with /api/voice/sessions (JSON or CSV)

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  try {
    const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
    const daysParam = url.searchParams.get('days') || url.searchParams.get('d');
    const format = (url.searchParams.get('format') || 'json').toLowerCase();
    const days = clamp(Math.floor(Number(daysParam || 30)) || 30, 1, 365);
    const to = new Date();
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const supabase = await getServiceClient();
    const columns = 'created_at,session_id,assistant_version,page_path,device_type,browser,os,turn_count,connection_ms,first_response_ms,total_duration_s,tool_success_count,tool_error_count,last_tool_latency_ms,basket_add_count,basket_item_qty,booking_count,rating,completed,end_reason';
    const { data, error, status } = await supabase
      .from('voice_sessions')
      .select(columns)
      .gte('created_at', from.toISOString())
      .lte('created_at', to.toISOString())
      .order('created_at', { ascending: true });
    if (error) {
      res.status(status || 500).json({ error: 'db_list_failed', details: error.message });
      return;
    }
    const rows = data || [];

    if (format === 'csv') {
      const header = columns.split(',');
      const csv = [header.join(',')]
        .concat(rows.map((row: any) => header.map((key) => csvEscape(row?.[key])).join(',')))
        .join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="voice_sessions_${from.toISOString().slice(0, 10)}_${days}d.csv"`);
      res.status(200).send(csv);
      return;
    }

    res.status(200).json({ from: from.toISOString(), to: to.toISOString(), count: rows.length, items: rows });
  } catch (err: any) {
    res.status(500).json({ error: 'sessions_error', details: String(err?.message || err) });
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function csvEscape(value: any) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n]/.test(str)) return '"' + str.replace(/"/g, '""') + '"';
  return str;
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
