-- Migration 002: Add custom visual board sort_order to links
alter table public.links
  add column if not exists sort_order bigint not null default 0;
