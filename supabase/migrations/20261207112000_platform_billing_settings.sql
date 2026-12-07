-- Platform Manual Payment Details & QR Code Storage
create table if not exists public.platform_billing_settings (
  id text primary key default 'default',
  gcash_name text not null default '',
  gcash_number text not null default '',
  gcash_qr_url text not null default '',
  maya_name text not null default '',
  maya_number text not null default '',
  maya_qr_url text not null default '',
  bank_name text not null default '',
  bank_account_name text not null default '',
  bank_account_number text not null default '',
  bank_qr_url text not null default '',
  support_contact text not null default '',
  instructions text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

insert into public.platform_billing_settings (id)
values ('default')
on conflict (id) do nothing;

alter table public.platform_billing_settings enable row level security;
revoke all on table public.platform_billing_settings from anon;
grant select, insert, update on table public.platform_billing_settings to authenticated;

drop policy if exists "Authenticated users can view platform billing settings" on public.platform_billing_settings;
create policy "Authenticated users can view platform billing settings"
  on public.platform_billing_settings
  for select
  to authenticated
  using (true);

drop policy if exists "Platform admins can insert platform billing settings" on public.platform_billing_settings;
create policy "Platform admins can insert platform billing settings"
  on public.platform_billing_settings
  for insert
  to authenticated
  with check (public.is_platform_admin());

drop policy if exists "Platform admins can update platform billing settings" on public.platform_billing_settings;
create policy "Platform admins can update platform billing settings"
  on public.platform_billing_settings
  for update
  to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- Public bucket for manual payment QR code images (writable only by platform admins)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'platform-billing-assets',
  'platform-billing-assets',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "Public can view platform billing QR images" on storage.objects;
create policy "Public can view platform billing QR images"
  on storage.objects
  for select
  using (bucket_id = 'platform-billing-assets');

drop policy if exists "Platform admins can upload platform billing QR images" on storage.objects;
create policy "Platform admins can upload platform billing QR images"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'platform-billing-assets' and public.is_platform_admin());

drop policy if exists "Platform admins can update platform billing QR images" on storage.objects;
create policy "Platform admins can update platform billing QR images"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'platform-billing-assets' and public.is_platform_admin())
  with check (bucket_id = 'platform-billing-assets' and public.is_platform_admin());

drop policy if exists "Platform admins can delete platform billing QR images" on storage.objects;
create policy "Platform admins can delete platform billing QR images"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'platform-billing-assets' and public.is_platform_admin());
