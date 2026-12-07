-- Add enable/disable toggles for GCash, Maya, and QRPh manual payment channels
alter table public.platform_billing_settings
  add column if not exists gcash_enabled boolean not null default true,
  add column if not exists maya_enabled boolean not null default true,
  add column if not exists bank_enabled boolean not null default true;
