-- WhatsApp intake and private customer tracking.
alter table public.enquiries add column if not exists source text not null default 'website' check (source in ('website','whatsapp'));
alter table public.enquiries add column if not exists tracking_code uuid not null default gen_random_uuid();
alter table public.enquiries add column if not exists whatsapp_message_id text;
create unique index if not exists enquiries_tracking_code_idx on public.enquiries (tracking_code);
create unique index if not exists enquiries_whatsapp_message_id_idx on public.enquiries (whatsapp_message_id) where whatsapp_message_id is not null;
alter table public.enquiries alter column email drop not null;
alter table public.enquiries drop constraint if exists enquiries_message_check;
alter table public.enquiries add constraint enquiries_message_check check (char_length(message) between 1 and 2000);
