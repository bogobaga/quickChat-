import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const enc = new TextEncoder();
async function validSignature(raw: string, signature: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(raw)));
  const expected = `sha256=${[...mac].map(x => x.toString(16).padStart(2, '0')).join('')}`;
  return signature.length === expected.length && [...signature].reduce((n, c, i) => n | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0;
}

Deno.serve(async req => {
  const verifyToken = Deno.env.get('WHATSAPP_VERIFY_TOKEN');
  if (req.method === 'GET') {
    const url = new URL(req.url);
    if (url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === verifyToken) return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
    return new Response('Forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const raw = await req.text();
  const appSecret = Deno.env.get('WHATSAPP_APP_SECRET');
  if (!appSecret || !await validSignature(raw, req.headers.get('x-hub-signature-256') ?? '', appSecret)) return new Response('Invalid signature', { status: 401 });
  try {
    const body = JSON.parse(raw);
    const value = body.entry?.[0]?.changes?.[0]?.value;
    const message = value?.messages?.[0];
    if (!message || message.type !== 'text' || !message.from || !message.id) return json({ ok: true });
    const phone = `+${String(message.from).replace(/\D/g, '')}`;
    const name = String(value.contacts?.[0]?.profile?.name ?? phone).slice(0, 100);
    const text = String(message.text?.body ?? '').trim().slice(0, 2000);
    if (!text) return json({ ok: true });
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const client = createClient(Deno.env.get('SUPABASE_URL')!, key!, { auth: { persistSession: false } });
    const { data: row, error } = await client.from('enquiries').upsert({ name, email: null, phone, service: 'WhatsApp enquiry', message: text, source: 'whatsapp', whatsapp_message_id: message.id }, { onConflict: 'whatsapp_message_id', ignoreDuplicates: true }).select('tracking_code').maybeSingle();
    if (error) return json({ error: 'Could not store message' }, 500);
    if (row?.tracking_code) {
      const accessToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
      const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
      const siteOrigin = Deno.env.get('SITE_ORIGIN');
      if (accessToken && phoneNumberId && siteOrigin) {
        const siteBasePath = Deno.env.get('SITE_BASE_PATH') ?? '';
        const statusUrl = `${siteOrigin.replace(/\/$/, '')}/${siteBasePath.replace(/^\/+|\/+$/g, '') ? `${siteBasePath.replace(/^\/+|\/+$/g, '')}/` : ''}status?code=${row.tracking_code}`;
        const graphVersion = Deno.env.get('WHATSAPP_GRAPH_API_VERSION') ?? 'v27.0';
        await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to: message.from, type: 'text', text: { body: `Thanks, we received your message. Track your enquiry status here: ${statusUrl}` } }) });
      }
    }
    return json({ ok: true });
  } catch { return json({ error: 'Invalid webhook payload' }, 400); }
});
