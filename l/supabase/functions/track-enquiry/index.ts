import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async req => {
  const headers = { 'Access-Control-Allow-Origin': Deno.env.get('SITE_ORIGIN') ?? 'http://127.0.0.1:5173', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405);
  try {
    const { code } = await req.json();
    if (typeof code !== 'string' || !/^[0-9a-f-]{36}$/i.test(code)) return respond({ error: 'Enter a valid tracking code.' }, 400);
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data, error } = await client.from('enquiries').select('status, service, created_at').eq('tracking_code', code).maybeSingle();
    if (error) return respond({ error: 'Status lookup is temporarily unavailable.' }, 503);
    if (!data) return respond({ error: 'We could not find that tracking code.' }, 404);
    return respond(data);
  } catch { return respond({ error: 'Enter a valid tracking code.' }, 400); }
});
