import { createClient } from 'npm:@supabase/supabase-js@2';

const siteOrigin = Deno.env.get('SITE_ORIGIN') ?? 'http://127.0.0.1:5173';
const corsHeaders = {
  'Access-Control-Allow-Origin': siteOrigin,
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
async function sha256(input: string) { const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input)); return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2,'0')).join(''); }

async function sendEnquiryAlert(enquiry: { name: string; email: string; phone: string; service: string; message: string }) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const recipient = Deno.env.get('ENQUIRY_ALERT_TO');
  if (!apiKey || !recipient) {
    console.warn('Enquiry saved; email alert is not configured.');
    return;
  }

  const text = [
    'A new website enquiry was received.',
    '',
    `Name: ${enquiry.name}`,
    `Email: ${enquiry.email}`,
    `Phone: ${enquiry.phone}`,
    `Service: ${enquiry.service}`,
    '',
    'Message:',
    enquiry.message,
  ].join('\n');

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('ENQUIRY_ALERT_FROM') ?? 'GreenLine Website <onboarding@resend.dev>',
        to: [recipient],
        reply_to: enquiry.email,
        subject: 'New website enquiry',
        text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) console.error(`Enquiry email alert failed (HTTP ${response.status}).`);
  } catch {
    console.error('Enquiry email alert could not reach the email provider.');
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  try {
    if (Number(req.headers.get('content-length') ?? 0) > 10_000) return json({ error: 'Request too large.' }, 413);
    const body = await req.json();
    if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true }); // Honeypot: do not tell bots.
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const service = typeof body.service === 'string' ? body.service : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (name.length < 2 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || phone.length < 7 || phone.length > 30 || service.length < 2 || service.length > 100 || message.length < 10 || message.length > 2000) return json({ error: 'Please check your details and try again.' }, 400);

    const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() ?? 'unknown';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceRoleKey) return json({ error: 'The enquiry service is not fully configured.' }, 503);
    const ipHash = await sha256(`${serviceRoleKey}:${ip}`);
    const client = createClient(Deno.env.get('SUPABASE_URL')!, serviceRoleKey, { auth: { persistSession: false } });
    const { data: activeService, error: serviceError } = await client.from('services').select('id').eq('title', service).eq('active', true).maybeSingle();
    if (serviceError) return json({ error: 'The enquiry service is temporarily unavailable.' }, 503);
    if (!activeService) return json({ error: 'Please choose an available service.' }, 400);
    const { data: limitData, error: limitError } = await client.rpc('consume_enquiry_rate_limit', { p_ip_hash: ipHash });
    if (limitError) return json({ error: 'The enquiry service is temporarily unavailable.' }, 503);
    if (!limitData) return json({ error: 'Please wait a little before sending another request.' }, 429);
    const { data: enquiry, error } = await client.from('enquiries').insert({ name, email, phone, service, message, source: 'website' }).select('tracking_code').single();
    if (error) return json({ error: 'We could not save your request. Please try again.' }, 500);
    await sendEnquiryAlert({ name, email, phone, service, message });
    return json({ ok: true, tracking_code: enquiry.tracking_code });
  } catch { return json({ error: 'Please check your details and try again.' }, 400); }
});
