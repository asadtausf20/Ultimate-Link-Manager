-- Ultimate Link Manager (ULM) — Initial PostgreSQL & Supabase Schema
-- Run via Supabase CLI (`supabase db push`) or Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Self-referencing Folders
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  parent_id uuid references public.folders(id) on delete set null,
  description text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint folders_no_self_parent check (parent_id is null or parent_id <> id)
);

-- 3. Categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  description text,
  icon text,
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Tags
create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

-- 5. Import History
create table if not exists public.import_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  import_type text not null,
  source_filename text,
  total_detected integer not null default 0,
  new_count integer not null default 0,
  duplicate_count integer not null default 0,
  invalid_count integer not null default 0,
  status text not null default 'completed',
  created_at timestamptz not null default now()
);

-- 6. Links
create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  original_url text not null,
  normalized_url text not null,
  title text not null default '',
  description text,
  domain text not null default '',
  favicon_url text,
  thumbnail_url text,
  platform text not null default 'website',
  media_type text not null default 'webpage',
  source_type text not null default 'single',
  source_file text,
  sender text,
  source_timestamp timestamptz,
  original_context text,
  personal_notes text,
  folder_id uuid references public.folders(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  import_session_id uuid references public.import_history(id) on delete set null,
  is_favorite boolean not null default false,
  is_archived boolean not null default false,
  is_deleted boolean not null default false,
  sort_order bigint not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_viewed_at timestamptz,
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(domain, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(personal_notes, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(original_context, '')), 'D')
  ) stored
);

-- 7. Link-Tag Junction
create table if not exists public.link_tags (
  link_id uuid not null references public.links(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (link_id, tag_id)
);

-- 8. Collections
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Collection-Link Junction
create table if not exists public.collection_links (
  collection_id uuid not null references public.collections(id) on delete cascade,
  link_id uuid not null references public.links(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (collection_id, link_id)
);

-- 10. Activity Log
create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  link_id uuid references public.links(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes for 10,000+ link scale
create index if not exists idx_folders_user_parent on public.folders(user_id, parent_id);
create index if not exists idx_categories_user on public.categories(user_id);
create index if not exists idx_tags_user on public.tags(user_id);
create index if not exists idx_links_user_created on public.links(user_id, created_at desc);
create index if not exists idx_links_user_updated on public.links(user_id, updated_at desc);
create index if not exists idx_links_user_folder on public.links(user_id, folder_id);
create index if not exists idx_links_user_norm_url on public.links(user_id, normalized_url);
create index if not exists idx_links_user_category on public.links(user_id, category_id);
create index if not exists idx_links_user_platform on public.links(user_id, platform);
create index if not exists idx_links_search_vector on public.links using gin(search_vector);
create index if not exists idx_link_tags_tag on public.link_tags(tag_id);
create index if not exists idx_link_tags_user on public.link_tags(user_id);
create index if not exists idx_collection_links_link on public.collection_links(link_id);
create index if not exists idx_import_history_user on public.import_history(user_id, created_at desc);
create index if not exists idx_activity_log_user on public.activity_log(user_id, created_at desc);

-- Updated_at helper trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger trg_folders_updated_at before update on public.folders
  for each row execute function public.set_updated_at();
create trigger trg_categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();
create trigger trg_tags_updated_at before update on public.tags
  for each row execute function public.set_updated_at();
create trigger trg_links_updated_at before update on public.links
  for each row execute function public.set_updated_at();
create trigger trg_collections_updated_at before update on public.collections
  for each row execute function public.set_updated_at();

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Enable Row Level Security on every table
alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.categories enable row level security;
alter table public.tags enable row level security;
alter table public.import_history enable row level security;
alter table public.links enable row level security;
alter table public.link_tags enable row level security;
alter table public.collections enable row level security;
alter table public.collection_links enable row level security;
alter table public.activity_log enable row level security;

-- RLS Policies: Strict user isolation (auth.uid() = user_id)
create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "folders_all_own" on public.folders for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "categories_all_own" on public.categories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tags_all_own" on public.tags for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "import_history_all_own" on public.import_history for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "links_all_own" on public.links for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "link_tags_all_own" on public.link_tags for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "collections_all_own" on public.collections for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "collection_links_all_own" on public.collection_links for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "activity_log_all_own" on public.activity_log for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
