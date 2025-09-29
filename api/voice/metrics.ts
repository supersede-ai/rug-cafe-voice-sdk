// Aggregated assistant metrics compatible with /api/voice/metrics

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
    const days = clamp(Math.floor(Number(daysParam || 14)) || 14, 1, 90);
    const to = new Date();
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const supabase = await getServiceClient();
    const columns = 'created_at,basket_add_count,basket_item_qty,booking_count,rating,connection_ms,first_response_ms,total_duration_s,tool_success_count,tool_error_count,last_tool_latency_ms,device_type,browser,os,page_path,assistant_version,end_reason';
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
    const sessions = rows.length;

    const sum = (key: string) => rows.reduce((acc: number, row: any) => acc + (Number(row?.[key]) || 0), 0);
    const collect = (key: string) => rows
      .map((row: any) => Number(row?.[key]))
      .filter((value) => Number.isFinite(value) && value > 0);

    const median = (values: number[]) => {
      if (!values.length) return 0;
      const sorted = values.slice().sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    };

    const basketSessions = rows.filter((row: any) => (Number(row?.basket_add_count) || 0) > 0).length;
    const bookingSessions = rows.filter((row: any) => (Number(row?.booking_count) || 0) > 0).length;
    const basketAdds = sum('basket_add_count');
    const basketItems = sum('basket_item_qty');
    const bookings = sum('booking_count');
    const ratings = collect('rating');
    const avgRating = ratings.length ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2)) : null;
    const medConn = median(collect('connection_ms')) || 0;
    const medFirst = median(collect('first_response_ms')) || 0;
    const medTotal = median(collect('total_duration_s')) || 0;
    const toolSucc = sum('tool_success_count');
    const toolErr = sum('tool_error_count');
    const errorRate = toolSucc + toolErr > 0 ? Number((toolErr / (toolSucc + toolErr)).toFixed(3)) : 0;

    const keyOf = (d: Date) => d.toISOString().slice(0, 10);
    const dailyMap = new Map<string, any>();
    for (const row of rows) {
      const k = keyOf(new Date(row.created_at));
      const entry = dailyMap.get(k) || {
        day: k,
        sessions: 0,
        basket_sessions: 0,
        booking_sessions: 0,
        basket_adds: 0,
        basket_items: 0,
        bookings: 0,
        ratings: [] as number[],
      };
      entry.sessions += 1;
      entry.basket_sessions += (Number(row?.basket_add_count) || 0) > 0 ? 1 : 0;
      entry.booking_sessions += (Number(row?.booking_count) || 0) > 0 ? 1 : 0;
      entry.basket_adds += Number(row?.basket_add_count) || 0;
      entry.basket_items += Number(row?.basket_item_qty) || 0;
      entry.bookings += Number(row?.booking_count) || 0;
      const ratingVal = Number(row?.rating) || 0;
      if (ratingVal > 0) entry.ratings.push(ratingVal);
      dailyMap.set(k, entry);
    }
    const daily = Array.from(dailyMap.values())
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((entry) => ({
        ...entry,
        avg_rating: entry.ratings.length
          ? Number((entry.ratings.reduce((a: number, b: number) => a + b, 0) / entry.ratings.length).toFixed(2))
          : null,
      }));

    const groupCount = (key: string) => {
      const map = new Map<string, number>();
      for (const row of rows) {
        const value = String(row?.[key] || 'unknown');
        map.set(value, (map.get(value) || 0) + 1);
      }
      return Array.from(map.entries()).map(([value, count]) => ({ [key]: value, sessions: count }));
    };

    res.status(200).json({
      range: { from: from.toISOString(), to: to.toISOString(), days },
      totals: {
        sessions,
        sessions_with_basket: basketSessions,
        sessions_with_booking: bookingSessions,
        basket_adds: basketAdds,
        basket_items: basketItems,
        bookings,
        avg_rating: avgRating,
        median_connection_ms: medConn,
        median_first_response_ms: medFirst,
        median_total_duration_s: medTotal,
        error_rate: errorRate,
      },
      daily,
      by_device: groupCount('device_type'),
      by_browser: groupCount('browser'),
    });
  } catch (err: any) {
    res.status(500).json({ error: 'metrics_error', details: String(err?.message || err) });
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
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
