# GreenLine Plumbing & Heating — demonstration website

An independent demo project, not an approved or official website for a real business. Business details, credentials, contact information, location, hours and imagery are placeholders. Replace them only with information the owner has verified and approved.

## What this project uses

- **React + Vite** to render a responsive website in the browser.
- **Supabase Auth** for the private administrator sign-in.
- **Supabase Postgres** for enquiries, service information and admin roles.
- A **Supabase Edge Function** for public quote requests. It validates fields, checks a hidden honeypot, applies a per-IP request limit, then writes the enquiry using a server-only key. The powerful service-role key never belongs in the website's `.env` file.

The site can be previewed without a Supabase account. The form and admin dashboard show setup guidance until credentials are configured.

The `/privacy` page is a UK-focused draft. It explicitly shows that the business has not approved this demonstration and identifies details the owner must confirm, including controller identity, contact route, lawful bases, provider region/transfers and retention. Do not present it as a final business privacy notice until those details have been verified.

## Run the site on your computer

1. Install Node.js (the current LTS version) from [nodejs.org](https://nodejs.org/).
2. In this folder, copy `.env.example` to `.env`, add your Supabase URL and public key, then run `npm install` and `npm run dev`.
3. Open the local address Vite prints in your terminal.

To make a production build, run `npm run build`. Vite writes the finished site to `dist/`.

## Connect Supabase

1. Create a project at [supabase.com](https://supabase.com/) and keep its database password private.
2. In the Supabase dashboard, open **SQL Editor** and run `supabase/migrations/202612050001_initial.sql`, then `supabase/migrations/202612050002_hardening.sql` and `supabase/migrations/202612050003_whatsapp_tracking.sql`.
3. In **Project Settings → API**, copy the Project URL and the publishable/anon key. Create a local `.env` file by copying `.env.example`, then fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. These are browser-visible values; database access is protected by the policies in the migration. Never add a service-role or secret key to this file or commit it.
4. Deploy the Edge Functions with the Supabase CLI: `supabase login`, `supabase link --project-ref YOUR_PROJECT_REF`, then deploy `submit-enquiry`, `track-enquiry` and `whatsapp-webhook` with `--no-verify-jwt`.
5. The function uses Supabase's server-only service-role key to sign the rate-limit IP hash; Supabase makes `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` available to Edge Functions. The function's local preview origin defaults to `http://127.0.0.1:5173`. Before deploying the site, set `SITE_ORIGIN` to its exact domain with `supabase secrets set SITE_ORIGIN="https://your-demo-domain.example"`. Never place the service-role key in the frontend or `.env` file.
6. In **Authentication → Providers → Email**, turn off public sign-ups. Create the owner's account yourself from **Authentication → Users** using an invitation or dashboard flow. Then find that user's UUID and run in SQL Editor: `insert into public.profiles (id, role) values ('USER_UUID_HERE', 'admin');`.
7. Restart `npm run dev` after changing `.env`. Test an enquiry and administrator sign-in before sharing a demo.

### Email alerts for new enquiries

The `submit-enquiry` Edge Function can send a notification through Resend after it saves an enquiry. Add `RESEND_API_KEY` and `ENQUIRY_ALERT_TO` as Edge Function secrets in Supabase. Set `ENQUIRY_ALERT_TO` to the owner's alert inbox. The default sender is Resend's `onboarding@resend.dev`; to use a branded sender, verify a sending domain with Resend and set `ENQUIRY_ALERT_FROM` to an address on that domain. Email delivery is best-effort: a mail provider issue does not undo a saved enquiry. Keep these values in Supabase secrets, never in the website `.env` or GitHub.

For production, configure the Edge Function's allowed site origin to the deployed domain, enable appropriate email verification and recovery settings, and never use an owner's personal account as a shared login.

### WhatsApp intake and customer status

The Meta WhatsApp Cloud API webhook saves inbound text messages to the admin enquiry list. Website enquiries receive a private tracking code, and WhatsApp messages receive the `/status` tracking link by automatic reply when outbound credentials are set. Apply the new tracking migration before deploying these functions.

Set the Meta webhook callback to `https://YOUR_PROJECT_REF.supabase.co/functions/v1/whatsapp-webhook`, subscribe to `messages`, and set the same random verification string as `WHATSAPP_VERIFY_TOKEN` in Supabase Function secrets. Also set `WHATSAPP_APP_SECRET` to validate signed webhook posts. For automatic replies, set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and `SITE_ORIGIN` to the deployed website origin. Set `SITE_BASE_PATH` to `/quickChat-` for this GitHub Pages project URL, or leave it empty for a root-domain deployment. The Graph API version defaults to `v27.0`; override it with `WHATSAPP_GRAPH_API_VERSION`. Keep these values in Supabase secrets. Set the GitHub repository variable `VITE_WHATSAPP_NUMBER` to the business number in international digits without `+` to show the contact-page WhatsApp link. This number is public.

The tracking endpoint returns only status, service and date for a valid private tracking code. Admins change a request to `contacted` or `completed`; customers can reload `/status` to see the update.

## Hosting

The site uses clean URLs (`/services`, `/contact`, `/admin`), so the host must serve `index.html` for unknown paths. `public/_redirects` (Netlify, Cloudflare Pages) and `vercel.json` (Vercel) already do this; other hosts need an equivalent rewrite rule. The demo sends `noindex`, so search engines will skip it until you remove that tag from `index.html`.

## Database and security notes

- The `enquiries`, `services`, `profiles` and rate-limit tables have Row Level Security enabled.
- Anonymous visitors can read active service descriptions. They cannot directly insert, read, update or delete enquiries.
- Public enquiry writes go through the Edge Function, which validates lengths and formats, rejects unknown service names, ignores honeypot submissions and allows at most five requests per hashed IP per hour. The hash uses a server secret; raw IP addresses are not stored by this function. Reverse proxies may change which IP header is available, so verify rate limiting in the deployed setup.
- Only a user whose UUID has a matching `admin` row in `profiles` can read, change or delete enquiries or manage service rows. Signup does not automatically grant admin access.
- Frontend validation helps customers catch mistakes, but the Edge Function and database constraints validate again because browser checks can be bypassed.

Remaining risks: email or phone data is sensitive and must be handled according to the business's local privacy rules. The built-in rate limit is deliberately simple, and shared networks can affect legitimate visitors. Add a CAPTCHA or managed bot check and monitoring before a public launch. Restrict allowed origins to the exact production hostname, review provider backups and retention settings, rotate leaked secrets immediately, and set up email alerts so enquiries are not missed. The app is a working starter, not a formal security audit.

## Demo imagery

The site includes multiple plumbing and home-improvement photos from Unsplash, loaded as optimized remote images. Internet access is needed to see them. Replace them with owner-approved photos and confirm their licenses/attribution terms before publishing. Alt text, lazy loading below the hero and responsive image sizing are included.

## Project layout

```text
src/                         React pages/sections, styles and Supabase browser client
supabase/migrations/         Tables, constraints, grants and Row Level Security
supabase/functions/          Server-side enquiry validation and rate limiting
index.html                   Page title, SEO description and font/image hints
.env.example                 Public browser configuration template only
```
